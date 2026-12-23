from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from PIL import Image, ImageDraw


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "remove-sprite-matte.py"
SPEC = importlib.util.spec_from_file_location("remove_sprite_matte", SCRIPT)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def test_flat_edge_connected_matte_changes_only_alpha() -> None:
    image = Image.new("RGBA", (32, 32), (20, 30, 40, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((8, 6, 23, 27), fill=(220, 180, 120, 255))
    before_rgb = image.convert("RGB").tobytes()

    cleaned, reports = MODULE.clean_atlas(
        image,
        columns=1,
        rows=1,
        bounds=None,
        edge_opaque_threshold=0.8,
        min_edge_color_fraction=0.05,
        min_candidate_edge_fraction=0.5,
        color_tolerance=0,
        opaque_alpha=250,
    )

    assert cleaned.convert("RGB").tobytes() == before_rgb
    assert cleaned.getpixel((0, 0)) == (20, 30, 40, 0)
    assert cleaned.getpixel((12, 12)) == (220, 180, 120, 255)
    assert reports[0].status == "cleaned"
    assert reports[0].removed_pixels > 0


def test_already_transparent_cell_is_noop() -> None:
    image = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    ImageDraw.Draw(image).rectangle((8, 6, 23, 27), fill=(220, 180, 120, 255))
    before = image.tobytes()

    cleaned, reports = MODULE.clean_atlas(
        image,
        columns=1,
        rows=1,
        bounds=None,
        edge_opaque_threshold=0.8,
        min_edge_color_fraction=0.05,
        min_candidate_edge_fraction=0.5,
        color_tolerance=0,
        opaque_alpha=250,
    )

    assert cleaned.tobytes() == before
    assert reports[0].status == "skipped_edge_not_matte"


def test_same_color_inside_disconnected_sprite_is_preserved() -> None:
    image = Image.new("RGBA", (40, 40), (15, 25, 35, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((8, 8, 31, 31), fill=(200, 160, 100, 255))
    draw.rectangle((16, 16, 23, 23), fill=(15, 25, 35, 255))

    cleaned, _reports = MODULE.clean_atlas(
        image,
        columns=1,
        rows=1,
        bounds=None,
        edge_opaque_threshold=0.8,
        min_edge_color_fraction=0.05,
        min_candidate_edge_fraction=0.5,
        color_tolerance=0,
        opaque_alpha=250,
    )

    assert cleaned.getpixel((0, 0))[3] == 0
    assert cleaned.getpixel((19, 19)) == (15, 25, 35, 255)


def test_non_divisible_grid_fails_closed() -> None:
    image = Image.new("RGBA", (32, 33), (0, 0, 0, 0))
    try:
        MODULE.clean_atlas(
            image,
            columns=4,
            rows=4,
            bounds=None,
            edge_opaque_threshold=0.8,
            min_edge_color_fraction=0.05,
            min_candidate_edge_fraction=0.5,
            color_tolerance=0,
            opaque_alpha=250,
        )
    except ValueError as error:
        assert "not exactly divisible" in str(error)
    else:
        raise AssertionError("non-divisible atlas geometry was accepted")


def test_explicit_grid_bounds_preserve_full_canvas_and_outside_region() -> None:
    image = Image.new("RGBA", (32, 34), (90, 91, 92, 255))
    # Repository-style header/normalization strip: not part of the 4x4 grid.
    ImageDraw.Draw(image).rectangle((0, 0, 31, 1), fill=(7, 8, 9, 255))
    draw = ImageDraw.Draw(image)
    for row in range(4):
        for column in range(4):
            left = column * 8
            top = 2 + row * 8
            draw.rectangle((left + 2, top + 1, left + 5, top + 6), fill=(220, 180, 120, 255))
    before_rgb = image.convert("RGB").tobytes()
    before_header = [image.getpixel((x, 0)) for x in range(image.width)]

    cleaned, reports = MODULE.clean_atlas(
        image,
        columns=4,
        rows=4,
        bounds=(0, 2, 32, 34),
        edge_opaque_threshold=0.8,
        min_edge_color_fraction=0.05,
        min_candidate_edge_fraction=0.5,
        color_tolerance=0,
        opaque_alpha=250,
    )

    assert cleaned.size == image.size
    assert cleaned.convert("RGB").tobytes() == before_rgb
    assert [cleaned.getpixel((x, 0)) for x in range(cleaned.width)] == before_header
    assert cleaned.getpixel((0, 2)) == (90, 91, 92, 0)
    assert cleaned.getpixel((3, 5)) == (220, 180, 120, 255)
    assert sum(report.status == "cleaned" for report in reports) == 16


def test_tolerance_qualification_detects_conservative_plateau_before_cliff() -> None:
    samples = [
        MODULE.ToleranceSample(0, 27_013, 16, True),
        MODULE.ToleranceSample(2, 27_013, 16, True),
        MODULE.ToleranceSample(4, 27_013, 16, True),
        MODULE.ToleranceSample(8, 27_013, 16, True),
        MODULE.ToleranceSample(12, 27_013, 16, True),
        MODULE.ToleranceSample(16, 100_974, 16, True),
        MODULE.ToleranceSample(24, 181_840, 16, True),
    ]

    qualification = MODULE.classify_tolerance_samples(
        samples,
        plateau_growth_fraction=0.02,
        cliff_growth_fraction=0.25,
    )

    assert qualification.status == "qualified_conservative_plateau"
    assert qualification.qualified is True
    assert qualification.max_stable_tolerance == 12
    assert qualification.first_cliff_tolerance == 16
    assert qualification.cliff_ratio is not None
    assert qualification.cliff_ratio > 3.0


def test_tolerance_qualification_treats_no_candidate_as_safe_noop() -> None:
    samples = [
        MODULE.ToleranceSample(0, 0, 0, True),
        MODULE.ToleranceSample(4, 0, 0, True),
        MODULE.ToleranceSample(8, 0, 0, True),
    ]

    qualification = MODULE.classify_tolerance_samples(
        samples,
        plateau_growth_fraction=0.02,
        cliff_growth_fraction=0.25,
    )

    assert qualification.status == "no_matte_candidate"
    assert qualification.qualified is True
    assert qualification.max_stable_tolerance == 8
    assert qualification.first_cliff_tolerance is None


def test_tolerance_only_candidate_fails_closed() -> None:
    samples = [
        MODULE.ToleranceSample(0, 0, 0, True),
        MODULE.ToleranceSample(4, 0, 0, True),
        MODULE.ToleranceSample(8, 120, 1, True),
    ]

    qualification = MODULE.classify_tolerance_samples(
        samples,
        plateau_growth_fraction=0.02,
        cliff_growth_fraction=0.25,
    )

    assert qualification.status == "no_exact_candidate_tolerance_only_change"
    assert qualification.qualified is False
    assert qualification.max_stable_tolerance == 4
    assert qualification.first_cliff_tolerance == 8


def test_legacy_roster_contract_resolves_only_exact_repository_geometry() -> None:
    assert MODULE.resolve_grid_bounds(
        (512, 546),
        explicit_bounds=None,
        normalization_contract="legacy-roster-bottom-crop",
    ) == (0, 34, 512, 546)

    try:
        MODULE.resolve_grid_bounds(
            (512, 545),
            explicit_bounds=None,
            normalization_contract="legacy-roster-bottom-crop",
        )
    except ValueError as error:
        assert "requires an exact 512x546" in str(error)
    else:
        raise AssertionError("legacy normalization accepted unexpected geometry")


def test_normalization_contract_cannot_be_combined_with_raw_bounds() -> None:
    try:
        MODULE.resolve_grid_bounds(
            (512, 546),
            explicit_bounds=(0, 34, 512, 546),
            normalization_contract="legacy-roster-bottom-crop",
        )
    except ValueError as error:
        assert "mutually exclusive" in str(error)
    else:
        raise AssertionError("ambiguous normalization inputs were accepted")


def load_tests(loader, tests, pattern):  # noqa: ANN001, ANN201
    """Expose the plain test functions to unittest, which only collects classes."""

    import unittest

    functions = [value for name, value in globals().items() if name.startswith("test_")]
    return unittest.TestSuite(unittest.FunctionTestCase(function) for function in functions)
