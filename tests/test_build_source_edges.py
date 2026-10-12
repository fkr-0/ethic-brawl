#!/usr/bin/env python3
"""Explicit source grid edges keep straddling figures whole during slicing."""

from __future__ import annotations

import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
BUILDER_SCRIPT = ROOT / "scripts" / "build-character-animation-v2.py"
BUILDER_SPEC = importlib.util.spec_from_file_location("sprite_animation_v2_builder_edges", BUILDER_SCRIPT)
if BUILDER_SPEC is None or BUILDER_SPEC.loader is None:
    raise RuntimeError(f"Cannot import {BUILDER_SCRIPT}")
builder = importlib.util.module_from_spec(BUILDER_SPEC)
sys.modules[BUILDER_SPEC.name] = builder
BUILDER_SPEC.loader.exec_module(builder)

SOURCE_SIZE = 512
NOMINAL_CELL = SOURCE_SIZE // 4
ROW_DRIFT = 24  # every figure row sits 24px lower than the nominal 4x4 grid


def straddling_source() -> Image.Image:
    """Opaque 90x100 figures whose rows cross the nominal grid lines (last row clamped)."""

    image = Image.new("RGBA", (SOURCE_SIZE, SOURCE_SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    for row in range(4):
        for column in range(4):
            left = column * NOMINAL_CELL + 19
            top = min(row * NOMINAL_CELL + ROW_DRIFT + 10, SOURCE_SIZE - 110)
            draw.rectangle((left, top, left + 89, top + 99), fill=(40, 40, 40, 255))
    return image


def spec_with(**overrides: object) -> object:
    return builder.SheetSpec(
        source="synthetic.png",
        output_suffix="synthetic_4x4.png",
        clips={"clip": {"frames": list(range(16)), "mode": "loop", "duration": 2}},
        **overrides,
    )


class ExplicitSourceEdgeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.source_path = Path(self.temporary.name) / "synthetic.png"
        straddling_source().save(self.source_path)

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def frame_bounds(self, sheet: Image.Image) -> list[tuple[int, int, int, int]]:
        bounds = []
        for frame in range(16):
            row, column = divmod(frame, 4)
            cell = sheet.crop((column * 256, row * 256, column * 256 + 256, row * 256 + 256))
            bounds.append(cell.getchannel("A").point(lambda value: 255 if value > 16 else 0).getbbox())
        return bounds

    def test_nominal_grid_cuts_straddling_rows(self) -> None:
        sheet, _ = builder.prepare_sheet(self.source_path, spec_with())
        heights = {bottom - top for _, top, _, bottom in self.frame_bounds(sheet)}
        self.assertGreater(len(heights), 1, "nominal slicing should split drifted figures")

    def test_explicit_row_edges_keep_every_figure_whole(self) -> None:
        edges = [0, NOMINAL_CELL + ROW_DRIFT, 2 * NOMINAL_CELL + ROW_DRIFT, 400, SOURCE_SIZE]
        spec = spec_with(source_row_edges=tuple(edges))
        sheet, report = builder.prepare_sheet(self.source_path, spec)
        bounds = self.frame_bounds(sheet)
        heights = {bottom - top for _, top, _, bottom in bounds}
        widths = {right - left for left, _, right, _ in bounds}
        self.assertEqual(heights, {200}, "uniform nominal scale must keep figure height constant")
        self.assertEqual(widths, {180})
        self.assertTrue(all(bottom < 256 for _, _, _, bottom in bounds), "no frame may touch the cell bottom")
        self.assertEqual(report[0]["source_cell"], [0, 0, NOMINAL_CELL, NOMINAL_CELL + ROW_DRIFT])
        self.assertEqual(report[5]["source_cell"], [NOMINAL_CELL, NOMINAL_CELL + ROW_DRIFT, NOMINAL_CELL, NOMINAL_CELL])

    def test_edges_are_validated(self) -> None:
        with self.assertRaisesRegex(RuntimeError, "source_row_edges"):
            builder.prepare_sheet(self.source_path, spec_with(source_row_edges=(0, 100, 50, 300, SOURCE_SIZE)))
        with self.assertRaisesRegex(RuntimeError, "source_row_edges"):
            builder.prepare_sheet(self.source_path, spec_with(source_row_edges=(0, 128, 256, 384)))
        with self.assertRaisesRegex(RuntimeError, "source_column_edges"):
            builder.prepare_sheet(self.source_path, spec_with(source_column_edges=(0, 128, 256, 384, 999)))

    def test_opaque_overflow_shifts_into_transparent_slack(self) -> None:
        # Row 0 is 160px tall at nominal 128 (scale 2): the 320px scaled cell is
        # bottom-anchored at -64, so a figure at crop rows 5..100 would start at
        # -54. Bottom slack is plenty, so the builder shifts it down by 54 instead
        # of cutting the head off, and reports that shift.
        image = Image.new("RGBA", (SOURCE_SIZE, SOURCE_SIZE), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        for column in range(4):
            draw.rectangle((column * NOMINAL_CELL + 20, 5, column * NOMINAL_CELL + 60, 100), fill=(40, 40, 40, 255))
            for row in range(1, 4):
                draw.rectangle(
                    (column * NOMINAL_CELL + 20, 160 + (row - 1) * 117 + 10, column * NOMINAL_CELL + 60, 160 + (row - 1) * 117 + 80),
                    fill=(40, 40, 40, 255),
                )
        image.save(self.source_path)
        spec = spec_with(source_row_edges=(0, 160, 277, 394, SOURCE_SIZE))
        sheet, report = builder.prepare_sheet(self.source_path, spec)
        self.assertEqual(report[0]["overflow_shift"], [0, 54])
        self.assertNotIn("overflow_shift", report[5])
        _, top, _, bottom = self.frame_bounds(sheet)[0]
        self.assertEqual((top, bottom), (0, 192))

    def test_opaque_overflow_without_slack_fails_closed(self) -> None:
        tall = Image.new("RGBA", (SOURCE_SIZE, SOURCE_SIZE), (0, 0, 0, 0))
        draw = ImageDraw.Draw(tall)
        for column in range(4):
            draw.rectangle((column * NOMINAL_CELL + 10, 10, column * NOMINAL_CELL + 100, 299), fill=(40, 40, 40, 255))
            for row in range(1, 4):
                draw.rectangle(
                    (column * NOMINAL_CELL + 10, 300 + (row - 1) * 70 + 5, column * NOMINAL_CELL + 60, 300 + (row - 1) * 70 + 60),
                    fill=(40, 40, 40, 255),
                )
        tall.save(self.source_path)
        spec = spec_with(source_row_edges=(0, 300, 370, 440, SOURCE_SIZE))
        with self.assertRaisesRegex(RuntimeError, "opaque"):
            builder.prepare_sheet(self.source_path, spec)

if __name__ == "__main__":
    unittest.main()


PROPOSE_SCRIPT = ROOT / "scripts" / "propose-source-grid.py"
PROPOSE_SPEC = importlib.util.spec_from_file_location("propose_source_grid_edges", PROPOSE_SCRIPT)
if PROPOSE_SPEC is None or PROPOSE_SPEC.loader is None:
    raise RuntimeError(f"Cannot import {PROPOSE_SCRIPT}")
propose = importlib.util.module_from_spec(PROPOSE_SPEC)
sys.modules[PROPOSE_SPEC.name] = propose
PROPOSE_SPEC.loader.exec_module(propose)


class CompensatedOffsetTests(unittest.TestCase):
    """Moving slicing edges must not move an already hand-tuned runtime frame."""

    def test_compensated_offsets_preserve_runtime_registration(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            source_path = Path(directory) / "tuned.png"
            image = Image.new("RGBA", (SOURCE_SIZE, SOURCE_SIZE), (0, 0, 0, 0))
            draw = ImageDraw.Draw(image)
            # Small figures well inside every cell so both slicings contain them whole.
            for row in range(4):
                for column in range(4):
                    left = column * NOMINAL_CELL + 40
                    top = row * NOMINAL_CELL + 30
                    draw.rectangle((left, top, left + 39, top + 59), fill=(40, 40, 40, 255))
            image.save(source_path)
            tuned_offsets = [[(index % 5) - 2, (index % 3) - 1] for index in range(16)]
            raw_sheet = {
                "source_grid": [4, 4],
                "source_frames": list(range(16)),
                "frame_offsets": [list(offset) for offset in tuned_offsets],
            }
            row_edges = [0, 140, 270, 395, SOURCE_SIZE]
            column_edges = [0, 120, 262, 380, SOURCE_SIZE]
            compensated = propose.compensated_offsets(raw_sheet, (SOURCE_SIZE, SOURCE_SIZE), row_edges, column_edges)

            before, _ = builder.prepare_sheet(
                source_path, spec_with(frame_offsets=tuple(tuple(o) for o in tuned_offsets))
            )
            after, _ = builder.prepare_sheet(
                source_path,
                spec_with(
                    frame_offsets=tuple(tuple(o) for o in compensated),
                    source_row_edges=tuple(row_edges),
                    source_column_edges=tuple(column_edges),
                ),
            )
            for frame in range(16):
                row, column = divmod(frame, 4)
                box = (column * 256, row * 256, column * 256 + 256, row * 256 + 256)
                bounds_before = before.crop(box).getchannel("A").getbbox()
                bounds_after = after.crop(box).getchannel("A").getbbox()
                self.assertEqual(bounds_after, bounds_before, f"frame {frame} moved")
