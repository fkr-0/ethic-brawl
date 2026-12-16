#!/usr/bin/env python3
"""Deterministic frame-local geometry audit for Ethic Brawl Animation v2 sheets.

The production builder remains the authority for pixel transforms. This tool is
read-only: it measures generated runtime cells, relates them back to canonical
curation/source hashes, proposes conservative transform deltas, and renders
review evidence. Low-confidence suggestions are never written to curation.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BUILDER_SCRIPT = ROOT / "scripts" / "build-character-animation-v2.py"
CELL_SIZE = 256
ALPHA_THRESHOLD = 16
GROUND_FRACTION = 0.18
BODY_CENTER_TOP = 0.15
BODY_CENTER_BOTTOM = 0.78

GROUNDED_CLIP_TOKENS = (
    "idle",
    "guard",
    "taunt",
    "recovery",
    "crouch",
    "defense",
    "block",
)
LOCOMOTION_CLIP_TOKENS = ("walk", "run", "dash", "lane")
ARC_CLIP_TOKENS = ("jump", "land", "knockdown", "get_up", "getup", "air")
ATTACK_CLIP_TOKENS = ("attack", "punch", "kick", "special", "super", "throw", "hit")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def serialize_receipt_path(path: Path) -> str:
    """Serialize repository paths relatively and external evidence paths absolutely."""

    resolved = path.resolve()
    try:
        return str(resolved.relative_to(ROOT))
    except ValueError:
        return str(resolved)


def median(values: Sequence[float]) -> float:
    return float(statistics.median(values)) if values else 0.0


def quantile(values: Sequence[float], q: float) -> float:
    if not values:
        return 0.0
    return float(np.quantile(np.asarray(values, dtype=np.float64), q, method="linear"))


@dataclass(frozen=True)
class Component:
    index: int
    area: int
    bbox: list[int]
    centroid: list[float]
    aspect_ratio: float
    border_contact: bool
    border_sides: list[str]
    line_like: bool
    horizontal_run_ratio: float
    vertical_run_ratio: float


@dataclass(frozen=True)
class FrameGeometry:
    frame: int
    source_frame: int
    current_offset: list[int]
    current_scale: float
    alpha_bbox: list[int]
    alpha_coverage: float
    component_count: int
    components: list[Component]
    probable_body_component: int
    body_bbox: list[int]
    body_center: list[float]
    body_height: float
    body_width: float
    ground_y: float
    feet_center_x: float
    edge_contacts: list[str]
    suspicious_line_components: list[int]
    suspicious_edge_components: list[int]
    duplicate_signal: dict[str, object]


@dataclass(frozen=True)
class Registration:
    from_frame: int
    to_frame: int
    current_iou: float
    best_iou: float
    best_shift: list[int]
    gain: float


def _component_geometry(mask: np.ndarray) -> tuple[list[Component], list[np.ndarray]]:
    height, width = mask.shape
    seen = np.zeros_like(mask, dtype=np.uint8)
    components: list[tuple[Component, np.ndarray]] = []
    next_index = 0

    for y, x in zip(*np.nonzero(mask), strict=True):
        if seen[y, x]:
            continue
        queue: list[tuple[int, int]] = [(int(y), int(x))]
        seen[y, x] = 1
        positions: list[tuple[int, int]] = []
        cursor = 0
        while cursor < len(queue):
            cy, cx = queue[cursor]
            cursor += 1
            positions.append((cy, cx))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = 1
                    queue.append((ny, nx))

        points = np.asarray(positions, dtype=np.int32)
        ys = points[:, 0]
        xs = points[:, 1]
        left, right = int(xs.min()), int(xs.max()) + 1
        top, bottom = int(ys.min()), int(ys.max()) + 1
        box_width = right - left
        box_height = bottom - top
        sides: list[str] = []
        if left == 0:
            sides.append("left")
        if right == width:
            sides.append("right")
        if top == 0:
            sides.append("top")
        if bottom == height:
            sides.append("bottom")
        border_contact = bool(sides)

        local = np.zeros((box_height, box_width), dtype=bool)
        local[ys - top, xs - left] = True
        horizontal_run = int(local.sum(axis=1).max(initial=0))
        vertical_run = int(local.sum(axis=0).max(initial=0))
        horizontal_ratio = horizontal_run / max(1, width)
        vertical_ratio = vertical_run / max(1, height)
        thin_horizontal = box_height <= 6 and horizontal_ratio >= 0.45
        thin_vertical = box_width <= 6 and vertical_ratio >= 0.45
        line_like = border_contact and (thin_horizontal or thin_vertical)

        component = Component(
            index=next_index,
            area=int(len(positions)),
            bbox=[left, top, box_width, box_height],
            centroid=[round(float(xs.mean()), 4), round(float(ys.mean()), 4)],
            aspect_ratio=round(box_width / max(1, box_height), 4),
            border_contact=border_contact,
            border_sides=sides,
            line_like=line_like,
            horizontal_run_ratio=round(horizontal_ratio, 4),
            vertical_run_ratio=round(vertical_ratio, 4),
        )
        global_mask = np.zeros_like(mask, dtype=bool)
        global_mask[ys, xs] = True
        components.append((component, global_mask))
        next_index += 1

    components.sort(key=lambda item: (-item[0].area, item[0].bbox[1], item[0].bbox[0], item[0].index))
    remapped_components: list[Component] = []
    masks: list[np.ndarray] = []
    for index, (component, component_mask) in enumerate(components):
        remapped_components.append(
            Component(
                index=index,
                area=component.area,
                bbox=component.bbox,
                centroid=component.centroid,
                aspect_ratio=component.aspect_ratio,
                border_contact=component.border_contact,
                border_sides=component.border_sides,
                line_like=component.line_like,
                horizontal_run_ratio=component.horizontal_run_ratio,
                vertical_run_ratio=component.vertical_run_ratio,
            )
        )
        masks.append(component_mask)
    return remapped_components, masks


def _probable_body_mask(components: Sequence[Component], masks: Sequence[np.ndarray]) -> tuple[int, np.ndarray]:
    candidates = [component for component in components if not component.line_like]
    if not candidates:
        candidates = list(components)
    if not candidates:
        return -1, np.zeros((CELL_SIZE, CELL_SIZE), dtype=bool)

    main = max(candidates, key=lambda component: component.area)
    body = masks[main.index].copy()
    main_left, main_top, main_width, main_height = main.bbox
    main_right = main_left + main_width
    main_bottom = main_top + main_height
    margin_x = max(18, int(main_width * 0.65))
    margin_y = max(14, int(main_height * 0.25))
    min_area = max(4, int(main.area * 0.006))

    for component in candidates:
        if component.index == main.index or component.area < min_area:
            continue
        left, top, width, height = component.bbox
        right, bottom = left + width, top + height
        overlaps_expanded_body = (
            right >= main_left - margin_x
            and left <= main_right + margin_x
            and bottom >= main_top - margin_y
            and top <= main_bottom + margin_y
        )
        if overlaps_expanded_body:
            body |= masks[component.index]
    return main.index, body


def _mask_bbox(mask: np.ndarray) -> list[int]:
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return [0, 0, 0, 0]
    left, right = int(xs.min()), int(xs.max()) + 1
    top, bottom = int(ys.min()), int(ys.max()) + 1
    return [left, top, right - left, bottom - top]


def _stable_body_metrics(body_mask: np.ndarray) -> tuple[list[float], float, float, float, float]:
    ys, xs = np.nonzero(body_mask)
    if len(xs) == 0:
        return [0.0, 0.0], 0.0, 0.0, 0.0, 0.0

    top = quantile(ys.tolist(), 0.01)
    bottom = quantile(ys.tolist(), 0.995)
    left = quantile(xs.tolist(), 0.01)
    right = quantile(xs.tolist(), 0.99)
    body_height = max(1.0, bottom - top + 1.0)
    body_width = max(1.0, right - left + 1.0)

    center_top = top + body_height * BODY_CENTER_TOP
    center_bottom = top + body_height * BODY_CENTER_BOTTOM
    center_band = (ys >= center_top) & (ys <= center_bottom)
    center_x = median(xs[center_band].astype(float).tolist()) if np.any(center_band) else median(xs.astype(float).tolist())
    center_y = median(ys[center_band].astype(float).tolist()) if np.any(center_band) else median(ys.astype(float).tolist())

    lower_cutoff = bottom - body_height * GROUND_FRACTION
    lower_band = ys >= lower_cutoff
    feet_x = median(xs[lower_band].astype(float).tolist()) if np.any(lower_band) else center_x

    # Ground is a robust lower quantile rather than a single fringe pixel.
    ground_y = quantile(ys.tolist(), 0.995)
    return [round(center_x, 4), round(center_y, 4)], round(body_height, 4), round(body_width, 4), round(ground_y, 4), round(feet_x, 4)


def analyze_mask(
    mask: np.ndarray,
    frame: int,
    source_frame: int,
    current_offset: Sequence[int],
    current_scale: float,
) -> tuple[FrameGeometry, np.ndarray]:
    components, component_masks = _component_geometry(mask)
    probable_body_index, body_mask = _probable_body_mask(components, component_masks)
    alpha_bbox = _mask_bbox(mask)
    body_bbox = _mask_bbox(body_mask)
    body_center, body_height, body_width, ground_y, feet_x = _stable_body_metrics(body_mask)
    edge_contacts = sorted(
        {
            side
            for component in components
            if not component.line_like and component.area >= 4
            for side in component.border_sides
        }
    )
    suspicious = [component.index for component in components if component.line_like]
    body_left, body_top, body_width_px, body_height_px = body_bbox
    body_right = body_left + body_width_px
    body_bottom = body_top + body_height_px
    suspicious_edge = set(suspicious)
    for component in components:
        if component.index == probable_body_index:
            continue
        left, top, width, height = component.bbox
        right = left + width
        bottom = top + height
        # Large pieces are only suspicious when they sit wholly below the body:
        # the shoe of the next source row, not a prop or effect beside the figure.
        wholly_below_body = top >= body_bottom + 8
        if component.area > 128 and not wholly_below_body:
            continue
        edge_distance = min(left, top, CELL_SIZE - right, CELL_SIZE - bottom)
        gap_x = max(body_left - right, left - body_right, 0)
        gap_y = max(body_top - bottom, top - body_bottom, 0)
        if edge_distance <= 8 and max(gap_x, gap_y) >= 8:
            suspicious_edge.add(component.index)
    return (
        FrameGeometry(
            frame=frame,
            source_frame=source_frame,
            current_offset=[int(current_offset[0]), int(current_offset[1])],
            current_scale=float(current_scale),
            alpha_bbox=alpha_bbox,
            alpha_coverage=round(float(mask.mean()), 6),
            component_count=len(components),
            components=components,
            probable_body_component=probable_body_index,
            body_bbox=body_bbox,
            body_center=body_center,
            body_height=body_height,
            body_width=body_width,
            ground_y=ground_y,
            feet_center_x=feet_x,
            edge_contacts=edge_contacts,
            suspicious_line_components=suspicious,
            suspicious_edge_components=sorted(suspicious_edge),
            duplicate_signal={},
        ),
        body_mask,
    )


def shifted_mask(mask: np.ndarray, dx: int, dy: int) -> np.ndarray:
    height, width = mask.shape
    output = np.zeros_like(mask, dtype=bool)
    target_left = max(0, dx)
    target_top = max(0, dy)
    target_right = min(width, width + dx)
    target_bottom = min(height, height + dy)
    if target_right <= target_left or target_bottom <= target_top:
        return output
    source_left = max(0, -dx)
    source_top = max(0, -dy)
    source_right = source_left + (target_right - target_left)
    source_bottom = source_top + (target_bottom - target_top)
    output[target_top:target_bottom, target_left:target_right] = mask[
        source_top:source_bottom, source_left:source_right
    ]
    return output


def mask_iou(a: np.ndarray, b: np.ndarray) -> float:
    union = np.logical_or(a, b).sum()
    if union == 0:
        return 1.0
    return float(np.logical_and(a, b).sum() / union)


def register_adjacent(
    from_frame: FrameGeometry,
    to_frame: FrameGeometry,
    from_mask: np.ndarray,
    to_mask: np.ndarray,
    search_radius: int = 5,
) -> Registration:
    current = mask_iou(from_mask, to_mask)
    estimate_dx = int(round(from_frame.body_center[0] - to_frame.body_center[0]))
    estimate_dy = int(round(from_frame.body_center[1] - to_frame.body_center[1]))
    estimate_dx = max(-32, min(32, estimate_dx))
    estimate_dy = max(-32, min(32, estimate_dy))
    best_iou = current
    best_dx = 0
    best_dy = 0
    for dy in range(estimate_dy - search_radius, estimate_dy + search_radius + 1):
        for dx in range(estimate_dx - search_radius, estimate_dx + search_radius + 1):
            candidate = mask_iou(from_mask, shifted_mask(to_mask, dx, dy))
            if candidate > best_iou + 1e-12 or (
                math.isclose(candidate, best_iou, abs_tol=1e-12)
                and (abs(dx) + abs(dy), dy, dx) < (abs(best_dx) + abs(best_dy), best_dy, best_dx)
            ):
                best_iou = candidate
                best_dx = dx
                best_dy = dy
    return Registration(
        from_frame=from_frame.frame,
        to_frame=to_frame.frame,
        current_iou=round(current, 6),
        best_iou=round(best_iou, 6),
        best_shift=[best_dx, best_dy],
        gain=round(best_iou - current, 6),
    )


def clip_semantics(name: str) -> str:
    normalized = name.lower().replace("-", "_")
    if any(token in normalized for token in ARC_CLIP_TOKENS):
        return "arc"
    if any(token in normalized for token in LOCOMOTION_CLIP_TOKENS):
        return "locomotion"
    if any(token in normalized for token in ATTACK_CLIP_TOKENS):
        return "attack"
    if any(token in normalized for token in GROUNDED_CLIP_TOKENS):
        return "grounded"
    return "unknown"


def _robust_deviation(values: Sequence[float], value: float) -> tuple[float, float, float]:
    center = median(values)
    q1 = quantile(values, 0.25)
    q3 = quantile(values, 0.75)
    iqr = max(1.0, q3 - q1)
    return center, value - center, iqr


def grounded_anchor_target(values: Sequence[float], tolerance: float = 3.0) -> float:
    """Choose the dominant grounded root cluster, preferring the lower root on ties."""

    if not values:
        return 0.0
    clusters: list[list[float]] = []
    for value in sorted(float(item) for item in values):
        if clusters and abs(value - median(clusters[-1])) <= tolerance:
            clusters[-1].append(value)
        else:
            clusters.append([value])
    winner = max(clusters, key=lambda cluster: (len(cluster), median(cluster)))
    return median(winner)


def propose_clip(
    clip_name: str,
    clip_frames: Sequence[int],
    geometries: Sequence[FrameGeometry],
    registrations: Sequence[Registration],
) -> dict[str, object]:
    semantics = clip_semantics(clip_name)
    frames = [geometries[index] for index in clip_frames]
    grounds = [frame.ground_y for frame in frames]
    centers = [frame.body_center[0] for frame in frames]
    heights = [frame.body_height for frame in frames]
    feet = [frame.feet_center_x for frame in frames]
    ground_median = median(grounds)
    target_ground = grounded_anchor_target(grounds) if semantics == "grounded" else ground_median
    target_center = median(centers)
    target_height = median(heights)
    target_feet = median(feet)
    frame_set = set(clip_frames)
    transition_by_to = {
        registration.to_frame: registration
        for registration in registrations
        if registration.from_frame in frame_set and registration.to_frame in frame_set
    }

    proposals: list[dict[str, object]] = []
    for frame in frames:
        reasons: list[str] = []
        _, _, ground_iqr = _robust_deviation(grounds, frame.ground_y)
        ground_delta = frame.ground_y - target_ground
        center_center, center_delta, center_iqr = _robust_deviation(centers, frame.body_center[0])
        height_center, height_delta, height_iqr = _robust_deviation(heights, frame.body_height)
        feet_center, feet_delta, feet_iqr = _robust_deviation(feet, frame.feet_center_x)
        registration = transition_by_to.get(frame.frame)

        if abs(ground_delta) >= max(3.0, ground_iqr * 1.5):
            reasons.append(f"ground discontinuity {ground_delta:+.1f}px vs clip median")
        if abs(center_delta) >= max(4.0, center_iqr * 2.0):
            reasons.append(f"body-center discontinuity {center_delta:+.1f}px vs clip median")
        if abs(height_delta) >= max(7.0, height_iqr * 2.0):
            reasons.append(f"body-height discontinuity {height_delta:+.1f}px vs clip median")
        if abs(feet_delta) >= max(5.0, feet_iqr * 2.0):
            reasons.append(f"feet-center discontinuity {feet_delta:+.1f}px vs clip median")
        if frame.suspicious_edge_components:
            reasons.append(
                f"{len(frame.suspicious_edge_components)} suspicious detached/cell-edge component(s)"
            )
        if frame.edge_contacts:
            reasons.append(f"body edge contact: {','.join(frame.edge_contacts)}")
        if registration and registration.gain >= 0.08:
            reasons.append(
                f"temporal registration improves {registration.gain:.3f} with shift "
                f"({registration.best_shift[0]:+d},{registration.best_shift[1]:+d})"
            )

        proposed_dx = 0
        proposed_dy = 0
        proposed_scale = frame.current_scale
        confidence = 0.0
        disposition = "review"

        if semantics == "grounded":
            # Grounded clips are the only class where clip-median root correction is
            # safe enough to propose automatically. X stays conservative because
            # breathing/stance asymmetry can legitimately move feet while the torso
            # remains stable.
            ground_correction = int(round(target_ground - frame.ground_y))
            center_correction = int(round(target_center - frame.body_center[0]))
            if abs(ground_correction) >= 2:
                proposed_dy = ground_correction
                confidence += 0.58
            if abs(center_correction) >= 3 and abs(center_correction) <= 8:
                proposed_dx = center_correction
                confidence += 0.16
            if abs(frame.body_height - target_height) <= 8:
                confidence += 0.12
            if not frame.suspicious_edge_components and not frame.edge_contacts:
                confidence += 0.08
            if registration and abs(registration.best_shift[0]) <= 2:
                confidence += 0.06
            confidence = min(0.98, confidence)
            if proposed_dx == 0 and proposed_dy == 0:
                disposition = "keep"
            elif confidence >= 0.82 and abs(proposed_dy) <= 8 and abs(proposed_dx) <= 6:
                disposition = "safe-proposal"
            else:
                disposition = "review"
        elif semantics in {"locomotion", "arc", "attack"}:
            # Report anomalies, but preserving authored root motion wins over metrics.
            confidence = 0.2 if reasons else 0.0
            disposition = "review" if reasons else "keep"
        else:
            confidence = 0.15 if reasons else 0.0
            disposition = "review" if reasons else "keep"

        proposals.append(
            {
                "frame": frame.frame,
                "current": {"offset": frame.current_offset, "scale": frame.current_scale},
                "metrics": {
                    "ground_delta": round(ground_delta, 4),
                    "body_center_delta": round(center_delta, 4),
                    "body_height_delta": round(height_delta, 4),
                    "feet_center_delta": round(feet_delta, 4),
                    "ground_iqr": round(ground_iqr, 4),
                    "body_center_iqr": round(center_iqr, 4),
                    "body_height_iqr": round(height_iqr, 4),
                    "feet_center_iqr": round(feet_iqr, 4),
                },
                "proposed_delta": {"x": proposed_dx, "y": proposed_dy, "scale": 1.0},
                "proposed": {
                    "offset": [frame.current_offset[0] + proposed_dx, frame.current_offset[1] + proposed_dy],
                    "scale": proposed_scale,
                },
                "confidence": round(confidence, 4),
                "disposition": disposition,
                "reasons": reasons,
            }
        )

    return {
        "clip": clip_name,
        "semantics": semantics,
        "frames": list(clip_frames),
        "reference": {
            "ground_y_median": round(ground_median, 4),
            "ground_y_target": round(target_ground, 4),
            "ground_target_policy": "dominant <=3px root cluster; lower cell root wins ties for grounded clips",
            "body_center_x_median": round(target_center, 4),
            "body_height_median": round(target_height, 4),
            "feet_center_x_median": round(target_feet, 4),
        },
        "proposals": proposals,
    }


def _frame_cell(sheet: Image.Image, frame: int) -> Image.Image:
    row, column = divmod(frame, 4)
    return sheet.crop((column * CELL_SIZE, row * CELL_SIZE, (column + 1) * CELL_SIZE, (row + 1) * CELL_SIZE)).convert("RGBA")


def _source_cell(
    source: Image.Image,
    source_frame: int,
    source_grid: Sequence[int],
    column_edges: Sequence[int] | None = None,
    row_edges: Sequence[int] | None = None,
) -> Image.Image:
    columns, rows = int(source_grid[0]), int(source_grid[1])
    x_edges = list(column_edges) if column_edges else [round(index * source.width / columns) for index in range(columns + 1)]
    y_edges = list(row_edges) if row_edges else [round(index * source.height / rows) for index in range(rows + 1)]
    row, column = divmod(source_frame, columns)
    return source.crop((x_edges[column], y_edges[row], x_edges[column + 1], y_edges[row + 1])).convert("RGBA")


def _fit_preview(image: Image.Image, size: int = CELL_SIZE) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (24, 24, 30, 255))
    width, height = image.size
    scale = min(size / max(1, width), size / max(1, height))
    target = image.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.Resampling.NEAREST)
    canvas.alpha_composite(target, ((size - target.width) // 2, size - target.height))
    return canvas


def _translated_preview(image: Image.Image, dx: int, dy: int) -> Image.Image:
    canvas = Image.new("RGBA", image.size, (0, 0, 0, 0))
    canvas.alpha_composite(image, (dx, dy))
    return canvas


def render_contact_sheet(
    destination: Path,
    source_image: Image.Image,
    output_image: Image.Image,
    source_grid: Sequence[int],
    source_frames: Sequence[int],
    clip_report: dict[str, object],
    geometries: Sequence[FrameGeometry],
    source_edges: tuple[Sequence[int] | None, Sequence[int] | None] = (None, None),
    source_cells: Sequence[Sequence[int]] | None = None,
) -> None:
    proposals = {int(item["frame"]): item for item in clip_report["proposals"]}  # type: ignore[index]
    frames = [int(frame) for frame in clip_report["frames"]]  # type: ignore[index]
    label_height = 58
    gutter = 12
    column_width = CELL_SIZE
    row_height = label_height + CELL_SIZE + gutter
    sheet_width = gutter + 3 * (column_width + gutter)
    sheet_height = 72 + len(frames) * row_height + gutter
    canvas = Image.new("RGB", (sheet_width, sheet_height), (18, 20, 27))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.text((gutter, 12), f"{clip_report['clip']} · raw / current / proposed", fill=(240, 240, 246), font=font)
    draw.text((gutter, 30), "Ground guide is evidence-only; no overlay is baked into runtime assets.", fill=(166, 176, 190), font=font)
    headings = ("RAW SOURCE", "CURRENT NORMALIZED", "PROPOSED")
    for column, heading in enumerate(headings):
        x = gutter + column * (column_width + gutter)
        draw.text((x, 52), heading, fill=(111, 222, 214), font=font)

    for row_index, frame in enumerate(frames):
        geometry = geometries[frame]
        proposal = proposals[frame]
        y = 72 + row_index * row_height
        source_frame = int(source_frames[frame])
        if source_cells is not None:
            # Builder-recorded rectangles; required for figure-layout sheets,
            # where source_frames index drawings rather than grid cells.
            x, y0, width, height = (int(value) for value in source_cells[frame])
            raw = _fit_preview(source_image.crop((x, y0, x + width, y0 + height)).convert("RGBA"))
        else:
            raw = _fit_preview(_source_cell(source_image, source_frame, source_grid, *source_edges))
        current = _frame_cell(output_image, frame)
        delta = proposal["proposed_delta"]  # type: ignore[index]
        proposed = _translated_preview(current, int(delta["x"]), int(delta["y"]))  # type: ignore[index]
        images = (raw, current, proposed)
        for column, preview in enumerate(images):
            x = gutter + column * (column_width + gutter)
            canvas.paste(preview.convert("RGB"), (x, y + label_height))
            if column > 0:
                guide_y = y + label_height + int(round(clip_report["reference"]["ground_y_target"]))  # type: ignore[index]
                draw.line((x, guide_y, x + CELL_SIZE - 1, guide_y), fill=(245, 203, 92), width=1)

        offset = geometry.current_offset
        confidence = float(proposal["confidence"])  # type: ignore[index]
        disposition = str(proposal["disposition"])  # type: ignore[index]
        line1 = f"f{frame} src{source_frame} off={offset} s={geometry.current_scale:.3f}"
        line2 = (
            f"ground={geometry.ground_y:.1f} center={geometry.body_center[0]:.1f} "
            f"delta=({int(delta['x']):+d},{int(delta['y']):+d})"  # type: ignore[index]
        )
        line3 = f"{disposition} conf={confidence:.2f} edge={len(geometry.suspicious_edge_components)}"
        draw.text((gutter, y + 3), line1, fill=(235, 238, 245), font=font)
        draw.text((gutter, y + 19), line2, fill=(189, 199, 213), font=font)
        draw.text((gutter, y + 35), line3, fill=(129, 219, 171) if disposition == "safe-proposal" else (246, 190, 91), font=font)
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, format="PNG", optimize=True, compress_level=9)


def render_loop_gif(
    destination: Path,
    output_image: Image.Image,
    clip_report: dict[str, object],
    gameplay_scale: int = 2,
) -> None:
    proposals = {int(item["frame"]): item for item in clip_report["proposals"]}  # type: ignore[index]
    frames = [int(frame) for frame in clip_report["frames"]]  # type: ignore[index]
    rendered: list[Image.Image] = []
    for frame in frames:
        current = _frame_cell(output_image, frame)
        delta = proposals[frame]["proposed_delta"]  # type: ignore[index]
        proposed = _translated_preview(current, int(delta["x"]), int(delta["y"]))  # type: ignore[index]
        pair = Image.new("RGBA", (CELL_SIZE * 2, CELL_SIZE), (20, 22, 28, 255))
        pair.alpha_composite(current, (0, 0))
        pair.alpha_composite(proposed, (CELL_SIZE, 0))
        pair = pair.resize((pair.width * gameplay_scale, pair.height * gameplay_scale), Image.Resampling.NEAREST)
        rendered.append(pair.convert("P", palette=Image.Palette.ADAPTIVE, colors=255))
    destination.parent.mkdir(parents=True, exist_ok=True)
    rendered[0].save(
        destination,
        save_all=True,
        append_images=rendered[1:],
        duration=116,
        loop=0,
        disposal=2,
        optimize=False,
    )


def _duplicate_signals(masks: Sequence[np.ndarray]) -> list[dict[str, object]]:
    output: list[dict[str, object]] = []
    for index, mask in enumerate(masks):
        best_index = -1
        best_iou = 0.0
        for other_index, other in enumerate(masks):
            if index == other_index:
                continue
            score = mask_iou(mask, other)
            if score > best_iou:
                best_iou = score
                best_index = other_index
        output.append({"nearest_frame": best_index, "iou": round(best_iou, 6), "near_duplicate": best_iou >= 0.985})
    return output


def _load_builder() -> object:
    import importlib.util
    import sys

    spec = importlib.util.spec_from_file_location("sprite_animation_v2_builder_for_audit", BUILDER_SCRIPT)
    if spec is None or spec.loader is None:
        raise SystemExit(f"Cannot import {BUILDER_SCRIPT}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def builtin_base_authority(character: str) -> dict[str, object]:
    """Project the builder's hard-coded base sheets as a read-only authority.

    Fighters such as Bakunin and Hegel have no ``animation-v2.atlas.json``; their
    locomotion sheets come from ``CharacterSpec`` defaults inside the builder.
    The audit treats that script as the curation file so receipts stay
    hash-guarded and proposals remain advisory.
    """

    builder = _load_builder()
    character_spec = builder.CHARACTERS[character]  # type: ignore[attr-defined]
    sheets: list[dict[str, object]] = []
    for spec in builder.base_sheet_specs(character_spec):  # type: ignore[attr-defined]
        sheet: dict[str, object] = {
            "source": spec.source,
            "output_suffix": spec.output_suffix,
            "source_grid": [spec.source_columns, spec.source_rows],
            "source_frames": list(spec.source_frames),
            "frame_offsets": [list(offset) for offset in spec.frame_offsets],
            "frame_scales": list(spec.frame_scales),
            "clips": dict(spec.clips),
            "builtin": True,
        }
        if spec.source_row_edges is not None:
            sheet["source_row_edges"] = list(spec.source_row_edges)
        if spec.source_column_edges is not None:
            sheet["source_column_edges"] = list(spec.source_column_edges)
        sheets.append(sheet)
    return {
        "authority": "base",
        "path": BUILDER_SCRIPT,
        "sha256": sha256(BUILDER_SCRIPT),
        "document": {"builtin": True, "sheets": sheets},
        "sheets": sheets,
    }


def load_curation_authorities(character: str) -> list[dict[str, object]]:
    """Load every canonical Animation-v2 transform authority for one fighter.

    Base movement/idle sheets and authored action sheets intentionally live in
    separate JSON files.  The audit must read both, but it never makes either
    file subordinate to the generated manifest: the manifest supplies runtime
    clip/addressing metadata only when action curation does not repeat it.
    """

    authorities: list[dict[str, object]] = []
    for authority, filename in (
        ("base", "animation-v2.atlas.json"),
        ("actions", "animation-v2.actions.json"),
    ):
        path = ROOT / "characters" / character / filename
        if not path.is_file():
            if authority == "base":
                authorities.append(builtin_base_authority(character))
            continue
        document = json.loads(path.read_text(encoding="utf-8"))
        sheets = document.get("sheets", [])
        if not isinstance(sheets, list):
            raise SystemExit(f"Invalid curation sheets in {path}")
        authorities.append(
            {
                "authority": authority,
                "path": path,
                "sha256": sha256(path),
                "document": document,
                "sheets": sheets,
            }
        )
    return authorities


def match_curation_sheets(
    authorities: Sequence[dict[str, object]],
    generated_sheets: Sequence[dict[str, object]],
    character: str,
) -> list[tuple[dict[str, object], dict[str, object], dict[str, object]]]:
    """Resolve curation sheets to generated/runtime sheets by source suffix.

    Action curation stores a short ``selected/...`` provenance suffix while
    generated manifests record the full render-job path.  Suffix matching is
    therefore deliberate; ambiguity fails closed instead of guessing by order.
    """

    matched: list[tuple[dict[str, object], dict[str, object], dict[str, object]]] = []
    for authority in authorities:
        for sheet in authority["sheets"]:  # type: ignore[index]
            source_suffix = str(sheet.get("source", ""))
            matches = [
                generated
                for generated in generated_sheets
                if source_suffix and str(generated.get("source", "")).endswith(source_suffix)
            ]
            if len(matches) != 1:
                path = authority["path"]
                raise SystemExit(
                    f"Expected one generated sheet matching {source_suffix!r} from {path} "
                    f"for {character}, got {len(matches)}"
                )
            matched.append((authority, sheet, matches[0]))
    return matched


def classify_frame_proposals(
    frame: int,
    clip_reports: Sequence[dict[str, object]],
) -> dict[str, object]:
    """Reduce all clip-local findings for a frame to one explicit audit state."""

    findings: list[dict[str, object]] = []
    for report in clip_reports:
        for proposal in report["proposals"]:  # type: ignore[index]
            if int(proposal["frame"]) != frame:  # type: ignore[index]
                continue
            findings.append(
                {
                    "clip": report["clip"],
                    "semantics": report["semantics"],
                    "disposition": proposal["disposition"],
                    "confidence": proposal["confidence"],
                    "reasons": proposal["reasons"],
                    "proposed_delta": proposal["proposed_delta"],
                    "proposed": proposal["proposed"],
                }
            )

    dispositions = {str(item["disposition"]) for item in findings}
    confidence = max((float(item["confidence"]) for item in findings), default=0.0)
    reasons = sorted(
        {
            str(reason)
            for item in findings
            for reason in item.get("reasons", [])  # type: ignore[union-attr]
        }
    )
    if "review" in dispositions:
        classification = "needs-review"
        status = "unresolved"
    elif "safe-proposal" in dispositions:
        classification = "safe-proposal"
        status = "proposed"
    elif findings:
        classification = "clean-current"
        status = "accepted-current"
    else:
        classification = "unmapped"
        status = "unresolved"
        reasons = ["frame is not referenced by any audited clip"]
    return {
        "classification": classification,
        "status": status,
        "confidence": round(confidence, 4),
        "reasons": reasons,
        "clip_findings": findings,
    }


def audit_character(character: str, clip_filter: str | None, output_dir: Path) -> dict[str, object]:
    generated_dir = ROOT / "assets" / "sprites" / "roster" / character / "source" / "animation-v2"
    generated_manifest_path = generated_dir / "manifest.json"
    if not generated_manifest_path.is_file():
        raise SystemExit(f"Missing generated manifest: {generated_manifest_path}")

    authorities = load_curation_authorities(character)
    generated_manifest = json.loads(generated_manifest_path.read_text(encoding="utf-8"))
    generated_sheets = generated_manifest.get("sheets", [])
    if not isinstance(generated_sheets, list):
        raise SystemExit(f"Invalid generated sheets in {generated_manifest_path}")
    matched_sheets = match_curation_sheets(authorities, generated_sheets, character)

    receipt_sheets: list[dict[str, object]] = []
    visual_outputs: list[str] = []
    for audit_sheet_index, (authority, sheet, generated) in enumerate(matched_sheets):
        source_path = ROOT / str(generated["source"])
        output_path = ROOT / str(generated["output"])
        source = Image.open(source_path).convert("RGBA")
        output = Image.open(output_path).convert("RGBA")
        source_frames = [int(value) for value in sheet.get("source_frames", list(range(16)))]
        offsets = sheet.get("frame_offsets", [[0, 0] for _ in range(16)])
        scales = [float(value) for value in sheet.get("frame_scales", [1.0 for _ in range(16)])]
        source_grid = sheet.get("source_grid", [4, 4])

        geometries: list[FrameGeometry] = []
        body_masks: list[np.ndarray] = []
        for frame in range(16):
            cell = _frame_cell(output, frame)
            alpha = np.asarray(cell, dtype=np.uint8)[:, :, 3]
            geometry, body_mask = analyze_mask(
                alpha > ALPHA_THRESHOLD,
                frame=frame,
                source_frame=source_frames[frame],
                current_offset=offsets[frame],
                current_scale=scales[frame],
            )
            geometries.append(geometry)
            body_masks.append(body_mask)

        duplicate_signals = _duplicate_signals(body_masks)
        geometries = [
            FrameGeometry(**{**asdict(geometry), "components": geometry.components, "duplicate_signal": duplicate_signals[index]})
            for index, geometry in enumerate(geometries)
        ]

        registrations: list[Registration] = []
        clip_reports: list[dict[str, object]] = []
        clips = sheet.get("clips") or generated.get("clips") or {}
        for clip_name, clip in clips.items():
            if clip_filter and clip_name != clip_filter:
                continue
            frames = [int(value) for value in clip.get("frames", [])]
            if not frames:
                continue
            clip_registrations: list[Registration] = []
            pairs = list(zip(frames, frames[1:], strict=False))
            if clip.get("mode") == "loop" and len(frames) > 1:
                pairs.append((frames[-1], frames[0]))
            for from_frame, to_frame in pairs:
                registration = register_adjacent(
                    geometries[from_frame],
                    geometries[to_frame],
                    body_masks[from_frame],
                    body_masks[to_frame],
                )
                clip_registrations.append(registration)
                registrations.append(registration)
            report = propose_clip(clip_name, frames, geometries, clip_registrations)
            clip_reports.append(report)
            safe_name = clip_name.replace("/", "_")
            sheet_label = str(sheet.get("kind") or generated.get("sheet_index", audit_sheet_index))
            contact_path = output_dir / f"{character}-{sheet_label}-{safe_name}-contact.png"
            gif_path = output_dir / f"{character}-{sheet_label}-{safe_name}-current-vs-proposed.gif"
            render_contact_sheet(
                contact_path,
                source,
                output,
                source_grid,
                source_frames,
                report,
                geometries,
                (generated.get("source_column_edges"), generated.get("source_row_edges")),
                [frame["source_cell"] for frame in generated["frames"]]
                if all("source_cell" in frame for frame in generated.get("frames", []))
                and generated.get("frames")
                else None,
            )
            render_loop_gif(gif_path, output, report)
            visual_outputs.extend([serialize_receipt_path(contact_path), serialize_receipt_path(gif_path)])

        frame_records = []
        for geometry in geometries:
            frame_records.append(
                {
                    **asdict(geometry),
                    "audit": classify_frame_proposals(geometry.frame, clip_reports),
                }
            )
        receipt_sheets.append(
            {
                "sheet_index": int(generated.get("sheet_index", audit_sheet_index)),
                "authority": str(authority["authority"]),
                "curation": serialize_receipt_path(Path(authority["path"])),
                "curation_sha256": str(authority["sha256"]),
                "sheet_kind": sheet.get("kind"),
                "source": serialize_receipt_path(source_path),
                "source_sha256": sha256(source_path),
                "curation_sheet": {
                    "source_grid": source_grid,
                    "source_frames": source_frames,
                    "frame_offsets": offsets,
                    "frame_scales": scales,
                },
                "output": serialize_receipt_path(output_path),
                "output_sha256": sha256(output_path),
                "frames": frame_records,
                "registrations": [asdict(registration) for registration in registrations],
                "clips": clip_reports,
            }
        )

    curation_authorities = [
        {
            "authority": str(authority["authority"]),
            "path": serialize_receipt_path(Path(authority["path"])),
            "sha256": str(authority["sha256"]),
            "sheet_count": len(authority["sheets"]),  # type: ignore[arg-type]
        }
        for authority in authorities
    ]
    base_authority = next(authority for authority in curation_authorities if authority["authority"] == "base")
    receipt: dict[str, object] = {
        "schema": "ethic-brawl-sprite-frame-geometry/v1",
        "character": character,
        # Backward-compatible base fields remain while all canonical transform
        # authorities are now explicit below.
        "curation": base_authority["path"],
        "curation_sha256": base_authority["sha256"],
        "curation_authorities": curation_authorities,
        "generated_manifest": serialize_receipt_path(generated_manifest_path),
        "generated_manifest_sha256": sha256(generated_manifest_path),
        "analysis": {
            "alpha_threshold": ALPHA_THRESHOLD,
            "ground_fraction": GROUND_FRACTION,
            "body_center_band": [BODY_CENTER_TOP, BODY_CENTER_BOTTOM],
            "component_connectivity": 4,
            "line_detection": "border-connected long-thin components plus <=128px detached components within 8px of a cell edge and >=8px from the probable body",
            "auto_apply_policy": "none; safe-proposal is advisory until explicitly accepted/rebuilt/reviewed",
            "action_clip_authority": "generated manifest supplies runtime clip/addressing metadata; transforms remain canonical in animation-v2.actions.json",
        },
        "sheets": receipt_sheets,
        "visual_outputs": visual_outputs,
    }
    output_dir.mkdir(parents=True, exist_ok=True)
    receipt_path = output_dir / f"{character}-geometry-receipt.json"
    receipt_path.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    receipt["receipt"] = serialize_receipt_path(receipt_path)
    return receipt


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--character", required=True, help="Character slug, e.g. camus")
    parser.add_argument("--clip", help="Optional exact base clip name")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path(".ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/frame-geometry"),
        help="Repo-relative or absolute evidence directory",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    output_dir = args.output_dir if args.output_dir.is_absolute() else ROOT / args.output_dir
    receipt = audit_character(args.character, args.clip, output_dir)
    print(json.dumps({"character": receipt["character"], "receipt": receipt["receipt"], "visual_outputs": receipt["visual_outputs"]}, indent=2))


if __name__ == "__main__":
    main()
