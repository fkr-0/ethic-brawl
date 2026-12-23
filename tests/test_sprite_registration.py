from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def load(name: str, path: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


registration = load("sprite_registration_under_test", "scripts/register-sprite-ground.py")
builder = registration.load_builder()


def figure(center: int, ground: int, height: int = 150, width: int = 50) -> Image.Image:
    raster = np.zeros((256, 256, 4), dtype=np.uint8)
    raster[ground - height + 1 : ground + 1, center - width // 2 : center + width // 2] = (
        40, 40, 60, 255,
    )  # fmt: skip
    return Image.fromarray(raster, "RGBA")


def apply(cells: list[Image.Image], policy: str) -> list:
    offsets = registration.plan_row([registration.measure(cell) for cell in cells], policy)
    placed = []
    for cell, offset in zip(cells, offsets):
        canvas = Image.new("RGBA", cell.size)
        canvas.alpha_composite(cell, offset)
        placed.append(registration.measure(canvas))
    return placed


class RegistrationTest(unittest.TestCase):
    def test_standing_frames_share_ground_and_centre(self) -> None:
        placed = apply([figure(100, 200), figure(150, 236), figure(128, 180)], "stand")
        self.assertEqual({body.ground for body in placed}, {registration.GROUND})
        self.assertLessEqual(max(abs(body.center - 128) for body in placed), 1)

    def test_run_keeps_a_small_lift_but_caps_a_hop(self) -> None:
        placed = apply([figure(128, 240), figure(128, 232), figure(128, 174)], "run")
        self.assertEqual([247 - body.ground for body in placed], [0, 8, 14])

    def test_action_row_moves_rigidly(self) -> None:
        placed = apply([figure(110, 230), figure(150, 230), figure(150, 190)], "action")
        self.assertEqual(placed[0].ground, 247)
        self.assertEqual(placed[1].center - placed[0].center, 40)
        self.assertEqual(placed[1].ground - placed[2].ground, 40)

    def test_registration_never_pushes_pixels_out_of_the_cell(self) -> None:
        cell = figure(128, 250, height=246)
        placed = apply([cell], "stand")[0]
        self.assertGreaterEqual(placed.content[1], 0)
        self.assertEqual(placed.content[3] - placed.content[1], 246)

    def test_loose_effects_do_not_define_the_ground(self) -> None:
        cell = figure(128, 200)
        cell.paste((255, 200, 0, 255), (20, 240, 30, 250))
        self.assertEqual(registration.measure(cell).ground, 200)

    def test_shipped_sheets_pass_the_gate(self) -> None:
        # A subprocess, because the gate's worker pool must import its own module.
        result = subprocess.run(
            [sys.executable, "scripts/register-sprite-ground.py", "--check"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class LabEditTest(unittest.TestCase):
    """The sprite lab stores edits through ``apply_edit``."""

    def edit(self, edit: dict, **sheet) -> dict:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "curation.json"
            entry = {"output_suffix": "idle.png", "frame_offsets": [[2, 3]] * 16, **sheet}
            document = {"sheets": [entry]}
            character = mock.Mock(character="nobody")
            with mock.patch.object(
                registration, "curation_sheets", return_value=[(path, document, entry, "idle.png")]
            ):
                registration.apply_edit(character, {"sheet": "idle.png", **edit})
            return json.loads(path.read_text("utf-8"))["sheets"][0]

    def test_a_nudge_moves_and_locks_only_its_frame(self) -> None:
        sheet = self.edit({"nudges": {"4": [1, -10]}}, registration_locked=[7])
        self.assertEqual(sheet["frame_offsets"][4], [3, -7])
        self.assertEqual(sheet["frame_offsets"][5], [2, 3])
        self.assertEqual(sheet["registration_locked"], [4, 7])

    def test_unusable_edits_are_refused(self) -> None:
        for edit in ({"nudges": {"16": [0, 1]}}, {"nudges": {"1": [2]}}, {"scale": 3}):
            with self.subTest(edit=edit), self.assertRaises(SystemExit):
                self.edit(edit)


class BackgroundTest(unittest.TestCase):
    PAPER = (249, 249, 249)

    def test_paper_enclosed_by_a_figure_is_cleared_but_shaded_cloth_is_kept(self) -> None:
        cell = figure(128, 247)
        cell.paste((*self.PAPER, 255), (118, 150, 138, 170))
        cloth = Image.linear_gradient("L").resize((20, 20)).point(lambda v: 170 + v // 5)
        cell.paste(Image.merge("RGB", (cloth, cloth, cloth)), (118, 190))
        cleaned, removed = builder.clear_background_pockets(cell, self.PAPER)
        self.assertEqual(removed, 400)
        self.assertEqual(cleaned.getpixel((128, 160))[3], 0)
        self.assertEqual(cleaned.getpixel((128, 200))[3], 255)

    def test_native_alpha_drops_haze_and_solidifies_the_drawing(self) -> None:
        sheet = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        sheet.paste((200, 90, 10, 12), (8, 8, 56, 56))
        sheet.paste((200, 90, 10, 120), (15, 15, 49, 49))
        sheet.paste((200, 90, 10, 252), (16, 16, 48, 48))
        cleaned = builder.clean_native_alpha(sheet)
        self.assertEqual(cleaned.getpixel((10, 10)), (0, 0, 0, 0))
        self.assertEqual(cleaned.getpixel((15, 30))[3], 120)
        self.assertEqual(cleaned.getpixel((30, 30)), (200, 90, 10, 255))
        with self.assertRaises(RuntimeError):
            builder.clean_native_alpha(sheet.convert("RGB"))

    def test_a_prop_close_to_the_key_colour_survives_only_when_asked(self) -> None:
        key, prop = (254, 113, 1), (240, 140, 5)
        original = Image.new("RGB", (128, 128), key)
        original.paste((20, 20, 22), (20, 20, 108, 108))
        original.paste(key, (30, 30, 50, 50))
        original.paste(prop, (70, 70, 90, 90))
        cleared = original.convert("RGBA")
        cleared.paste((0, 0, 0, 0), (0, 0, 128, 20))
        eaten = builder.clear_enclosed_key_colour(original, cleared)
        kept = builder.clear_enclosed_key_colour(original, cleared, keep_props=True)
        self.assertEqual(eaten.getpixel((80, 80))[3], 0)
        self.assertEqual(kept.getpixel((80, 80))[3], 255)
        self.assertEqual(kept.getpixel((40, 40))[3], 0)

    def test_a_dark_coat_touching_the_border_is_not_sampled_as_background(self) -> None:
        cell = Image.new("RGBA", (256, 256), (*self.PAPER, 255))
        cell.paste((20, 20, 22, 255), (60, 60, 200, 256))
        eaten = builder.remove_edge_connected_sampled_background(cell, 55)
        kept = builder.remove_edge_connected_sampled_background(cell, 55, sheet_key=self.PAPER)
        self.assertEqual(eaten.getpixel((128, 150))[3], 0)
        self.assertEqual(kept.getpixel((128, 150))[3], 255)
        self.assertEqual(kept.getpixel((10, 10))[3], 0)

    def test_only_thin_loose_strips_are_removed_at_the_border(self) -> None:
        cell = figure(128, 247)
        cell.paste((90, 60, 30, 255), (40, 0, 70, 6))
        cell.paste((255, 120, 0, 255), (0, 80, 60, 120))
        cleaned, removed = builder.remove_edge_slivers(cell)
        self.assertEqual(removed, 180)
        self.assertEqual(cleaned.getpixel((30, 100))[3], 255)


if __name__ == "__main__":
    unittest.main()
