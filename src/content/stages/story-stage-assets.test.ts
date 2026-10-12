import { describe, expect, it } from 'vitest';
import {
  STORY_STAGE_TILE_URLS,
  STORY_STAGE_VISUAL_ASSETS,
  getStoryStageEncounterTileUrl,
  getStoryStageThumbnailUrl,
} from './story-stage-assets';

describe('story stage visual assets', () => {
  it('exposes only Chronicle-backed assets and leaves missing stage art unset', () => {
    expect(getStoryStageThumbnailUrl('babylon')).toEqual(expect.any(String));
    expect(getStoryStageThumbnailUrl('arcology_labs')).toBeNull();
    expect(getStoryStageEncounterTileUrl('babylon', 2)).toEqual(expect.any(String));
    expect(getStoryStageEncounterTileUrl('babylon', 0)).toBeNull();
    expect(getStoryStageEncounterTileUrl('sprawl', -1)).toBeNull();
    expect(getStoryStageEncounterTileUrl('sprawl', Number.NaN)).toBeNull();
    expect(getStoryStageEncounterTileUrl('sprawl', Number.POSITIVE_INFINITY)).toBeNull();
    expect(getStoryStageEncounterTileUrl('arcology_penthouse', 0)).toBeNull();
  });

  it('maps every currently available Sprawl encounter to a distinct tile', () => {
    const sprawlTiles = [
      getStoryStageEncounterTileUrl('sprawl', 0),
      getStoryStageEncounterTileUrl('sprawl', 1),
      getStoryStageEncounterTileUrl('sprawl', 2),
    ];
    expect(sprawlTiles.every((url) => typeof url === 'string' && url.length > 0)).toBe(true);
    expect(new Set(sprawlTiles).size).toBe(3);
    expect(new Set(STORY_STAGE_TILE_URLS).size).toBe(5);
  });

  it('retains OCP task and Chronicle file provenance for every installed asset', () => {
    const provenance = Object.values(STORY_STAGE_VISUAL_ASSETS).flatMap(
      (entry) => entry?.provenance ?? []
    );

    expect(provenance).toEqual(
      expect.arrayContaining([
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
        {
          taskId: 'ETHIC-BRAWL-THUMB-04-ARCOLOGY_ENTRANCE-20260914',
          chronicleFileId: 'file_0000000032948210a4c0d001934c8916',
          role: 'thumbnail',
        },
      ])
    );
    expect(provenance).toHaveLength(9);
  });
});
