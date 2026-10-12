import type { PlayerInput } from '@/core';

export interface TransientMenuState {
  storyMenuIndex: number;
  pauseMenuIndex: number;
  stageRewardPreviousLatch: boolean;
  stageRewardNextLatch: boolean;
}

export function updateStoryMenu(
  state: TransientMenuState,
  input: PlayerInput
): 'cancel' | 'resume' | 'new-run' | null {
  if ((input.moveUp || input.moveDown) && !state.stageRewardNextLatch) {
    state.storyMenuIndex = state.storyMenuIndex === 0 ? 1 : 0;
    state.stageRewardNextLatch = true;
  }
  if (!input.moveUp && !input.moveDown) state.stageRewardNextLatch = false;
  if (input.cancel || input.pause) return 'cancel';
  if (!input.confirm && !input.attackPressed) return null;
  return state.storyMenuIndex === 1 ? 'new-run' : 'resume';
}

export function updatePauseMenu(
  state: TransientMenuState,
  input: PlayerInput
): 'resume' | 'settings' | 'menu' | null {
  const moveUpEdge = input.moveUpPressed || (input.moveUp && !state.stageRewardPreviousLatch);
  const moveDownEdge = input.moveDownPressed || (input.moveDown && !state.stageRewardNextLatch);

  if (moveUpEdge) {
    state.pauseMenuIndex = (state.pauseMenuIndex + 2) % 3;
    state.stageRewardPreviousLatch = true;
  }
  if (!input.moveUp) state.stageRewardPreviousLatch = false;
  if (moveDownEdge) {
    state.pauseMenuIndex = (state.pauseMenuIndex + 1) % 3;
    state.stageRewardNextLatch = true;
  }
  if (!input.moveDown) state.stageRewardNextLatch = false;
  if (!input.confirm) return null;
  return state.pauseMenuIndex === 0 ? 'resume' : state.pauseMenuIndex === 1 ? 'settings' : 'menu';
}
