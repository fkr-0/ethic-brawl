import type { Direction } from '@/game/fight/fighter-state';

const RUN_CLIP_IDS = new Set(['run', 'run_start_v2', 'run_v2', 'run_stop_v2']);
const RUN_FACING_VELOCITY_EPSILON = 0.05;

export interface SpriteFacingSource {
  facing: Direction;
  lastDirection: Direction | null;
  moveVelocityX: number;
  velocityX: number;
}

/**
 * Authored run sheets depict a forward run, so their visual facing follows the
 * direction of travel rather than the fighter's combat-facing direction.
 *
 * Other clips (including walk_backward_v2) stay combat-facing: their authored
 * poses already encode forward/backward locomotion relative to the opponent.
 */
export function resolveSpritePoseFacingRight(
  fighter: SpriteFacingSource,
  clipId: string | null | undefined
): boolean {
  const combatFacingRight = fighter.facing === 'right';
  if (!clipId || !RUN_CLIP_IDS.has(clipId)) {
    return combatFacingRight;
  }

  const signedVelocity = fighter.moveVelocityX + fighter.velocityX;
  if (Math.abs(signedVelocity) > RUN_FACING_VELOCITY_EPSILON) {
    return signedVelocity > 0;
  }

  if (fighter.lastDirection) {
    return fighter.lastDirection === 'right';
  }

  return combatFacingRight;
}
