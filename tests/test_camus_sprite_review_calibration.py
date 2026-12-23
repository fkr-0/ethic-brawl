#!/usr/bin/env python3
"""Focused contract tests for the Camus shared-review calibration bridge."""

from __future__ import annotations

import copy
import hashlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def needs_local_files(*paths: str):
    """Skip where the unpublished render sources are absent, such as in CI."""
    missing = [path for path in paths if not (ROOT / path).exists()]
    return unittest.skipIf(missing, f"unpublished source art is not in this checkout: {missing}")

SCRIPT = ROOT / "scripts" / "camus-sprite-review-calibration.py"
SPEC = importlib.util.spec_from_file_location("camus_sprite_review_calibration", SCRIPT)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError(f"Cannot import {SCRIPT}")
review = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = review
SPEC.loader.exec_module(review)

AUDIT_SCRIPT = ROOT / "scripts" / "audit-sprite-frame-geometry.py"
CURRENT_AUDIT_DIR = Path(
    ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
    "test-current-camus-audit"
)
_current_receipts: dict[str, Path] = {}


def current_audit_receipt(character: str = "camus") -> Path:
    """Repo-relative geometry receipt matching the *current* generated build.

    The review export fails closed when the generated manifest drifted since the
    selected audit, so the tests audit the current build once instead of pinning
    a historical evidence receipt that goes stale after every legitimate rebuild.
    """

    if character not in _current_receipts:
        audit_spec = importlib.util.spec_from_file_location("sprite_frame_geometry_for_review", AUDIT_SCRIPT)
        if audit_spec is None or audit_spec.loader is None:
            raise RuntimeError(f"Cannot import {AUDIT_SCRIPT}")
        geometry = importlib.util.module_from_spec(audit_spec)
        sys.modules[audit_spec.name] = geometry
        audit_spec.loader.exec_module(geometry)
        receipt = geometry.audit_character(
            character, "idle_v2", ROOT / CURRENT_AUDIT_DIR.with_name(f"test-current-{character}-audit")
        )
        _current_receipts[character] = Path(receipt["receipt"])
    return _current_receipts[character]


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class CamusSpriteReviewCalibrationTests(unittest.TestCase):
    @needs_local_files("docs/prompts/fighter-animation-v2/render-jobs/camus/selected/idle_turn_4x4.png")
    def test_projection_covers_exact_current_camus_runtime_authority(self) -> None:
        project, authority = review.build_review_project(
            ROOT, receipt_relative=current_audit_receipt()
        )
        manifest = project["runtime"]["manifest"]
        extension = project["extensions"]["app.ethic-brawl"]["reviewCalibration"]

        self.assertEqual(project["schema"], "arcade-atlas-project/v1")
        self.assertEqual(extension["schema"], "ethic-brawl-review-calibration/v1")
        self.assertEqual(len(manifest["sheets"]), 13)
        self.assertEqual(sum(len(sheet["animations"]) for sheet in manifest["sheets"]), 48)
        self.assertEqual(
            sum(
                animation["frames"]
                for sheet in manifest["sheets"]
                for animation in sheet["animations"].values()
            ),
            208,
        )
        self.assertEqual(len(extension["frames"]), 208)
        self.assertEqual(len(extension["connectedGroups"]), 13)
        self.assertEqual(
            extension["curationFiles"],
            {
                "characters/camus/animation-v2.atlas.json": review.sha256(ROOT / review.BASE_CURATION),
                "characters/camus/animation-v2.actions.json": review.sha256(ROOT / review.ACTION_CURATION),
            },
        )
        self.assertEqual(authority["generatedManifest"]["sha256"], review.sha256(ROOT / review.GENERATED_MANIFEST))
        self.assertNotEqual(authority["phase1Receipt"], authority["auditReceipt"])
        self.assertEqual(authority["phase1Receipt"]["path"], review.PHASE1_RECEIPT.as_posix())
        self.assertEqual(authority["auditReceipt"]["path"], current_audit_receipt().as_posix())
        self.assertEqual(len(authority["sourceFiles"]), 13)
        self.assertEqual(len(authority["generatedOutputs"]), 13)
        self.assertEqual(len(extension["authority"]["reviewSources"]), 13)
        self.assertTrue(
            all(sheet["file"].startswith("review-source/") for sheet in manifest["sheets"])
        )
        self.assertTrue(
            all(sheet["file"].endswith(".review-source.png") for sheet in manifest["sheets"])
        )

        mappings = [frame["curation"] for frame in extension["frames"].values()]
        self.assertEqual(sum(item["path"] == review.BASE_CURATION.as_posix() for item in mappings), 80)
        self.assertEqual(sum(item["path"] == review.ACTION_CURATION.as_posix() for item in mappings), 128)
        self.assertTrue(all("analysis" in frame and "source" in frame and "normalized" in frame for frame in extension["frames"].values()))

        idle = manifest["sheets"][0]["animations"]["idle_v2"]
        self.assertAlmostEqual(idle["fps"], 60 / 7, places=5)
        self.assertEqual(idle["order"], list(range(8)))

    @needs_local_files("docs/prompts/fighter-animation-v2/render-jobs/machiavelli/selected/idle_turn_4x4.png")
    def test_machiavelli_uses_same_generic_review_contract(self) -> None:
        review.configure_character("machiavelli")
        self.addCleanup(review.configure_character, "camus")
        project, authority = review.build_review_project(
            ROOT, receipt_relative=current_audit_receipt("machiavelli")
        )
        manifest = project["runtime"]["manifest"]
        extension = project["extensions"]["app.ethic-brawl"]["reviewCalibration"]

        self.assertEqual(extension["subject"], {"id": "machiavelli", "label": "Machiavelli"})
        self.assertEqual(len(manifest["sheets"]), 13)
        self.assertEqual(sum(len(sheet["animations"]) for sheet in manifest["sheets"]), 48)
        self.assertEqual(len(extension["frames"]), 208)
        self.assertEqual(len(extension["connectedGroups"]), 13)
        self.assertEqual(
            set(extension["curationFiles"]),
            {
                "characters/machiavelli/animation-v2.atlas.json",
                "characters/machiavelli/animation-v2.actions.json",
            },
        )
        self.assertEqual(authority["character"], "machiavelli")
        self.assertEqual(authority["auditReceipt"]["path"], current_audit_receipt("machiavelli").as_posix())
        self.assertEqual(len(authority["sourceFiles"]), 13)
        self.assertEqual(len(authority["generatedOutputs"]), 13)
        self.assertTrue(
            all(sheet["file"].startswith("review-source/machiavelli_") for sheet in manifest["sheets"])
        )
        self.assertTrue(
            all(
                frame["curation"]["path"].startswith("characters/machiavelli/")
                for frame in extension["frames"].values()
            )
        )

    @needs_local_files("docs/prompts/fighter-animation-v2/render-jobs/camus/selected/idle_turn_4x4.png")
    def test_noop_export_is_byte_stable(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            first = review.export_review_project(
                ROOT, out, receipt_relative=current_audit_receipt()
            )
            bytes_first = {
                path.relative_to(out).as_posix(): path.read_bytes()
                for path in out.rglob("*")
                if path.is_file()
            }
            exported_project = json.loads((out / "camus-review.atls").read_text(encoding="utf-8"))
            exported_manifest = json.loads(
                (out / "camus-review.runtime.json").read_text(encoding="utf-8")
            )
            self.assertEqual(
                exported_project["runtime"],
                {"manifestFile": "camus-review.runtime.json"},
            )
            self.assertEqual(len(exported_manifest["sheets"]), 13)

            second = review.export_review_project(
                ROOT, out, receipt_relative=current_audit_receipt()
            )
            bytes_second = {
                path.relative_to(out).as_posix(): path.read_bytes()
                for path in out.rglob("*")
                if path.is_file()
            }
            self.assertEqual(first, second)
            self.assertEqual(bytes_first, bytes_second)
            self.assertEqual(len(bytes_first), 16)
            self.assertEqual(
                sorted(path for path in bytes_first if not path.startswith("review-source/")),
                [
                    "camus-review-authority.json",
                    "camus-review.atls",
                    "camus-review.runtime.json",
                ],
            )
            self.assertEqual(
                sum(path.startswith("review-source/") for path in bytes_first),
                13,
            )

    @needs_local_files("docs/prompts/fighter-animation-v2/render-jobs/camus/selected/idle_turn_4x4.png")
    def test_review_source_plus_canonical_transform_reproduces_runtime_pixels(self) -> None:
        manifest = json.loads((ROOT / review.GENERATED_MANIFEST).read_text(encoding="utf-8"))
        builder = review._load_animation_builder(ROOT)
        review_sources = review._review_source_payloads(ROOT, manifest, builder)

        for generated in manifest["sheets"]:
            sheet_index = generated["sheet_index"]
            source = Image.open(io.BytesIO(review_sources[sheet_index]["bytes"])).convert("RGBA")
            expected = Image.open(ROOT / generated["output"]).convert("RGBA")
            reconstructed = Image.new("RGBA", expected.size, (0, 0, 0, 0))
            offsets = generated.get("frame_offsets", [[0, 0] for _ in range(16)])
            scales = generated.get("frame_scales", [1.0 for _ in range(16)])
            for frame_index in range(16):
                row, column = divmod(frame_index, 4)
                cell = source.crop((column * 256, row * 256, (column + 1) * 256, (row + 1) * 256))
                cell = builder.scale_cell(cell, float(scales[frame_index]))
                offset_x, offset_y = offsets[frame_index]
                if offset_x != 0 or offset_y != 0:
                    translated = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
                    translated.alpha_composite(cell, (offset_x, offset_y))
                    cell = translated
                reconstructed.alpha_composite(cell, (column * 256, row * 256))
            self.assertEqual(
                reconstructed.tobytes(),
                expected.tobytes(),
                f"review current transform drifted from generated Camus sheet {sheet_index}",
            )

    @needs_local_files(".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/phase1-camus-audit/camus-geometry-receipt.json")
    def test_phase1_receipt_rejects_postmanual_curation_drift(self) -> None:
        with self.assertRaisesRegex(RuntimeError, "drifted since the selected geometry audit"):
            review.build_review_project(ROOT)

    def test_stale_source_and_curation_authority_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            paths = {
                "receipt.json": b"receipt\n",
                "manifest.json": b"manifest\n",
                "base.json": b"base\n",
                "actions.json": b"actions\n",
                "source.png": b"source\n",
                "output.png": b"output\n",
            }
            for rel, data in paths.items():
                (root / rel).write_bytes(data)
            authority = {
                "schema": review.AUTHORITY_SCHEMA,
                "character": "camus",
                "phase1Receipt": {"path": "receipt.json", "sha256": digest(root / "receipt.json")},
                "curationFiles": {
                    "base.json": digest(root / "base.json"),
                    "actions.json": digest(root / "actions.json"),
                },
                "generatedManifest": {"path": "manifest.json", "sha256": digest(root / "manifest.json")},
                "sourceFiles": {"source.png": digest(root / "source.png")},
                "generatedOutputs": {"output.png": digest(root / "output.png")},
            }
            review.validate_authority_snapshot(root, authority)
            (root / "source.png").write_bytes(b"changed-source\n")
            with self.assertRaisesRegex(RuntimeError, "Stale review authority for source.png"):
                review.validate_authority_snapshot(root, authority)
            (root / "source.png").write_bytes(paths["source.png"])
            (root / "base.json").write_bytes(b"changed-base\n")
            with self.assertRaisesRegex(RuntimeError, "Stale review authority for base.json"):
                review.validate_authority_snapshot(root, authority)

    def test_one_frame_patch_changes_only_exact_transform_and_inverse_restores_semantics(self) -> None:
        base = json.loads((ROOT / review.BASE_CURATION).read_text(encoding="utf-8"))
        actions = json.loads((ROOT / review.ACTION_CURATION).read_text(encoding="utf-8"))
        documents = {
            review.BASE_CURATION.as_posix(): base,
            review.ACTION_CURATION.as_posix(): actions,
        }
        before = copy.deepcopy(documents)
        original_offset = base["sheets"][1]["frame_offsets"][1]
        original_scale = base["sheets"][1]["frame_scales"][1]
        patch = {
            "schema": review.PATCH_SCHEMA,
            "adapter": "ethic-brawl/v1",
            "changes": [
                {
                    "path": review.BASE_CURATION.as_posix(),
                    "sheetKey": "walk_forward_backward_4x4",
                    "frameIndex": 1,
                    "offset": [original_offset[0] + 1, original_offset[1]],
                    "scale": original_scale,
                }
            ],
        }
        changed, applied = review.apply_patch_documents(documents, patch)
        self.assertEqual(len(applied), 1)
        self.assertEqual(
            changed[review.BASE_CURATION.as_posix()]["sheets"][1]["frame_offsets"][1],
            [original_offset[0] + 1, original_offset[1]],
        )
        expected = copy.deepcopy(before)
        expected[review.BASE_CURATION.as_posix()]["sheets"][1]["frame_offsets"][1][0] += 1
        self.assertEqual(changed, expected)

        inverse = copy.deepcopy(patch)
        inverse["changes"][0]["offset"] = original_offset
        inverse["changes"][0]["scale"] = original_scale
        restored, _ = review.apply_patch_documents(changed, inverse)
        self.assertEqual(restored, before)

    def test_filesystem_apply_is_hash_guarded_and_dry_run_is_noop(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for rel in (review.BASE_CURATION, review.ACTION_CURATION):
                target = root / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / rel, target)
            for rel, data in {
                "receipt.json": b"receipt\n",
                "manifest.json": b"manifest\n",
                "source.png": b"source\n",
                "output.png": b"output\n",
            }.items():
                (root / rel).write_bytes(data)

            curation_hashes = {
                review.BASE_CURATION.as_posix(): digest(root / review.BASE_CURATION),
                review.ACTION_CURATION.as_posix(): digest(root / review.ACTION_CURATION),
            }
            authority = {
                "schema": review.AUTHORITY_SCHEMA,
                "character": "camus",
                "phase1Receipt": {"path": "receipt.json", "sha256": digest(root / "receipt.json")},
                "curationFiles": curation_hashes,
                "generatedManifest": {"path": "manifest.json", "sha256": digest(root / "manifest.json")},
                "sourceFiles": {"source.png": digest(root / "source.png")},
                "generatedOutputs": {"output.png": digest(root / "output.png")},
            }
            authority_path = root / "authority.json"
            authority_path.write_text(json.dumps(authority), encoding="utf-8")

            base = json.loads((root / review.BASE_CURATION).read_text(encoding="utf-8"))
            old = base["sheets"][1]["frame_offsets"][1]
            patch = {
                "schema": review.PATCH_SCHEMA,
                "adapter": "ethic-brawl/v1",
                "guards": [
                    {"path": path, "sha256": value} for path, value in curation_hashes.items()
                ],
                "changes": [
                    {
                        "path": review.BASE_CURATION.as_posix(),
                        "sheetKey": "walk_forward_backward_4x4",
                        "frameIndex": 1,
                        "offset": [old[0] + 1, old[1]],
                        "scale": base["sheets"][1]["frame_scales"][1],
                    }
                ],
                "rebuild": {"command": review.REBUILD_COMMAND},
            }
            patch_path = root / "patch.json"
            patch_path.write_text(json.dumps(patch), encoding="utf-8")
            before_hash = digest(root / review.BASE_CURATION)
            result = review.apply_patch(root, patch_path, authority_path, dry_run=True)
            self.assertTrue(result["dryRun"])
            self.assertEqual(digest(root / review.BASE_CURATION), before_hash)

            result = review.apply_patch(root, patch_path, authority_path, dry_run=False)
            self.assertFalse(result["dryRun"])
            self.assertEqual(result["written"], [review.BASE_CURATION.as_posix()])
            changed = json.loads((root / review.BASE_CURATION).read_text(encoding="utf-8"))
            self.assertEqual(changed["sheets"][1]["frame_offsets"][1], [old[0] + 1, old[1]])
            self.assertEqual(changed["sheets"][0], base["sheets"][0])
            self.assertEqual(json.loads((root / review.ACTION_CURATION).read_text(encoding="utf-8")), json.loads((ROOT / review.ACTION_CURATION).read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()


class SheetChangeAndBarePatchTests(unittest.TestCase):
    """cleanup-detached sheet changes and authority-free (bare) patch application."""

    def documents(self) -> dict:
        return {
            review.BASE_CURATION.as_posix(): json.loads((ROOT / review.BASE_CURATION).read_text(encoding="utf-8")),
            review.ACTION_CURATION.as_posix(): json.loads((ROOT / review.ACTION_CURATION).read_text(encoding="utf-8")),
        }

    def patch(self, changes: list) -> dict:
        return {
            "schema": review.PATCH_SCHEMA,
            "adapter": "ethic-brawl/v1",
            "guards": [],
            "changes": [],
            "sheetChanges": changes,
        }

    def test_cleanup_detached_replaces_the_whole_list_and_is_idempotent(self) -> None:
        documents = self.documents()
        base = review.BASE_CURATION.as_posix()
        change = {"path": base, "sheetKey": "idle_turn_4x4", "kind": "cleanup-detached", "frames": [9, 8]}
        updated, applied = review.apply_patch_documents(documents, self.patch([change]))
        sheet = next(s for s in updated[base]["sheets"] if s["output_suffix"] == "idle_turn_4x4.png")
        self.assertEqual(sheet["cleanup_detached_edge_frames"], [8, 9])
        self.assertEqual(applied[0]["after"], [8, 9])
        again, _ = review.apply_patch_documents(updated, self.patch([change]))
        self.assertEqual(again, updated)

    def test_empty_list_removes_the_key(self) -> None:
        documents = self.documents()
        base = review.BASE_CURATION.as_posix()
        sheet = next(s for s in documents[base]["sheets"] if s["output_suffix"] == "idle_turn_4x4.png")
        sheet["cleanup_detached_edge_frames"] = [2]
        change = {"path": base, "sheetKey": "idle_turn_4x4", "kind": "cleanup-detached", "frames": []}
        updated, _ = review.apply_patch_documents(documents, self.patch([change]))
        cleared = next(s for s in updated[base]["sheets"] if s["output_suffix"] == "idle_turn_4x4.png")
        self.assertNotIn("cleanup_detached_edge_frames", cleared)

    def test_invalid_sheet_changes_fail_closed(self) -> None:
        documents = self.documents()
        base = review.BASE_CURATION.as_posix()
        good = {"path": base, "sheetKey": "idle_turn_4x4", "kind": "cleanup-detached", "frames": [1]}
        for bad in (
            {**good, "kind": "rewrite-everything"},
            {**good, "frames": [1, 1]},
            {**good, "frames": [16]},
            {**good, "path": "characters/other/animation-v2.atlas.json"},
            {**good, "sheetKey": "no_such_sheet"},
        ):
            with self.assertRaises(RuntimeError):
                review.apply_patch_documents(documents, self.patch([bad]))
        with self.assertRaises(RuntimeError):
            review.apply_patch_documents(documents, self.patch([good, good]))

    def test_bare_patch_checks_its_own_guards_against_live_curation(self) -> None:
        guards = [
            {"path": path.as_posix(), "sha256": digest(ROOT / path)}
            for path in (review.BASE_CURATION, review.ACTION_CURATION)
        ]
        with tempfile.TemporaryDirectory() as directory:
            patch_file = Path(directory) / "patch.json"
            body = self.patch([])
            body["guards"] = guards
            patch_file.write_text(json.dumps(body), encoding="utf-8")
            result = review.apply_patch(ROOT, patch_file, None, dry_run=True)
            self.assertTrue(result["dryRun"])
            self.assertEqual(result["changes"], [])

            body["guards"][0]["sha256"] = "0" * 64
            patch_file.write_text(json.dumps(body), encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "Stale patch guard"):
                review.apply_patch(ROOT, patch_file, None, dry_run=True)

            body["guards"] = guards[:1]
            patch_file.write_text(json.dumps(body), encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "must guard exactly"):
                review.apply_patch(ROOT, patch_file, None, dry_run=True)


class SourceEdgeChangeTests(unittest.TestCase):
    def documents(self) -> dict:
        return {
            review.BASE_CURATION.as_posix(): json.loads((ROOT / review.BASE_CURATION).read_text(encoding="utf-8")),
            review.ACTION_CURATION.as_posix(): json.loads((ROOT / review.ACTION_CURATION).read_text(encoding="utf-8")),
        }

    def patch(self, change: dict) -> dict:
        return {
            "schema": review.PATCH_SCHEMA,
            "adapter": "ethic-brawl/v1",
            "guards": [],
            "changes": [],
            "sheetChanges": [change],
        }

    def test_source_edges_set_and_null_removes_the_key(self) -> None:
        documents = self.documents()
        base = review.BASE_CURATION.as_posix()
        change = {
            "path": base,
            "sheetKey": "walk_forward_backward_4x4",
            "kind": "source-edges",
            "rowEdges": [0, 300, 620, 940, 1254],
            "columnEdges": None,
        }
        updated, applied = review.apply_patch_documents(documents, self.patch(change))
        sheet = next(s for s in updated[base]["sheets"] if s["output_suffix"] == "walk_forward_backward_4x4.png")
        self.assertEqual(sheet["source_row_edges"], [0, 300, 620, 940, 1254])
        self.assertNotIn("source_column_edges", sheet)
        self.assertEqual(applied[0]["after"]["rowEdges"], [0, 300, 620, 940, 1254])

        # null for both restores the nominal grid by removing both keys.
        again, _ = review.apply_patch_documents(
            updated, self.patch({**change, "rowEdges": None, "columnEdges": None})
        )
        restored = next(s for s in again[base]["sheets"] if s["output_suffix"] == "walk_forward_backward_4x4.png")
        self.assertNotIn("source_row_edges", restored)

    def test_invalid_source_edges_fail_closed(self) -> None:
        documents = self.documents()
        base = review.BASE_CURATION.as_posix()
        good = {
            "path": base,
            "sheetKey": "walk_forward_backward_4x4",
            "kind": "source-edges",
            "rowEdges": [0, 300, 620, 940, 1254],
            "columnEdges": None,
        }
        for bad in (
            {**good, "rowEdges": [0, 300, 620, 940]},
            {**good, "rowEdges": [1, 300, 620, 940, 1254]},
            {**good, "rowEdges": [0, 700, 620, 940, 1254]},
            {**good, "rowEdges": [0, 300.5, 620, 940, 1254]},
            {**good, "columnEdges": [0, 100, 200, 300]},
        ):
            with self.assertRaises(RuntimeError):
                review.apply_patch_documents(documents, self.patch(bad))
