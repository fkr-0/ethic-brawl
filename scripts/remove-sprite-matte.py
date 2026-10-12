#!/usr/bin/env python3
"""Conservatively remove flat, edge-connected sprite-sheet mattes.

This tool is intentionally stricter than a generic background remover. It never
resizes, crops, redraws, recolors, or moves pixels. RGB bytes are preserved
exactly; only alpha may change, and only for edge-connected pixels whose color
matches a matte palette learned from that atlas cell's border.

The default policy refuses non-divisible grids and skips cells whose border is
already mostly transparent. That makes it suitable as a qualification/cleanup
step for production sprite atlases rather than an image-generation substitute.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, deque
from dataclasses import asdict, dataclass
from pathlib import Path

from PIL import Image

LEGACY_ROSTER_BOTTOM_CROP_SIZE = (512, 546)
LEGACY_ROSTER_BOTTOM_CROP_BOUNDS = (0, 34, 512, 546)


@dataclass
class CellReport:
    row: int
    column: int
    edge_opaque_fraction: float
    candidate_edge_fraction: float
    candidate_colors: list[tuple[int, int, int]]
    removed_pixels: int
    status: str


@dataclass
class ToleranceSample:
    tolerance: int
    changed_pixels: int
    cleaned_cells: int
    rgb_preserved: bool


@dataclass
class ToleranceQualification:
    status: str
    qualified: bool
    max_stable_tolerance: int | None
    first_cliff_tolerance: int | None
    cliff_ratio: float | None
    baseline_changed_pixels: int
    baseline_cleaned_cells: int
    plateau_growth_fraction: float
    cliff_growth_fraction: float
    samples: list[ToleranceSample]


@dataclass
class Report:
    input: str
    output: str | None
    width: int
    height: int
    columns: int
    rows: int
    grid_bounds: tuple[int, int, int, int]
    changed_pixels: int
    rgb_preserved: bool
    cells: list[CellReport]
    qualification: ToleranceQualification | None = None


def parse_grid(value: str) -> tuple[int, int]:
    try:
        columns_text, rows_text = value.lower().split("x", 1)
        columns = int(columns_text)
        rows = int(rows_text)
    except (ValueError, AttributeError) as exc:
        raise argparse.ArgumentTypeError("grid must be COLSxROWS, for example 4x4") from exc
    if columns <= 0 or rows <= 0:
        raise argparse.ArgumentTypeError("grid dimensions must be positive")
    return columns, rows


def parse_bounds(value: str) -> tuple[int, int, int, int]:
    try:
        values = tuple(int(part) for part in value.split(","))
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            "grid bounds must be LEFT,TOP,RIGHT,BOTTOM"
        ) from exc
    if len(values) != 4:
        raise argparse.ArgumentTypeError(
            "grid bounds must contain exactly four integers"
        )
    left, top, right, bottom = values
    if left < 0 or top < 0 or right <= left or bottom <= top:
        raise argparse.ArgumentTypeError(
            "grid bounds must be non-negative with RIGHT>LEFT and BOTTOM>TOP"
        )
    return left, top, right, bottom


def parse_tolerances(value: str) -> list[int]:
    try:
        tolerances = sorted({int(part) for part in value.split(",")})
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            "tolerances must be comma-separated integers, for example 0,2,4,8,12,16,24"
        ) from exc
    if not tolerances:
        raise argparse.ArgumentTypeError("at least one tolerance is required")
    if tolerances[0] < 0 or tolerances[-1] > 255:
        raise argparse.ArgumentTypeError("tolerances must be between 0 and 255")
    return tolerances


def resolve_grid_bounds(
    image_size: tuple[int, int],
    *,
    explicit_bounds: tuple[int, int, int, int] | None,
    normalization_contract: str | None,
) -> tuple[int, int, int, int] | None:
    if explicit_bounds is not None and normalization_contract is not None:
        raise ValueError(
            "--grid-bounds and --normalization-contract are mutually exclusive"
        )
    if normalization_contract is None:
        return explicit_bounds
    if normalization_contract != "legacy-roster-bottom-crop":
        raise ValueError(f"unknown normalization contract {normalization_contract!r}")
    if image_size != LEGACY_ROSTER_BOTTOM_CROP_SIZE:
        raise ValueError(
            "legacy-roster-bottom-crop requires an exact 512x546 source canvas; "
            f"got {image_size[0]}x{image_size[1]}"
        )
    return LEGACY_ROSTER_BOTTOM_CROP_BOUNDS


def color_distance_max(a: tuple[int, int, int], b: tuple[int, int, int]) -> int:
    return max(abs(a[index] - b[index]) for index in range(3))


def matches_palette(
    rgb: tuple[int, int, int],
    palette: list[tuple[int, int, int]],
    tolerance: int,
) -> bool:
    return any(color_distance_max(rgb, candidate) <= tolerance for candidate in palette)


def edge_positions(width: int, height: int):
    for x in range(width):
        yield x, 0
        if height > 1:
            yield x, height - 1
    for y in range(1, max(1, height - 1)):
        yield 0, y
        if width > 1:
            yield width - 1, y


def clean_cell(
    cell: Image.Image,
    row: int,
    column: int,
    *,
    edge_opaque_threshold: float,
    min_edge_color_fraction: float,
    min_candidate_edge_fraction: float,
    color_tolerance: int,
    opaque_alpha: int,
) -> CellReport:
    width, height = cell.size
    pixels = cell.load()
    edge = list(edge_positions(width, height))
    opaque_edge = [
        (x, y)
        for x, y in edge
        if pixels[x, y][3] >= opaque_alpha
    ]
    edge_opaque_fraction = len(opaque_edge) / len(edge) if edge else 0.0
    if edge_opaque_fraction < edge_opaque_threshold:
        return CellReport(
            row,
            column,
            edge_opaque_fraction,
            0.0,
            [],
            0,
            "skipped_edge_not_matte",
        )

    counts = Counter(pixels[x, y][:3] for x, y in opaque_edge)
    minimum_count = max(1, int(len(opaque_edge) * min_edge_color_fraction))
    palette = sorted(color for color, count in counts.items() if count >= minimum_count)
    if not palette:
        return CellReport(
            row,
            column,
            edge_opaque_fraction,
            0.0,
            [],
            0,
            "skipped_no_dominant_edge_palette",
        )

    candidate_edge = [
        (x, y)
        for x, y in opaque_edge
        if matches_palette(pixels[x, y][:3], palette, color_tolerance)
    ]
    candidate_edge_fraction = len(candidate_edge) / len(opaque_edge) if opaque_edge else 0.0
    if candidate_edge_fraction < min_candidate_edge_fraction:
        return CellReport(
            row,
            column,
            edge_opaque_fraction,
            candidate_edge_fraction,
            palette,
            0,
            "skipped_edge_palette_too_sparse",
        )

    queue = deque(candidate_edge)
    visited = set(candidate_edge)
    remove: list[tuple[int, int]] = []
    while queue:
        x, y = queue.popleft()
        rgba = pixels[x, y]
        if rgba[3] == 0 or not matches_palette(rgba[:3], palette, color_tolerance):
            continue
        remove.append((x, y))
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nx < 0 or ny < 0 or nx >= width or ny >= height or (nx, ny) in visited:
                continue
            visited.add((nx, ny))
            neighbor = pixels[nx, ny]
            if neighbor[3] != 0 and matches_palette(neighbor[:3], palette, color_tolerance):
                queue.append((nx, ny))

    for x, y in remove:
        r, g, b, _alpha = pixels[x, y]
        pixels[x, y] = (r, g, b, 0)

    return CellReport(
        row,
        column,
        edge_opaque_fraction,
        candidate_edge_fraction,
        palette,
        len(remove),
        "cleaned" if remove else "no_change",
    )


def clean_atlas(
    source: Image.Image,
    *,
    columns: int,
    rows: int,
    bounds: tuple[int, int, int, int] | None,
    edge_opaque_threshold: float,
    min_edge_color_fraction: float,
    min_candidate_edge_fraction: float,
    color_tolerance: int,
    opaque_alpha: int,
) -> tuple[Image.Image, list[CellReport]]:
    image = source.convert("RGBA")
    width, height = image.size
    left, top, right, bottom = bounds or (0, 0, width, height)
    if left < 0 or top < 0 or right > width or bottom > height:
        raise ValueError(
            f"grid bounds {(left, top, right, bottom)} exceed atlas {width}x{height}"
        )
    grid_width = right - left
    grid_height = bottom - top
    if grid_width <= 0 or grid_height <= 0:
        raise ValueError("grid bounds must describe a non-empty region")
    if grid_width % columns or grid_height % rows:
        raise ValueError(
            f"grid region {grid_width}x{grid_height} is not exactly divisible by grid {columns}x{rows}; refusing geometry guess"
        )
    cell_width = grid_width // columns
    cell_height = grid_height // rows
    reports: list[CellReport] = []
    for row in range(rows):
        for column in range(columns):
            box = (
                left + column * cell_width,
                top + row * cell_height,
                left + (column + 1) * cell_width,
                top + (row + 1) * cell_height,
            )
            cell = image.crop(box)
            report = clean_cell(
                cell,
                row,
                column,
                edge_opaque_threshold=edge_opaque_threshold,
                min_edge_color_fraction=min_edge_color_fraction,
                min_candidate_edge_fraction=min_candidate_edge_fraction,
                color_tolerance=color_tolerance,
                opaque_alpha=opaque_alpha,
            )
            image.paste(cell, box)
            reports.append(report)
    return image, reports


def rgb_bytes(image: Image.Image) -> bytes:
    return image.convert("RGB").tobytes()


def classify_tolerance_samples(
    samples: list[ToleranceSample],
    *,
    plateau_growth_fraction: float,
    cliff_growth_fraction: float,
) -> ToleranceQualification:
    if not samples:
        raise ValueError("tolerance qualification requires at least one sample")
    ordered = sorted(samples, key=lambda sample: sample.tolerance)
    if any(not sample.rgb_preserved for sample in ordered):
        return ToleranceQualification(
            status="rgb_preservation_failed",
            qualified=False,
            max_stable_tolerance=None,
            first_cliff_tolerance=None,
            cliff_ratio=None,
            baseline_changed_pixels=ordered[0].changed_pixels,
            baseline_cleaned_cells=ordered[0].cleaned_cells,
            plateau_growth_fraction=plateau_growth_fraction,
            cliff_growth_fraction=cliff_growth_fraction,
            samples=ordered,
        )

    baseline = ordered[0]
    if baseline.changed_pixels == 0:
        zero_samples = [sample for sample in ordered if sample.changed_pixels == 0]
        first_change = next(
            (sample for sample in ordered if sample.changed_pixels > 0),
            None,
        )
        return ToleranceQualification(
            status=(
                "no_matte_candidate"
                if first_change is None
                else "no_exact_candidate_tolerance_only_change"
            ),
            qualified=first_change is None,
            max_stable_tolerance=zero_samples[-1].tolerance if zero_samples else None,
            first_cliff_tolerance=(
                first_change.tolerance if first_change is not None else None
            ),
            cliff_ratio=None,
            baseline_changed_pixels=0,
            baseline_cleaned_cells=baseline.cleaned_cells,
            plateau_growth_fraction=plateau_growth_fraction,
            cliff_growth_fraction=cliff_growth_fraction,
            samples=ordered,
        )

    previous = baseline
    max_stable_tolerance = baseline.tolerance
    first_cliff_tolerance: int | None = None
    cliff_ratio: float | None = None
    non_monotonic = False
    stable_samples = 1
    allowed_changed_pixels = baseline.changed_pixels * (1.0 + plateau_growth_fraction)

    for sample in ordered[1:]:
        if sample.changed_pixels < previous.changed_pixels:
            non_monotonic = True
        within_plateau = (
            sample.changed_pixels <= allowed_changed_pixels
            and sample.cleaned_cells == baseline.cleaned_cells
        )
        if within_plateau and first_cliff_tolerance is None:
            max_stable_tolerance = sample.tolerance
            stable_samples += 1
        if previous.changed_pixels > 0:
            growth_fraction = (
                sample.changed_pixels - previous.changed_pixels
            ) / previous.changed_pixels
            if (
                first_cliff_tolerance is None
                and growth_fraction >= cliff_growth_fraction
            ):
                first_cliff_tolerance = sample.tolerance
                cliff_ratio = sample.changed_pixels / previous.changed_pixels
        previous = sample

    if non_monotonic:
        status = "non_monotonic_removal"
        qualified = False
    elif stable_samples < 2:
        status = "unstable_from_baseline"
        qualified = False
    elif first_cliff_tolerance is None:
        status = "stable_plateau_no_cliff_observed"
        qualified = False
    elif first_cliff_tolerance <= max_stable_tolerance:
        status = "cliff_inside_stable_plateau"
        qualified = False
    else:
        status = "qualified_conservative_plateau"
        qualified = True

    return ToleranceQualification(
        status=status,
        qualified=qualified,
        max_stable_tolerance=max_stable_tolerance,
        first_cliff_tolerance=first_cliff_tolerance,
        cliff_ratio=cliff_ratio,
        baseline_changed_pixels=baseline.changed_pixels,
        baseline_cleaned_cells=baseline.cleaned_cells,
        plateau_growth_fraction=plateau_growth_fraction,
        cliff_growth_fraction=cliff_growth_fraction,
        samples=ordered,
    )


def qualify_tolerance_stability(
    source: Image.Image,
    *,
    columns: int,
    rows: int,
    bounds: tuple[int, int, int, int] | None,
    tolerances: list[int],
    edge_opaque_threshold: float,
    min_edge_color_fraction: float,
    min_candidate_edge_fraction: float,
    opaque_alpha: int,
    plateau_growth_fraction: float,
    cliff_growth_fraction: float,
) -> ToleranceQualification:
    source_rgb = rgb_bytes(source)
    samples: list[ToleranceSample] = []
    for tolerance in sorted(set(tolerances)):
        cleaned, cells = clean_atlas(
            source,
            columns=columns,
            rows=rows,
            bounds=bounds,
            edge_opaque_threshold=edge_opaque_threshold,
            min_edge_color_fraction=min_edge_color_fraction,
            min_candidate_edge_fraction=min_candidate_edge_fraction,
            color_tolerance=tolerance,
            opaque_alpha=opaque_alpha,
        )
        samples.append(
            ToleranceSample(
                tolerance=tolerance,
                changed_pixels=sum(cell.removed_pixels for cell in cells),
                cleaned_cells=sum(cell.status == "cleaned" for cell in cells),
                rgb_preserved=source_rgb == rgb_bytes(cleaned),
            )
        )
    return classify_tolerance_samples(
        samples,
        plateau_growth_fraction=plateau_growth_fraction,
        cliff_growth_fraction=cliff_growth_fraction,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path, nargs="?")
    parser.add_argument("--grid", type=parse_grid, default=(4, 4), metavar="COLSxROWS")
    parser.add_argument(
        "--grid-bounds",
        type=parse_bounds,
        metavar="LEFT,TOP,RIGHT,BOTTOM",
        help=(
            "process an explicit grid subregion while preserving the full canvas; "
            "use for repository-defined normalization windows such as 0,34,512,546"
        ),
    )
    parser.add_argument(
        "--normalization-contract",
        choices=("legacy-roster-bottom-crop",),
        help=(
            "use a named repository normalization contract instead of raw bounds; "
            "legacy-roster-bottom-crop validates 512x546 then uses 0,34,512,546"
        ),
    )
    parser.add_argument("--check", action="store_true", help="analyze only; do not write output")
    parser.add_argument("--json", action="store_true", help="emit a machine-readable report")
    parser.add_argument("--edge-opaque-threshold", type=float, default=0.80)
    parser.add_argument("--min-edge-color-fraction", type=float, default=0.05)
    parser.add_argument("--min-candidate-edge-fraction", type=float, default=0.50)
    parser.add_argument("--color-tolerance", type=int, default=0)
    parser.add_argument("--opaque-alpha", type=int, default=250)
    parser.add_argument(
        "--qualify-tolerances",
        type=parse_tolerances,
        metavar="T0,T1,...",
        help=(
            "analyze removal stability across tolerances; this never changes the "
            "selected cleanup tolerance and is intended as a pre-integration gate"
        ),
    )
    parser.add_argument(
        "--plateau-growth-fraction",
        type=float,
        default=0.02,
        help="maximum growth from the baseline still considered the conservative plateau",
    )
    parser.add_argument(
        "--cliff-growth-fraction",
        type=float,
        default=0.25,
        help="minimum adjacent-sample growth classified as the first removal cliff",
    )
    parser.add_argument(
        "--require-qualified",
        action="store_true",
        help="exit 4 (and do not write output) unless tolerance qualification passes",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    columns, rows = args.grid
    for name in (
        "edge_opaque_threshold",
        "min_edge_color_fraction",
        "min_candidate_edge_fraction",
    ):
        value = getattr(args, name)
        if not 0.0 <= value <= 1.0:
            raise SystemExit(f"--{name.replace('_', '-')} must be between 0 and 1")
    if not 0 <= args.color_tolerance <= 255:
        raise SystemExit("--color-tolerance must be between 0 and 255")
    if not 1 <= args.opaque_alpha <= 255:
        raise SystemExit("--opaque-alpha must be between 1 and 255")
    if not 0.0 <= args.plateau_growth_fraction <= 1.0:
        raise SystemExit("--plateau-growth-fraction must be between 0 and 1")
    if not 0.0 < args.cliff_growth_fraction <= 10.0:
        raise SystemExit("--cliff-growth-fraction must be greater than 0 and at most 10")
    if args.require_qualified and args.qualify_tolerances is None:
        raise SystemExit("--require-qualified requires --qualify-tolerances")
    if not args.check and args.output is None:
        raise SystemExit("OUTPUT is required unless --check is used")

    source = Image.open(args.input).convert("RGBA")
    source_rgb = rgb_bytes(source)
    try:
        resolved_bounds = resolve_grid_bounds(
            source.size,
            explicit_bounds=args.grid_bounds,
            normalization_contract=args.normalization_contract,
        )
    except ValueError as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2
    grid_bounds = resolved_bounds or (0, 0, source.width, source.height)
    try:
        cleaned, cells = clean_atlas(
            source,
            columns=columns,
            rows=rows,
            bounds=resolved_bounds,
            edge_opaque_threshold=args.edge_opaque_threshold,
            min_edge_color_fraction=args.min_edge_color_fraction,
            min_candidate_edge_fraction=args.min_candidate_edge_fraction,
            color_tolerance=args.color_tolerance,
            opaque_alpha=args.opaque_alpha,
        )
    except ValueError as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2

    changed_pixels = sum(cell.removed_pixels for cell in cells)
    rgb_preserved = source_rgb == rgb_bytes(cleaned)
    if not rgb_preserved:
        print("ERROR: RGB preservation invariant failed", file=sys.stderr)
        return 3

    qualification = None
    if args.qualify_tolerances is not None:
        try:
            qualification = qualify_tolerance_stability(
                source,
                columns=columns,
                rows=rows,
                bounds=resolved_bounds,
                tolerances=args.qualify_tolerances,
                edge_opaque_threshold=args.edge_opaque_threshold,
                min_edge_color_fraction=args.min_edge_color_fraction,
                min_candidate_edge_fraction=args.min_candidate_edge_fraction,
                opaque_alpha=args.opaque_alpha,
                plateau_growth_fraction=args.plateau_growth_fraction,
                cliff_growth_fraction=args.cliff_growth_fraction,
            )
        except ValueError as error:
            print(f"ERROR: {error}", file=sys.stderr)
            return 2
        if args.require_qualified and not qualification.qualified:
            if args.json:
                failure_report = Report(
                    input=str(args.input),
                    output=None,
                    width=source.width,
                    height=source.height,
                    columns=columns,
                    rows=rows,
                    grid_bounds=grid_bounds,
                    changed_pixels=changed_pixels,
                    rgb_preserved=rgb_preserved,
                    cells=cells,
                    qualification=qualification,
                )
                print(json.dumps(asdict(failure_report), separators=(",", ":")))
            else:
                print(
                    f"ERROR: matte tolerance qualification failed: {qualification.status}",
                    file=sys.stderr,
                )
            return 4

    if not args.check:
        assert args.output is not None
        args.output.parent.mkdir(parents=True, exist_ok=True)
        cleaned.save(args.output, format="PNG")

    report = Report(
        input=str(args.input),
        output=None if args.check else str(args.output),
        width=source.width,
        height=source.height,
        columns=columns,
        rows=rows,
        grid_bounds=grid_bounds,
        changed_pixels=changed_pixels,
        rgb_preserved=rgb_preserved,
        cells=cells,
        qualification=qualification,
    )
    if args.json:
        print(json.dumps(asdict(report), separators=(",", ":")))
    else:
        cleaned_cells = sum(cell.status == "cleaned" for cell in cells)
        print(
            f"{args.input}: {source.width}x{source.height} grid={columns}x{rows} "
            f"bounds={grid_bounds} "
            f"changed_pixels={changed_pixels} cleaned_cells={cleaned_cells}/{len(cells)} "
            f"rgb_preserved={str(rgb_preserved).lower()}"
        )
        if qualification is not None:
            print(
                "qualification="
                f"{qualification.status} qualified={str(qualification.qualified).lower()} "
                f"stable_through={qualification.max_stable_tolerance} "
                f"first_cliff={qualification.first_cliff_tolerance} "
                f"cliff_ratio={qualification.cliff_ratio}"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
