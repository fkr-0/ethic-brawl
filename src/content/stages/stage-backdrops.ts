/// <reference types="vite/client" />

import arcologyEntranceFarUrl from '../../../public/assets/stages/backdrops/arcology_entrance-far.webp?url';
import arcologyEntranceFloorUrl from '../../../public/assets/stages/backdrops/arcology_entrance-floor.webp?url';
import arcologyEntranceNearUrl from '../../../public/assets/stages/backdrops/arcology_entrance-near.webp?url';
import babylonFarUrl from '../../../public/assets/stages/backdrops/babylon-far.webp?url';
import babylonFloorUrl from '../../../public/assets/stages/backdrops/babylon-floor.webp?url';
import babylonFloor2Url from '../../../public/assets/stages/backdrops/babylon-floor-2.webp?url';
import babylonNearUrl from '../../../public/assets/stages/backdrops/babylon-near.webp?url';
import babylonPostapocalypseFarUrl from '../../../public/assets/stages/backdrops/babylon_postapocalypse-far.webp?url';
import babylonPostapocalypseFloorUrl from '../../../public/assets/stages/backdrops/babylon_postapocalypse-floor.webp?url';
import babylonPostapocalypseFloor0Url from '../../../public/assets/stages/backdrops/babylon_postapocalypse-floor-0.webp?url';
import babylonPostapocalypseNearUrl from '../../../public/assets/stages/backdrops/babylon_postapocalypse-near.webp?url';
import sprawlFarUrl from '../../../public/assets/stages/backdrops/sprawl-far.webp?url';
import sprawlFloorUrl from '../../../public/assets/stages/backdrops/sprawl-floor.webp?url';
import sprawlFloor0Url from '../../../public/assets/stages/backdrops/sprawl-floor-0.webp?url';
import sprawlFloor1Url from '../../../public/assets/stages/backdrops/sprawl-floor-1.webp?url';
import sprawlFloor2Url from '../../../public/assets/stages/backdrops/sprawl-floor-2.webp?url';
import sprawlNearUrl from '../../../public/assets/stages/backdrops/sprawl-near.webp?url';
import type { StoryStageId } from './story-stage-data';

/**
 * Painted parallax backdrops, split from the stage paintings by
 * `scripts/build-stage-backdrops.py`. Geometry constants must match that script.
 */
export const BACKDROP_FLOOR_TOP = 300;
export const BACKDROP_WIDTH = 1040;
/** Ground row that never moves: the front lane, so feet do not slide on the floor. */
export const BACKDROP_PIVOT_Y = 420;

/** Pixels a layer travels per pixel of camera movement away from the centre. */
const FAR_SPEED = 0.11;
const NEAR_SPEED = 0.03;

export interface StageBackdrop {
  readonly farUrl: string;
  readonly nearUrl: string;
  readonly floorUrl: string;
}

export interface StageBackdropLayout {
  farX: number;
  nearX: number;
  /** Left edge of the floor at BACKDROP_FLOOR_TOP. */
  floorX: number;
  /** Horizontal shift per row going down; keeps the far edge glued to the scene. */
  floorShear: number;
}

type StageBackdropArt = StageBackdrop & {
  readonly encounterFloorUrls: Readonly<Record<number, string>>;
};

const STAGE_BACKDROPS = {
  arcology_entrance: {
    farUrl: arcologyEntranceFarUrl,
    nearUrl: arcologyEntranceNearUrl,
    floorUrl: arcologyEntranceFloorUrl,
    encounterFloorUrls: {},
  },
  babylon: {
    farUrl: babylonFarUrl,
    nearUrl: babylonNearUrl,
    floorUrl: babylonFloorUrl,
    encounterFloorUrls: { 2: babylonFloor2Url },
  },
  babylon_postapocalypse: {
    farUrl: babylonPostapocalypseFarUrl,
    nearUrl: babylonPostapocalypseNearUrl,
    floorUrl: babylonPostapocalypseFloorUrl,
    encounterFloorUrls: { 0: babylonPostapocalypseFloor0Url },
  },
  sprawl: {
    farUrl: sprawlFarUrl,
    nearUrl: sprawlNearUrl,
    floorUrl: sprawlFloorUrl,
    encounterFloorUrls: { 0: sprawlFloor0Url, 1: sprawlFloor1Url, 2: sprawlFloor2Url },
  },
} satisfies Partial<Record<StoryStageId, StageBackdropArt>>;

/** Stages without a painting of their own borrow the closest one. */
const BORROWED_BACKDROPS: Partial<Record<StoryStageId, keyof typeof STAGE_BACKDROPS>> = {
  arcology_labs: 'arcology_entrance',
  arcology_penthouse: 'arcology_entrance',
};

function hasOwnBackdrop(stageId: StoryStageId): stageId is keyof typeof STAGE_BACKDROPS {
  return Object.hasOwn(STAGE_BACKDROPS, stageId);
}

/** Fights outside the story (versus, AI showcase) take place in the Sprawl. */
export function resolveStageBackdrop(
  stageId: StoryStageId | undefined,
  encounterIndex: number
): StageBackdrop {
  const source = stageId ?? 'sprawl';
  const key = hasOwnBackdrop(source) ? source : (BORROWED_BACKDROPS[source] ?? 'sprawl');
  const art: StageBackdropArt = STAGE_BACKDROPS[key];
  const encounterFloor = stageId === key ? art.encounterFloorUrls[encounterIndex] : undefined;
  return {
    farUrl: art.farUrl,
    nearUrl: art.nearUrl,
    floorUrl: encounterFloor ?? art.floorUrl,
  };
}

/**
 * The fighters' ground is fixed on screen, so a camera pan shows up as distant
 * layers following the camera and the floor tilting around the front lane.
 */
export function layoutStageBackdrop(
  cameraX: number,
  viewWidth: number,
  parallaxScale = 1
): StageBackdropLayout {
  const margin = (BACKDROP_WIDTH - viewWidth) / 2;
  const wanted = (cameraX - viewWidth / 2) * parallaxScale;
  // Never travel past the painted edge.
  const travel = Math.max(-margin, Math.min(margin, wanted * FAR_SPEED));
  return {
    farX: travel - margin,
    nearX: travel * (NEAR_SPEED / FAR_SPEED) - margin,
    floorX: travel - margin,
    floorShear: -travel / (BACKDROP_PIVOT_Y - BACKDROP_FLOOR_TOP),
  };
}
