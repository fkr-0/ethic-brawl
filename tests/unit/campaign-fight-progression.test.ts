import { createFightRuntime } from '@/app/fight-runtime';
import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { getCharacter } from '@/content/characters/character-data';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import {
  applyUpgrade,
  completeCurrentStage,
  getCampaignFighterStats,
  getCurrentStage,
  initCampaign,
  recordFightVictory,
} from '@/game/campaign';
import { UPGRADES } from '@/game/progression/upgrades';
import { energyStatToMaxEnergy } from '@/game/specials/runtime-state';
import { describe, expect, it } from 'vitest';

describe('campaign fight progression stat seam', () => {
  it('initializes the real player fighter from authoritative progression-adjusted stats', () => {
    const base = getCharacter('camus').baseStats;
    const progressed = {
      ...base,
      health: base.maxHealth + 20,
      maxHealth: base.maxHealth + 20,
      strength: base.strength + 3,
      agility: base.agility + 2,
      energy: base.energy + 4,
    };
    const runtime = createFightRuntime();

    runtime.reset({ player1: 'camus', player2: 'machiavelli' }, { player1Stats: progressed });

    const state = runtime.getState();
    expect(state?.player1.stats).toEqual(progressed);
    expect(state?.player1.health).toBe(progressed.maxHealth);
    expect(state?.player1.specialState.maxEnergy).toBe(energyStatToMaxEnergy(progressed.energy));
    expect(state?.player2.stats).toEqual(getCharacter('machiavelli').baseStats);
  });

  it('wires campaign-derived level progression into the next live Story encounter', async () => {
    const base = getCharacter('camus').baseStats;
    initCampaign({ playerCharacter: 'camus', difficulty: 'normal', randomizeOpponents: false });
    recordFightVictory({ perfect: true, maxCombo: 5, timeBonus: 0 });
    expect(completeCurrentStage()).toBe(true);
    expect(applyUpgrade(UPGRADES.stoic_endurance)?.id).toBe('stoic_endurance');
    const progressed = getCampaignFighterStats();
    const encounter = getCurrentStage();
    if (!progressed || !encounter) throw new Error('campaign progression state missing');

    const runtime = createFightRuntime();
    const appState = createInitialAppShellState();
    appState.gameMode = 'stage';
    appState.stageEncounterIndex = 1;
    appState.pendingSelection = { player1: 'camus', player2: encounter.opponent };
    const input = {
      player1: createEmptyPlayerInput(),
      player2: createEmptyPlayerInput(),
    };
    const fightScene = buildAppScenes(
      {
        fightRuntime: runtime,
        getLatestInput: () => input,
        transitionTo: async () => true,
      },
      appState
    ).find((scene) => scene.name === 'fight');
    if (!fightScene) throw new Error('fight scene missing');

    await fightScene.enter();

    expect(runtime.getState()?.player1.stats).toEqual(progressed);
    expect(runtime.getState()?.player1.stats.maxHealth).toBe(base.maxHealth + 20);
  });

  it('does not mutate canonical character data when applying a per-fight override', () => {
    const canonical = structuredClone(getCharacter('camus').baseStats);
    const runtime = createFightRuntime();

    runtime.reset(
      { player1: 'camus', player2: 'machiavelli' },
      {
        player1Stats: {
          ...canonical,
          health: canonical.maxHealth + 40,
          maxHealth: canonical.maxHealth + 40,
        },
      }
    );

    expect(getCharacter('camus').baseStats).toEqual(canonical);
  });
});
