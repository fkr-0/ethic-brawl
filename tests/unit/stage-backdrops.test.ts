import { describe, expect, it } from 'vitest';
import {
  BACKDROP_FLOOR_TOP,
  BACKDROP_PIVOT_Y,
  BACKDROP_WIDTH,
  layoutStageBackdrop,
  resolveStageBackdrop,
} from '@/content/stages/stage-backdrops';

const VIEW_WIDTH = 960;

describe('stage backdrops', () => {
  it('uses the encounter floor, borrows art for unpainted stages and defaults to the Sprawl', () => {
    const sprawl = resolveStageBackdrop('sprawl', 0);
    expect(sprawl.floorUrl).not.toBe(resolveStageBackdrop('sprawl', 1).floorUrl);
    expect(resolveStageBackdrop('arcology_labs', 0)).toEqual(
      resolveStageBackdrop('arcology_entrance', 0)
    );
    const versus = resolveStageBackdrop(undefined, 0);
    expect(versus.farUrl).toBe(sprawl.farUrl);
    expect(versus.floorUrl).not.toBe(sprawl.floorUrl);
    expect(resolveStageBackdrop('babylon', 99).floorUrl).toBe(
      resolveStageBackdrop('babylon', 0).floorUrl
    );
  });

  it('never shows a layer edge, even beyond the normal camera range', () => {
    for (const cameraX of [-5000, 320, 480, 640, 5000]) {
      const layout = layoutStageBackdrop(cameraX, VIEW_WIDTH);
      const floorAt = (y: number) => layout.floorX + layout.floorShear * (y - BACKDROP_FLOOR_TOP);
      for (const x of [layout.farX, layout.nearX, floorAt(BACKDROP_FLOOR_TOP), floorAt(540)]) {
        expect(x).toBeLessThanOrEqual(0);
        expect(x + BACKDROP_WIDTH).toBeGreaterThanOrEqual(VIEW_WIDTH);
      }
    }
  });

  it('moves the far layer most, pins the floor under the front lane and can be held still', () => {
    const rest = layoutStageBackdrop(480, VIEW_WIDTH);
    const panned = layoutStageBackdrop(640, VIEW_WIDTH);
    expect(panned.farX - rest.farX).toBeGreaterThan(panned.nearX - rest.nearX);
    expect(panned.floorX).toBe(panned.farX);
    expect(panned.floorX + panned.floorShear * (BACKDROP_PIVOT_Y - BACKDROP_FLOOR_TOP)).toBeCloseTo(
      rest.floorX
    );
    expect(layoutStageBackdrop(640, VIEW_WIDTH, 0).farX).toBe(rest.farX);
  });
});
