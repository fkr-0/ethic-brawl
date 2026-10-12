import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { createFightRuntime } from '@/app/fight-runtime';
import { STORAGE_KEYS } from '@/app/config';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import {
  createDefaultSaveData,
  getLocalVersusRecord,
  loadSaveData,
  recordLocalVersusResult,
} from '@/core/storage/persistence';
import { beforeEach, describe, expect, it } from 'vitest';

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

describe('local Versus replayability and truthful records', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('migrates old v2 saves with no local Versus history without fabricating records', () => {
    const legacy = createDefaultSaveData();
    const { localVersusRecords: _records, ...withoutVersusRecords } = legacy;
    withoutVersusRecords.bestScores = [
      { character: 'camus', score: 777, stage: 3, date: '2026-08-20T00:00:00.000Z' },
    ];
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(withoutVersusRecords));

    const loaded = loadSaveData();
    expect(loaded.localVersusRecords).toEqual([]);
    expect(loaded.bestScores).toEqual(withoutVersusRecords.bestScores);
  });

  it('keeps local matchup history separate from Story BestScore and only replaces a true best', () => {
    const first = recordLocalVersusResult('camus', 'kant', {
      winner: 1,
      score: 1500,
      maxCombo: 3,
      perfect: false,
    });
    const second = recordLocalVersusResult('camus', 'kant', {
      winner: 2,
      score: 1300,
      maxCombo: 5,
      perfect: true,
    });

    expect(first).toMatchObject({ previousBestScore: null, isNewBest: true });
    expect(second).toMatchObject({ previousBestScore: 1500, isNewBest: false });
    expect(getLocalVersusRecord('camus', 'kant')).toMatchObject({
      matches: 2,
      player1Wins: 1,
      player2Wins: 1,
      bestScore: 1500,
      bestScoreWinner: 1,
      maxCombo: 5,
      perfectWins: 1,
    });
    expect(loadSaveData().bestScores).toEqual([]);
  });

  it('offers rematch, change fighters, and main without duplicating fight setup', async () => {
    const { appState, fightRuntime, input, scenes, transitions } = createHarness();
    const fight = requireScene(scenes, 'fight');
    const results = requireScene(scenes, 'results');

    appState.gameMode = 'vs';
    appState.pendingSelection = { player1: 'camus', player2: 'kant' };
    await fight.enter();
    fightRuntime.resolveMatchForTesting(1);
    fight.update(1000 / 60);
    expect(transitions.at(-1)).toEqual({ scene: 'results' });
    expect(appState.latestVersusRecord?.record.matches).toBe(1);

    await results.enter();
    input.player1.confirm = true;
    results.update(1);
    expect(transitions.at(-1)).toEqual({ scene: 'fight' });
    expect(appState.latestResult).toBeNull();

    input.player1.confirm = false;
    await fight.enter();
    expect(fightRuntime.getResult()).toBeNull();
    expect(fightRuntime.getState()?.player1.character.id).toBe('camus');
    expect(fightRuntime.getState()?.player2.character.id).toBe('kant');

    appState.latestResult = {
      winner: 1,
      rounds: 2,
      totalTime: 10,
      maxCombo: 2,
      score: 1200,
      perfect: false,
    };
    await results.enter();
    appState.resultsMenuIndex = 1;
    input.player1.confirm = true;
    results.update(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(transitions.slice(-2)).toEqual([{ scene: 'start' }, { scene: 'character-select' }]);

    input.player1.confirm = false;
    await results.enter();
    appState.resultsMenuIndex = 2;
    input.player1.confirm = true;
    results.update(1);
    expect(transitions.at(-1)).toEqual({ scene: 'start' });
  });

  it('does not persist Training resets as local Versus records', async () => {
    const { appState, fightRuntime, scenes } = createHarness();
    const fight = requireScene(scenes, 'fight');
    appState.gameMode = 'training';
    appState.pendingSelection = { player1: 'camus', player2: 'kant' };
    await fight.enter();
    fightRuntime.resolveMatchForTesting(1);
    fight.update(1000 / 60);

    expect(getLocalVersusRecord('camus', 'kant')).toBeNull();
    expect(fightRuntime.getResult()).toBeNull();
    expect(appState.trainingResetCount).toBe(1);
  });
});
