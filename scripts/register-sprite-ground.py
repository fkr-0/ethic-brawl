#!/usr/bin/env python3
"""Register every fighter drawing to the ground line and body centre.

``frame_offsets`` stays the single transform authority: this tool computes the
offsets and writes them to the curation files, so the builder, the audit and
the Atlas Editor all keep seeing one transform. Frames listed in a sheet's
``registration_locked`` are hand tuned and never rewritten.

    register-sprite-ground.py --character hegel            # report only
    register-sprite-ground.py --character hegel --write    # store offsets
    register-sprite-ground.py --character all --check      # release gate

Policies, per clip row:

stand   feet on the ground line in every frame; silhouettes aligned sideways
run     like stand, but a stride may leave the ground by RUN_MAX_LIFT
air     lift inside the cell is capped, because the game moves the fighter
action  the whole row moves rigidly, so authored lunges and falls survive
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys
from dataclasses import dataclass
from multiprocessing import Pool
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
CELL = 256
GROUND = 247
CENTER = 128
RUN_MAX_LIFT = 14
AIR_MAX_LIFT = 24
GROUND_TOLERANCE = 3
SIDE_TOLERANCE = 12
STRIDE_TOLERANCE = 28
MAX_ALIGN_SHIFT = 72
MAX_CUT = 20

STAND = {
    "idle_v2", "turn_left_v2", "turn_right_v2", "walk_forward_v2", "walk_backward_v2",
    "lane_away_v2", "lane_toward_v2", "crouch_v2", "guard_v2", "guard_hold_v2",
    "parry_v2", "guard_break_v2", "land_v2", "land_recovery_v2", "get_up_v2",
    "item_pickup_v2",
}  # fmt: skip
RUN = {"run_start_v2", "run_v2", "run_stop_v2"}
AIR = {"jump_takeoff_v2", "jump_air_v2", "air_attack_v2"}
SMOOTH = {
    "idle_v2", "walk_forward_v2", "walk_backward_v2", "run_v2", "guard_hold_v2",
    "guard_v2", "crouch_v2",
}  # fmt: skip


def policy_for(clip: str) -> str | None:
    if clip.startswith("special_fx"):
        return None
    if clip in STAND:
        return "stand"
    if clip in RUN:
        return "run"
    if clip in AIR:
        return "air"
    return "action"


def load_builder(root: Path = ROOT) -> Any:
    name = "ethic_animation_builder"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(
        name, root / "scripts/build-character-animation-v2.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


@dataclass(frozen=True)
class Body:
    ground: int
    center: float
    mask: np.ndarray
    content: tuple[int, int, int, int]


def measure(cell: Image.Image) -> Body | None:
    """Find the fighter: the largest connected drawing, ignoring loose effects."""

    alpha = np.asarray(cell.convert("RGBA"))[:, :, 3]
    solid = alpha >= 96
    labels, count = ndimage.label(solid)
    if count == 0:
        return None
    areas = np.bincount(labels.ravel())
    areas[0] = 0
    mask = labels == int(areas.argmax())
    # A sole is several pixels wide; stray single pixels are not the ground.
    rows = np.nonzero(mask.sum(axis=1) >= 3)[0]
    if len(rows) == 0:
        return None
    top, ground = int(rows[0]), int(rows[-1])
    height = ground - top + 1
    torso = mask[top + int(height * 0.15) : top + int(height * 0.78)]
    columns = np.nonzero(torso)[1]
    if len(columns) == 0:
        columns = np.nonzero(mask)[1]
    ys, xs = np.nonzero(alpha > 16)
    return Body(
        ground=ground,
        center=float(np.median(columns)),
        mask=mask,
        content=(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1),
    )


def best_side_shift(moving: Body, reference: np.ndarray) -> int:
    """Horizontal shift that best overlays a grounded silhouette on a reference."""

    dy = GROUND - moving.ground
    aligned = ndimage.shift(moving.mask.astype(np.float32), (dy, 0), order=0)
    span = np.arange(-MAX_ALIGN_SHIFT, MAX_ALIGN_SHIFT + 1)
    size = CELL * 2
    spectrum = np.fft.rfft(reference, size, axis=1) * np.conj(np.fft.rfft(aligned, size, axis=1))
    correlation = np.fft.irfft(spectrum.sum(axis=0), size)
    scores = correlation[span % size]
    best = np.nonzero(scores >= scores.max() - 0.5)[0]
    return int(span[best[np.argmin(np.abs(span[best]))]])


def plan_row(bodies: list[Body | None], policy: str) -> list[tuple[int, int] | None]:
    """Offsets for one clip whose cells are scaled but not yet translated."""

    present = [body for body in bodies if body is not None]
    if not present:
        return [None] * len(bodies)
    lowest = max(body.ground for body in present)
    max_lift = {"stand": 0, "run": RUN_MAX_LIFT, "air": AIR_MAX_LIFT, "action": CELL}[policy]
    vertical = {
        id(body): GROUND - min(max_lift, lowest - body.ground) - body.ground for body in present
    }
    if policy == "action":
        # The first drawing is the near-neutral startup pose.
        shift = round(CENTER - present[0].center)
        horizontal = {id(body): shift for body in present}
    else:
        horizontal = {id(body): round(CENTER - body.center) for body in present}
        if policy != "air":
            for _ in range(3):
                reference = np.mean(
                    [
                        ndimage.shift(
                            body.mask.astype(np.float32),
                            (GROUND - body.ground, horizontal[id(body)]),
                            order=0,
                        )
                        for body in present
                    ],
                    axis=0,
                )
                horizontal = {id(body): best_side_shift(body, reference) for body in present}
            drift = round(
                CENTER - float(np.median([b.center + horizontal[id(b)] for b in present]))
            )
            horizontal = {key: value + drift for key, value in horizontal.items()}

    offsets: list[tuple[int, int] | None] = []
    for body in bodies:
        if body is None:
            offsets.append(None)
            continue
        left, top, right, _ = body.content
        # Never push visible pixels out of the cell to gain registration.
        dx = max(min(0, -left), min(max(0, CELL - right), horizontal[id(body)]))
        dy = max(-top, vertical[id(body)])
        offsets.append((dx, dy))
    if policy == "action":
        # Clamping single frames would bend the authored motion: move as one.
        placed = [offset for offset in offsets if offset is not None]
        dx = min((offset[0] for offset in placed), key=abs)
        dy = max(offset[1] for offset in placed)
        offsets = [None if offset is None else (dx, dy) for offset in offsets]
    return offsets


def clip_rows(clips: dict[str, Any]) -> list[tuple[str, str, list[int]]]:
    """Clip frames, split per sheet row for actions and runs.

    Each row was drawn and sliced together, so its baseline drifts together.
    """

    rows = []
    for name, clip in clips.items():
        policy = policy_for(name)
        if policy is None:
            continue
        frames = [int(frame) % 16 for frame in clip["frames"]]
        if policy == "run":
            rows.extend(
                (name, policy, [f for f in frames if f // 4 == row])
                for row in sorted({f // 4 for f in frames})
            )
        else:
            rows.append((name, policy, frames))
    return rows


def raw_bodies(builder: Any, character: Any, spec: Any) -> list[Body | None]:
    source = Image.open(character.render_dir / spec.source)
    x_edges, y_edges = builder.source_edges(source, spec)
    bodies = []
    for frame, source_frame in enumerate(spec.source_frames):
        cell = builder.prepare_normalized_source_cell(
            source, spec, frame, source_frame, x_edges, y_edges
        )[0]
        bodies.append(measure(builder.scale_cell(cell, spec.frame_scales[frame])))
    return bodies


def plan_sheet(job: tuple[str, int]) -> tuple[str, str, list[list[int]]]:
    character_id, index = job
    builder = load_builder()
    character = builder.CHARACTERS[character_id]
    spec = builder.sheet_specs(character)[index]
    offsets = [list(offset) for offset in spec.frame_offsets]
    rows = clip_rows(spec.clips)
    if rows:
        bodies = raw_bodies(builder, character, spec)
        for _, policy, frames in rows:
            for frame, offset in zip(frames, plan_row([bodies[f] for f in frames], policy)):
                if offset is not None:
                    offsets[frame] = list(offset)
    return character_id, spec.output_suffix, offsets


def inspect_sheet(job: tuple[str, str, dict[str, Any], list[int]]) -> list[dict[str, Any]]:
    """Measure shipped pixels; the gate must not trust the plan."""

    character_id, path, clips, locked = job
    sheet = Image.open(path).convert("RGBA")
    problems: list[dict[str, Any]] = []
    for name, policy, frames in clip_rows(clips):
        bodies = [
            measure(
                sheet.crop(
                    (f % 4 * CELL, f // 4 * CELL, (f % 4 + 1) * CELL, (f // 4 + 1) * CELL)
                )
            )
            for f in frames
        ]
        max_lift = {"stand": 0, "run": RUN_MAX_LIFT, "air": AIR_MAX_LIFT}.get(policy)

        def report(frame: int, kind: str, pixels: float) -> None:
            if frame not in locked:
                problems.append(
                    {
                        "character": character_id,
                        "sheet": Path(path).name,
                        "clip": name,
                        "frame": frame,
                        "kind": kind,
                        "pixels": round(pixels, 1),
                    }
                )

        for frame, body in zip(frames, bodies):
            if body is None:
                report(frame, "blank", 0)
                continue
            if policy in {"stand", "run"}:
                edges = (body.mask[0], body.mask[:, 0], body.mask[:, -1])
                cut = max(int(edge.sum()) for edge in edges)
                if cut > MAX_CUT:
                    report(frame, "cut", cut)
            if max_lift is not None:
                lift = GROUND - body.ground
                if lift > max_lift + GROUND_TOLERANCE or lift < -GROUND_TOLERANCE:
                    report(frame, "ground", lift)
        if name in SMOOTH:
            reference = [body for body in bodies if body is not None]
            for (frame, body), previous in zip(list(zip(frames, bodies))[1:], bodies):
                if body is None or previous is None or len(reference) < 2:
                    continue
                target = ndimage.shift(
                    previous.mask.astype(np.float32), (GROUND - previous.ground, 0), order=0
                )
                slide = best_side_shift(body, target)
                # Strides and stance changes legitimately move the silhouette.
                steady = name in {"idle_v2", "guard_hold_v2"} or name.startswith("walk_")
                if abs(slide) > (SIDE_TOLERANCE if steady else STRIDE_TOLERANCE):
                    report(frame, "sideways", slide)
        if policy == "action" and all(body is not None for body in bodies):
            lowest = max(body.ground for body in bodies if body is not None)
            missing = GROUND - lowest
            headroom = min(body.content[1] for body in bodies if body is not None)
            # A raised flag or staff can fill the cell; then the row cannot rise.
            if missing > GROUND_TOLERANCE or min(-missing, headroom) > GROUND_TOLERANCE:
                report(frames[0], "row-ground", GROUND - lowest)
    return problems


def curation_sheets(character: Any) -> list[tuple[Path, dict[str, Any], dict[str, Any], str]]:
    builder = load_builder()
    found = []
    for relative in (character.curation_file, character.action_curation_file):
        if relative is None:
            continue
        path = ROOT / relative
        document = json.loads(path.read_text(encoding="utf-8"))
        for sheet in document["sheets"]:
            suffix = sheet.get("output_suffix") or builder.ACTION_SHEET_LAYOUTS[sheet["kind"]][0]
            found.append((path, document, sheet, suffix))
    return found


def apply_edit(character: Any, edit: dict[str, Any]) -> None:
    """Store one hand correction from the sprite lab.

    ``nudges`` maps frame -> [dx, dy] and locks those frames; ``unlock`` hands
    frames back to automatic registration; ``scale`` multiplies the whole sheet.
    """

    suffix = edit["sheet"]
    entry = next(
        ((path, doc, sheet) for path, doc, sheet, name in curation_sheets(character) if name == suffix),
        None,
    )
    if entry is None:
        raise SystemExit(f"{character.character} has no curated sheet {suffix}")
    path, document, sheet = entry
    frames = range(16)
    nudges = {int(frame): [int(v) for v in delta] for frame, delta in edit.get("nudges", {}).items()}
    unlock = {int(frame) for frame in edit.get("unlock", [])}
    scale = float(edit.get("scale", 1))
    if not (set(nudges) | unlock) <= set(frames) or any(len(d) != 2 for d in nudges.values()):
        raise SystemExit("Edit names a frame outside 0-15 or a malformed nudge")
    scales = [round(float(v) * scale, 3) for v in sheet.get("frame_scales") or [1.0] * 16]
    if not all(0.5 <= value <= 1.5 for value in scales):
        raise SystemExit("Scale must keep every frame between 0.5 and 1.5")

    locked = (set(sheet.get("registration_locked", [])) - unlock) | set(nudges)
    offsets = [list(v) for v in sheet.get("frame_offsets") or [[0, 0] for _ in frames]]
    if scale != 1 or unlock:
        # A new size moves the feet, so recompute everything not tuned by hand.
        sheet["frame_scales"] = scales
        path.write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", "utf-8")
        builder = load_builder()
        index = next(
            i for i, s in enumerate(builder.sheet_specs(character)) if s.output_suffix == suffix
        )
        planned = plan_sheet((character.character, index))[2]
        offsets = [offsets[f] if f in locked - set(nudges) else planned[f] for f in frames]
        if scale == 1:
            current = sheet.get("frame_offsets") or offsets
            offsets = [planned[f] if f in unlock else list(current[f]) for f in frames]
    for frame, (dx, dy) in nudges.items():
        offsets[frame] = [offsets[frame][0] + dx, offsets[frame][1] + dy]
    sheet["frame_offsets"] = offsets
    sheet.pop("registration_locked", None)
    if locked:
        sheet["registration_locked"] = sorted(locked)
    path.write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", "utf-8")


def workers() -> int:
    return max(1, min(12, (os.cpu_count() or 2) - 2))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--character", default="all")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="store offsets in the curation files")
    mode.add_argument("--check", action="store_true", help="fail when shipped sheets drift")
    mode.add_argument("--apply", type=Path, help="store one sprite-lab edit (JSON file)")
    parser.add_argument("--json", type=Path, help="write the --check findings to this file")
    args = parser.parse_args()

    builder = load_builder()
    characters = builder.selected_characters(args.character)

    if args.apply:
        if len(characters) != 1:
            parser.error("--apply needs exactly one --character")
        apply_edit(characters[0], json.loads(args.apply.read_text("utf-8")))
        return 0

    if args.check:
        jobs = []
        for character in characters:
            locks = {
                suffix: sheet.get("registration_locked", [])
                for _, _, sheet, suffix in curation_sheets(character)
            }
            manifest = json.loads((character.asset_dir / "manifest.json").read_text("utf-8"))
            for sheet in manifest["sheets"]:
                suffix = Path(sheet["output"]).name.removeprefix(f"{character.character}_")
                jobs.append(
                    (
                        character.character,
                        str(ROOT / sheet["output"]),
                        sheet["clips"],
                        locks.get(suffix, []),
                    )
                )
        with Pool(workers()) as pool:
            problems = [p for found in pool.map(inspect_sheet, jobs, chunksize=2) for p in found]
        if args.json:
            args.json.write_text(json.dumps(problems, indent=2) + "\n", encoding="utf-8")
        for p in problems:
            print(
                f"{p['character']} {p['clip']} frame {p['frame']}: {p['kind']} {p['pixels']}px"
            )
        print(f"Sprite registration: {len(problems)} problem(s) in {len(jobs)} sheets.")
        return 1 if problems else 0

    jobs = [
        (character.character, index)
        for character in characters
        for index in range(len(builder.sheet_specs(character)))
    ]
    with Pool(workers()) as pool:
        plans = {(c, suffix): o for c, suffix, o in pool.map(plan_sheet, jobs, chunksize=2)}

    changed = 0
    for character in characters:
        documents: dict[Path, dict[str, Any]] = {}
        covered = set()
        for path, document, sheet, suffix in curation_sheets(character):
            documents[path] = document
            covered.add(suffix)
            locked = set(sheet.get("registration_locked", []))
            current = sheet.get("frame_offsets") or [[0, 0] for _ in range(16)]
            planned = [
                list(current[f]) if f in locked else offset
                for f, offset in enumerate(plans[(character.character, suffix)])
            ]
            moved = sum(a != b for a, b in zip(map(list, current), planned))
            changed += moved
            if moved:
                print(f"{character.character} {suffix}: {moved} frame(s) move")
            sheet["frame_offsets"] = planned
        for suffix in {s for c, s in plans if c == character.character} - covered:
            print(f"{character.character} {suffix}: no curation file; cannot store offsets")
        if args.write:
            for path, document in documents.items():
                path.write_text(
                    json.dumps(document, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
                )
    print(f"{changed} frame(s) {'updated' if args.write else 'would move'}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
