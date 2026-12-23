#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["opencv-python-headless==5.1.0.95", "numpy"]
# ///
"""Split each painted stage scene into parallax layers.

Usage (repository root):
    uv run scripts/build-stage-backdrops.py [STAGE ...]

One 960x540 painting becomes three kinds of layer in
``public/assets/stages/backdrops/``:

* ``<stage>-far.webp``    opaque scene above the floor, near scenery painted out
* ``<stage>-near.webp``   the near scenery on its own, transparent elsewhere
* ``<stage>-floor.webp``  the painted ground, stretched to reach the back lane;
  ``<stage>-floor-<n>.webp`` has encounter n's 32px tile laid on it in perspective

The geometry constants must match ``src/content/stages/stage-backdrops.ts``.
"""

from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "public/assets/stages"
OUT = ART / "backdrops"

VIEW_HEIGHT = 540
FLOOR_TOP = 300  # screen row where the ground starts, just behind the back lane (320)
SCENE_WIDTH = 1040  # 960 plus room for the layers to travel
FLOOR_HEIGHT = VIEW_HEIGHT - FLOOR_TOP
VANISHING_ROWS = 60  # tile perspective vanishes this far above FLOOR_TOP
TILE_FRONT_SIZE = 128  # on-screen width of a tile at the bottom edge

# ground: painting row where the floor begins. near: rough outlines around the
# scenery that stands in front; GrabCut finds the exact edge inside each one.
STAGES: dict[str, dict] = {
    "babylon": {
        "ground": 446,
        "near": [
            [(0, 0), (125, 0), (110, 90), (215, 70), (245, 110), (245, 330), (250, 445), (0, 470)],
            [(745, 120), (860, 120), (865, 40), (960, 60), (960, 470), (735, 450)],
        ],
        "tiles": {2: "babylon_ziggurat_step"},
    },
    "babylon_postapocalypse": {
        "ground": 385,
        "near": [
            [(0, 0), (270, 0), (262, 280), (330, 320), (440, 400), (440, 450), (0, 540)],
            [(815, 390), (890, 200), (960, 190), (960, 460), (820, 450)],
        ],
        "tiles": {0: "babylon_postapocalypse_ruin_sandstone_circuit"},
    },
    "sprawl": {
        "ground": 432,
        "near": [
            [(0, 0), (250, 0), (240, 110), (420, 120), (420, 190), (250, 300), (295, 330), (240, 470), (0, 540)],
            [(590, 320), (650, 290), (660, 60), (740, 0), (960, 0), (960, 540), (600, 470)],
        ],
        "tiles": {
            0: "sprawl_rain_market_grid",
            1: "sprawl_hacker_den_cablemat",
            2: "sprawl_tenement_service_concrete",
        },
    },
    "arcology_entrance": {
        "ground": 385,
        "near": [[(800, 0), (960, 0), (960, 470), (860, 470), (855, 300), (900, 150), (790, 130)]],
        "tiles": {},
    },
}


def near_mask(image: np.ndarray, outlines: list) -> np.ndarray:
    kernel = np.ones((3, 3), np.uint8)
    result = np.zeros(image.shape[:2], np.uint8)
    for outline in outlines:
        inside = np.zeros_like(result)
        cv2.fillPoly(inside, [np.array(outline, np.int32)], 1)
        inner = [
            cv2.erode(inside, kernel, iterations=n, borderType=cv2.BORDER_CONSTANT, borderValue=1)
            for n in (22, 45)
        ]
        mask = np.where(inside > 0, cv2.GC_PR_BGD, cv2.GC_BGD).astype(np.uint8)
        mask[inner[0] > 0] = cv2.GC_PR_FGD
        mask[inner[1] > 0] = cv2.GC_FGD
        cv2.setRNGSeed(1)
        cv2.grabCut(image, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
        result |= ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)
    # Drop crumbs: they read as dirt once the layers move apart.
    count, labels, stats, _ = cv2.connectedComponentsWithStats(result)
    for index in range(1, count):
        if stats[index, cv2.CC_STAT_AREA] < 600:
            result[labels == index] = 0
    return result


def to_screen(image: np.ndarray, ground: int, height: int = VIEW_HEIGHT) -> np.ndarray:
    """Move the painting's ground line to FLOOR_TOP and stretch the ground below it."""
    scale = SCENE_WIDTH / image.shape[1]
    rows = np.arange(height, dtype=np.float32)
    stretch = (image.shape[0] - 1 - ground) / (VIEW_HEIGHT - 1 - FLOOR_TOP)
    source = np.where(rows < FLOOR_TOP, ground + (rows - FLOOR_TOP) / scale, ground + (rows - FLOOR_TOP) * stretch)
    columns = np.arange(SCENE_WIDTH, dtype=np.float32) / scale
    grid_x, grid_y = np.meshgrid(columns, source.astype(np.float32))
    return cv2.remap(image, grid_x, grid_y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def lay_tile(floor: np.ndarray, tile: np.ndarray) -> np.ndarray:
    """Pave the floor with a tile in perspective, keeping the painted light on it."""
    over = 4
    height, width = floor.shape[:2]
    rows = (np.arange(height * over) + 0.5) / over
    columns = (np.arange(width * over) + 0.5) / over - width / 2
    depth = (rows + VANISHING_ROWS) / (height + VANISHING_ROWS)
    size = tile.shape[0]
    u = columns[None, :] / (depth[:, None] * TILE_FRONT_SIZE) * size
    v = np.broadcast_to((2.2 / depth)[:, None] * size, u.shape)
    paved = tile[np.floor(v).astype(int) % size, np.floor(u).astype(int) % size].astype(np.float32)
    paved = cv2.resize(paved, (width, height), interpolation=cv2.INTER_AREA)
    light = cv2.GaussianBlur(floor.astype(np.float32), (0, 0), 9)
    # Fighters stand on this: keep the pattern readable but quieter than they are.
    relief = (paved / max(1.0, float(paved.mean()))) ** 0.55
    # Far rows blend back into the painting so the seam stays invisible.
    weight = np.clip(np.arange(height) / 70, 0, 1)[:, None, None] * 0.6
    return np.clip(floor * (1 - weight) + (light * relief * 0.85 + paved * 0.15) * weight, 0, 255).astype(np.uint8)


def write(name: str, image: np.ndarray, quality: int) -> None:
    cv2.imwrite(str(OUT / f"{name}.webp"), image, [cv2.IMWRITE_WEBP_QUALITY, quality])


def build(stage: str) -> str:
    spec = STAGES[stage]
    painting = cv2.imread(str(ART / "thumbnails" / f"{stage}.png"))
    mask = near_mask(painting, spec["near"])
    hole = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=3)
    plate = cv2.inpaint(painting, hole, 6, cv2.INPAINT_TELEA)

    plate = to_screen(plate, spec["ground"])
    write(f"{stage}-far", plate[:FLOOR_TOP], 84)

    floor = plate[FLOOR_TOP:]
    write(f"{stage}-floor", floor, 80)
    for encounter, tile in spec["tiles"].items():
        write(f"{stage}-floor-{encounter}", lay_tile(floor, cv2.imread(str(ART / "tiles" / f"{tile}.png"))), 80)

    alpha = cv2.GaussianBlur(cv2.erode(mask * 255, np.ones((3, 3), np.uint8)), (0, 0), 0.8)
    near = np.dstack([painting, alpha])
    write(f"{stage}-near", np.clip(to_screen(near, spec["ground"]), 0, 255), 84)
    return stage


def main() -> int:
    stages = sys.argv[1:] or list(STAGES)
    unknown = [stage for stage in stages if stage not in STAGES]
    if unknown:
        print(f"unknown stage: {', '.join(unknown)}", file=sys.stderr)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        for stage in pool.map(build, stages):
            print(f"built {stage}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
