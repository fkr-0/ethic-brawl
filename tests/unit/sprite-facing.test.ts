import { resolveSpritePoseFacingRight } from '@/render/sprite-facing';
import { describe, expect, it } from 'vitest';

function fighterFacing(
  overrides: Partial<Parameters<typeof resolveSpritePoseFacingRight>[0]> = {}
): Parameters<typeof resolveSpritePoseFacingRight>[0] {
  return {
    facing: 'right',
    lastDirection: null,
    moveVelocityX: 0,
    velocityX: 0,
    ...overrides,
  };
}

describe('sprite facing', () => {
  it('orients forward run sheets from actual horizontal travel', () => {
    expect(
      resolveSpritePoseFacingRight(
        fighterFacing({ facing: 'right', moveVelocityX: -7, lastDirection: 'left' }),
        'run_v2'
      )
    ).toBe(false);
    expect(
      resolveSpritePoseFacingRight(
        fighterFacing({ facing: 'left', moveVelocityX: 7, lastDirection: 'right' }),
        'run_start_v2'
      )
    ).toBe(true);
  });

  it('keeps the run-stop pose aligned with the final run direction after velocity settles', () => {
    expect(
      resolveSpritePoseFacingRight(
        fighterFacing({ facing: 'right', lastDirection: 'left' }),
        'run_stop_v2'
      )
    ).toBe(false);
  });

  it('leaves non-run animation orientation tied to combat facing', () => {
    expect(
      resolveSpritePoseFacingRight(
        fighterFacing({ facing: 'right', moveVelocityX: -3, lastDirection: 'left' }),
        'walk_backward_v2'
      )
    ).toBe(true);
    expect(
      resolveSpritePoseFacingRight(
        fighterFacing({ facing: 'left', moveVelocityX: 5, lastDirection: 'right' }),
        'attack_1'
      )
    ).toBe(false);
  });

  it('falls back to combat facing when a stopped run has no remembered direction', () => {
    expect(resolveSpritePoseFacingRight(fighterFacing({ facing: 'left' }), 'run')).toBe(false);
  });
});
