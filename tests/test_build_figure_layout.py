#!/usr/bin/env python3
"""Guide-line stripping, nominal source cells, and figure-layout slicing."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
BUILDER_SCRIPT = ROOT / "scripts" / "build-character-animation-v2.py"
BUILDER_SPEC = importlib.util.spec_from_file_location("sprite_animation_v2_builder_figures", BUILDER_SCRIPT)
if BUILDER_SPEC is None or BUILDER_SPEC.loader is None:
    raise RuntimeError(f"Cannot import {BUILDER_SCRIPT}")
builder = importlib.util.module_from_spec(BUILDER_SPEC)
sys.modules[BUILDER_SPEC.name] = builder
BUILDER_SPEC.loader.exec_module(builder)

BODY = (40, 40, 40, 255)


def spec_with(**overrides: object) -> object:
    return builder.SheetSpec(
        source="synthetic.png",
        output_suffix="synthetic_4x4.png",
        clips={"clip": {"frames": list(range(16)), "mode": "loop", "duration": 2}},
        **overrides,
    )


def figure(draw: ImageDraw.ImageDraw, x: int, feet: int, height: int = 90, width: int = 40) -> None:
    """Body block plus a narrower head so the drawing has a lower-body anchor."""

    draw.rectangle((x, feet - height, x + width - 1, feet - 1), fill=BODY)


def ragged_source(rows: list[int], size: int = 600) -> Image.Image:
    """Rows with differing figure counts, spaced irregularly (the v2 failure mode)."""

    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    for row_index, count in enumerate(rows):
        feet = 130 + row_index * 140
        pitch = (size - 40) // count
        for column in range(count):
            figure(draw, 20 + column * pitch + (row_index * 7) % 13, feet)
    return image


class GuideLineTests(unittest.TestCase):
    def test_thin_border_lines_are_removed_but_body_is_kept(self) -> None:
        cell = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        draw = ImageDraw.Draw(cell)
        draw.line((1, 0, 1, 127), fill=(200, 200, 200, 255))  # guide line at the left border
        draw.line((0, 126, 127, 126), fill=(200, 200, 200, 255))  # guide line at the bottom
        draw.rectangle((40, 30, 80, 120), fill=BODY)
        cleaned, removed = builder.remove_border_guide_lines(cell)
        alpha = cleaned.getchannel("A")
        self.assertEqual({(item["axis"], item["index"]) for item in removed}, {("column", 1), ("row", 126)})
        self.assertEqual(alpha.getpixel((1, 60)), 0)
        self.assertEqual(alpha.getpixel((60, 126)), 0)
        self.assertEqual(alpha.getpixel((60, 60)), 255)

    def test_thick_content_at_the_border_is_not_a_guide_line(self) -> None:
        cell = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        ImageDraw.Draw(cell).rectangle((0, 0, 30, 127), fill=BODY)  # wide smoke bank / body
        cleaned, removed = builder.remove_border_guide_lines(cell)
        self.assertEqual(removed, [])
        self.assertEqual(cleaned.tobytes(), cell.tobytes())


class NominalSourceCellTests(unittest.TestCase):
    def test_explicit_reference_wins(self) -> None:
        source = Image.new("RGBA", (1000, 600))
        self.assertEqual(builder.nominal_cell_size(source, spec_with(nominal_source_cell=(256, 256))), (256, 256))
        self.assertIsNone(builder.nominal_cell_size(source, spec_with()))


class FigureLayoutTests(unittest.TestCase):
    def test_ragged_rows_are_ordered_and_isolated(self) -> None:
        rows = [5, 5, 4]
        source = ragged_source(rows)
        spec = spec_with(source_layout="figures", source_figure_rows=tuple(rows))
        figures = builder.extract_source_figures(source, spec)
        self.assertEqual(len(figures), 14)
        self.assertEqual([item["row"] for item in figures], [0] * 5 + [1] * 5 + [2] * 4)
        for previous, current in zip(figures, figures[1:]):
            if previous["row"] == current["row"]:
                self.assertLess(previous["box"][0], current["box"][0])
        # Each extracted image contains exactly one drawing.
        for item in figures:
            alpha = item["image"].getchannel("A")
            self.assertEqual(alpha.getbbox(), tuple(item["box"]))

    def test_figure_cell_is_root_centred_on_the_ground_line(self) -> None:
        source = ragged_source([4, 4, 4, 4], size=640)
        spec = spec_with(source_layout="figures", source_figure_rows=(4, 4, 4, 4))
        figures = builder.extract_source_figures(source, spec)
        reference = builder.figure_reference_cell(source, spec)
        cell = builder.figure_cell(figures[0], reference, "test")
        left, top, right, bottom = cell.getchannel("A").getbbox()
        self.assertEqual(bottom, round(reference[1] * builder.FIGURE_GROUND_FRACTION))
        self.assertLessEqual(abs((left + right) / 2 - reference[0] / 2), 1)

    def test_layout_disagreement_fails_closed(self) -> None:
        source = ragged_source([5, 5, 5])
        spec = spec_with(source_layout="figures", source_figure_rows=(4, 4, 4, 4))
        with self.assertRaises(RuntimeError):
            builder.extract_source_figures(source, spec)

    def test_touching_neighbours_are_split(self) -> None:
        image = Image.new("RGBA", (600, 200), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        for x in (20, 160, 300):
            figure(draw, x, 180)
        figure(draw, 440, 180)
        figure(draw, 480, 180)  # touches the previous drawing: one merged component
        draw.rectangle((470, 170, 490, 179), fill=BODY)
        spec = spec_with(source_layout="figures", source_figure_rows=(5,))
        figures = builder.extract_source_figures(image, spec)
        self.assertEqual(len(figures), 5)


if __name__ == "__main__":
    unittest.main()
