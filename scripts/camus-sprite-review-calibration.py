#!/usr/bin/env python3
"""Camus Animation-v2 bridge for the shared Arcade Atlas Review/Calibration desk.

This tool deliberately does *not* create a third sprite-authoring authority.
It projects Ethic Brawl's two canonical Camus curation files plus the generated
Animation-v2 manifest and an explicitly selected geometry-audit receipt into a
generic `.atls` review project.  The shared editor may then export an
`ethic-brawl-curation-patch/v1` transform patch.  This tool applies such a
patch only after re-checking the complete authority snapshot captured at
export time (curation, generated manifest/output and original source hashes).

Canonical transform authority remains:
  - characters/camus/animation-v2.atlas.json
  - characters/camus/animation-v2.actions.json

The generated manifest and PNGs are rebuild products/evidence only.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.util
import io
import json
import math
import sys
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
CHARACTER = "camus"
CHARACTER_LABEL = "Camus"
REVIEW_SCHEMA = "ethic-brawl-review-calibration/v1"
PATCH_SCHEMA = "ethic-brawl-curation-patch/v1"
AUTHORITY_SCHEMA = "ethic-brawl-camus-review-authority/v1"
PROJECT_SCHEMA = "arcade-atlas-project/v1"
TICK_RATE_HZ = 60.0

BASE_CURATION = Path("characters/camus/animation-v2.atlas.json")
ACTION_CURATION = Path("characters/camus/animation-v2.actions.json")
GENERATED_MANIFEST = Path("assets/sprites/roster/camus/source/animation-v2/manifest.json")
PHASE1_RECEIPT = Path(
    ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
    "phase1-camus-audit/camus-geometry-receipt.json"
)
DEFAULT_OUTPUT_DIR = Path(
    ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
    "phase2-camus-calibration"
)
REBUILD_COMMAND = "python3 scripts/build-character-animation-v2.py --character camus"
REVIEW_SOURCE_DIR = "review-source"


def configure_character(character: str) -> None:
    """Select one Ethic Brawl fighter while preserving Camus defaults byte-for-byte."""
    global CHARACTER, CHARACTER_LABEL, AUTHORITY_SCHEMA
    global BASE_CURATION, ACTION_CURATION, GENERATED_MANIFEST
    global PHASE1_RECEIPT, DEFAULT_OUTPUT_DIR, REBUILD_COMMAND

    if not character or any(ch not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for ch in character):
        raise RuntimeError(f"Invalid fighter slug {character!r}")
    CHARACTER = character
    CHARACTER_LABEL = character.replace("-", " ").replace("_", " ").title()
    AUTHORITY_SCHEMA = f"ethic-brawl-{character}-review-authority/v1"
    BASE_CURATION = Path(f"characters/{character}/animation-v2.atlas.json")
    ACTION_CURATION = Path(f"characters/{character}/animation-v2.actions.json")
    GENERATED_MANIFEST = Path(
        f"assets/sprites/roster/{character}/source/animation-v2/manifest.json"
    )
    if character == "camus":
        PHASE1_RECEIPT = Path(
            ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
            "phase1-camus-audit/camus-geometry-receipt.json"
        )
        DEFAULT_OUTPUT_DIR = Path(
            ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
            "phase2-camus-calibration"
        )
    else:
        PHASE1_RECEIPT = Path(
            ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
            f"phase3-{character}-baseline/{character}-geometry-receipt.json"
        )
        DEFAULT_OUTPUT_DIR = Path(
            ".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/"
            f"phase3-{character}-calibration"
        )
    REBUILD_COMMAND = f"python3 scripts/build-character-animation-v2.py --character {character}"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise RuntimeError(f"{path}: expected a JSON object")
    return value


def _load_animation_builder(root: Path) -> Any:
    path = root / "scripts/build-character-animation-v2.py"
    spec = importlib.util.spec_from_file_location("ethic_brawl_animation_v2_builder", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load Animation-v2 builder: {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _optional_edges(raw: Any) -> tuple[int, ...] | None:
    """Generated-manifest explicit source edges, when the builder recorded them."""
    if raw is None:
        return None
    if not isinstance(raw, list) or not all(isinstance(value, int) for value in raw):
        raise RuntimeError("Generated manifest has invalid explicit source edges")
    return tuple(int(value) for value in raw)


def _review_source_payloads(
    root: Path, manifest: dict[str, Any], builder: Any | None = None
) -> dict[int, dict[str, Any]]:
    """Derive pre-transform review rasters from the runtime builder pipeline.

    The generic editor's source/current/proposed modes expect the loaded raster
    to be *before* the canonical x/y/scale transform. Runtime PNGs already have
    those transforms baked in, so using them would apply curation twice. These
    review rasters stop after the runtime-authoritative background removal,
    normalization, and explicitly opted-in detached-edge cleanup stage.
    """

    builder = builder or _load_animation_builder(root)
    result: dict[int, dict[str, Any]] = {}
    sheets = manifest.get("sheets")
    if not isinstance(sheets, list):
        raise RuntimeError("Generated Camus manifest has no sheets list")
    for generated in sheets:
        if not isinstance(generated, dict) or not isinstance(generated.get("sheet_index"), int):
            raise RuntimeError("Invalid generated Camus sheet record")
        index = int(generated["sheet_index"])
        source_grid = generated.get("source_grid", [4, 4])
        source_frames = generated.get("source_frames", list(range(16)))
        offsets = generated.get("frame_offsets", [[0, 0] for _ in range(16)])
        scales = generated.get("frame_scales", [1.0 for _ in range(16)])
        overrides = generated.get("background_overrides", [])
        if (
            not isinstance(source_grid, list)
            or len(source_grid) != 2
            or not all(isinstance(value, int) and value > 0 for value in source_grid)
            or not isinstance(source_frames, list)
            or len(source_frames) != 16
            or not isinstance(offsets, list)
            or len(offsets) != 16
            or not isinstance(scales, list)
            or len(scales) != 16
            or not isinstance(overrides, list)
        ):
            raise RuntimeError(f"Generated Camus sheet {index} has invalid review raster metadata")
        background_overrides: list[tuple[int, str, float]] = []
        for override in overrides:
            if not isinstance(override, dict):
                raise RuntimeError(f"Generated Camus sheet {index} has invalid background override")
            background_overrides.append(
                (int(override["frame"]), str(override["mode"]), float(override["threshold"]))
            )
        spec = builder.SheetSpec(
            source=str(generated["source"]),
            output_suffix=Path(str(generated["output"])).name,
            clips=dict(generated.get("clips", {})),
            source_columns=int(source_grid[0]),
            source_rows=int(source_grid[1]),
            source_frames=tuple(int(value) for value in source_frames),
            frame_offsets=tuple((int(value[0]), int(value[1])) for value in offsets),
            frame_scales=tuple(float(value) for value in scales),
            cleanup_transparent_edges=bool(generated.get("cleanup_transparent_edges", False)),
            cleanup_detached_edge_frames=tuple(
                int(value) for value in generated.get("cleanup_detached_edge_frames", [])
            ),
            background_mode=str(generated.get("background_mode", "light-edge")),
            background_threshold=float(generated.get("background_threshold", 60.0)),
            background_overrides=tuple(background_overrides),
            source_column_edges=_optional_edges(generated.get("source_column_edges")),
            source_row_edges=_optional_edges(generated.get("source_row_edges")),
            strip_guide_lines=bool(generated.get("strip_guide_lines", True)),
            nominal_source_cell=(
                tuple(int(value) for value in generated["nominal_source_cell"])
                if generated.get("nominal_source_cell")
                else None
            ),
            source_layout=str(generated.get("source_layout", "grid")),
            source_figure_rows=tuple(int(value) for value in generated.get("source_figure_rows", [])),
            clear_enclosed_key=bool(generated.get("clear_enclosed_key", False)),
            clear_background_pockets=bool(generated.get("clear_background_pockets", True)),
        )
        image = builder.prepare_review_source_sheet(root / str(generated["source"]), spec)
        buffer = io.BytesIO()
        image.save(buffer, format="PNG", optimize=True, compress_level=9)
        data = buffer.getvalue()
        basename = f"{Path(str(generated['output'])).stem}.review-source.png"
        result[index] = {
            "path": f"{REVIEW_SOURCE_DIR}/{basename}",
            "basename": basename,
            "bytes": data,
            "sha256": hashlib.sha256(data).hexdigest(),
        }
    expected_sheet_count = len(sheets)
    if len(result) != expected_sheet_count:
        raise RuntimeError(
            f"{CHARACTER_LABEL} review projection requires {expected_sheet_count} review source rasters, "
            f"got {len(result)}"
        )
    return result


def json_bytes(value: Any) -> bytes:
    return (json.dumps(value, indent=2, sort_keys=True) + "\n").encode("utf-8")


def file_record(root: Path, relative: str | Path) -> dict[str, str]:
    rel = Path(relative)
    path = root / rel
    if not path.is_file():
        raise RuntimeError(f"Authority file is missing: {rel}")
    return {"path": rel.as_posix(), "sha256": sha256(path)}


def _source_matches(generated_source: str, curation_source: str) -> bool:
    return bool(curation_source) and generated_source.endswith(curation_source)


def _match_curation_sheet(
    generated_sheet: dict[str, Any],
    receipt_sheet: dict[str, Any],
    base: dict[str, Any],
    actions: dict[str, Any],
) -> tuple[str, str, dict[str, Any]]:
    curation_path = str(receipt_sheet.get("curation", ""))
    generated_source = str(generated_sheet.get("source", ""))
    if curation_path == BASE_CURATION.as_posix():
        candidates = [
            sheet
            for sheet in base.get("sheets", [])
            if isinstance(sheet, dict)
            and _source_matches(generated_source, str(sheet.get("source", "")))
        ]
        if len(candidates) != 1:
            raise RuntimeError(
                f"Could not uniquely map generated sheet {generated_sheet.get('sheet_index')} "
                f"to base curation; got {len(candidates)} candidates"
            )
        sheet = candidates[0]
        suffix = str(sheet.get("output_suffix", ""))
        if not suffix:
            raise RuntimeError("Base curation sheet is missing output_suffix")
        return curation_path, Path(suffix).stem, sheet
    if curation_path == ACTION_CURATION.as_posix():
        kind = receipt_sheet.get("sheet_kind")
        candidates = [
            sheet
            for sheet in actions.get("sheets", [])
            if isinstance(sheet, dict)
            and sheet.get("kind") == kind
            and _source_matches(generated_source, str(sheet.get("source", "")))
        ]
        if len(candidates) != 1:
            raise RuntimeError(
                f"Could not uniquely map generated action sheet {kind!r}; "
                f"got {len(candidates)} candidates"
            )
        return curation_path, str(kind), candidates[0]
    raise RuntimeError(f"Unexpected Camus curation authority {curation_path!r}")


def _review_fps(clip: dict[str, Any]) -> float:
    duration = clip.get("duration")
    if not isinstance(duration, (int, float)) or isinstance(duration, bool) or duration <= 0:
        raise RuntimeError(f"Clip has invalid Ethic duration {duration!r}")
    # Ethic's animation player consumes duration in fixed simulation ticks.
    # Review playback therefore uses the equivalent nominal 60 Hz rate.
    return round(TICK_RATE_HZ / float(duration), 6)


def _frame_analysis(receipt_frame: dict[str, Any]) -> dict[str, Any]:
    audit = receipt_frame.get("audit") if isinstance(receipt_frame.get("audit"), dict) else {}
    return {
        "classification": audit.get("classification", "unmapped"),
        "phase1Status": audit.get("status", "unresolved"),
        "confidence": audit.get("confidence", 0.0),
        "reasons": list(audit.get("reasons", [])) if isinstance(audit.get("reasons"), list) else [],
        "geometry": {
            "alphaBBox": receipt_frame.get("alpha_bbox"),
            "bodyBBox": receipt_frame.get("body_bbox"),
            "bodyCenter": receipt_frame.get("body_center"),
            "bodyHeight": receipt_frame.get("body_height"),
            "bodyWidth": receipt_frame.get("body_width"),
            "groundY": receipt_frame.get("ground_y"),
            "feetCenterX": receipt_frame.get("feet_center_x"),
            "componentCount": receipt_frame.get("component_count"),
            "probableBodyComponent": receipt_frame.get("probable_body_component"),
            "edgeContacts": receipt_frame.get("edge_contacts", []),
            "suspiciousLineComponents": receipt_frame.get("suspicious_line_components", []),
            "suspiciousEdgeComponents": receipt_frame.get("suspicious_edge_components", []),
            "duplicateSignal": receipt_frame.get("duplicate_signal", {}),
        },
        "clipFindings": audit.get("clip_findings", []),
    }


def _anomalies(receipt_frame: dict[str, Any], sheet_index: int, frame_index: int) -> list[dict[str, Any]]:
    analysis = _frame_analysis(receipt_frame)
    reasons = analysis["reasons"]
    if not reasons and analysis["classification"] == "clean-current":
        return []
    confidence = analysis.get("confidence")
    confidence_value = float(confidence) if isinstance(confidence, (int, float)) else 0.0
    geometry = analysis["geometry"]
    suffix = (
        f"ground={geometry.get('groundY')} bodyCenter={geometry.get('bodyCenter')} "
        f"components={geometry.get('componentCount')} edge={geometry.get('suspiciousEdgeComponents')}"
    )
    if not reasons:
        reasons = [str(analysis["classification"])]
    return [
        {
            "id": f"{CHARACTER}:s{sheet_index}:f{frame_index}:a{index}",
            "kind": "sprite-geometry",
            "reason": f"{reason}; {suffix}",
            "confidence": max(0.0, min(1.0, confidence_value)),
            "severity": "warning" if analysis["classification"] == "needs-review" else "info",
            "source": f"{CHARACTER}-geometry-audit-receipt",
        }
        for index, reason in enumerate(reasons)
    ]


def build_authority_snapshot(
    root: Path = ROOT,
    receipt_relative: Path | None = None,
) -> dict[str, Any]:
    receipt_relative = receipt_relative or PHASE1_RECEIPT
    receipt_path = root / receipt_relative
    manifest_path = root / GENERATED_MANIFEST
    base_path = root / BASE_CURATION
    actions_path = root / ACTION_CURATION
    for path in (receipt_path, manifest_path, base_path, actions_path):
        if not path.is_file():
            raise RuntimeError(f"Required Camus authority is missing: {path.relative_to(root)}")

    receipt = load_json(receipt_path)
    manifest = load_json(manifest_path)
    if receipt.get("character") != CHARACTER or manifest.get("character") != CHARACTER:
        raise RuntimeError("Review bridge may only operate on Camus")

    expected_manifest_hash = receipt.get("generated_manifest_sha256")
    current_manifest_hash = sha256(manifest_path)
    if expected_manifest_hash != current_manifest_hash:
        raise RuntimeError(
            "Generated Camus manifest drifted since the selected geometry audit; rebuild/re-audit before review"
        )

    expected_curation = {
        str(item.get("path")): str(item.get("sha256"))
        for item in receipt.get("curation_authorities", [])
        if isinstance(item, dict)
    }
    for rel in (BASE_CURATION.as_posix(), ACTION_CURATION.as_posix()):
        if expected_curation.get(rel) != sha256(root / rel):
            raise RuntimeError(f"Canonical curation drifted since the selected geometry audit: {rel}")

    sources: dict[str, str] = {}
    outputs: dict[str, str] = {}
    receipt_sheets = receipt.get("sheets")
    manifest_sheets = manifest.get("sheets")
    if not isinstance(receipt_sheets, list) or not isinstance(manifest_sheets, list):
        raise RuntimeError("Camus receipt/generated manifest sheets are invalid")
    if len(receipt_sheets) != 13 or len(manifest_sheets) != 13:
        raise RuntimeError("Camus review authority must contain exactly 13 sheets")
    by_index = {
        int(sheet.get("sheet_index")): sheet
        for sheet in receipt_sheets
        if isinstance(sheet, dict) and isinstance(sheet.get("sheet_index"), int)
    }
    for generated in manifest_sheets:
        if not isinstance(generated, dict) or not isinstance(generated.get("sheet_index"), int):
            raise RuntimeError("Invalid generated Camus sheet record")
        index = int(generated["sheet_index"])
        audited = by_index.get(index)
        if not audited:
            raise RuntimeError(f"Generated sheet {index} is absent from the selected geometry audit")
        source = str(generated.get("source", ""))
        output = str(generated.get("output", ""))
        source_hash = str(generated.get("source_sha256", ""))
        output_hash = str(generated.get("output_sha256", ""))
        if not source or not output or sha256(root / source) != source_hash:
            raise RuntimeError(f"Source authority drifted for Camus sheet {index}: {source}")
        if sha256(root / output) != output_hash:
            raise RuntimeError(f"Generated output drifted for Camus sheet {index}: {output}")
        if audited.get("source_sha256") != source_hash or audited.get("output_sha256") != output_hash:
            raise RuntimeError(f"Selected geometry audit does not match generated Camus sheet {index}")
        sources[source] = source_hash
        outputs[output] = output_hash

    return {
        "schema": AUTHORITY_SCHEMA,
        "character": CHARACTER,
        "phase1Receipt": file_record(root, PHASE1_RECEIPT),
        "auditReceipt": file_record(root, receipt_relative),
        "curationFiles": {
            BASE_CURATION.as_posix(): sha256(base_path),
            ACTION_CURATION.as_posix(): sha256(actions_path),
        },
        "generatedManifest": file_record(root, GENERATED_MANIFEST),
        "sourceFiles": dict(sorted(sources.items())),
        "generatedOutputs": dict(sorted(outputs.items())),
    }


def validate_authority_snapshot(root: Path, authority: dict[str, Any]) -> None:
    if authority.get("schema") != AUTHORITY_SCHEMA or authority.get("character") != CHARACTER:
        raise RuntimeError(f"Authority snapshot must use {AUTHORITY_SCHEMA} for Camus")

    checks: list[tuple[str, str]] = []
    receipt = authority.get("phase1Receipt")
    audit_receipt = authority.get("auditReceipt", receipt)
    manifest = authority.get("generatedManifest")
    if (
        not isinstance(receipt, dict)
        or not isinstance(audit_receipt, dict)
        or not isinstance(manifest, dict)
    ):
        raise RuntimeError("Authority snapshot is missing receipt/generated-manifest guards")
    checks.append((str(receipt.get("path", "")), str(receipt.get("sha256", ""))))
    if audit_receipt != receipt:
        checks.append(
            (str(audit_receipt.get("path", "")), str(audit_receipt.get("sha256", "")))
        )
    checks.append((str(manifest.get("path", "")), str(manifest.get("sha256", ""))))
    for field in ("curationFiles", "sourceFiles", "generatedOutputs"):
        records = authority.get(field)
        if not isinstance(records, dict):
            raise RuntimeError(f"Authority snapshot is missing {field}")
        checks.extend((str(path), str(expected)) for path, expected in records.items())

    for rel, expected in checks:
        if not rel or not expected:
            raise RuntimeError("Authority snapshot contains an empty file guard")
        path = root / rel
        if not path.is_file():
            raise RuntimeError(f"Stale review authority: file disappeared: {rel}")
        actual = sha256(path)
        if actual != expected:
            raise RuntimeError(
                f"Stale review authority for {rel}: expected {expected}, observed {actual}"
            )


def build_review_project(
    root: Path = ROOT,
    review_sources: dict[int, dict[str, Any]] | None = None,
    receipt_relative: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    receipt_relative = receipt_relative or PHASE1_RECEIPT
    authority = build_authority_snapshot(root, receipt_relative)
    receipt = load_json(root / receipt_relative)
    manifest = load_json(root / GENERATED_MANIFEST)
    base = load_json(root / BASE_CURATION)
    actions = load_json(root / ACTION_CURATION)
    review_sources = review_sources or _review_source_payloads(root, manifest)

    receipt_sheets = {
        int(sheet["sheet_index"]): sheet
        for sheet in receipt["sheets"]
        if isinstance(sheet, dict) and isinstance(sheet.get("sheet_index"), int)
    }
    runtime_sheets: list[dict[str, Any]] = []
    frame_overlays: dict[str, Any] = {}
    connected_groups: list[dict[str, Any]] = []
    physical_frames = 0
    clip_count = 0
    timeline_frames = 0

    for generated in manifest["sheets"]:
        index = int(generated["sheet_index"])
        audited = receipt_sheets[index]
        curation_path, sheet_key, curation_sheet = _match_curation_sheet(
            generated, audited, base, actions
        )
        offsets = curation_sheet.get("frame_offsets")
        scales = curation_sheet.get("frame_scales")
        if not isinstance(offsets, list) or len(offsets) != 16:
            raise RuntimeError(f"{curation_path}/{sheet_key}: expected 16 frame offsets")
        if not isinstance(scales, list) or len(scales) != 16:
            raise RuntimeError(f"{curation_path}/{sheet_key}: expected 16 frame scales")
        audited_frames = {
            int(frame["frame"]): frame
            for frame in audited.get("frames", [])
            if isinstance(frame, dict) and isinstance(frame.get("frame"), int)
        }
        if len(audited_frames) != 16:
            raise RuntimeError(f"Receipt sheet {index} must contain 16 frames")

        output = Path(str(generated["output"]))
        review_source = review_sources.get(index)
        if not review_source:
            raise RuntimeError(f"Missing pre-transform review raster for Camus sheet {index}")
        sheet_id = f"{CHARACTER}-{index:02d}-{output.stem.removeprefix(f'{CHARACTER}_')}"
        animations: dict[str, Any] = {}
        clip_ids: list[str] = []
        clips = generated.get("clips")
        if not isinstance(clips, dict) or not clips:
            raise RuntimeError(f"Generated Camus sheet {index} has no clips")
        for clip_name, clip in clips.items():
            if not isinstance(clip, dict):
                raise RuntimeError(f"Invalid clip {clip_name!r} in sheet {index}")
            order = clip.get("frames")
            if not isinstance(order, list) or not order or not all(
                isinstance(frame, int) and 0 <= frame < 16 for frame in order
            ):
                raise RuntimeError(f"Invalid frame order for {clip_name!r}")
            animations[str(clip_name)] = {
                "frames": len(order),
                "fps": _review_fps(clip),
                "loop": clip.get("mode") == "loop",
                "order": list(order),
                "anchor": [128, 256],
                "tags": ["ethic-brawl", CHARACTER, "animation-v2", "calibration-review"],
            }
            clip_id = f"{sheet_id}/{clip_name}"
            clip_ids.append(clip_id)
            clip_count += 1
            timeline_frames += len(order)
            for timeline_index, frame_index in enumerate(order):
                frame = audited_frames[frame_index]
                offset = offsets[frame_index]
                scale = scales[frame_index]
                if (
                    not isinstance(offset, list)
                    or len(offset) != 2
                    or not all(isinstance(value, int) for value in offset)
                    or not isinstance(scale, (int, float))
                ):
                    raise RuntimeError(
                        f"Invalid canonical transform for {curation_path}/{sheet_key}/{frame_index}"
                    )
                key = f"{sheet_id}/{clip_name}/{timeline_index}"
                frame_overlays[key] = {
                    "canonical": {"x": offset[0], "y": offset[1], "scale": float(scale)},
                    "curation": {
                        "path": curation_path,
                        "sheetKey": sheet_key,
                        "frameIndex": frame_index,
                    },
                    "anomalies": _anomalies(frame, index, frame_index),
                    "analysis": _frame_analysis(frame),
                    "source": {
                        "path": str(generated["source"]),
                        "sha256": str(generated["source_sha256"]),
                        "sourceGrid": generated.get("source_grid", [4, 4]),
                        "sourceFrame": generated.get("source_frames", list(range(16)))[frame_index],
                    },
                    "normalized": {
                        "path": str(generated["output"]),
                        "sha256": str(generated["output_sha256"]),
                        "atlasFrame": frame_index,
                    },
                }
        runtime_sheets.append(
            {
                "id": sheet_id,
                "file": str(review_source["path"]),
                "frameSize": [256, 256],
                "grid": {"columns": 4, "rows": 4},
                "animations": animations,
                "source": {
                    "adapter": "ethic-brawl-animation-v2-review",
                    "rawSource": generated["source"],
                    "rawSourceSha256": generated["source_sha256"],
                    "reviewSource": review_source["path"],
                    "reviewSourceSha256": review_source["sha256"],
                    "reviewSourceStage": "post-background-normalize-cleanup/pre-canonical-transform",
                    "normalizedSha256": generated["output_sha256"],
                    "curationPath": curation_path,
                    "curationSheetKey": sheet_key,
                    "timing": "Ethic duration ticks projected at nominal 60Hz; fps=60/duration",
                },
            }
        )
        connected_groups.append(
            {
                "id": f"{CHARACTER}-sheet-{index:02d}",
                "label": f"{CHARACTER_LABEL} · {sheet_key}",
                "clips": clip_ids,
            }
        )
        physical_frames += 16

    if (len(runtime_sheets), physical_frames, clip_count, timeline_frames) != (13, 208, 48, 208):
        raise RuntimeError(
            "Camus review projection must be exactly 13 sheets / 208 physical frames / "
            f"48 clips / 208 timeline frames, got {len(runtime_sheets)}/{physical_frames}/"
            f"{clip_count}/{timeline_frames}"
        )

    runtime_manifest = {"version": "1.0.0", "sheets": runtime_sheets}
    review_extension = {
        "schema": REVIEW_SCHEMA,
        "subject": {"id": CHARACTER, "label": CHARACTER_LABEL},
        "curationFiles": authority["curationFiles"],
        "observedCurationFiles": authority["curationFiles"],
        "rebuildCommand": REBUILD_COMMAND,
        "frames": frame_overlays,
        "connectedGroups": connected_groups,
        "authority": {
            "schema": AUTHORITY_SCHEMA,
            "snapshotFile": f"{CHARACTER}-review-authority.json",
            "phase1Receipt": authority["phase1Receipt"],
            "generatedManifest": authority["generatedManifest"],
            "sourceFiles": authority["sourceFiles"],
            "generatedOutputs": authority["generatedOutputs"],
            "reviewSources": {
                str(item["path"]): str(item["sha256"])
                for _, item in sorted(review_sources.items())
            },
            "timingProjection": {
                "tickRateHz": TICK_RATE_HZ,
                "formula": "review_fps = 60 / ethic_duration_ticks",
            },
        },
    }
    project = {
        "schema": PROJECT_SCHEMA,
        "version": 1,
        "id": f"ethic-brawl-{CHARACTER}-animation-v2-calibration",
        "runtime": {"manifestFile": f"{CHARACTER}-review.runtime.json", "manifest": runtime_manifest},
        "instructions": [],
        "extensions": {
            "app.ethic-brawl": {
                "character": CHARACTER,
                "orientationDefault": "right",
                "canonicalTransformAuthority": [BASE_CURATION.as_posix(), ACTION_CURATION.as_posix()],
                "reviewCalibration": review_extension,
            }
        },
        "provenance": {
            "producer": "scripts/camus-sprite-review-calibration.py",
            "phase1Receipt": PHASE1_RECEIPT.as_posix(),
            "generatedManifest": GENERATED_MANIFEST.as_posix(),
            "note": (
                "Review projection only; derived review-source and generated/runtime rasters are not "
                "authoring authority. Shared-editor canonical transforms apply only to the pre-transform "
                "review-source rasters."
            ),
        },
    }
    return project, authority


def export_review_project(
    root: Path,
    output_dir: Path,
    receipt_relative: Path | None = None,
) -> dict[str, str]:
    receipt_relative = receipt_relative or PHASE1_RECEIPT
    manifest_authority = load_json(root / GENERATED_MANIFEST)
    review_sources = _review_source_payloads(root, manifest_authority)
    project, authority = build_review_project(root, review_sources, receipt_relative)
    output_dir.mkdir(parents=True, exist_ok=True)
    project_path = output_dir / f"{CHARACTER}-review.atls"
    manifest_path = output_dir / f"{CHARACTER}-review.runtime.json"
    authority_path = output_dir / f"{CHARACTER}-review-authority.json"
    manifest = project["runtime"]["manifest"]
    # The shared editor normalizes a companion runtime manifest before protocol
    # comparison.  A separately serialized embedded copy can therefore differ
    # only in JSON property insertion order and still trip that fail-closed
    # comparison.  Keep one runtime projection on disk and let the .atls
    # project reference it by manifestFile; generated/runtime data remains
    # non-authoritative either way.
    project_file = copy.deepcopy(project)
    project_file["runtime"].pop("manifest", None)
    payloads = {
        project_path: json_bytes(project_file),
        manifest_path: json_bytes(manifest),
        authority_path: json_bytes(authority),
    }
    for item in review_sources.values():
        payloads[output_dir / str(item["path"])] = bytes(item["bytes"])
    for path, data in payloads.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return {
        path.relative_to(output_dir).as_posix(): hashlib.sha256(data).hexdigest()
        for path, data in payloads.items()
    }


def _sheet_for_key(document: dict[str, Any], sheet_key: str) -> dict[str, Any]:
    sheets = document.get("sheets")
    if not isinstance(sheets, list):
        raise RuntimeError("Curation file has no sheets list")
    candidates: list[dict[str, Any]] = []
    for sheet in sheets:
        if not isinstance(sheet, dict):
            continue
        action_key = sheet.get("kind")
        base_key = Path(str(sheet.get("output_suffix", ""))).stem
        if sheet_key in {action_key, base_key}:
            candidates.append(sheet)
    if len(candidates) != 1:
        raise RuntimeError(f"Curation sheet key {sheet_key!r} is ambiguous or missing")
    return candidates[0]


def apply_patch_documents(
    documents: dict[str, dict[str, Any]], patch: dict[str, Any]
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    if patch.get("schema") != PATCH_SCHEMA or patch.get("adapter") != "ethic-brawl/v1":
        raise RuntimeError(f"Patch must use {PATCH_SCHEMA} and adapter ethic-brawl/v1")
    changes = patch.get("changes")
    if not isinstance(changes, list):
        raise RuntimeError("Patch changes must be a list")
    updated = copy.deepcopy(documents)
    seen: set[tuple[str, str, int]] = set()
    applied: list[dict[str, Any]] = []
    for raw in changes:
        if not isinstance(raw, dict):
            raise RuntimeError("Patch change must be an object")
        path = str(raw.get("path", ""))
        if path not in {BASE_CURATION.as_posix(), ACTION_CURATION.as_posix()} or path not in updated:
            raise RuntimeError(
                f"Patch targets non-{CHARACTER_LABEL} or unguarded curation path {path!r}"
            )
        sheet_key = str(raw.get("sheetKey", ""))
        frame_index = raw.get("frameIndex")
        offset = raw.get("offset")
        scale = raw.get("scale")
        if not isinstance(frame_index, int) or not 0 <= frame_index < 16:
            raise RuntimeError("Patch frameIndex must be an integer from 0 to 15")
        if (
            not isinstance(offset, list)
            or len(offset) != 2
            or not all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in offset)
            or not all(float(value).is_integer() for value in offset)
        ):
            raise RuntimeError("Ethic frame offsets must remain integral [x, y] values")
        if (
            not isinstance(scale, (int, float))
            or isinstance(scale, bool)
            or not math.isfinite(float(scale))
            or not 0.5 <= float(scale) <= 1.5
        ):
            raise RuntimeError("Ethic frame scale must be finite and within 0.5..1.5")
        target = (path, sheet_key, frame_index)
        if target in seen:
            raise RuntimeError(f"Patch contains duplicate transform target {target}")
        seen.add(target)
        sheet = _sheet_for_key(updated[path], sheet_key)
        offsets = sheet.get("frame_offsets")
        scales = sheet.get("frame_scales")
        if not isinstance(offsets, list) or len(offsets) != 16:
            raise RuntimeError(f"{path}/{sheet_key}: invalid frame_offsets")
        if not isinstance(scales, list) or len(scales) != 16:
            raise RuntimeError(f"{path}/{sheet_key}: invalid frame_scales")
        before = {"offset": copy.deepcopy(offsets[frame_index]), "scale": scales[frame_index]}
        after = {"offset": [int(offset[0]), int(offset[1])], "scale": float(scale)}
        offsets[frame_index] = after["offset"]
        scales[frame_index] = after["scale"]
        applied.append(
            {
                "path": path,
                "sheetKey": sheet_key,
                "frameIndex": frame_index,
                "before": before,
                "after": after,
            }
        )
    sheet_changes = patch.get("sheetChanges", [])
    if not isinstance(sheet_changes, list):
        raise RuntimeError("Patch sheetChanges must be a list")
    seen_sheets: set[tuple[str, str]] = set()
    for raw in sheet_changes:
        if not isinstance(raw, dict):
            raise RuntimeError("Patch sheet change must be an object")
        path = str(raw.get("path", ""))
        if path not in {BASE_CURATION.as_posix(), ACTION_CURATION.as_posix()} or path not in updated:
            raise RuntimeError(f"Patch sheet change targets unguarded curation path {path!r}")
        sheet_key = str(raw.get("sheetKey", ""))
        kind = raw.get("kind")
        if kind == "source-edges":
            if (path, sheet_key) in seen_sheets:
                raise RuntimeError(f"Patch contains duplicate sheet change for {(path, sheet_key)}")
            seen_sheets.add((path, sheet_key))
            sheet = _sheet_for_key(updated[path], sheet_key)
            grid = sheet.get("source_grid", [4, 4])
            before = {
                "rowEdges": copy.deepcopy(sheet.get("source_row_edges")),
                "columnEdges": copy.deepcopy(sheet.get("source_column_edges")),
            }
            for field, key, divisions in (
                ("rowEdges", "source_row_edges", int(grid[1])),
                ("columnEdges", "source_column_edges", int(grid[0])),
            ):
                value = raw.get(field)
                if value is None:
                    sheet.pop(key, None)
                    continue
                if (
                    not isinstance(value, list)
                    or len(value) != divisions + 1
                    or not all(isinstance(item, int) and not isinstance(item, bool) for item in value)
                    or value[0] != 0
                    or any(later <= earlier for earlier, later in zip(value, value[1:]))
                ):
                    raise RuntimeError(
                        f"{field} must be {divisions + 1} strictly ascending integers starting at 0"
                    )
                sheet[key] = list(value)
            applied.append(
                {
                    "path": path,
                    "sheetKey": sheet_key,
                    "kind": kind,
                    "before": before,
                    "after": {
                        "rowEdges": copy.deepcopy(sheet.get("source_row_edges")),
                        "columnEdges": copy.deepcopy(sheet.get("source_column_edges")),
                    },
                }
            )
            continue
        if kind != "cleanup-detached":
            raise RuntimeError(f"Unsupported patch sheet change kind {kind!r}")
        frames = raw.get("frames")
        if (
            not isinstance(frames, list)
            or not all(isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 16 for value in frames)
            or len(set(frames)) != len(frames)
        ):
            raise RuntimeError("cleanup-detached frames must be unique integers from 0 to 15")
        if (path, sheet_key) in seen_sheets:
            raise RuntimeError(f"Patch contains duplicate sheet change for {(path, sheet_key)}")
        seen_sheets.add((path, sheet_key))
        sheet = _sheet_for_key(updated[path], sheet_key)
        before = sorted(sheet.get("cleanup_detached_edge_frames", []))
        after = sorted(frames)
        if after:
            sheet["cleanup_detached_edge_frames"] = after
        else:
            sheet.pop("cleanup_detached_edge_frames", None)
        applied.append(
            {
                "path": path,
                "sheetKey": sheet_key,
                "kind": kind,
                "before": before,
                "after": after,
            }
        )
    return updated, applied


def _main_body_anchors(image: Any) -> list[tuple[float, int]]:
    """(centre-x, bottom-y) of the largest 4-connected opaque component per 256px cell."""
    from collections import deque

    alpha = image.convert("RGBA").getchannel("A").tobytes()
    width = image.width
    anchors: list[tuple[float, int]] = []
    for frame in range(16):
        row, column = divmod(frame, 4)
        left, top = column * 256, row * 256
        mask = bytearray(
            1 if alpha[(top + y) * width + left + x] > 16 else 0
            for y in range(256)
            for x in range(256)
        )
        seen = bytearray(256 * 256)
        best: list[int] = []
        for start in range(256 * 256):
            if not mask[start] or seen[start]:
                continue
            queue: deque[int] = deque([start])
            seen[start] = 1
            pixels: list[int] = []
            while queue:
                at = queue.popleft()
                pixels.append(at)
                y, x = divmod(at, 256)
                for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= ny < 256 and 0 <= nx < 256:
                        neighbour = ny * 256 + nx
                        if mask[neighbour] and not seen[neighbour]:
                            seen[neighbour] = 1
                            queue.append(neighbour)
            if len(pixels) > len(best):
                best = pixels
        if not best:
            anchors.append((128.0, 255))
            continue
        xs = [at % 256 for at in best]
        ys = [at // 256 for at in best]
        anchors.append(((min(xs) + max(xs)) / 2, max(ys)))
    return anchors


def _sheet_images(root: Path, builder: Any, suffixes: set[str]) -> dict[str, Any]:
    character = builder.CHARACTERS[CHARACTER]
    images: dict[str, Any] = {}
    for spec in builder.sheet_specs(character):
        if spec.output_suffix in suffixes:
            images[spec.output_suffix] = builder.prepare_sheet(character.render_dir / spec.source, spec)[0]
    return images


def _curation_suffix(builder: Any, sheet: dict[str, Any]) -> str:
    suffix = sheet.get("output_suffix")
    if isinstance(suffix, str):
        return suffix
    return str(builder.ACTION_SHEET_LAYOUTS[str(sheet["kind"])][0])


def realign_offsets(
    root: Path,
    builder: Any,
    before: dict[str, Any],
    suffix_to_sheet: dict[str, tuple[str, str]],
) -> list[dict[str, Any]]:
    """Re-register frames whose pixels moved because slicing edges changed.

    ``before`` maps output suffix to the sheet image built from the *previous*
    curation. After edges are written the sheet is rebuilt in memory and every
    frame's main body (centre-x, bottom-y) is moved back to its previous position
    by adding the difference to ``frame_offsets``. Offsets are pure translations,
    so one pass is exact; a second measurement verifies it.
    """
    after = _sheet_images(root, builder, set(before))
    report: list[dict[str, Any]] = []
    for suffix, image_before in before.items():
        anchors_before = _main_body_anchors(image_before)
        anchors_after = _main_body_anchors(after[suffix])
        path, sheet_key = suffix_to_sheet[suffix]
        document = load_json(root / path)
        sheet = _sheet_for_key(document, sheet_key)
        deltas = []
        for frame in range(16):
            dx = round(anchors_before[frame][0] - anchors_after[frame][0])
            dy = round(anchors_before[frame][1] - anchors_after[frame][1])
            offset = sheet["frame_offsets"][frame]
            sheet["frame_offsets"][frame] = [int(offset[0]) + dx, int(offset[1]) + dy]
            deltas.append([dx, dy])
        (root / path).write_bytes((json.dumps(document, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
        report.append({"sheet": sheet_key, "path": path, "deltas": deltas})
    verify = _sheet_images(root, builder, set(before))
    for suffix, image_before in before.items():
        residual = [
            (round(b[0] - a[0]), round(b[1] - a[1]))
            for b, a in zip(_main_body_anchors(image_before), _main_body_anchors(verify[suffix]))
        ]
        if any(delta != (0, 0) for delta in residual):
            raise RuntimeError(f"Realignment left residual body drift in {suffix}: {residual}")
    return report


def apply_patch(
    root: Path,
    patch_path: Path,
    authority_path: Path | None,
    *,
    dry_run: bool,
    realign: bool = True,
) -> dict[str, Any]:
    """Apply an editor patch.

    With an authority snapshot the full export-time authority (curation, generated
    manifest/output and sources) is re-validated. Without one ("bare" mode, for
    patches exported from an atlas-review bundle) the patch's own curation guards
    are checked against the live curation files and must cover exactly both of
    them; any hash mismatch fails closed.
    """

    patch = load_json(patch_path)
    guards = patch.get("guards")
    if not isinstance(guards, list):
        raise RuntimeError("Patch is missing canonical curation guards")
    patch_guards = {
        str(item.get("path")): str(item.get("sha256"))
        for item in guards
        if isinstance(item, dict)
    }
    if authority_path is not None:
        authority = load_json(authority_path)
        validate_authority_snapshot(root, authority)
        curation_files = authority["curationFiles"]
        if patch_guards != curation_files:
            raise RuntimeError("Patch curation guards do not exactly match the exported review authority")
    else:
        expected_paths = {BASE_CURATION.as_posix(), ACTION_CURATION.as_posix()}
        if set(patch_guards) != expected_paths:
            raise RuntimeError(
                f"Bare patch must guard exactly {sorted(expected_paths)}, got {sorted(patch_guards)}"
            )
        for rel, expected in patch_guards.items():
            actual = sha256(root / rel)
            if actual != expected:
                raise RuntimeError(
                    f"Stale patch guard for {rel}: expected {expected}, observed {actual}; re-export from a fresh review bundle"
                )

    documents = {
        path: load_json(root / path)
        for path in (BASE_CURATION.as_posix(), ACTION_CURATION.as_posix())
    }
    updated, applied = apply_patch_documents(documents, patch)
    edge_changes = [item for item in applied if item.get("kind") == "source-edges" and item["before"] != item["after"]]
    realignment: list[dict[str, Any]] = []
    if not dry_run:
        before_images: dict[str, Any] = {}
        suffix_to_sheet: dict[str, tuple[str, str]] = {}
        builder: Any = None
        if edge_changes and realign:
            builder = _load_animation_builder(root)
            for item in edge_changes:
                sheet = _sheet_for_key(documents[item["path"]], item["sheetKey"])
                suffix = _curation_suffix(builder, sheet)
                suffix_to_sheet[suffix] = (item["path"], item["sheetKey"])
            before_images = _sheet_images(root, builder, set(suffix_to_sheet))
        for path, document in updated.items():
            if document != documents[path]:
                (root / path).write_bytes(
                    (json.dumps(document, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
                )
        if before_images:
            realignment = realign_offsets(root, builder, before_images, suffix_to_sheet)
    return {
        "dryRun": dry_run,
        "changes": applied,
        "written": sorted(
            path for path in updated if updated[path] != documents[path]
        ),
        "realigned": realignment,
        "realignPending": bool(edge_changes) and dry_run and realign,
        "rebuild": patch.get("rebuild", {"command": REBUILD_COMMAND}),
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT, help=argparse.SUPPRESS)
    parser.add_argument(
        "--character",
        default="camus",
        help="Ethic Brawl fighter slug to project (default: camus)",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    export_parser = subparsers.add_parser(
        "export", help="write a deterministic fighter .atls review projection"
    )
    export_parser.add_argument("--output-dir", type=Path)
    export_parser.add_argument(
        "--receipt",
        type=Path,
        default=None,
        help="repo-relative current geometry-audit receipt used as the guarded review baseline",
    )

    apply_parser = subparsers.add_parser("apply-patch", help="hash-guardedly apply a shared-editor transform patch")
    apply_parser.add_argument("--patch", type=Path, required=True)
    apply_parser.add_argument(
        "--authority",
        type=Path,
        help="review authority snapshot; omit to verify the patch guards against live curation hashes",
    )
    apply_parser.add_argument("--dry-run", action="store_true")
    apply_parser.add_argument(
        "--no-realign",
        action="store_true",
        help="do not re-register frame_offsets after source-edge changes",
    )
    return parser.parse_args()


def _resolve(root: Path, path: Path) -> Path:
    return path if path.is_absolute() else root / path


def main() -> None:
    args = parse_args()
    root = args.root.resolve()
    configure_character(str(args.character))
    if args.command == "export":
        output_dir = _resolve(root, args.output_dir or DEFAULT_OUTPUT_DIR)
        receipt = args.receipt or PHASE1_RECEIPT
        if receipt.is_absolute():
            try:
                receipt = receipt.relative_to(root)
            except ValueError as error:
                raise RuntimeError("Review receipt must live inside the Ethic Brawl workspace") from error
        hashes = export_review_project(root, output_dir, receipt)
        print(
            json.dumps(
                {
                    "character": CHARACTER,
                    "outputDir": str(output_dir),
                    "files": hashes,
                    "counts": {"sheets": 13, "clips": 48, "frames": 208},
                    "rebuild": REBUILD_COMMAND,
                },
                indent=2,
                sort_keys=True,
            )
        )
        return
    if args.command == "apply-patch":
        result = apply_patch(
            root,
            _resolve(root, args.patch),
            _resolve(root, args.authority) if args.authority else None,
            dry_run=bool(args.dry_run),
            realign=not args.no_realign,
        )
        print(json.dumps(result, indent=2, sort_keys=True))
        return
    raise AssertionError(args.command)


if __name__ == "__main__":
    main()
