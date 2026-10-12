import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { abandonLiveCampaignRun, startNewLiveCampaign } from '@/app/campaign-runtime';
import { TRAINING_FIGHT_RULES, createFightRuntime } from '@/app/fight-runtime';
import { getCharacter } from '@/content/characters/character-data';
import { getSpecialsForCharacter } from '@/content/specials/special-data';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import { createFightController, type PlayerInput } from '@/game/fight/fight-controller';
import { Fighter } from '@/game/fight/fighter';
import {
  buildTrainingViewModel,
  createTrainingProgress,
  observeTrainingProgress,
} from '@/game/training/training-model';
import { TRAINING_STAGE } from '@/game/stages/stage-system';
import { describe, expect, it } from 'vitest';

const EMPTY_FIGHT_INPUT: PlayerInput = {
  moveLeft: false,
  moveRight: false,
  moveUp: false,
  moveDown: false,
  jump: false,
  jumpPressed: false,
  attack: false,
  attackPressed: false,
  block: false,
  blockPressed: false,
  special: false,
  specialPressed: false,
};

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

describe('training practice loop', () => {
  it('routes the appended start-menu entry through one-fighter selection into Training Box', async () => {
    const { appState, fightRuntime, input, scenes, transitions } = createHarness();
    const start = requireScene(scenes, 'start');
    const characterSelect = requireScene(scenes, 'character-select');
    const fight = requireScene(scenes, 'fight');

    appState.startMenuIndex = 4;
    input.player1.confirm = true;
    start.update(1);
    expect(appState.gameMode).toBe('training');
    expect(transitions.at(-1)).toEqual({ scene: 'character-select' });

    input.player1.confirm = false;
    await characterSelect.enter();
    input.player1.confirm = true;
    characterSelect.update(1);
    expect(appState.pendingSelection.player1).toBe('camus');
    expect(appState.pendingSelection.player2).not.toBe(appState.pendingSelection.player1);
    expect(appState.characterSelectPhase).toBe(1);
    expect(transitions.at(-1)).toEqual({ scene: 'fight' });

    input.player1.confirm = false;
    await fight.enter();
    const state = fightRuntime.getState();
    expect(state?.rules.id).toBe(TRAINING_STAGE.id);
    expect(state?.rules).toEqual(expect.objectContaining(TRAINING_FIGHT_RULES));
    expect(fightRuntime.getPlayer2AIDifficulty()).toBe('easy');
  });

  it('holds the practice clock while standard duel clocks still advance', () => {
    const controller = createFightController();
    const player1 = new Fighter('training-p1', 'camus', 1, getCharacter('camus'), 240, 1);
    const player2 = new Fighter(
      'training-p2',
      'machiavelli',
      2,
      getCharacter('machiavelli'),
      720,
      1
    );
    controller.init(player1, player2, TRAINING_FIGHT_RULES);
    const trainingStart = controller.getState()?.round.time;
    controller.update(5000, EMPTY_FIGHT_INPUT, EMPTY_FIGHT_INPUT);
    expect(controller.getState()?.round.time).toBe(trainingStart);

    const standard = createFightController();
    standard.init(
      new Fighter('standard-p1', 'camus', 1, getCharacter('camus'), 240, 1),
      new Fighter('standard-p2', 'machiavelli', 2, getCharacter('machiavelli'), 720, 1)
    );
    const standardStart = standard.getState()?.round.time ?? 0;
    standard.update(1000, EMPTY_FIGHT_INPUT, EMPTY_FIGHT_INPUT);
    expect(standard.getState()?.round.time).toBeCloseTo(standardStart - 1);
  });

  it('auto-recovers a KO through FightRuntime reset and does not leak training rules into Versus', async () => {
    const { appState, fightRuntime, scenes } = createHarness();
    const fight = requireScene(scenes, 'fight');
    appState.gameMode = 'training';
    await fight.enter();

    fightRuntime.resolveMatchForTesting(1);
    expect(fightRuntime.getResult()).not.toBeNull();
    fight.update(1000 / 60);

    const recovered = fightRuntime.getState();
    expect(appState.trainingResetCount).toBe(1);
    expect(fightRuntime.getResult()).toBeNull();
    expect(recovered?.player1.health).toBe(recovered?.player1.stats.maxHealth);
    expect(recovered?.player2.health).toBe(recovered?.player2.stats.maxHealth);
    expect(recovered?.player1.x).toBe(TRAINING_STAGE.spawnPoints[0]?.x);
    expect(recovered?.player2.x).toBe(TRAINING_STAGE.spawnPoints[1]?.x);

    appState.gameMode = 'vs';
    await fight.enter();
    expect(fightRuntime.getState()?.rules.id).toBe('standard_duel');
    expect(fightRuntime.getState()?.rules.clockRuns).toBe(true);
    expect(fightRuntime.getPlayer2AIDifficulty()).toBe('medium');
  });

  it('clears training-only drill state when a non-training mode is selected', () => {
    const { appState, input, scenes } = createHarness();
    const start = requireScene(scenes, 'start');
    appState.trainingProgress.movement = true;
    appState.trainingProgress['perfect-block'] = true;
    appState.trainingResetCount = 4;
    appState.startMenuIndex = 0;
    input.player1.confirm = true;

    start.update(1);

    expect(appState.gameMode).toBe('vs');
    expect(appState.trainingProgress).toEqual(createTrainingProgress());
    expect(appState.trainingResetCount).toBe(0);
  });

  it('leaves Training state behind when Story is selected and restores campaign fight rules', async () => {
    const { appState, fightRuntime, input, scenes } = createHarness();
    const start = requireScene(scenes, 'start');
    const fight = requireScene(scenes, 'fight');

    appState.gameMode = 'training';
    appState.trainingProgress.movement = true;
    appState.trainingProgress['perfect-block'] = true;
    appState.trainingResetCount = 3;
    appState.startMenuIndex = 2;
    input.player1.confirm = true;

    start.update(1);

    expect(appState.gameMode).toBe('stage');
    expect(appState.trainingProgress).toEqual(createTrainingProgress());
    expect(appState.trainingResetCount).toBe(0);

    const campaignView = startNewLiveCampaign('camus', 'babylon');
    appState.campaignView = campaignView;
    appState.pendingSelection = {
      player1: campaignView.playerCharacter,
      player2: campaignView.opponent,
    };

    input.player1.confirm = false;
    try {
      await fight.enter();
      expect(fightRuntime.getState()?.rules.id).toBe('market_procession');
      expect(fightRuntime.getState()?.rules.clockRuns).toBe(true);
    } finally {
      abandonLiveCampaignRun();
    }
  });

  it('derives drill progress and fighter context from live combat and authored data', () => {
    const runtime = createFightRuntime();
    runtime.reset(
      { player1: 'camus', player2: 'machiavelli' },
      { fightRules: TRAINING_FIGHT_RULES }
    );
    const state = runtime.getState();
    if (!state) throw new Error('missing training state');

    let progress = createTrainingProgress();
    state.player1.moveVelocityX = 2;
    state.player1.lane = 0;
    state.player1.isRunning = true;
    state.player1.rollFrames = 10;
    state.player1.riposteFrames = 30;
    state.player1.confirmedRecoveryCancels = 1;
    progress = observeTrainingProgress(progress, state);

    expect(progress).toMatchObject({
      movement: true,
      'lane-jump': true,
      run: true,
      roll: true,
      'perfect-block': true,
      'chain-cancel': true,
    });

    const view = buildTrainingViewModel(state, progress);
    expect(view.stageName).toBe(TRAINING_STAGE.name);
    expect(view.fighterLabel).toContain(getCharacter('camus').subtitle);
    expect(view.partnerLabel).toContain(getCharacter('machiavelli').subtitle);
    expect(view.signatureSpecial.name).toBe(getCharacter('camus').special.name);
    expect(view.gimmick).toEqual({
      name: getCharacter('camus').gimmick.name,
      description: getCharacter('camus').gimmick.description,
    });
    expect(view.commandMoves.map((move) => move.id)).toEqual(
      getSpecialsForCharacter('camus')
        .slice(0, 4)
        .map((move) => move.id)
    );
    expect(view.drills.find((drill) => drill.id === 'perfect-block')?.detail).toContain(
      '30f riposte'
    );
  });

  it('records the actual confirmed-recovery cancel instead of inferring it from a combo count', () => {
    const fighter = new Fighter('training-cancel', 'camus', 1, getCharacter('camus'), 240, 1);
    expect(fighter.startAttack(0, 0)).toBe(true);
    const first = fighter.currentAttack;
    if (!first) throw new Error('missing first normal');

    for (let frame = 1; frame <= first.startup + first.active; frame++) {
      fighter.update(1000 / 60, frame);
    }
    fighter.markAttackOutcome('hit');
    fighter.bufferNormalAttack();
    let frame = first.startup + first.active;
    while (fighter.confirmedRecoveryCancels === 0 && frame < 120) {
      frame++;
      fighter.update(1000 / 60, frame);
    }

    expect(fighter.confirmedRecoveryCancels).toBe(1);
    expect(fighter.currentAttack?.id).not.toBe(first.id);
  });
});
