#!/usr/bin/env python3
"""Focused regression tests for deterministic sprite frame geometry analysis."""

from __future__ import annotations

import dataclasses
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "audit-sprite-frame-geometry.py"
BUILDER_SCRIPT = ROOT / "scripts" / "build-character-animation-v2.py"
SPEC = importlib.util.spec_from_file_location("sprite_frame_geometry", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Cannot import {SCRIPT}")
geometry = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = geometry
SPEC.loader.exec_module(geometry)

BUILDER_SPEC = importlib.util.spec_from_file_location("sprite_animation_v2_builder", BUILDER_SCRIPT)
if BUILDER_SPEC is None or BUILDER_SPEC.loader is None:
    raise RuntimeError(f"Cannot import {BUILDER_SCRIPT}")
builder = importlib.util.module_from_spec(BUILDER_SPEC)
sys.modules[BUILDER_SPEC.name] = builder
BUILDER_SPEC.loader.exec_module(builder)


class SpriteFrameGeometryTests(unittest.TestCase):
    def test_absolute_output_dir_serializes_external_evidence_paths(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            output_dir = Path(temporary_directory) / "sprite-audit"
            receipt = geometry.audit_character("leibniz", "idle_v2", output_dir)

            expected_receipt = output_dir / "leibniz-geometry-receipt.json"
            self.assertEqual(receipt["receipt"], str(expected_receipt.resolve()))
            self.assertTrue(expected_receipt.is_file())
            self.assertEqual(len(receipt["visual_outputs"]), 2)
            self.assertTrue(
                all(Path(path).is_absolute() and Path(path).is_file() for path in receipt["visual_outputs"])
            )
            self.assertEqual(
                geometry.serialize_receipt_path(ROOT / "characters/leibniz/animation-v2.atlas.json"),
                "characters/leibniz/animation-v2.atlas.json",
            )

    def test_border_line_is_separated_from_probable_body(self) -> None:
        mask = np.zeros((256, 256), dtype=bool)
        mask[40:230, 90:165] = True
        mask[3:5, :] = True
        frame, body_mask = geometry.analyze_mask(mask, 0, 0, [0, 0], 1.0)

        self.assertEqual(len(frame.suspicious_line_components), 1)
        self.assertNotIn("top", frame.edge_contacts)
        self.assertGreater(int(body_mask.sum()), 10_000)
        body = frame.components[frame.probable_body_component]
        self.assertFalse(body.line_like)

    def test_opt_in_detached_edge_cleanup_preserves_body(self) -> None:
        image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rectangle((88, 36, 168, 228), fill=(220, 220, 220, 255))
        draw.rectangle((114, 255, 140, 255), fill=(20, 20, 20, 255))

        cleaned, evidence = builder.remove_detached_edge_components(image)

        self.assertEqual(len(evidence), 1)
        self.assertEqual(evidence[0]["touches"], ["bottom"])
        self.assertEqual(cleaned.getpixel((126, 255))[3], 0)
        self.assertEqual(cleaned.getpixel((126, 228))[3], 255)

    def test_camus_idle_detached_edge_cleanup_preserves_actual_body_and_ground(self) -> None:
        manifest = json.loads(
            (ROOT / "assets/sprites/roster/camus/source/animation-v2/manifest.json").read_text(
                encoding="utf-8"
            )
        )
        generated = manifest["sheets"][0]
        background_overrides = tuple(
            (int(item["frame"]), str(item["mode"]), float(item["threshold"]))
            for item in generated.get("background_overrides", [])
        )
        spec = builder.SheetSpec(
            source=str(generated["source"]),
            output_suffix=Path(str(generated["output"])).name,
            clips=dict(generated["clips"]),
            source_columns=int(generated["source_grid"][0]),
            source_rows=int(generated["source_grid"][1]),
            source_frames=tuple(int(value) for value in generated["source_frames"]),
            frame_offsets=tuple(tuple(int(part) for part in value) for value in generated["frame_offsets"]),
            frame_scales=tuple(float(value) for value in generated["frame_scales"]),
            cleanup_transparent_edges=bool(generated.get("cleanup_transparent_edges", False)),
            cleanup_detached_edge_frames=tuple(
                int(value) for value in generated.get("cleanup_detached_edge_frames", [])
            ),
            background_mode=str(generated["background_mode"]),
            background_threshold=float(generated["background_threshold"]),
            background_overrides=background_overrides,
        )
        self.assertEqual(spec.cleanup_detached_edge_frames, (4, 5, 6, 7))

        source = Image.open(ROOT / spec.source)
        x_edges = builder.grid_edges(source.width, spec.source_columns)
        y_edges = builder.grid_edges(source.height, spec.source_rows)
        without_cleanup = dataclasses.replace(spec, cleanup_detached_edge_frames=())
        generated_sheet = Image.open(ROOT / generated["output"]).convert("RGBA")

        for frame_index, expected_components in zip(range(4, 8), (2, 4, 2, 2), strict=True):
            before, _, _, _ = builder.prepare_normalized_source_cell(
                source,
                without_cleanup,
                frame_index,
                spec.source_frames[frame_index],
                x_edges,
                y_edges,
            )
            after, _, _, evidence = builder.prepare_normalized_source_cell(
                source,
                spec,
                frame_index,
                spec.source_frames[frame_index],
                x_edges,
                y_edges,
            )
            before_mask = np.asarray(before.getchannel("A")) > 0
            after_mask = np.asarray(after.getchannel("A")) > 0
            before_geometry, before_body = geometry.analyze_mask(
                before_mask, frame_index, frame_index, [0, 0], 1.0
            )
            after_geometry, _ = geometry.analyze_mask(
                after_mask, frame_index, frame_index, [0, 0], 1.0
            )
            removed = np.logical_and(before_mask, np.logical_not(after_mask))

            self.assertEqual(len(evidence), expected_components)
            self.assertEqual(int(np.logical_and(before_body, removed).sum()), 0)
            self.assertEqual(after_geometry.body_center, before_geometry.body_center)
            self.assertEqual(after_geometry.body_height, before_geometry.body_height)

            row, column = divmod(frame_index, 4)
            runtime_cell = generated_sheet.crop(
                (column * 256, row * 256, (column + 1) * 256, (row + 1) * 256)
            )
            runtime_geometry, _ = geometry.analyze_mask(
                np.asarray(runtime_cell.getchannel("A")) > 0,
                frame_index,
                frame_index,
                generated["frame_offsets"][frame_index],
                float(generated["frame_scales"][frame_index]),
            )
            self.assertEqual(runtime_geometry.ground_y, 240.0)
            self.assertEqual(runtime_geometry.suspicious_edge_components, [])

    def test_registration_recovers_known_translation(self) -> None:
        source = np.zeros((256, 256), dtype=bool)
        source[50:220, 85:165] = True
        shifted = geometry.shifted_mask(source, 7, -5)
        left, left_body = geometry.analyze_mask(source, 0, 0, [0, 0], 1.0)
        right, right_body = geometry.analyze_mask(shifted, 1, 1, [7, -5], 1.0)

        registration = geometry.register_adjacent(left, right, left_body, right_body)
        self.assertEqual(registration.best_shift, [-7, 5])
        self.assertGreater(registration.best_iou, 0.999)
        self.assertGreater(registration.gain, 0.05)

    def test_grounded_clip_preserves_lower_established_root_cluster(self) -> None:
        masks = []
        frames = []
        for index, dy in enumerate((0, 0, 6, 6)):
            mask = np.zeros((256, 256), dtype=bool)
            mask[40 + dy : 220 + dy, 90:165] = True
            frame, body = geometry.analyze_mask(mask, index, index, [0, dy], 1.0)
            frames.append(frame)
            masks.append(body)

        registrations = [
            geometry.register_adjacent(frames[a], frames[b], masks[a], masks[b])
            for a, b in ((0, 1), (1, 2), (2, 3), (3, 0))
        ]
        report = geometry.propose_clip("idle_v2", [0, 1, 2, 3], frames, registrations)
        proposals = report["proposals"]

        self.assertEqual(report["semantics"], "grounded")
        self.assertEqual([item["proposed_delta"]["y"] for item in proposals], [6, 6, 0, 0])
        self.assertTrue(all(abs(item["proposed_delta"]["x"]) <= 1 for item in proposals))
        self.assertTrue(all(item["disposition"] in {"safe-proposal", "review", "keep"} for item in proposals))

    def test_locomotion_never_auto_proposes_root_transform(self) -> None:
        frames = []
        masks = []
        for index, dx in enumerate((0, 8, 16)):
            mask = np.zeros((256, 256), dtype=bool)
            mask[45:225, 70 + dx : 140 + dx] = True
            frame, body = geometry.analyze_mask(mask, index, index, [dx, 0], 1.0)
            frames.append(frame)
            masks.append(body)
        registrations = [
            geometry.register_adjacent(frames[a], frames[b], masks[a], masks[b])
            for a, b in ((0, 1), (1, 2))
        ]

        report = geometry.propose_clip("walk_forward_v2", [0, 1, 2], frames, registrations)
        for proposal in report["proposals"]:
            self.assertEqual(proposal["proposed_delta"], {"x": 0, "y": 0, "scale": 1.0})
            self.assertNotEqual(proposal["disposition"], "safe-proposal")

    def test_base_and_action_curation_match_generated_sources_without_order_assumption(self) -> None:
        authorities = [
            {
                "authority": "base",
                "path": Path("base.json"),
                "sha256": "base-hash",
                "sheets": [{"source": "render/idle.png"}],
            },
            {
                "authority": "actions",
                "path": Path("actions.json"),
                "sha256": "actions-hash",
                "sheets": [{"kind": "normal_attacks", "source": "selected/attack.png"}],
            },
        ]
        generated = [
            {"sheet_index": 9, "source": "jobs/camus/selected/attack.png"},
            {"sheet_index": 0, "source": "render/idle.png"},
        ]

        matched = geometry.match_curation_sheets(authorities, generated, "camus")

        self.assertEqual([item[2]["sheet_index"] for item in matched], [0, 9])
        self.assertEqual([item[0]["authority"] for item in matched], ["base", "actions"])

    def test_frame_classification_is_explicit_for_clean_review_and_unmapped_frames(self) -> None:
        reports = [
            {
                "clip": "idle_v2",
                "semantics": "grounded",
                "proposals": [
                    {
                        "frame": 0,
                        "disposition": "keep",
                        "confidence": 0.26,
                        "reasons": [],
                        "proposed_delta": {"x": 0, "y": 0, "scale": 1.0},
                        "proposed": {"offset": [0, 0], "scale": 1.0},
                    },
                    {
                        "frame": 1,
                        "disposition": "review",
                        "confidence": 0.71,
                        "reasons": ["body edge contact: left"],
                        "proposed_delta": {"x": 0, "y": 0, "scale": 1.0},
                        "proposed": {"offset": [0, 0], "scale": 1.0},
                    },
                ],
            }
        ]

        clean = geometry.classify_frame_proposals(0, reports)
        review = geometry.classify_frame_proposals(1, reports)
        unmapped = geometry.classify_frame_proposals(2, reports)

        self.assertEqual((clean["classification"], clean["status"]), ("clean-current", "accepted-current"))
        self.assertEqual((review["classification"], review["status"]), ("needs-review", "unresolved"))
        self.assertEqual((unmapped["classification"], unmapped["status"]), ("unmapped", "unresolved"))


if __name__ == "__main__":
    unittest.main()
