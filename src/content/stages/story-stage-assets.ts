/// <reference types="vite/client" />

import arcologyEntranceThumbnailUrl from '../../../public/assets/stages/thumbnails/arcology_entrance.png?url';
import babylonThumbnailUrl from '../../../public/assets/stages/thumbnails/babylon.png?url';
import babylonPostapocalypseThumbnailUrl from '../../../public/assets/stages/thumbnails/babylon_postapocalypse.png?url';
import sprawlThumbnailUrl from '../../../public/assets/stages/thumbnails/sprawl.png?url';
import babylonPostapocalypseRuinSandstoneCircuitUrl from '../../../public/assets/stages/tiles/babylon_postapocalypse_ruin_sandstone_circuit.png?url';
import babylonZigguratStepUrl from '../../../public/assets/stages/tiles/babylon_ziggurat_step.png?url';
import sprawlHackerDenCablematUrl from '../../../public/assets/stages/tiles/sprawl_hacker_den_cablemat.png?url';
import sprawlRainMarketGridUrl from '../../../public/assets/stages/tiles/sprawl_rain_market_grid.png?url';
import sprawlTenementServiceConcreteUrl from '../../../public/assets/stages/tiles/sprawl_tenement_service_concrete.png?url';
import type { StoryStageId } from './story-stage-data';

export interface StoryStageVisualAssets {
  readonly thumbnailUrl?: string;
  readonly encounterTileUrls: readonly (string | null)[];
  readonly provenance: readonly {
    taskId: string;
    chronicleFileId: string;
    role: 'thumbnail' | 'tile';
  }[];
}

export const STORY_STAGE_VISUAL_ASSETS: Readonly<
  Partial<Record<StoryStageId, StoryStageVisualAssets>>
> = {
  babylon: {
    thumbnailUrl: babylonThumbnailUrl,
    encounterTileUrls: [null, null, babylonZigguratStepUrl],
    provenance: [
      {
        taskId: 'ETHIC-BRAWL-THUMB-01-BABYLON-20260914',
        chronicleFileId: 'file_00000000e50081f484c46271160814f6',
        role: 'thumbnail',
      },
      {
        taskId: 'ETHIC-BRAWL-TILE-03-BABYLON_ZIGGURAT_STEP-20260914',
        chronicleFileId: 'file_00000000bf1482108d4ef625f31ff0d7',
        role: 'tile',
      },
    ],
  },
  babylon_postapocalypse: {
    thumbnailUrl: babylonPostapocalypseThumbnailUrl,
    encounterTileUrls: [babylonPostapocalypseRuinSandstoneCircuitUrl, null, null],
    provenance: [
      {
        taskId: 'ETHIC-BRAWL-THUMB-02-BABYLON_POSTAPOCALYPSE-20260914',
        chronicleFileId: 'file_000000002e1881f4bb1feef6bac8a59d',
        role: 'thumbnail',
      },
      {
        taskId: 'ETHIC-BRAWL-TILE-04-RUIN_SANDSTONE_CIRCUIT-20260914',
        chronicleFileId: 'file_00000000bf3081f48930f3d2967691a0',
        role: 'tile',
      },
    ],
  },
  sprawl: {
    thumbnailUrl: sprawlThumbnailUrl,
    encounterTileUrls: [
      sprawlRainMarketGridUrl,
      sprawlHackerDenCablematUrl,
      sprawlTenementServiceConcreteUrl,
    ],
    provenance: [
      {
        taskId: 'ETHIC-BRAWL-THUMB-03-THE_SPRAWL-20260914',
        chronicleFileId: 'file_00000000ebac8210b57d60e33d137c0f',
        role: 'thumbnail',
      },
      {
        taskId: 'ETHIC-BRAWL-TILE-07-RAIN_MARKET_GRID-20260914',
        chronicleFileId: 'file_00000000906c82438314cf0e2673f743',
        role: 'tile',
      },
      {
        taskId: 'ETHIC-BRAWL-TILE-08-HACKER_DEN_CABLEMAT-20260914',
        chronicleFileId: 'file_00000000f91481f49b5d49f6f75f1933',
        role: 'tile',
      },
      {
        taskId: 'ETHIC-BRAWL-TILE-09-TENEMENT_SERVICE_CONCRETE-20260914',
        chronicleFileId: 'file_000000000be88243a00c1d3c15fd93a6',
        role: 'tile',
      },
    ],
  },
  arcology_entrance: {
    thumbnailUrl: arcologyEntranceThumbnailUrl,
    encounterTileUrls: [],
    provenance: [
      {
        taskId: 'ETHIC-BRAWL-THUMB-04-ARCOLOGY_ENTRANCE-20260914',
        chronicleFileId: 'file_0000000032948210a4c0d001934c8916',
        role: 'thumbnail',
      },
    ],
  },
};

export const STORY_STAGE_TILE_URLS = Object.freeze([
  ...new Set(
    Object.values(STORY_STAGE_VISUAL_ASSETS)
      .flatMap((entry) => entry?.encounterTileUrls ?? [])
      .filter((url): url is string => Boolean(url))
  ),
]);

export function getStoryStageThumbnailUrl(stageId: StoryStageId): string | null {
  return STORY_STAGE_VISUAL_ASSETS[stageId]?.thumbnailUrl ?? null;
}

export function getStoryStageEncounterTileUrl(
  stageId: StoryStageId,
  encounterIndex: number
): string | null {
  const tiles = STORY_STAGE_VISUAL_ASSETS[stageId]?.encounterTileUrls;
  if (!tiles) return null;

  const normalizedIndex = Math.floor(encounterIndex);
  if (!Number.isFinite(normalizedIndex) || normalizedIndex < 0) return null;
  return tiles[normalizedIndex] ?? null;
}
