#!/usr/bin/env python3
"""Prepare authored Animation v2 render jobs for runtime use.

The rendering model returned a mixture of 1254px RGB/RGBA sheets with baked
checkerboards and 1024px RGBA sheets. This builder normalizes the configured
characters to exact 1024x1024 RGBA grids without independently re-anchoring
frames, preserving authored root motion while removing edge-connected light
backgrounds. Characters with hand-reviewed curation files can additionally
select or repeat individual source frames, apply explicit root alignment, and
use fitted paper-background subtraction before the runtime atlas is assembled.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from collections import deque
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


ROOT = Path(__file__).resolve().parents[1]
GRID_SIZE = 4
CELL_SIZE = 256
# Opaque pixels an explicit-edge cell may lose per side (smoke/effect fringes)
# before the builder refuses to slice it.
OVERFLOW_TOLERANCE_PX = 4
SHEET_SIZE = GRID_SIZE * CELL_SIZE


@dataclass(frozen=True)
class SheetSpec:
    source: str
    output_suffix: str
    clips: dict[str, dict[str, object]]
    source_columns: int = GRID_SIZE
    source_rows: int = GRID_SIZE
    source_frames: tuple[int, ...] = tuple(range(GRID_SIZE * GRID_SIZE))
    frame_offsets: tuple[tuple[int, int], ...] = tuple(
        (0, 0) for _ in range(GRID_SIZE * GRID_SIZE)
    )
    frame_scales: tuple[float, ...] = tuple(1.0 for _ in range(GRID_SIZE * GRID_SIZE))
    cleanup_transparent_edges: bool = False
    cleanup_detached_edge_frames: tuple[int, ...] = ()
    strip_guide_lines: bool = True
    nominal_source_cell: tuple[int, int] | None = None
    source_layout: str = "grid"
    clear_enclosed_key: bool = False
    keep_key_props: bool = False  # props drawn close to the key colour survive clearing
    clear_background_pockets: bool = True
    source_figure_rows: tuple[int, ...] = ()
    background_mode: str = "light-edge"
    background_threshold: float = 60.0
    background_overrides: tuple[tuple[int, str, float], ...] = ()
    source_column_edges: tuple[int, ...] | None = None
    source_row_edges: tuple[int, ...] | None = None


@dataclass(frozen=True)
class CharacterSpec:
    character: str
    idle_source: str | None = None
    walk_source: str | None = None
    run_source: str | None = None
    jump_source: str | None = None
    crouch_source: str | None = None
    crouch_source_columns: int = GRID_SIZE
    crouch_source_rows: int = GRID_SIZE
    crouch_source_frames: tuple[int, ...] = tuple(range(GRID_SIZE * GRID_SIZE))
    curation_file: str | None = None
    action_curation_file: str | None = None

    @property
    def render_dir(self) -> Path:
        return ROOT / f"docs/prompts/fighter-animation-v2/render-jobs/{self.character}"

    @property
    def asset_dir(self) -> Path:
        return ROOT / f"assets/sprites/roster/{self.character}/source/animation-v2"

    @property
    def public_dir(self) -> Path:
        return (
            ROOT / f"public/assets/sprites/roster/{self.character}/source/animation-v2"
        )


CHARACTERS: dict[str, CharacterSpec] = {
    "bakunin": CharacterSpec(
        character="bakunin",
        curation_file="characters/bakunin/animation-v2.atlas.json",
        action_curation_file="characters/bakunin/animation-v2.actions.json",
    ),
    "hegel": CharacterSpec(
        character="hegel",
        curation_file="characters/hegel/animation-v2.atlas.json",
        action_curation_file="characters/hegel/animation-v2.actions.json",
    ),
    "deleuze_guattari": CharacterSpec(
        character="deleuze_guattari",
        curation_file="characters/deleuze_guattari/animation-v2.atlas.json",
        action_curation_file="characters/deleuze_guattari/animation-v2.actions.json",
    ),
    "kierkegaard": CharacterSpec(
        character="kierkegaard",
        action_curation_file="characters/kierkegaard/animation-v2.actions.json",
        curation_file="characters/kierkegaard/animation-v2.atlas.json",
    ),
    "schmitt": CharacterSpec(
        character="schmitt",
        action_curation_file="characters/schmitt/animation-v2.actions.json",
        curation_file="characters/schmitt/animation-v2.atlas.json",
    ),
    "anselm": CharacterSpec(
        character="anselm",
        curation_file="characters/anselm/animation-v2.atlas.json",
        action_curation_file="characters/anselm/animation-v2.actions.json",
    ),
    "diogenes": CharacterSpec(
        character="diogenes",
        curation_file="characters/diogenes/animation-v2.atlas.json",
        action_curation_file="characters/diogenes/animation-v2.actions.json",
    ),
    "leibniz": CharacterSpec(
        character="leibniz",
        curation_file="characters/leibniz/animation-v2.atlas.json",
        action_curation_file="characters/leibniz/animation-v2.actions.json",
    ),
    "aquinas": CharacterSpec(
        character="aquinas",
        curation_file="characters/aquinas/animation-v2.atlas.json",
        action_curation_file="characters/aquinas/animation-v2.actions.json",
    ),
    "aristotle": CharacterSpec(
        character="aristotle",
        curation_file="characters/aristotle/animation-v2.atlas.json",
        action_curation_file="characters/aristotle/animation-v2.actions.json",
    ),
    "camus": CharacterSpec(
        character="camus",
        curation_file="characters/camus/animation-v2.atlas.json",
        action_curation_file="characters/camus/animation-v2.actions.json",
    ),
    "foucault": CharacterSpec(
        character="foucault",
        action_curation_file="characters/foucault/animation-v2.actions.json",
        curation_file="characters/foucault/animation-v2.atlas.json",
    ),
    "stirner": CharacterSpec(
        character="stirner",
        action_curation_file="characters/stirner/animation-v2.actions.json",
        curation_file="characters/stirner/animation-v2.atlas.json",
    ),
    "kant": CharacterSpec(
        character="kant",
        action_curation_file="characters/kant/animation-v2.actions.json",
        curation_file="characters/kant/animation-v2.atlas.json",
    ),
    "marx": CharacterSpec(
        character="marx",
        action_curation_file="characters/marx/animation-v2.actions.json",
        curation_file="characters/marx/animation-v2.atlas.json",
    ),
    "machiavelli": CharacterSpec(
        character="machiavelli",
        action_curation_file="characters/machiavelli/animation-v2.actions.json",
        curation_file="characters/machiavelli/animation-v2.atlas.json",
    ),
    "socrates": CharacterSpec(
        character="socrates",
        action_curation_file="characters/socrates/animation-v2.actions.json",
        curation_file="characters/socrates/animation-v2.atlas.json",
    ),
    "nietzsche": CharacterSpec(
        character="nietzsche",
        action_curation_file="characters/nietzsche/animation-v2.actions.json",
        curation_file="characters/nietzsche/animation-v2.atlas.json",
    ),
}


def parse_source_edges(
    raw_sheet: dict[str, object], label: str, columns: int, rows: int
) -> tuple[tuple[int, ...] | None, tuple[int, ...] | None]:
    """Parse optional explicit source grid edges.

    Render models frequently drift figures across the nominal uniform grid
    lines. `source_column_edges` / `source_row_edges` let curation pin the exact
    pixel boundaries (``columns + 1`` / ``rows + 1`` ascending integers starting
    at 0 and ending at the image width / height) so straddling figures are
    sliced whole instead of being split across two runtime cells.
    """

    parsed: list[tuple[int, ...] | None] = []
    for key, divisions in (("source_column_edges", columns), ("source_row_edges", rows)):
        raw = raw_sheet.get(key)
        if raw is None:
            parsed.append(None)
            continue
        if not isinstance(raw, list):
            raise RuntimeError(f"{label}: {key} must be a list of integers")
        parsed.append(validate_source_edges(raw, divisions, key, label))
    return parsed[0], parsed[1]


def parse_nominal_source_cell(
    raw_sheet: dict[str, object], label: str
) -> tuple[int, int] | None:
    value = raw_sheet.get("nominal_source_cell")
    if value is None:
        return None
    if (
        not isinstance(value, list)
        or len(value) != 2
        or not all(isinstance(item, int) and item > 0 for item in value)
    ):
        raise RuntimeError(f"{label}: nominal_source_cell must be [width, height] positive ints")
    return (value[0], value[1])


def parse_source_layout(
    raw_sheet: dict[str, object], label: str
) -> tuple[str, tuple[int, ...]]:
    layout = raw_sheet.get("source_layout", "grid")
    if layout not in {"grid", "figures"}:
        raise RuntimeError(f"{label}: source_layout must be 'grid' or 'figures'")
    rows = raw_sheet.get("source_figure_rows", [])
    if layout == "figures":
        if (
            not isinstance(rows, list)
            or not rows
            or not all(isinstance(value, int) and value > 0 for value in rows)
        ):
            raise RuntimeError(f"{label}: figure layout needs source_figure_rows, e.g. [5, 5, 5]")
        if any(key in raw_sheet for key in ("source_column_edges", "source_row_edges")):
            raise RuntimeError(f"{label}: figure layout cannot be combined with source edges")
    return str(layout), tuple(rows) if layout == "figures" else ()


def validate_source_edges(
    raw: object, divisions: int, key: str, label: str
) -> tuple[int, ...]:
    values = list(raw) if isinstance(raw, (list, tuple)) else None
    if (
        values is None
        or len(values) != divisions + 1
        or not all(isinstance(value, int) and not isinstance(value, bool) for value in values)
        or values[0] != 0
        or any(later <= earlier for earlier, later in zip(values, values[1:]))
    ):
        raise RuntimeError(
            f"{label}: {key} must be {divisions + 1} strictly ascending integers starting at 0"
        )
    return tuple(int(value) for value in values)


def load_curation(character: CharacterSpec) -> dict[str, object] | None:
    if character.curation_file is None:
        return None
    curation_path = ROOT / character.curation_file
    if not curation_path.is_file():
        raise FileNotFoundError(
            f"Missing {character.character} Animation v2 curation: {curation_path}"
        )
    curation = json.loads(curation_path.read_text(encoding="utf-8"))
    if curation.get("character") != character.character:
        raise RuntimeError(
            f"{curation_path}: character must be {character.character!r}"
        )
    return curation


def base_sheet_specs(character: CharacterSpec) -> tuple[SheetSpec, ...]:
    curation = load_curation(character)
    if curation is not None:
        raw_sheets = curation.get("sheets")
        if not isinstance(raw_sheets, list) or not raw_sheets:
            raise RuntimeError(
                f"{character.curation_file}: sheets must be a non-empty list"
            )
        curated_specs: list[SheetSpec] = []
        for raw_sheet in raw_sheets:
            if not isinstance(raw_sheet, dict):
                raise RuntimeError(
                    f"{character.curation_file}: every sheet must be an object"
                )
            source_grid = raw_sheet.get("source_grid", [GRID_SIZE, GRID_SIZE])
            source_frames = raw_sheet.get(
                "source_frames", list(range(GRID_SIZE * GRID_SIZE))
            )
            frame_offsets = raw_sheet.get(
                "frame_offsets", [[0, 0] for _ in range(GRID_SIZE * GRID_SIZE)]
            )
            frame_scales = raw_sheet.get(
                "frame_scales", [1.0 for _ in range(GRID_SIZE * GRID_SIZE)]
            )
            cleanup_transparent_edges = raw_sheet.get(
                "cleanup_transparent_edges", False
            )
            cleanup_detached_edge_frames = raw_sheet.get(
                "cleanup_detached_edge_frames", []
            )
            background_mode = raw_sheet.get("background_mode", "light-edge")
            background_threshold = raw_sheet.get("background_threshold", 60.0)
            if (
                not isinstance(source_grid, list)
                or len(source_grid) != 2
                or not all(isinstance(value, int) for value in source_grid)
            ):
                raise RuntimeError(
                    f"{character.curation_file}: source_grid must be [columns, rows]"
                )
            source_column_edges, source_row_edges = parse_source_edges(
                raw_sheet, str(character.curation_file), source_grid[0], source_grid[1]
            )
            if not isinstance(source_frames, list) or not all(
                isinstance(value, int) for value in source_frames
            ):
                raise RuntimeError(
                    f"{character.curation_file}: source_frames must be integer indices"
                )
            if not isinstance(frame_offsets, list) or not all(
                isinstance(value, list)
                and len(value) == 2
                and all(isinstance(component, int) for component in value)
                for value in frame_offsets
            ):
                raise RuntimeError(
                    f"{character.curation_file}: frame_offsets must contain [x, y] pairs"
                )
            if (
                not isinstance(frame_scales, list)
                or not all(isinstance(value, (int, float)) for value in frame_scales)
                or not all(0.5 <= float(value) <= 1.5 for value in frame_scales)
            ):
                raise RuntimeError(
                    f"{character.curation_file}: frame_scales must contain values from 0.5 to 1.5"
                )
            if not isinstance(cleanup_transparent_edges, bool):
                raise RuntimeError(
                    f"{character.curation_file}: cleanup_transparent_edges must be boolean"
                )
            if (
                not isinstance(cleanup_detached_edge_frames, list)
                or not all(
                    isinstance(value, int) and 0 <= value < GRID_SIZE * GRID_SIZE
                    for value in cleanup_detached_edge_frames
                )
                or len(set(cleanup_detached_edge_frames))
                != len(cleanup_detached_edge_frames)
            ):
                raise RuntimeError(
                    f"{character.curation_file}: cleanup_detached_edge_frames must contain unique frame indices from 0 to 15"
                )
            if background_mode not in {
                "light-edge",
                "dark-edge",
                "background-aware",
                "polynomial",
                "alpha",
            }:
                raise RuntimeError(
                    f"{character.curation_file}: background_mode must be light-edge, dark-edge, background-aware, polynomial, or alpha"
                )
            if (
                not isinstance(background_threshold, (int, float))
                or not 10 <= float(background_threshold) <= 180
            ):
                raise RuntimeError(
                    f"{character.curation_file}: background_threshold must be from 10 to 180"
                )
            curated_specs.append(
                SheetSpec(
                    source=str(raw_sheet["source"]),
                    output_suffix=str(raw_sheet["output_suffix"]),
                    clips=dict(raw_sheet["clips"]),
                    source_columns=source_grid[0],
                    source_rows=source_grid[1],
                    source_frames=tuple(source_frames),
                    frame_offsets=tuple(
                        (value[0], value[1]) for value in frame_offsets
                    ),
                    frame_scales=tuple(float(value) for value in frame_scales),
                    cleanup_transparent_edges=cleanup_transparent_edges,
                    cleanup_detached_edge_frames=tuple(
                        sorted(cleanup_detached_edge_frames)
                    ),
                    strip_guide_lines=bool(raw_sheet.get("strip_guide_lines", True)),
                    nominal_source_cell=parse_nominal_source_cell(
                        raw_sheet, str(character.curation_file)
                    ),
                    source_layout=parse_source_layout(raw_sheet, str(character.curation_file))[0],
                    source_figure_rows=parse_source_layout(raw_sheet, str(character.curation_file))[1],
                    clear_enclosed_key=bool(raw_sheet.get("clear_enclosed_key", False)),
                    keep_key_props=bool(raw_sheet.get("keep_key_props", False)),
                    clear_background_pockets=bool(raw_sheet.get("clear_background_pockets", True)),
                    background_mode=str(background_mode),
                    background_threshold=float(background_threshold),
                    source_column_edges=source_column_edges,
                    source_row_edges=source_row_edges,
                )
            )
        return tuple(curated_specs)

    specs: list[SheetSpec] = []
    if character.idle_source:
        specs.append(
            SheetSpec(
                source=character.idle_source,
                output_suffix="idle_turn_4x4.png",
                clips={
                    "idle_v2": {
                        "frames": list(range(0, 8)),
                        "mode": "loop",
                        "duration": 7,
                    },
                    "turn_left_v2": {
                        "frames": list(range(8, 12)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "turn_right_v2": {
                        "frames": list(range(12, 16)),
                        "mode": "once",
                        "duration": 3,
                    },
                },
            )
        )
    if character.walk_source:
        specs.append(
            SheetSpec(
                source=character.walk_source,
                output_suffix="walk_forward_backward_4x4.png",
                clips={
                    "walk_forward_v2": {
                        "frames": list(range(0, 8)),
                        "mode": "loop",
                        "duration": 4,
                    },
                    "walk_backward_v2": {
                        "frames": list(range(8, 16)),
                        "mode": "loop",
                        "duration": 5,
                    },
                },
            )
        )
    if character.run_source:
        specs.append(
            SheetSpec(
                source=character.run_source,
                output_suffix="run_start_loop_stop_4x4.png",
                clips={
                    "run_start_v2": {
                        "frames": list(range(0, 4)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "run_v2": {
                        "frames": list(range(4, 12)),
                        "mode": "loop",
                        "duration": 3,
                    },
                    "run_stop_v2": {
                        "frames": list(range(12, 16)),
                        "mode": "once",
                        "duration": 4,
                    },
                },
            )
        )
    if character.jump_source:
        specs.append(
            SheetSpec(
                source=character.jump_source,
                output_suffix="jump_land_recovery_4x4.png",
                clips={
                    "jump_takeoff_v2": {
                        "frames": list(range(0, 4)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "jump_air_v2": {
                        "frames": list(range(4, 8)),
                        "mode": "once",
                        "duration": 4,
                    },
                    "land_v2": {
                        "frames": list(range(8, 12)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "land_recovery_v2": {
                        "frames": list(range(12, 16)),
                        "mode": "once",
                        "duration": 4,
                    },
                },
            )
        )
    if character.crouch_source:
        specs.append(
            SheetSpec(
                source=character.crouch_source,
                output_suffix="lane_guard_crouch_4x4.png",
                clips={
                    "lane_away_v2": {
                        "frames": list(range(0, 4)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "lane_toward_v2": {
                        "frames": list(range(4, 8)),
                        "mode": "once",
                        "duration": 3,
                    },
                    "crouch_v2": {
                        "frames": list(range(8, 12)),
                        "mode": "once",
                        "duration": 4,
                    },
                    "guard_v2": {
                        "frames": list(range(12, 16)),
                        "mode": "once",
                        "duration": 4,
                    },
                },
                source_columns=character.crouch_source_columns,
                source_rows=character.crouch_source_rows,
                source_frames=character.crouch_source_frames,
            )
        )
    return tuple(specs)


ACTION_SHEET_LAYOUTS: dict[str, tuple[str, dict[str, dict[str, object]]]] = {
    "normal_attacks": (
        "normal_attacks_4x4.png",
        {
            "attack_light_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 3,
            },
            "attack_medium_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 3,
            },
            "attack_heavy_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 4,
            },
            "air_attack_v2": {
                "frames": list(range(12, 16)),
                "mode": "once",
                "duration": 3,
            },
        },
    ),
    "mobility_throw": (
        "mobility_throw_4x4.png",
        {
            "dash_forward_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 2,
            },
            "dash_backward_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 2,
            },
            "evade_v2": {"frames": list(range(8, 12)), "mode": "once", "duration": 3},
            "throw_v2": {"frames": list(range(12, 16)), "mode": "once", "duration": 3},
        },
    ),
    "item_interactions": (
        "item_interactions_4x4.png",
        {
            "item_pickup_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 3,
            },
            "item_throw_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 3,
            },
            "item_use_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 4,
            },
            "item_swing_v2": {
                "frames": list(range(12, 16)),
                "mode": "once",
                "duration": 3,
            },
        },
    ),
    "advanced_guard": (
        "advanced_guard_4x4.png",
        {
            "guard_hold_v2": {
                "frames": list(range(0, 4)),
                "mode": "loop",
                "duration": 5,
            },
            "parry_v2": {"frames": list(range(4, 8)), "mode": "once", "duration": 2},
            "guard_break_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 3,
            },
            "counter_v2": {
                "frames": list(range(12, 16)),
                "mode": "once",
                "duration": 3,
            },
        },
    ),
    "damage_recovery": (
        "damage_recovery_4x4.png",
        {
            "hit_light_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 3,
            },
            "hit_heavy_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 4,
            },
            "knockdown_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 4,
            },
            "get_up_v2": {"frames": list(range(12, 16)), "mode": "once", "duration": 4},
        },
    ),
    "specials": (
        "specials_4x4.png",
        {
            "special_1_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 3,
            },
            "special_2_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 3,
            },
            "special_3_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 3,
            },
            "special_4_v2": {
                "frames": list(range(12, 16)),
                "mode": "once",
                "duration": 3,
            },
        },
    ),
    "special_effects": (
        "special_effects_4x4.png",
        {
            "special_fx_1_v2": {
                "frames": list(range(0, 4)),
                "mode": "once",
                "duration": 3,
            },
            "special_fx_2_v2": {
                "frames": list(range(4, 8)),
                "mode": "once",
                "duration": 3,
            },
            "special_fx_3_v2": {
                "frames": list(range(8, 12)),
                "mode": "once",
                "duration": 3,
            },
            "special_fx_4_v2": {
                "frames": list(range(12, 16)),
                "mode": "once",
                "duration": 3,
            },
        },
    ),
    "intro_taunt_victory_defeat": (
        "intro_taunt_victory_defeat_4x4.png",
        {
            "intro_v2": {"frames": list(range(0, 4)), "mode": "once", "duration": 4},
            "taunt_v2": {"frames": list(range(4, 8)), "mode": "once", "duration": 4},
            "victory_v2": {"frames": list(range(8, 12)), "mode": "once", "duration": 5},
            "defeat_v2": {"frames": list(range(12, 16)), "mode": "once", "duration": 5},
        },
    ),
}


def load_action_curation(character: CharacterSpec) -> dict[str, object] | None:
    if character.action_curation_file is None:
        return None
    path = ROOT / character.action_curation_file
    if not path.is_file():
        raise FileNotFoundError(
            f"Missing {character.character} Animation v2 action curation: {path}"
        )
    curation = json.loads(path.read_text(encoding="utf-8"))
    if curation.get("character") != character.character:
        raise RuntimeError(f"{path}: character must be {character.character!r}")
    sheets = curation.get("sheets")
    if not isinstance(sheets, list) or not sheets:
        raise RuntimeError(f"{path}: sheets must be a non-empty list")
    return curation


def action_sheet_specs(character: CharacterSpec) -> tuple[SheetSpec, ...]:
    curation = load_action_curation(character)
    if curation is None:
        return ()
    specs: list[SheetSpec] = []
    seen_kinds: set[str] = set()
    for raw_sheet in curation["sheets"]:
        if not isinstance(raw_sheet, dict):
            raise RuntimeError(
                f"{character.action_curation_file}: every sheet must be an object"
            )
        kind = raw_sheet.get("kind")
        if not isinstance(kind, str) or kind not in ACTION_SHEET_LAYOUTS:
            raise RuntimeError(
                f"{character.action_curation_file}: unsupported action sheet kind {kind!r}"
            )
        if kind in seen_kinds:
            raise RuntimeError(
                f"{character.action_curation_file}: duplicate action sheet kind {kind!r}"
            )
        seen_kinds.add(kind)
        output_suffix, clips = ACTION_SHEET_LAYOUTS[kind]
        source_grid = raw_sheet.get("source_grid", [GRID_SIZE, GRID_SIZE])
        source_frames = raw_sheet.get(
            "source_frames", list(range(GRID_SIZE * GRID_SIZE))
        )
        frame_offsets = raw_sheet.get(
            "frame_offsets", [[0, 0] for _ in range(GRID_SIZE * GRID_SIZE)]
        )
        frame_scales = raw_sheet.get(
            "frame_scales", [1.0 for _ in range(GRID_SIZE * GRID_SIZE)]
        )
        cleanup_detached_edge_frames = raw_sheet.get(
            "cleanup_detached_edge_frames", []
        )
        if (
            not isinstance(source_grid, list)
            or len(source_grid) != 2
            or not all(isinstance(value, int) and value > 0 for value in source_grid)
        ):
            raise RuntimeError(
                f"{character.action_curation_file}: source_grid must be positive [columns, rows]"
            )
        source_column_edges, source_row_edges = parse_source_edges(
            raw_sheet, str(character.action_curation_file), source_grid[0], source_grid[1]
        )
        if not isinstance(source_frames, list) or not all(
            isinstance(value, int) for value in source_frames
        ):
            raise RuntimeError(
                f"{character.action_curation_file}: source_frames must be integer indices"
            )
        if not isinstance(frame_offsets, list) or not all(
            isinstance(value, list)
            and len(value) == 2
            and all(isinstance(component, int) for component in value)
            for value in frame_offsets
        ):
            raise RuntimeError(
                f"{character.action_curation_file}: frame_offsets must contain [x, y] pairs"
            )
        if not isinstance(frame_scales, list) or not all(
            isinstance(value, (int, float)) and 0.5 <= float(value) <= 1.5
            for value in frame_scales
        ):
            raise RuntimeError(
                f"{character.action_curation_file}: frame_scales must contain values from 0.5 to 1.5"
            )
        if (
            not isinstance(cleanup_detached_edge_frames, list)
            or not all(
                isinstance(value, int) and 0 <= value < GRID_SIZE * GRID_SIZE
                for value in cleanup_detached_edge_frames
            )
            or len(set(cleanup_detached_edge_frames))
            != len(cleanup_detached_edge_frames)
        ):
            raise RuntimeError(
                f"{character.action_curation_file}: cleanup_detached_edge_frames must contain unique frame indices from 0 to 15"
            )
        background_mode = str(raw_sheet.get("background_mode", "light-edge"))
        background_threshold = float(raw_sheet.get("background_threshold", 60.0))
        cleanup_transparent_edges = bool(
            raw_sheet.get("cleanup_transparent_edges", False)
        )
        if background_mode not in {
            "light-edge",
            "dark-edge",
            "background-aware",
            "polynomial",
            "alpha",
        }:
            raise RuntimeError(
                f"{character.action_curation_file}: background_mode must be light-edge, dark-edge, background-aware, polynomial, or alpha"
            )
        if not 10 <= background_threshold <= 180:
            raise RuntimeError(
                f"{character.action_curation_file}: background_threshold must be from 10 to 180"
            )
        raw_background_overrides = raw_sheet.get("background_overrides", {})
        if not isinstance(raw_background_overrides, dict):
            raise RuntimeError(
                f"{character.action_curation_file}: background_overrides must be an object"
            )
        background_overrides: list[tuple[int, str, float]] = []
        for raw_frame, raw_override in raw_background_overrides.items():
            try:
                override_frame = int(raw_frame)
            except (TypeError, ValueError) as error:
                raise RuntimeError(
                    f"{character.action_curation_file}: background override keys must be frame indices"
                ) from error
            if not 0 <= override_frame < GRID_SIZE * GRID_SIZE:
                raise RuntimeError(
                    f"{character.action_curation_file}: background override frame must be from 0 to 15"
                )
            if not isinstance(raw_override, dict):
                raise RuntimeError(
                    f"{character.action_curation_file}: background override {override_frame} must be an object"
                )
            override_mode = str(raw_override.get("mode", background_mode))
            override_threshold = float(
                raw_override.get("threshold", background_threshold)
            )
            if override_mode not in {
                "light-edge",
                "dark-edge",
                "background-aware",
                "polynomial",
            }:
                raise RuntimeError(
                    f"{character.action_curation_file}: unsupported background override mode {override_mode!r}"
                )
            if not 10 <= override_threshold <= 180:
                raise RuntimeError(
                    f"{character.action_curation_file}: background override threshold must be from 10 to 180"
                )
            background_overrides.append(
                (override_frame, override_mode, override_threshold)
            )
        specs.append(
            SheetSpec(
                source=str(raw_sheet["source"]),
                output_suffix=output_suffix,
                clips=clips,
                source_columns=source_grid[0],
                source_rows=source_grid[1],
                source_frames=tuple(source_frames),
                frame_offsets=tuple((value[0], value[1]) for value in frame_offsets),
                frame_scales=tuple(float(value) for value in frame_scales),
                cleanup_transparent_edges=cleanup_transparent_edges,
                cleanup_detached_edge_frames=tuple(sorted(cleanup_detached_edge_frames)),
                strip_guide_lines=bool(raw_sheet.get("strip_guide_lines", True)),
                nominal_source_cell=parse_nominal_source_cell(
                    raw_sheet, str(character.action_curation_file)
                ),
                source_layout=parse_source_layout(raw_sheet, str(character.action_curation_file))[0],
                source_figure_rows=parse_source_layout(
                    raw_sheet, str(character.action_curation_file)
                )[1],
                clear_enclosed_key=bool(raw_sheet.get("clear_enclosed_key", False)),
                keep_key_props=bool(raw_sheet.get("keep_key_props", False)),
                # Isolated effects are drawn with white-hot cores that match
                # the paper colour, so they opt in instead of opting out.
                clear_background_pockets=bool(
                    raw_sheet.get("clear_background_pockets", kind != "special_effects")
                ),
                background_mode=background_mode,
                background_threshold=background_threshold,
                background_overrides=tuple(sorted(background_overrides)),
                source_column_edges=source_column_edges,
                source_row_edges=source_row_edges,
            )
        )
    return tuple(specs)


def sheet_specs(character: CharacterSpec) -> tuple[SheetSpec, ...]:
    """Return locomotion sheets followed by any reviewed optional action sheets."""

    return (*base_sheet_specs(character), *action_sheet_specs(character))


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def grid_edges(length: int, divisions: int) -> list[int]:
    """Return exact proportional edges for grids not evenly divisible."""

    return [(index * length) // divisions for index in range(divisions + 1)]


def source_edges(source: Image.Image, spec: SheetSpec) -> tuple[list[int], list[int]]:
    """Return the x/y slicing edges for one source sheet.

    Explicit curation edges win over the nominal proportional grid; they must
    span the full image so no source pixel silently falls outside every cell.
    """

    x_edges = grid_edges(source.width, spec.source_columns)
    y_edges = grid_edges(source.height, spec.source_rows)
    label = spec.source
    if spec.source_column_edges is not None:
        edges = validate_source_edges(
            spec.source_column_edges, spec.source_columns, "source_column_edges", label
        )
        if edges[-1] != source.width:
            raise RuntimeError(
                f"{label}: source_column_edges must end at the source width {source.width}, got {edges[-1]}"
            )
        x_edges = list(edges)
    if spec.source_row_edges is not None:
        edges = validate_source_edges(
            spec.source_row_edges, spec.source_rows, "source_row_edges", label
        )
        if edges[-1] != source.height:
            raise RuntimeError(
                f"{label}: source_row_edges must end at the source height {source.height}, got {edges[-1]}"
            )
        y_edges = list(edges)
    return x_edges, y_edges


def nominal_cell_size(source: Image.Image, spec: SheetSpec) -> tuple[int, int] | None:
    """Uniform scaling reference when explicit edges make source cells unequal.

    ``nominal_source_cell`` pins the reference explicitly. Use it for sources
    whose grid is not square (for example a 5x3 render): fitting each narrow
    cell would shrink the fighter, while a square reference keeps the same
    source-pixel density as the character's 4x4 sheets.
    """

    if spec.nominal_source_cell is not None:
        return spec.nominal_source_cell
    if spec.source_column_edges is None and spec.source_row_edges is None:
        return None
    return (
        max(1, round(source.width / spec.source_columns)),
        max(1, round(source.height / spec.source_rows)),
    )


SHEET_KEY_UNIFORM_SHARE = 0.9
SHEET_KEY_DISTANCE = 30.0
SHEET_KEY_PALETTE_FACTOR = 1.5
POCKET_KEY_DISTANCE = 22.0
POCKET_MIN_AREA_PX = 60
CUT_OUT_PAPER_KEY = (253.0, 253.0, 253.0)


def flat_sheet_key(source: Image.Image) -> tuple[float, float, float] | None:
    """Return the paper colour of an opaque sheet whose outer border is flat."""

    raster = np.array(source.convert("RGBA"))
    if (raster[:, :, 3] < 250).mean() > 0.05:
        return None
    border = np.concatenate((raster[0], raster[-1], raster[:, 0], raster[:, -1]))[:, :3].astype(
        np.float64
    )
    key = np.median(border, axis=0)
    distance = np.sqrt(((border - key) ** 2).sum(axis=1))
    if (distance <= SHEET_KEY_DISTANCE).mean() < SHEET_KEY_UNIFORM_SHARE:
        return None
    return (float(key[0]), float(key[1]), float(key[2]))


def pocket_key(source: Image.Image) -> tuple[float, float, float] | None:
    """Paper colour to look for inside figures.

    Sheets delivered with transparency lost their paper border, but the white
    paper enclosed by a figure is still there.
    """

    raster = np.asarray(source.convert("RGBA"))
    if (raster[:, :, 3] < 250).mean() > 0.05:
        return CUT_OUT_PAPER_KEY
    return flat_sheet_key(source)


def clear_background_pockets(
    cell: Image.Image, key: tuple[float, float, float]
) -> tuple[Image.Image, int]:
    """Clear flat paper-coloured areas enclosed by a figure.

    The edge flood fill cannot reach paper between legs or behind a cane.
    Shaded cloth, hair and skin never form a flat area this close to the paper
    colour, so size plus a tight colour distance separates the two.
    """

    raster = np.array(cell.convert("RGBA"))
    distance = np.sqrt(((raster[:, :, :3].astype(np.float64) - np.array(key)) ** 2).sum(axis=2))
    labels, count = ndimage.label((raster[:, :, 3] > 16) & (distance <= POCKET_KEY_DISTANCE))
    if count == 0:
        return cell, 0
    areas = np.bincount(labels.ravel())
    areas[0] = 0
    pockets = (areas >= POCKET_MIN_AREA_PX)[labels]
    removed = int(pockets.sum())
    if removed == 0:
        return cell, 0
    raster[pockets, 3] = 0
    return Image.fromarray(raster, "RGBA"), removed


def _border_connected(candidate: "np.ndarray") -> "np.ndarray":
    """Return the 4-connected parts of ``candidate`` that reach the cell border."""

    labels, count = ndimage.label(candidate)
    if count == 0:
        return np.zeros_like(candidate, dtype=bool)
    reached = np.zeros(count + 1, dtype=bool)
    for edge in (labels[0], labels[-1], labels[:, 0], labels[:, -1]):
        reached[edge] = True
    reached[0] = False
    return reached[labels]


def remove_edge_connected_light_background(
    cell: Image.Image, cleanup_transparent_edges: bool = False
) -> Image.Image:
    """Remove baked checkerboards and optional translucent cell-edge residue."""

    rgba = cell.convert("RGBA")
    pixels = np.array(rgba)
    alpha = pixels[:, :, 3]
    has_existing_transparency = bool((alpha < 250).any())
    if has_existing_transparency and not cleanup_transparent_edges:
        return rgba

    rgb = pixels[:, :, :3].astype(np.int32)
    channel_spread = rgb.max(axis=2) - rgb.min(axis=2)
    if has_existing_transparency:
        candidate = (alpha > 0) & (alpha <= 180) & (channel_spread <= 28)
    else:
        candidate = (rgb.sum(axis=2) >= 205 * 3) & (channel_spread <= 24)
    pixels[_border_connected(candidate), 3] = 0
    return Image.fromarray(pixels, "RGBA")


def remove_edge_connected_sampled_background(
    cell: Image.Image,
    threshold: float,
    cleanup_transparent_edges: bool = False,
    sheet_key: tuple[float, float, float] | None = None,
) -> Image.Image:
    """Remove an edge-connected background sampled from the cell border.

    Generated sheets are not consistent about their export background: some
    use white or checkerboard paper, some use opaque black, and some retain
    dark RGB values underneath transparent pixels. A fixed luminance key
    cannot handle all three without damaging Nietzsche's black outlines.

    This mode builds a small palette from dominant border colors, then clears
    only similar pixels that are connected to the cell boundary. Disconnected
    line art remains intact even when it shares the background color.

    ``sheet_key`` is the paper colour of a sheet with one flat background. A
    coat or cape that touches the cell border would otherwise be sampled as
    background itself and erase the fighter from the inside out.
    """

    rgba = cell.convert("RGBA")
    width, height = rgba.size
    pixels = bytearray(rgba.tobytes())
    transparent_pixels = sum(alpha <= 16 for alpha in pixels[3::4])
    if (
        transparent_pixels >= max(1, round(width * height * 0.01))
        and not cleanup_transparent_edges
    ):
        return rgba
    border_width = max(2, min(6, min(width, height) // 64))

    buckets: dict[tuple[int, int, int], list[int]] = {}
    border_samples = 0
    for y in range(height):
        for x in range(width):
            if not (
                x < border_width
                or x >= width - border_width
                or y < border_width
                or y >= height - border_width
            ):
                continue
            offset = (y * width + x) * 4
            red, green, blue = pixels[offset : offset + 3]
            key = (red // 16, green // 16, blue // 16)
            aggregate = buckets.setdefault(key, [0, 0, 0, 0])
            aggregate[0] += red
            aggregate[1] += green
            aggregate[2] += blue
            aggregate[3] += 1
            border_samples += 1

    minimum_cluster = max(4, round(border_samples * 0.015))
    dominant = sorted(buckets.values(), key=lambda value: value[3], reverse=True)
    selected = [value for value in dominant if value[3] >= minimum_cluster][:8]
    if not selected and dominant:
        selected = dominant[:1]
    palette = [
        (
            value[0] / value[3],
            value[1] / value[3],
            value[2] / value[3],
        )
        for value in selected
    ]
    if sheet_key is not None:
        limit_squared = (threshold * SHEET_KEY_PALETTE_FACTOR) ** 2
        palette = [
            sample
            for sample in palette
            if sum((a - b) ** 2 for a, b in zip(sample, sheet_key)) <= limit_squared
        ]
    if not palette:
        return rgba

    raster = np.array(rgba)
    alpha = raster[:, :, 3]
    rgb = raster[:, :, :3].astype(np.float64)
    distance_squared = np.min(
        [((rgb - np.array(sample)) ** 2).sum(axis=2) for sample in palette], axis=0
    )
    limit = np.full(alpha.shape, threshold * threshold)
    if cleanup_transparent_edges:
        limit[alpha < 250] = (threshold * 1.35) ** 2
    candidate = (alpha <= 8) | (distance_squared <= limit)
    raster[_border_connected(candidate), 3] = 0
    return Image.fromarray(raster, "RGBA")


def _largest_filled_component(mask: Image.Image) -> Image.Image:
    """Keep the main silhouette and fill holes left by background fitting."""

    width, height = mask.size
    source = bytearray(mask.convert("L").tobytes())
    visited = bytearray(width * height)
    largest: list[int] = []

    for start in range(width * height):
        if source[start] == 0 or visited[start]:
            continue
        component: list[int] = []
        queue: deque[int] = deque([start])
        visited[start] = 1
        while queue:
            pixel_index = queue.popleft()
            component.append(pixel_index)
            y, x = divmod(pixel_index, width)
            for neighbor_y, neighbor_x in (
                (y - 1, x),
                (y + 1, x),
                (y, x - 1),
                (y, x + 1),
            ):
                if not (0 <= neighbor_y < height and 0 <= neighbor_x < width):
                    continue
                neighbor = neighbor_y * width + neighbor_x
                if source[neighbor] and not visited[neighbor]:
                    visited[neighbor] = 1
                    queue.append(neighbor)
        if len(component) > len(largest):
            largest = component

    retained = bytearray(width * height)
    for pixel_index in largest:
        retained[pixel_index] = 255

    # Flood the inverse mask from the border; unvisited inverse pixels are
    # enclosed holes and belong to the retained fighter silhouette.
    exterior = bytearray(width * height)
    queue = deque()

    def enqueue_exterior(y: int, x: int) -> None:
        if not (0 <= y < height and 0 <= x < width):
            return
        pixel_index = y * width + x
        if retained[pixel_index] == 0 and not exterior[pixel_index]:
            exterior[pixel_index] = 1
            queue.append(pixel_index)

    for x in range(width):
        enqueue_exterior(0, x)
        enqueue_exterior(height - 1, x)
    for y in range(height):
        enqueue_exterior(y, 0)
        enqueue_exterior(y, width - 1)

    while queue:
        pixel_index = queue.popleft()
        y, x = divmod(pixel_index, width)
        enqueue_exterior(y - 1, x)
        enqueue_exterior(y + 1, x)
        enqueue_exterior(y, x - 1)
        enqueue_exterior(y, x + 1)

    for pixel_index in range(width * height):
        if not exterior[pixel_index]:
            retained[pixel_index] = 255
    return Image.frombytes("L", (width, height), bytes(retained))


def remove_polynomial_background(cell: Image.Image, threshold: float) -> Image.Image:
    """Subtract a smooth photographed-paper background from one source cell.

    Some Aristotle renders were exported against a warm, uneven paper field.
    A single color key damages his robe and staff, so fit a quadratic RGB
    surface from the cell border, threshold color residuals, and retain the
    principal connected fighter silhouette. The operation is deterministic
    and keeps the manually curated atlas reproducible from the render jobs.
    """

    try:
        import numpy as np
    except ImportError as error:  # pragma: no cover - actionable build failure
        raise RuntimeError(
            "Polynomial background removal requires the Python numpy package"
        ) from error

    rgba = cell.convert("RGBA")
    rgb = np.asarray(rgba, dtype=np.float64)[..., :3]
    height, width, _ = rgb.shape
    x_axis = np.linspace(-1.0, 1.0, width)
    y_axis = np.linspace(-1.0, 1.0, height)
    x_grid, y_grid = np.meshgrid(x_axis, y_axis)
    features = np.stack(
        (
            np.ones_like(x_grid),
            x_grid,
            y_grid,
            x_grid * y_grid,
            x_grid * x_grid,
            y_grid * y_grid,
        ),
        axis=-1,
    )

    border_width = max(8, min(24, width // 6, height // 6))
    border = np.zeros((height, width), dtype=bool)
    border[:border_width, :] = True
    border[-border_width:, :] = True
    border[:, :border_width] = True
    border[:, -border_width:] = True
    design = features[border]
    samples = rgb[border]
    coefficients, *_ = np.linalg.lstsq(design, samples, rcond=None)
    predicted = features @ coefficients
    residual = np.linalg.norm(rgb - predicted, axis=2)
    initial_mask = Image.fromarray(
        np.where(residual >= threshold, 255, 0).astype(np.uint8)
    )

    # Close narrow breaks, discard isolated paper texture, and then fill any
    # robe/interior holes before applying the alpha channel.
    cleaned = initial_mask.filter(ImageFilter.MaxFilter(5)).filter(
        ImageFilter.MinFilter(5)
    )
    cleaned = cleaned.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    silhouette = _largest_filled_component(cleaned).filter(ImageFilter.MaxFilter(3))
    output = rgba.copy()
    output.putalpha(silhouette)
    return output


def normalize_cell(
    cell: Image.Image,
    nominal_size: tuple[int, int] | None = None,
    report: dict[str, object] | None = None,
) -> Image.Image:
    """Fit one source cell into the runtime cell without changing its aspect ratio.

    Most render jobs are square 4x4 sheets, but Stirner's accepted defense
    source is a 5x4 sheet. Stretching those narrow cells to 256x256 noticeably
    widens the character, so non-square cells are uniformly fitted, centered
    horizontally, and ground-aligned instead.

    When explicit source edges produce unequal cells, ``nominal_size`` keeps one
    uniform scale for the whole sheet so figure size stays consistent between
    frames. A cell larger than the runtime cell is bottom-centre anchored like
    every other cell; if that would push opaque pixels outside the runtime cell
    the content is shifted by the minimal amount that fits into transparent
    slack on the opposite side (recorded as ``overflow_shift`` in ``report``).
    Opaque overflow that cannot be absorbed fails closed so curation edges get
    corrected rather than silently cropping a figure.
    """

    rgba = cell.convert("RGBA")
    width, height = rgba.size
    reference_width, reference_height = nominal_size or (width, height)
    scale = min(CELL_SIZE / max(1, reference_width), CELL_SIZE / max(1, reference_height))
    target_width = max(1, round(width * scale))
    target_height = max(1, round(height * scale))
    resized = rgba.resize((target_width, target_height), Image.Resampling.NEAREST)
    normalized = Image.new("RGBA", (CELL_SIZE, CELL_SIZE), (0, 0, 0, 0))
    offset_x = (CELL_SIZE - target_width) // 2
    offset_y = CELL_SIZE - target_height
    if target_width > CELL_SIZE or target_height > CELL_SIZE:
        visible = resized.getchannel("A").point(lambda value: 255 if value > 16 else 0)
        bounds = visible.getbbox()
        if bounds is not None:
            left, top, right, bottom = bounds
            shift_x = max(0, -(left + offset_x)) - max(0, right + offset_x - CELL_SIZE)
            shift_y = max(0, -(top + offset_y)) - max(0, bottom + offset_y - CELL_SIZE)
            offset_x += shift_x
            offset_y += shift_y
            clipped = [
                max(0, -(left + offset_x)),
                max(0, -(top + offset_y)),
                max(0, right + offset_x - CELL_SIZE),
                max(0, bottom + offset_y - CELL_SIZE),
            ]
            if max(clipped) > OVERFLOW_TOLERANCE_PX:
                raise RuntimeError(
                    "source cell overflows the runtime cell with opaque pixels at nominal scale "
                    f"(clipped left/top/right/bottom {clipped}px); adjust source_row_edges / source_column_edges"
                )
            if report is not None and (shift_x or shift_y):
                report["overflow_shift"] = [shift_x, shift_y]
            if report is not None and any(clipped):
                report["overflow_clipped"] = clipped
    normalized.alpha_composite(resized, (offset_x, offset_y))
    return normalized


GUIDE_LINE_MARGIN_PX = 8
GUIDE_LINE_MIN_COVERAGE = 0.45
GUIDE_LINE_INWARD_STEP_PX = 4


def remove_border_guide_lines(
    cell: Image.Image, *, alpha_threshold: int = 16
) -> tuple[Image.Image, list[dict[str, object]]]:
    """Clear baked grid/guide lines that hug a source cell border.

    Several renders drew thin cell-separator lines although the prompts forbid
    them. After slicing they sit within a few pixels of the cell border and
    show up in game as a 1px frame around the fighter. A line is a single
    row/column near the border whose opaque coverage spans most of the cell
    while the row/column a few pixels further inward is at most half as
    covered; thick content (beams, smoke banks, bodies) fails that thinness
    test and is kept.
    """

    rgba = cell.convert("RGBA")
    width, height = rgba.size
    if width <= 2 * GUIDE_LINE_MARGIN_PX + GUIDE_LINE_INWARD_STEP_PX or height <= (
        2 * GUIDE_LINE_MARGIN_PX + GUIDE_LINE_INWARD_STEP_PX
    ):
        return rgba, []
    alpha = rgba.getchannel("A").tobytes()

    def column_coverage(x: int) -> float:
        return sum(1 for y in range(height) if alpha[y * width + x] > alpha_threshold) / height

    def row_coverage(y: int) -> float:
        row = alpha[y * width : (y + 1) * width]
        return sum(1 for value in row if value > alpha_threshold) / width

    removed: list[dict[str, object]] = []
    clear_columns: list[int] = []
    clear_rows: list[int] = []
    for x in [*range(GUIDE_LINE_MARGIN_PX), *range(width - GUIDE_LINE_MARGIN_PX, width)]:
        coverage = column_coverage(x)
        if coverage < GUIDE_LINE_MIN_COVERAGE:
            continue
        inward = x + GUIDE_LINE_INWARD_STEP_PX if x < width // 2 else x - GUIDE_LINE_INWARD_STEP_PX
        if column_coverage(inward) <= coverage * 0.5:
            clear_columns.append(x)
            removed.append({"axis": "column", "index": x, "coverage": round(coverage, 3)})
    for y in [*range(GUIDE_LINE_MARGIN_PX), *range(height - GUIDE_LINE_MARGIN_PX, height)]:
        coverage = row_coverage(y)
        if coverage < GUIDE_LINE_MIN_COVERAGE:
            continue
        inward = y + GUIDE_LINE_INWARD_STEP_PX if y < height // 2 else y - GUIDE_LINE_INWARD_STEP_PX
        if row_coverage(inward) <= coverage * 0.5:
            clear_rows.append(y)
            removed.append({"axis": "row", "index": y, "coverage": round(coverage, 3)})
    if not removed:
        return rgba, []

    pixels = bytearray(rgba.tobytes())
    for x in clear_columns:
        for y in range(height):
            pixels[(y * width + x) * 4 + 3] = 0
    for y in clear_rows:
        for x in range(width):
            pixels[(y * width + x) * 4 + 3] = 0
    return Image.frombytes("RGBA", rgba.size, bytes(pixels)), removed


def remove_detached_edge_components(
    cell: Image.Image,
    *,
    alpha_threshold: int = 16,
    max_area: int = 128,
    minimum_gap: int = 8,
) -> tuple[Image.Image, list[dict[str, object]]]:
    """Remove explicitly opted-in detached residue touching a normalized cell edge.

    This is intentionally narrower than background removal. It only removes
    small 4-connected alpha components that touch the normalized 256px cell
    boundary and are spatially separated from the largest foreground body.
    Callers must opt in by frame through curation metadata, so detached VFX or
    props in attack/special frames are never removed implicitly.
    """

    rgba = cell.convert("RGBA")
    width, height = rgba.size
    alpha_values = rgba.getchannel("A").tobytes()
    labels, _ = ndimage.label(np.array(rgba)[:, :, 3] > alpha_threshold)
    components: list[dict[str, object]] = []
    for label, bounds in enumerate(ndimage.find_objects(labels), start=1):
        rows, columns = bounds
        ys, xs = np.nonzero(labels[bounds] == label)
        touches = [
            name
            for name, touching in (
                ("bottom", rows.stop == height),
                ("left", columns.start == 0),
                ("right", columns.stop == width),
                ("top", rows.start == 0),
            )
            if touching
        ]
        components.append(
            {
                "pixels": ((ys + rows.start) * width + xs + columns.start).tolist(),
                "area": len(ys),
                "bbox": [
                    columns.start,
                    rows.start,
                    columns.stop - columns.start,
                    rows.stop - rows.start,
                ],
                "touches": touches,
            }
        )

    if len(components) <= 1:
        return rgba, []
    main = max(components, key=lambda component: int(component["area"]))
    main_left, main_top, main_width, main_height = main["bbox"]  # type: ignore[misc]
    main_right = main_left + main_width
    main_bottom = main_top + main_height
    removable: list[dict[str, object]] = []
    for component in components:
        if component is main or not component["touches"]:
            continue
        if int(component["area"]) > max_area:
            continue
        left, top, component_width, component_height = component["bbox"]  # type: ignore[misc]
        right = left + component_width
        bottom = top + component_height
        gap_x = max(main_left - right, left - main_right, 0)
        gap_y = max(main_top - bottom, top - main_bottom, 0)
        if max(gap_x, gap_y) < minimum_gap:
            continue
        removable.append(component)

    if not removable:
        return rgba, []
    output = rgba.copy()
    output_alpha = bytearray(alpha_values)
    evidence: list[dict[str, object]] = []
    for component in removable:
        for pixel_index in component["pixels"]:  # type: ignore[union-attr]
            output_alpha[int(pixel_index)] = 0
        evidence.append(
            {
                "area": component["area"],
                "bbox": component["bbox"],
                "touches": component["touches"],
            }
        )
    output.putalpha(Image.frombytes("L", (width, height), bytes(output_alpha)))
    evidence.sort(key=lambda item: (item["bbox"][1], item["bbox"][0]))  # type: ignore[index]
    return output, evidence


EDGE_SLIVER_DEPTH_PX = 14
EDGE_SLIVER_GAP_PX = 4


def remove_edge_slivers(cell: Image.Image) -> tuple[Image.Image, int]:
    """Drop thin loose strips at the cell border: a neighbour's sole or hem.

    Only shallow pieces that do not touch the fighter qualify, so a large
    effect that merely reaches the border is kept.
    """

    raster = np.array(cell.convert("RGBA"))
    height, width = raster.shape[:2]
    labels, count = ndimage.label(raster[:, :, 3] > 16)
    if count <= 1:
        return cell, 0
    areas = np.bincount(labels.ravel())
    areas[0] = 0
    body_label = int(areas.argmax())
    near_body = ndimage.binary_dilation(labels == body_label, iterations=EDGE_SLIVER_GAP_PX)
    drop = np.zeros(count + 1, dtype=bool)
    for label, (rows, columns) in enumerate(ndimage.find_objects(labels), start=1):
        if label == body_label:
            continue
        shallow = (
            rows.stop <= EDGE_SLIVER_DEPTH_PX and rows.start == 0
            or rows.stop == height and rows.start >= height - EDGE_SLIVER_DEPTH_PX
            or columns.stop <= EDGE_SLIVER_DEPTH_PX and columns.start == 0
            or columns.stop == width and columns.start >= width - EDGE_SLIVER_DEPTH_PX
        )
        if shallow and not (near_body[rows, columns] & (labels[rows, columns] == label)).any():
            drop[label] = True
    slivers = drop[labels]
    removed = int(slivers.sum())
    if removed == 0:
        return cell, 0
    raster[slivers, 3] = 0
    return Image.fromarray(raster, "RGBA"), removed


def scale_cell(cell: Image.Image, scale: float) -> Image.Image:
    """Scale a normalized sprite around the cell's bottom-center root."""

    if scale == 1.0:
        return cell
    target_size = max(1, round(CELL_SIZE * scale))
    resized = cell.resize((target_size, target_size), Image.Resampling.NEAREST)
    scaled = Image.new("RGBA", (CELL_SIZE, CELL_SIZE), (0, 0, 0, 0))
    offset_x = (CELL_SIZE - target_size) // 2
    offset_y = CELL_SIZE - target_size
    scaled.alpha_composite(resized, (offset_x, offset_y))
    return scaled


FIGURE_GROUP_RADIUS_PX = 3
FIGURE_ATTACH_DISTANCE_PX = 48
FIGURE_GROUND_FRACTION = 247 / 256


ENCLOSED_KEY_DISTANCE = 72.0
ENCLOSED_KEY_CORE = 12  # flat key colour, allowing for compression noise
ENCLOSED_KEY_MIN_PROP = 60  # smaller groups are fringe pixels, not props


def clear_enclosed_key_colour(
    original: Image.Image, cleared: Image.Image, keep_props: bool = False
) -> Image.Image:
    """Clear key-coloured pockets the edge flood fill cannot reach.

    Flat chroma renders leave the key colour enclosed between legs, inside
    cages or under arms. The key is the median colour of the pixels the edge
    fill already removed; every remaining pixel close to it becomes
    transparent. Only enable this for flat-key sources whose palette avoids
    the key (v3 prompts choose the key per fighter for exactly that reason).
    """

    import numpy as np
    from scipy import ndimage

    rgb = np.asarray(original.convert("RGB"), dtype=np.int16)
    out = np.array(cleared.convert("RGBA"))
    removed = out[:, :, 3] == 0
    if removed.sum() < 64:
        return cleared
    key = np.median(rgb[removed], axis=0)
    distance = np.sqrt(((rgb - key) ** 2).sum(axis=2))
    near_key = (distance <= ENCLOSED_KEY_DISTANCE) & ~removed
    if not keep_props:
        out[near_key, 3] = 0
        return Image.fromarray(out, "RGBA")
    # A real pocket contains flat key colour; a similarly coloured prop (an
    # orange cog on an orange key) only comes close to it.
    pockets, count = ndimage.label(near_key, structure=np.ones((3, 3)))
    flat = np.bincount(pockets[distance <= ENCLOSED_KEY_CORE], minlength=count + 1)
    size = np.bincount(pockets.ravel(), minlength=count + 1)
    keep = (size >= ENCLOSED_KEY_MIN_PROP) & (flat < size * 0.1)
    out[near_key & ~keep[pockets], 3] = 0
    return Image.fromarray(out, "RGBA")


# Renders with real transparency still carry a faint haze around each drawing
# and stop just short of full opacity inside it. Snap both ends, keep the edge.
ALPHA_HAZE_MAX = 40
ALPHA_SOLID_MIN = 224


def clean_native_alpha(source: Image.Image) -> Image.Image:
    """Use the render's own alpha channel; fail closed when it has none."""

    alpha = source.getchannel("A") if source.mode == "RGBA" else None
    if alpha is None or sum(alpha.histogram()[:ALPHA_HAZE_MAX]) < 0.2 * source.width * source.height:
        raise RuntimeError("background_mode alpha needs a render with a transparent background")
    snapped = alpha.point(
        lambda value: 0 if value < ALPHA_HAZE_MAX else 255 if value >= ALPHA_SOLID_MIN else value
    )
    cleaned = Image.new("RGBA", source.size, (0, 0, 0, 0))
    cleaned.paste(source, (0, 0), snapped.point(lambda value: 255 if value else 0))
    cleaned.putalpha(snapped)
    return cleaned


def remove_sheet_background(source: Image.Image, spec: SheetSpec) -> Image.Image:
    """Whole-sheet background removal used by figure-layout slicing."""

    if spec.background_mode == "alpha":
        return clean_native_alpha(source)
    if spec.background_mode == "polynomial":
        cleared = remove_polynomial_background(source, spec.background_threshold)
    elif spec.background_mode in {"dark-edge", "background-aware"}:
        cleared = remove_edge_connected_sampled_background(
            source,
            spec.background_threshold,
            cleanup_transparent_edges=spec.cleanup_transparent_edges,
        )
    else:
        cleared = remove_edge_connected_light_background(
            source, cleanup_transparent_edges=spec.cleanup_transparent_edges
        )
    if spec.clear_enclosed_key:
        cleared = clear_enclosed_key_colour(source, cleared, spec.keep_key_props)
    return cleared


def extract_source_figures(
    source: Image.Image, spec: SheetSpec
) -> list[dict[str, object]]:
    """Locate every fighter drawing in a source sheet, in reading order.

    Renders frequently ignore the requested grid (5x3 instead of 4x4, ragged
    rows, figures drifting across nominal cell lines). Fixed slicing then cuts
    bodies and leaks neighbours into a cell. Figure layout instead groups the
    opaque pixels into drawings, sorts them into rows by their feet, and lets
    ``source_frames`` index those drawings. ``source_figure_rows`` (figures per
    row) is required and the build fails closed when the sheet disagrees.
    """

    try:
        import numpy as np
        from scipy import ndimage
    except ImportError as error:  # pragma: no cover - environment guard
        raise RuntimeError("figure source layout requires numpy and scipy") from error

    if not spec.source_figure_rows:
        raise RuntimeError(f"{spec.source}: figure layout requires source_figure_rows")
    cleared = remove_sheet_background(
        source if spec.background_mode == "alpha" else source.convert("RGBA"), spec
    )
    if spec.strip_guide_lines:
        cleared, _ = remove_border_guide_lines(cleared)
    rgba = np.array(cleared)
    alpha = rgba[:, :, 3] > 16
    # Long thin guide lines would bridge every drawing; drop line-like runs.
    opened = ndimage.binary_opening(alpha, structure=np.ones((3, 3), dtype=bool))
    grouped = ndimage.binary_dilation(opened, iterations=FIGURE_GROUP_RADIUS_PX)
    labels, count = ndimage.label(grouped)
    if count == 0:
        raise RuntimeError(f"{spec.source}: no figures found")
    expected = sum(spec.source_figure_rows)

    def measure() -> list[dict[str, object]]:
        index = list(range(1, int(labels.max()) + 1))
        areas = ndimage.sum(opened, labels, index)
        slices = ndimage.find_objects(labels)
        found = []
        for label, area, bounds in zip(index, areas, slices):
            if bounds is None or area <= 0:
                continue
            ys, xs = np.nonzero((labels[bounds] == label) & opened[bounds])
            found.append(
                {
                    "label": label,
                    "area": float(area),
                    "box": (bounds[1].start, bounds[0].start, bounds[1].stop, bounds[0].stop),
                    "centroid": (
                        float(xs.mean()) + bounds[1].start,
                        float(ys.mean()) + bounds[0].start,
                    ),
                }
            )
        found.sort(key=lambda item: -item["area"])
        return found

    def figure_sized(found: list[dict[str, object]]) -> list[dict[str, object]]:
        reference = sorted(item["area"] for item in found[:expected])[len(found[:expected]) // 2]
        return [item for item in found if item["area"] >= 0.3 * reference]

    components = measure()
    # Neighbouring drawings that touch merge into one component. Split the
    # widest over-sized component at its thinnest column until counts agree.
    for _ in range(expected):
        sized = figure_sized(components)
        if len(sized) >= expected:
            break
        widths = sorted(item["box"][2] - item["box"][0] for item in sized)
        median_width = widths[len(widths) // 2]
        widest = max(sized, key=lambda item: item["box"][2] - item["box"][0])
        left, top, right, bottom = widest["box"]
        if right - left < 1.4 * median_width:
            break
        member = labels[top:bottom, left:right] == widest["label"]
        coverage = (member & opened[top:bottom, left:right]).sum(axis=0)
        lo, hi = int((right - left) * 0.25), int((right - left) * 0.75)
        split = lo + int(np.argmin(coverage[lo:hi]))
        region = labels[top:bottom, left + split : right]
        region[member[:, split:]] = labels.max() + 1
        components = measure()
    figures = figure_sized(components)[:expected]
    if len(figures) < expected:
        raise RuntimeError(
            f"{spec.source}: found {len(figures)} figure-sized drawings, expected {expected}"
        )
    figure_labels = {figure["label"] for figure in figures}
    for figure in figures:
        figure["labels"] = [figure["label"]]
    components = figures + [item for item in components if item["label"] not in figure_labels]

    def gap(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
        dx = max(0, max(a[0], b[0]) - min(a[2], b[2]))
        dy = max(0, max(a[1], b[1]) - min(a[3], b[3]))
        return (dx * dx + dy * dy) ** 0.5

    # Detached effects/props join the nearest drawing; far debris is dropped.
    for component in components[expected:]:
        cx, cy = component["centroid"]
        nearest = min(
            figures,
            key=lambda figure: (
                gap(figure["box"], component["box"]),
                (figure["centroid"][0] - cx) ** 2 + (figure["centroid"][1] - cy) ** 2,
            ),
        )
        if gap(nearest["box"], component["box"]) <= FIGURE_ATTACH_DISTANCE_PX:
            nearest["labels"].append(component["label"])
            left, top, right, bottom = nearest["box"]
            c_left, c_top, c_right, c_bottom = component["box"]
            nearest["box"] = (
                min(left, c_left),
                min(top, c_top),
                max(right, c_right),
                max(bottom, c_bottom),
            )

    # Rows: cluster by feet (bottom edge) in reading order.
    figures.sort(key=lambda figure: figure["box"][3])
    row_counts = list(spec.source_figure_rows)
    rows: list[list[dict[str, object]]] = []
    cursor = 0
    for row_count in row_counts:
        rows.append(sorted(figures[cursor : cursor + row_count], key=lambda f: f["box"][0]))
        cursor += row_count
    heights = sorted(figure["box"][3] - figure["box"][1] for figure in figures)
    median_height = heights[len(heights) // 2]
    for upper, lower in zip(rows, rows[1:]):
        if min(f["box"][3] for f in lower) - max(f["box"][3] for f in upper) < 0.35 * median_height:
            raise RuntimeError(
                f"{spec.source}: figure rows {row_counts} do not match the drawing layout"
            )

    ordered: list[dict[str, object]] = []
    for row_index, row in enumerate(rows):
        measured = []
        for figure in row:
            member = np.isin(labels, figure["labels"]) & alpha
            ys, xs = np.nonzero(member)
            top, bottom = int(ys.min()), int(ys.max()) + 1
            lower = ys >= top + (bottom - top) * 0.6
            figure_rgba = rgba.copy()
            figure_rgba[~member] = 0
            measured.append(
                {
                    "row": row_index,
                    "image": Image.fromarray(figure_rgba, "RGBA"),
                    "box": [int(xs.min()), top, int(xs.max()) + 1, bottom],
                    "anchor_x": float(xs[lower].mean()),
                }
            )
        # Real pixel feet, not the dilated grouping box, define the row ground.
        baseline = max(item["box"][3] for item in measured)
        for item in measured:
            item["baseline"] = baseline
        ordered.extend(measured)
    return ordered


def figure_cell(
    figure: dict[str, object], reference: tuple[int, int], label: str
) -> Image.Image:
    """Place one isolated drawing into a reference-sized source cell.

    The drawing's root (lower-body centre) lands on the cell's horizontal
    centre and its row baseline on the shared ground line, so in-row motion
    such as a jump arc survives while neighbouring drawings never leak in.
    """

    width, height = reference
    image = figure["image"]
    left, top, right, bottom = figure["box"]
    ground = round(height * FIGURE_GROUND_FRACTION)
    origin_x = round(width / 2 - float(figure["anchor_x"]))
    origin_y = ground - int(figure["baseline"])
    shift_x = max(0, -(left + origin_x)) - max(0, right + origin_x - width)
    shift_y = max(0, -(top + origin_y)) - max(0, bottom + origin_y - height)
    origin_x += shift_x
    origin_y += shift_y
    if left + origin_x < -OVERFLOW_TOLERANCE_PX or right + origin_x > width + OVERFLOW_TOLERANCE_PX:
        raise RuntimeError(f"{label}: drawing is wider than the reference cell {reference}")
    if top + origin_y < -OVERFLOW_TOLERANCE_PX or bottom + origin_y > height + OVERFLOW_TOLERANCE_PX:
        raise RuntimeError(f"{label}: drawing is taller than the reference cell {reference}")
    cell = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    cell.alpha_composite(
        image.crop((left, top, right, bottom)), (left + origin_x, top + origin_y)
    )
    return cell


_FIGURE_CACHE: dict[tuple[int, str], list[dict[str, object]]] = {}


def source_figures(source: Image.Image, spec: SheetSpec) -> list[dict[str, object]]:
    key = (id(source), spec.source)
    cached = _FIGURE_CACHE.get(key)
    if cached is None or cached and cached[0].get("_source") is not source:
        cached = extract_source_figures(source, spec)
        for figure in cached:
            figure["_source"] = source
        _FIGURE_CACHE.clear()
        _FIGURE_CACHE[key] = cached
    return cached


_SHEET_KEY_CACHE: list[tuple[Image.Image, object, object]] = []


def cached_sheet_keys(source: Image.Image) -> tuple[object, object]:
    """Return ``(flat_sheet_key, pocket_key)`` for the sheet being sliced."""

    if not _SHEET_KEY_CACHE or _SHEET_KEY_CACHE[0][0] is not source:
        _SHEET_KEY_CACHE[:] = [(source, flat_sheet_key(source), pocket_key(source))]
    return _SHEET_KEY_CACHE[0][1:]


def finish_background(
    cell: Image.Image,
    source: Image.Image,
    spec: SheetSpec,
    report: dict[str, object] | None,
) -> Image.Image:
    if not spec.clear_background_pockets:
        return cell
    if spec.source_layout == "grid":
        cell, slivers = remove_edge_slivers(cell)
        if slivers and report is not None:
            report["edge_sliver_pixels"] = slivers
    key = cached_sheet_keys(source)[1]
    if key is None:
        return cell
    cell, removed = clear_background_pockets(cell, key)
    if removed and report is not None:
        report["background_pocket_pixels"] = removed
    return cell


def figure_reference_cell(source: Image.Image, spec: SheetSpec) -> tuple[int, int]:
    if spec.nominal_source_cell is not None:
        return spec.nominal_source_cell
    side = round(max(source.width, source.height) / GRID_SIZE)
    return (side, side)


def prepare_normalized_source_cell(
    source: Image.Image,
    spec: SheetSpec,
    frame_index: int,
    source_frame_index: int,
    x_edges: list[int],
    y_edges: list[int],
    report: dict[str, object] | None = None,
) -> tuple[Image.Image, str, float, list[dict[str, object]]]:
    """Prepare one source cell through the shared pre-transform raster pipeline.

    Review/calibration consumers need the exact same background removal,
    normalization, and explicitly opted-in detached-edge cleanup as the runtime
    builder, but *before* curation scale/translation. Keeping that stage here
    prevents review tools from reimplementing or drifting from builder raster
    semantics.
    """

    if spec.source_layout == "figures":
        figures = source_figures(source, spec)
        reference = figure_reference_cell(source, spec)
        figure = figures[source_frame_index]
        cell = figure_cell(figure, reference, f"{spec.source} figure {source_frame_index}")
        if report is not None:
            report["source_figure_box"] = figure["box"]
        cell = normalize_cell(cell, reference, report)
        cell = finish_background(cell, source, spec, report)
        detached_edge_cleanup: list[dict[str, object]] = []
        if frame_index in spec.cleanup_detached_edge_frames:
            cell, detached_edge_cleanup = remove_detached_edge_components(cell)
        return cell, spec.background_mode, spec.background_threshold, detached_edge_cleanup

    if spec.background_mode == "alpha":
        raise RuntimeError("background_mode alpha requires source_layout figures")
    source_row, source_column = divmod(source_frame_index, spec.source_columns)
    cell = source.crop(
        (
            x_edges[source_column],
            y_edges[source_row],
            x_edges[source_column + 1],
            y_edges[source_row + 1],
        )
    )
    background_overrides = {
        configured_frame: (mode, threshold)
        for configured_frame, mode, threshold in spec.background_overrides
    }
    background_mode, background_threshold = background_overrides.get(
        frame_index, (spec.background_mode, spec.background_threshold)
    )
    if background_mode == "polynomial":
        cell = remove_polynomial_background(cell, background_threshold)
    elif background_mode in {"dark-edge", "background-aware"}:
        cell = remove_edge_connected_sampled_background(
            cell,
            background_threshold,
            cleanup_transparent_edges=spec.cleanup_transparent_edges,
            sheet_key=cached_sheet_keys(source)[0] if spec.clear_background_pockets else None,
        )
    else:
        cell = remove_edge_connected_light_background(
            cell, cleanup_transparent_edges=spec.cleanup_transparent_edges
        )
    if spec.strip_guide_lines:
        cell, guide_lines = remove_border_guide_lines(cell)
        if guide_lines and report is not None:
            report["guide_lines_removed"] = len(guide_lines)
    cell = normalize_cell(cell, nominal_cell_size(source, spec), report)
    cell = finish_background(cell, source, spec, report)
    detached_edge_cleanup: list[dict[str, object]] = []
    if frame_index in spec.cleanup_detached_edge_frames:
        cell, detached_edge_cleanup = remove_detached_edge_components(cell)
    return cell, background_mode, background_threshold, detached_edge_cleanup


def prepare_review_source_sheet(source_path: Path, spec: SheetSpec) -> Image.Image:
    """Build a 4x4 pre-transform review sheet from runtime-authoritative inputs."""

    source = Image.open(source_path)
    x_edges, y_edges = source_edges(source, spec)
    output = Image.new("RGBA", (SHEET_SIZE, SHEET_SIZE), (0, 0, 0, 0))
    for frame_index, source_frame_index in enumerate(spec.source_frames):
        cell, _, _, _ = prepare_normalized_source_cell(
            source,
            spec,
            frame_index,
            source_frame_index,
            x_edges,
            y_edges,
        )
        output_row, output_column = divmod(frame_index, GRID_SIZE)
        output.alpha_composite(
            cell, (output_column * CELL_SIZE, output_row * CELL_SIZE)
        )
    return output


def prepare_sheet(
    source_path: Path, spec: SheetSpec
) -> tuple[Image.Image, list[dict[str, object]]]:
    source = Image.open(source_path)
    if len(spec.source_frames) != GRID_SIZE * GRID_SIZE:
        raise RuntimeError(
            f"{source_path.name}: expected 16 selected frames, got {len(spec.source_frames)}"
        )
    if len(spec.frame_offsets) != GRID_SIZE * GRID_SIZE:
        raise RuntimeError(
            f"{source_path.name}: expected 16 frame offsets, got {len(spec.frame_offsets)}"
        )
    if len(spec.frame_scales) != GRID_SIZE * GRID_SIZE:
        raise RuntimeError(
            f"{source_path.name}: expected 16 frame scales, got {len(spec.frame_scales)}"
        )
    source_frame_count = (
        sum(spec.source_figure_rows)
        if spec.source_layout == "figures"
        else spec.source_columns * spec.source_rows
    )
    if any(index < 0 or index >= source_frame_count for index in spec.source_frames):
        raise RuntimeError(
            f"{source_path.name}: selected frame outside {spec.source_columns}x{spec.source_rows} grid"
        )

    x_edges, y_edges = source_edges(source, spec)
    output = Image.new("RGBA", (SHEET_SIZE, SHEET_SIZE), (0, 0, 0, 0))
    frame_report: list[dict[str, object]] = []
    for frame_index, source_frame_index in enumerate(spec.source_frames):
        output_row, output_column = divmod(frame_index, GRID_SIZE)
        raster_report: dict[str, object] = {}
        try:
            cell, background_mode, background_threshold, detached_edge_cleanup = (
                prepare_normalized_source_cell(
                    source,
                    spec,
                    frame_index,
                    source_frame_index,
                    x_edges,
                    y_edges,
                    raster_report,
                )
            )
        except RuntimeError as error:
            raise RuntimeError(
                f"{spec.source}: frame {frame_index} (source cell {source_frame_index}): {error}"
            ) from error
        scale = spec.frame_scales[frame_index]
        cell = scale_cell(cell, scale)
        offset_x, offset_y = spec.frame_offsets[frame_index]
        if offset_x != 0 or offset_y != 0:
            translated = Image.new("RGBA", (CELL_SIZE, CELL_SIZE), (0, 0, 0, 0))
            translated.alpha_composite(cell, (offset_x, offset_y))
            cell = translated
        output.alpha_composite(
            cell, (output_column * CELL_SIZE, output_row * CELL_SIZE)
        )

        alpha = cell.getchannel("A")
        visible_mask = alpha.point(lambda value: 255 if value > 16 else 0)
        bounds = visible_mask.getbbox()
        if bounds is None:
            raise RuntimeError(
                f"{source_path.name}: frame {source_frame_index} is blank"
            )
        left, top, right, bottom = bounds
        visible_pixels = sum(visible_mask.histogram()[1:])
        if spec.source_layout == "figures":
            box = raster_report.pop("source_figure_box")
            source_cell = [box[0], box[1], box[2] - box[0], box[3] - box[1]]
        else:
            source_row, source_column = divmod(source_frame_index, spec.source_columns)
            source_cell = [
                x_edges[source_column],
                y_edges[source_row],
                x_edges[source_column + 1] - x_edges[source_column],
                y_edges[source_row + 1] - y_edges[source_row],
            ]
        frame_record: dict[str, object] = {
            "frame": frame_index,
            "source_frame": source_frame_index,
            "source_cell": source_cell,
            "background_mode": background_mode,
            "background_threshold": background_threshold,
            "offset": [offset_x, offset_y],
            "scale": scale,
            "opaque_bounds": [left, top, right - left, bottom - top],
            "visible_coverage": round(visible_pixels / (CELL_SIZE * CELL_SIZE), 4),
        }
        if frame_index in spec.cleanup_detached_edge_frames:
            frame_record["detached_edge_cleanup"] = detached_edge_cleanup
        frame_record.update(raster_report)
        frame_report.append(frame_record)

    return output, frame_report


def write_png(image: Image.Image, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, format="PNG", optimize=True, compress_level=9)


def output_name(character: str, suffix: str) -> str:
    return f"{character}_{suffix}"


def render_sheet(job: tuple[str, int]) -> list[dict[str, object]]:
    """Slice and write one sheet; safe to run in a worker process."""

    character_id, sheet_index = job
    character = CHARACTERS[character_id]
    spec = sheet_specs(character)[sheet_index]
    source_path = character.render_dir / spec.source
    if not source_path.is_file():
        raise FileNotFoundError(f"Missing {character_id} render source: {source_path}")
    image, frame_report = prepare_sheet(source_path, spec)
    filename = output_name(character_id, spec.output_suffix)
    write_png(image, character.asset_dir / filename)
    write_png(image, character.public_dir / filename)
    return frame_report


def build_character(
    character: CharacterSpec,
    frame_reports: list[list[dict[str, object]]] | None = None,
) -> dict[str, object]:
    specs = sheet_specs(character)
    curation = load_curation(character)
    manifest_sheets: list[dict[str, object]] = []
    for sheet_index, spec in enumerate(specs):
        source_path = character.render_dir / spec.source
        frame_report = (
            render_sheet((character.character, sheet_index))
            if frame_reports is None
            else frame_reports[sheet_index]
        )
        filename = output_name(character.character, spec.output_suffix)
        asset_path = character.asset_dir / filename

        sheet_manifest: dict[str, object] = {
            "sheet_index": sheet_index,
            "frame_offset": sheet_index * 16,
            "source": str(source_path.relative_to(ROOT)),
            "source_sha256": sha256(source_path),
            "background_mode": spec.background_mode,
            "background_threshold": spec.background_threshold,
            "background_overrides": [
                {
                    "frame": frame_index,
                    "mode": mode,
                    "threshold": threshold,
                }
                for frame_index, mode, threshold in spec.background_overrides
            ],
            "source_grid": [spec.source_columns, spec.source_rows],
            "source_frames": list(spec.source_frames),
            "frame_offsets": [list(offset) for offset in spec.frame_offsets],
            "output": str(asset_path.relative_to(ROOT)),
            "output_sha256": sha256(asset_path),
            "clips": spec.clips,
            "frames": frame_report,
        }
        if any(scale != 1.0 for scale in spec.frame_scales):
            sheet_manifest["frame_scales"] = list(spec.frame_scales)
        if spec.cleanup_transparent_edges:
            sheet_manifest["cleanup_transparent_edges"] = True
        if spec.cleanup_detached_edge_frames:
            sheet_manifest["cleanup_detached_edge_frames"] = list(
                spec.cleanup_detached_edge_frames
            )
        if not spec.strip_guide_lines:
            sheet_manifest["strip_guide_lines"] = False
        if spec.nominal_source_cell is not None:
            sheet_manifest["nominal_source_cell"] = list(spec.nominal_source_cell)
        if not spec.clear_background_pockets:
            sheet_manifest["clear_background_pockets"] = False
        if spec.clear_enclosed_key:
            sheet_manifest["clear_enclosed_key"] = True
        if spec.source_layout == "figures":
            sheet_manifest["source_layout"] = "figures"
            sheet_manifest["source_figure_rows"] = list(spec.source_figure_rows)
        if spec.source_column_edges is not None:
            sheet_manifest["source_column_edges"] = list(spec.source_column_edges)
        if spec.source_row_edges is not None:
            sheet_manifest["source_row_edges"] = list(spec.source_row_edges)
        manifest_sheets.append(sheet_manifest)

    manifest: dict[str, object] = {
        "character": character.character,
        "version": 1,
        "layout": f"{len(specs)} normalized 4x4 RGBA sheets, row-major",
        "cell_size": [CELL_SIZE, CELL_SIZE],
        "authored_frame_count": len(specs) * 16,
        "runtime_note": "The legacy core sheet and optional extended sheet are appended by the runtime for missing authored states and combat fallback frames.",
        "sheets": manifest_sheets,
    }
    if character.curation_file is not None:
        curation_path = ROOT / character.curation_file
        manifest["curation"] = {
            "path": character.curation_file,
            "sha256": sha256(curation_path),
            "review": curation.get("review", {}) if curation is not None else {},
        }
    action_curation = load_action_curation(character)
    if character.action_curation_file is not None:
        action_curation_path = ROOT / character.action_curation_file
        manifest["action_curation"] = {
            "path": character.action_curation_file,
            "sha256": sha256(action_curation_path),
            "review": (
                action_curation.get("review", {}) if action_curation is not None else {}
            ),
        }
    manifest_text = json.dumps(manifest, indent=2, sort_keys=True) + "\n"
    for directory in (character.asset_dir, character.public_dir):
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "manifest.json").write_text(manifest_text, encoding="utf-8")
    return manifest


def check_character(character: CharacterSpec) -> None:
    specs = sheet_specs(character)
    expected = {
        output_name(character.character, spec.output_suffix) for spec in specs
    } | {"manifest.json"}
    asset_manifest_path = character.asset_dir / "manifest.json"
    public_manifest_path = character.public_dir / "manifest.json"
    if not asset_manifest_path.is_file() or not public_manifest_path.is_file():
        raise RuntimeError(f"Missing generated manifest for {character.character}")
    if sha256(asset_manifest_path) != sha256(public_manifest_path):
        raise RuntimeError(f"Asset/public manifest mismatch for {character.character}")

    manifest = json.loads(asset_manifest_path.read_text(encoding="utf-8"))
    manifest_sheets = manifest.get("sheets")
    if manifest.get("character") != character.character or not isinstance(
        manifest_sheets, list
    ):
        raise RuntimeError(f"Invalid generated manifest for {character.character}")
    if manifest.get("authored_frame_count") != len(specs) * GRID_SIZE * GRID_SIZE:
        raise RuntimeError(f"Invalid authored frame count for {character.character}")
    if len(manifest_sheets) != len(specs):
        raise RuntimeError(f"Invalid sheet count for {character.character}")
    if character.curation_file is not None:
        curation_path = ROOT / character.curation_file
        manifest_curation = manifest.get("curation")
        if not isinstance(manifest_curation, dict):
            raise RuntimeError(
                f"Missing curation receipt for {character.character}; rebuild Animation v2 assets"
            )
        if manifest_curation.get("path") != character.curation_file:
            raise RuntimeError(
                f"Incorrect curation path for {character.character}; rebuild Animation v2 assets"
            )
        if manifest_curation.get("sha256") != sha256(curation_path):
            raise RuntimeError(
                f"Stale curation hash for {character.character}; rebuild Animation v2 assets"
            )
    if character.action_curation_file is not None:
        action_curation_path = ROOT / character.action_curation_file
        manifest_action_curation = manifest.get("action_curation")
        if not isinstance(manifest_action_curation, dict):
            raise RuntimeError(
                f"Missing action curation receipt for {character.character}; rebuild Animation v2 assets"
            )
        if manifest_action_curation.get("path") != character.action_curation_file:
            raise RuntimeError(
                f"Incorrect action curation path for {character.character}; rebuild Animation v2 assets"
            )
        if manifest_action_curation.get("sha256") != sha256(action_curation_path):
            raise RuntimeError(
                f"Stale action curation hash for {character.character}; rebuild Animation v2 assets"
            )

    for directory in (character.asset_dir, character.public_dir):
        missing = sorted(name for name in expected if not (directory / name).is_file())
        if missing:
            raise RuntimeError(
                f"Missing generated files in {directory}: {', '.join(missing)}"
            )

    for spec, sheet_record in zip(specs, manifest_sheets, strict=True):
        filename = output_name(character.character, spec.output_suffix)
        asset_path = character.asset_dir / filename
        public_path = character.public_dir / filename
        source_path = character.render_dir / spec.source
        image = Image.open(asset_path)
        if image.size != (SHEET_SIZE, SHEET_SIZE) or image.mode != "RGBA":
            raise RuntimeError(
                f"Invalid generated sheet {asset_path}: {image.mode} {image.size}"
            )
        if sha256(asset_path) != sha256(public_path):
            raise RuntimeError(f"Asset/public sheet mismatch for {filename}")
        expected_source = str(source_path.relative_to(ROOT))
        expected_output = str(asset_path.relative_to(ROOT))
        if sheet_record.get("source") != expected_source:
            raise RuntimeError(
                f"Incorrect source mapping for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("output") != expected_output:
            raise RuntimeError(
                f"Incorrect output mapping for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("background_mode") != spec.background_mode:
            raise RuntimeError(
                f"Stale background mode for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("background_threshold") != spec.background_threshold:
            raise RuntimeError(
                f"Stale background threshold for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("source_grid") != [spec.source_columns, spec.source_rows]:
            raise RuntimeError(
                f"Stale source grid for {filename}; rebuild Animation v2 assets"
            )
        for edge_key, expected_edges in (
            ("source_column_edges", spec.source_column_edges),
            ("source_row_edges", spec.source_row_edges),
        ):
            recorded_edges = sheet_record.get(edge_key)
            if (None if expected_edges is None else list(expected_edges)) != recorded_edges:
                raise RuntimeError(
                    f"Stale {edge_key} for {filename}; rebuild Animation v2 assets"
                )
        if sheet_record.get("source_frames") != list(spec.source_frames):
            raise RuntimeError(
                f"Stale frame selection for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("frame_offsets") != [
            list(offset) for offset in spec.frame_offsets
        ]:
            raise RuntimeError(
                f"Stale frame offsets for {filename}; rebuild Animation v2 assets"
            )
        if any(scale != 1.0 for scale in spec.frame_scales):
            if sheet_record.get("frame_scales") != list(spec.frame_scales):
                raise RuntimeError(
                    f"Stale frame scales for {filename}; rebuild Animation v2 assets"
                )
        if spec.cleanup_transparent_edges:
            if sheet_record.get("cleanup_transparent_edges") is not True:
                raise RuntimeError(
                    f"Stale transparent-edge cleanup metadata for {filename}; rebuild Animation v2 assets"
                )
        if spec.cleanup_detached_edge_frames:
            if sheet_record.get("cleanup_detached_edge_frames") != list(
                spec.cleanup_detached_edge_frames
            ):
                raise RuntimeError(
                    f"Stale detached-edge cleanup metadata for {filename}; rebuild Animation v2 assets"
                )
        elif sheet_record.get("cleanup_detached_edge_frames"):
            raise RuntimeError(
                f"Unexpected detached-edge cleanup metadata for {filename}; rebuild Animation v2 assets"
            )
        expected_nominal = (
            list(spec.nominal_source_cell) if spec.nominal_source_cell is not None else None
        )
        if bool(sheet_record.get("clear_enclosed_key", False)) != spec.clear_enclosed_key:
            raise RuntimeError(
                f"Stale enclosed-key metadata for {filename}; rebuild Animation v2 assets"
            )
        if (
            bool(sheet_record.get("clear_background_pockets", True))
            != spec.clear_background_pockets
        ):
            raise RuntimeError(
                f"Stale background-pocket metadata for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("source_layout", "grid") != spec.source_layout or (
            sheet_record.get("source_figure_rows") or []
        ) != list(spec.source_figure_rows):
            raise RuntimeError(
                f"Stale source layout metadata for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("nominal_source_cell") != expected_nominal:
            raise RuntimeError(
                f"Stale nominal source cell metadata for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("strip_guide_lines", True) != spec.strip_guide_lines:
            raise RuntimeError(
                f"Stale guide-line stripping metadata for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("clips") != spec.clips:
            raise RuntimeError(
                f"Stale clip metadata for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("source_sha256") != sha256(source_path):
            raise RuntimeError(
                f"Stale source hash for {filename}; rebuild Animation v2 assets"
            )
        if sheet_record.get("output_sha256") != sha256(asset_path):
            raise RuntimeError(
                f"Stale output hash for {filename}; rebuild Animation v2 assets"
            )

        alpha = image.getchannel("A")
        if alpha.getextrema() == (255, 255):
            raise RuntimeError(
                f"Generated sheet has no transparent background: {filename}"
            )
        for frame_index in range(GRID_SIZE * GRID_SIZE):
            row, column = divmod(frame_index, GRID_SIZE)
            frame_alpha = alpha.crop(
                (
                    column * CELL_SIZE,
                    row * CELL_SIZE,
                    (column + 1) * CELL_SIZE,
                    (row + 1) * CELL_SIZE,
                )
            )
            if frame_alpha.getbbox() is None:
                raise RuntimeError(
                    f"Generated sheet has blank frame {frame_index}: {filename}"
                )


def selected_characters(selection: str) -> list[CharacterSpec]:
    if selection == "all":
        return list(CHARACTERS.values())
    return [CHARACTERS[selection]]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--character",
        choices=[*CHARACTERS, "all"],
        default="all",
        help="character asset set to build (default: all)",
    )
    parser.add_argument(
        "--check", action="store_true", help="validate existing generated outputs"
    )
    args = parser.parse_args()

    characters = selected_characters(args.character)
    if args.check:
        for character in characters:
            check_character(character)
        print(
            "Animation v2 assets are present and structurally valid for "
            + ", ".join(character.character for character in characters)
            + "."
        )
        return

    jobs = [
        (character.character, index)
        for character in characters
        for index in range(len(sheet_specs(character)))
    ]
    with ProcessPoolExecutor(max_workers=max(1, min(12, (os.cpu_count() or 2) - 2))) as pool:
        reports = dict(zip(jobs, pool.map(render_sheet, jobs)))

    frame_count = 0
    for character in characters:
        manifest = build_character(
            character,
            [report for (owner, _), report in reports.items() if owner == character.character],
        )
        check_character(character)
        frame_count += int(manifest["authored_frame_count"])
    print(
        f"Built {frame_count} authored frames for "
        + ", ".join(character.character for character in characters)
        + "."
    )


if __name__ == "__main__":
    main()
