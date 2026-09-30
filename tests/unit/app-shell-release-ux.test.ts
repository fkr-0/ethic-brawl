import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { createFightRuntime } from '@/app/fight-runtime';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import { describe, expect, it } from 'vitest';

function createHarness() {
  const appState = createInitialAppShellState();
  const fightRuntime = createFightRuntime();
  const input = {
    player1: createEmptyPlayerInput(),
    player2: createEmptyPlayerInput(),
  };
  const transitions: Array<{ scene: string; params?: Record<string, unknown> }> = [];
  const scenes = buildAppScenes(
    {
      fightRuntime,
      getLatestInput: () => input,
      transitionTo: async (scene, params) => {
        transitions.push({ scene, ...(params ? { params } : {}) });
        return true;
      },
    },
    appState
  );
  return { appState, fightRuntime, input, scenes, transitions };
}

function requireScene(scenes: ReturnType<typeof buildAppScenes>, name: string) {
  const scene = scenes.find((candidate) => candidate.name === name);
  if (!scene) throw new Error(`missing ${name} scene`);
  return scene;
}

describe('release app-shell integration', () => {
  it('resumes the same FightController state after pause instead of resetting the match', async () => {
    const { fightRuntime, scenes } = createHarness();
    const fight = requireScene(scenes, 'fight');
    const pause = requireScene(scenes, 'pause');

    await fight.enter();
    const state = fightRuntime.getState();
    if (!state) throw new Error('fight state missing');
    state.player1.x = 333;
    state.round.time = 42;

    await pause.enter();
    expect(fightRuntime.getState()?.isPaused).toBe(true);

    await fight.enter({ resume: true });
    expect(fightRuntime.getState()).toBe(state);
    expect(fightRuntime.getState()?.isPaused).toBe(false);
    expect(fightRuntime.getState()?.player1.x).toBe(333);
    expect(fightRuntime.getState()?.round.time).toBe(42);
  });

  it('does not repeatedly activate settings while the attack button is held', () => {
    const { appState, input, scenes } = createHarness();
    const settings = requireScene(scenes, 'settings');

    input.player1.attack = true;
    input.player1.attackPressed = true;
    settings.update(1);
    expect(appState.settings.skipStageIntro).toBe(true);

    input.player1.attackPressed = false;
    settings.update(1);
    expect(appState.settings.skipStageIntro).toBe(true);
  });

  it('gives character-select cancel exclusive ownership of a simultaneous confirm frame', () => {
    const { appState, input, scenes, transitions } = createHarness();
    const characterSelect = requireScene(scenes, 'character-select');

    appState.characterSelectPhase = 2;
    input.player1.cancel = true;
    input.player1.confirm = true;
    characterSelect.update(1);

    expect(appState.characterSelectPhase).toBe(1);
    expect(transitions).toEqual([]);
  });

  it('accepts two pause-menu direction press edges without requiring an intervening sampled release frame', async () => {
    const { appState, input, scenes } = createHarness();
    const pause = requireScene(scenes, 'pause');

    await pause.enter();
    input.player1.moveDown = true;
    input.player1.moveDownPressed = true;
    pause.update(1);
    expect(appState.pauseMenuIndex).toBe(1);

    // The physical key was released and re-pressed between two game updates:
    // held remains true, but the semantic pressed edge must still select again.
    input.player1.moveDownPressed = true;
    pause.update(1);
    expect(appState.pauseMenuIndex).toBe(2);
  });

  it('accepts repeated settings-tab press edges without requiring a sampled release frame', async () => {
    const { appState, input, scenes } = createHarness();
    const settings = requireScene(scenes, 'settings');

    await settings.enter();
    input.player1.moveRight = true;
    input.player1.moveRightPressed = true;
    settings.update(1);
    expect(appState.settings.menuTab).toBe('accessibility');

    input.player1.moveRightPressed = true;
    settings.update(1);
    expect(appState.settings.menuTab).toBe('keybindings');
  });
});
