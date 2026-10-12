#!/usr/bin/env python3
"""Propose explicit source grid edges for Animation v2 sheets.

AI-rendered 4x4 sheets often drift figures across the nominal uniform grid
lines, so the builder's proportional slicing cuts feet off one frame and leaves
detached shoe fragments in the next. This read-only tool snaps every internal
grid edge of a sheet to the nearest fully transparent band (after the sheet's
configured background removal) and prints the resulting ``source_row_edges`` /
``source_column_edges`` so a curator can pin them in the canonical curation
files. ``--write`` stores accepted proposals in those files; nothing is written
otherwise. Hand-tuned sheets (any non-zero frame offset) are skipped unless
``--include-tuned`` is given, because new edges change frame registration.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BUILDER_SCRIPT = ROOT / "scripts" / "build-character-animation-v2.py"
MIN_BAND = 3
ALPHA_THRESHOLD = 16


def load_builder() -> Any:
    spec = importlib.util.spec_from_file_location("sprite_animation_v2_builder", BUILDER_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot import {BUILDER_SCRIPT}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def transparent_bands(mask: np.ndarray, axis: int) -> list[tuple[int, int]]:
    """Half-open [start, end) runs with no visible pixel along ``axis``."""

    empty = mask.sum(axis=axis) == 0
    bands: list[tuple[int, int]] = []
    start: int | None = None
    for index, is_empty in enumerate(empty):
        if is_empty and start is None:
            start = index
        elif not is_empty and start is not None:
            bands.append((start, index))
            start = None
    if start is not None:
        bands.append((start, len(empty)))
    return [band for band in bands if band[1] - band[0] >= MIN_BAND]


def snap_edges(
    length: int, divisions: int, bands: list[tuple[int, int]], tolerance: int
) -> tuple[list[int], list[dict[str, Any]]]:
    nominal = [(index * length) // divisions for index in range(divisions + 1)]
    edges = [0]
    notes: list[dict[str, Any]] = []
    for edge in nominal[1:-1]:
        candidates = [band for band in bands if abs((band[0] + band[1]) // 2 - edge) <= tolerance]
        containing = [band for band in candidates if band[0] <= edge <= band[1]]
        if containing:
            band = containing[0]
            snapped = (band[0] + band[1]) // 2
            status = "inside-band"
        elif candidates:
            band = min(candidates, key=lambda item: abs((item[0] + item[1]) // 2 - edge))
            snapped = (band[0] + band[1]) // 2
            status = "snapped"
        else:
            band = None
            snapped = edge
            status = "no-band"
        notes.append({"nominal": edge, "edge": snapped, "band": list(band) if band else None, "status": status})
        edges.append(snapped)
    edges.append(length)
    return edges, notes


def remove_background(builder: Any, image: Image.Image, mode: str, threshold: float) -> Image.Image | None:
    if mode == "light-edge":
        return builder.remove_edge_connected_light_background(image)
    if mode in {"dark-edge", "background-aware"}:
        return builder.remove_edge_connected_sampled_background(image, threshold)
    return None


def propose_for_sheet(builder: Any, character: Any, raw_sheet: dict[str, Any], tolerance: int) -> dict[str, Any]:
    source_path = character.render_dir / str(raw_sheet["source"])
    columns, rows = raw_sheet.get("source_grid", [4, 4])
    mode = str(raw_sheet.get("background_mode", "light-edge"))
    threshold = float(raw_sheet.get("background_threshold", 60.0))
    image = Image.open(source_path).convert("RGBA")
    cleared = remove_background(builder, image, mode, threshold)
    if cleared is None:
        return {"source": str(raw_sheet["source"]), "skipped": f"background mode {mode} has no whole-sheet removal"}
    mask = np.array(cleared)[:, :, 3] > ALPHA_THRESHOLD
    row_edges, row_notes = snap_edges(image.height, rows, transparent_bands(mask, 1), tolerance)
    column_edges, column_notes = snap_edges(image.width, columns, transparent_bands(mask, 0), tolerance)
    return {
        "source": str(raw_sheet["source"]),
        "size": [image.width, image.height],
        "source_grid": [columns, rows],
        "source_row_edges": row_edges,
        "source_column_edges": column_edges,
        "rows": row_notes,
        "columns": column_notes,
        "changed": row_edges != raw_sheet.get("source_row_edges", [(i * image.height) // rows for i in range(rows + 1)])
        or column_edges != raw_sheet.get("source_column_edges", [(i * image.width) // columns for i in range(columns + 1)]),
    }


def sheet_label(raw_sheet: dict[str, Any]) -> str:
    return str(raw_sheet.get("kind") or raw_sheet.get("output_suffix") or raw_sheet.get("source"))


def is_hand_tuned(raw_sheet: dict[str, Any]) -> bool:
    return any(tuple(offset) != (0, 0) for offset in raw_sheet.get("frame_offsets", []))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--character", required=True)
    parser.add_argument("--sheet", action="append", help="limit to sheet kind / output suffix (repeatable)")
    parser.add_argument("--tolerance", type=int, default=90, help="max distance (px) between nominal edge and band centre")
    parser.add_argument("--include-tuned", action="store_true", help="also propose for sheets with non-zero frame offsets")
    parser.add_argument("--write", action="store_true", help="store changed proposals in the curation files")
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    args = parser.parse_args()

    builder = load_builder()
    character = builder.CHARACTERS[args.character]
    results: list[dict[str, Any]] = []
    for curation_file in (character.curation_file, character.action_curation_file):
        if curation_file is None:
            continue
        path = ROOT / curation_file
        document = json.loads(path.read_text(encoding="utf-8"))
        written = False
        for raw_sheet in document.get("sheets", []):
            label = sheet_label(raw_sheet)
            if args.sheet and label not in args.sheet and str(raw_sheet.get("source")) not in args.sheet:
                continue
            if is_hand_tuned(raw_sheet) and not args.include_tuned:
                results.append({"curation": curation_file, "sheet": label, "skipped": "hand-tuned offsets; pass --include-tuned"})
                continue
            proposal = propose_for_sheet(builder, character, raw_sheet, args.tolerance)
            proposal.update({"curation": curation_file, "sheet": label})
            if args.write and proposal.get("changed"):
                raw_sheet["source_row_edges"] = proposal["source_row_edges"]
                raw_sheet["source_column_edges"] = proposal["source_column_edges"]
                proposal["written"] = True
                written = True
            results.append(proposal)
        if written:
            path.write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(results, indent=2))
        return
    for item in results:
        if "skipped" in item:
            print(f"{item['sheet']}: skipped ({item['skipped']})")
            continue
        flag = "WRITTEN" if item.get("written") else ("changed" if item["changed"] else "current")
        print(f"{item['sheet']} [{flag}] {item['size'][0]}x{item['size'][1]} grid {item['source_grid']}")
        print(f"  rows    {item['source_row_edges']}")
        print(f"  columns {item['source_column_edges']}")
        for axis in ("rows", "columns"):
            weak = [note for note in item[axis] if note["status"] == "no-band"]
            if weak:
                print(f"  {axis}: no transparent band near nominal {[note['nominal'] for note in weak]} (kept nominal)")
    if args.write:
        print("Rebuild with: python3 scripts/build-character-animation-v2.py --character " + args.character)


if __name__ == "__main__":
    main()
