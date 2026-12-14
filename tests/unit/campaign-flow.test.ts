import {
  abandonLiveCampaignRun,
  completeLiveCampaign,
  recordLiveCampaignDefeat,
  recordLiveCampaignVictory,
  resumeLiveCampaign,
  retryLiveCampaignEncounter,
  saveFightBoundary,
  startNewLiveCampaign,
  chooseLiveCampaignReward,
} from '@/app/campaign-runtime';
import { loadLiveCampaignSession, saveLiveCampaignSession } from '@/app/campaign-session';
import { STORAGE_KEYS } from '@/app/config';
import { getReleaseRosterIds } from '@/content/characters/release-roster';
import {
  STAGE_ONE_ENCOUNTERS,
  STAGE_ONE_REWARD_IDS,
} from '@/content/stages/stage-one-vertical-slice';
import {
  SAVE_VERSION,
  createDefaultSaveData,
  importSaveData,
  loadSaveData,
} from '@/core/storage/persistence';
import {
  applyUpgrade,
  claimCampaignReward,
  completeCurrentStage,
  getCampaignFighterStats,
  getCampaignSnapshot,
  getCampaignState,
  getCurrentStage,
  initCampaign,
  processTrialResult,
  recordFightVictory,
  restoreCampaignState,
} from '@/game/campaign';
import { generateStageTrial, scoreTrialOption } from '@/game/campaign/trial-controller';
import { UPGRADES } from '@/game/progression/upgrades';
import { afterEach, describe, expect, it, vi } from 'vitest';

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, String(value)),
  };
}

function requireLiveResume() {
  const view = resumeLiveCampaign();
  if (!view) throw new Error('expected a resumable live campaign');
  return view;
}

function victory(score = 1234) {
  return {
    winner: 1 as const,
    rounds: 2,
    totalTime: 45,
    maxCombo: 4,
    score,
    perfect: false,
  };
}

function defeat() {
  return {
    winner: 2 as const,
    rounds: 2,
    totalTime: 60,
    maxCombo: 2,
    score: 320,
    perfect: false,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Babylon campaign progression domain', () => {
  it('creates exactly the released three-encounter Babylon route with release-roster opponents', () => {
    initCampaign({ playerCharacter: 'camus', difficulty: 'normal', randomizeOpponents: false });

    const state = getCampaignState();
    expect(state).toMatchObject({ schemaVersion: 2, routeId: 'babylon', currentStageIndex: 0 });
    expect(state?.stages).toHaveLength(STAGE_ONE_ENCOUNTERS.length);
    expect(state?.stages.map((stage) => stage.opponent)).toEqual(
      STAGE_ONE_ENCOUNTERS.map((encounter) => encounter.enemyCharacterId)
    );
    expect(state?.stages.map((stage) => stage.difficulty)).toEqual(['easy', 'medium', 'hard']);

    const releaseRoster = new Set(getReleaseRosterIds());
    expect(state?.stages.every((stage) => releaseRoster.has(stage.opponent))).toBe(true);
  });

  it('keeps all coded protagonists valid while random campaign opponents stay in the 13-fighter release set', () => {
    initCampaign({ playerCharacter: 'nietzsche', difficulty: 'hard', randomizeOpponents: true });
    const state = getCampaignState();
    const releaseRoster = new Set(getReleaseRosterIds());

    expect(state?.playerCharacter).toBe('nietzsche');
    expect(state?.stages).toHaveLength(3);
    expect(state?.stages.every((stage) => releaseRoster.has(stage.opponent))).toBe(true);
    expect(state?.stages.map((stage) => stage.difficulty)).toEqual(['medium', 'hard', 'hard']);
  });

  it('selects and scores authored trials deterministically without consuming Math.random', () => {
    vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('campaign trial generation consumed nondeterministic randomness');
    });

    const first = generateStageTrial('neon_streets', 0);
    const firstAgain = generateStageTrial('neon_streets', 0);
    const logic = generateStageTrial('data_cathedral', 1);
    const accusation = generateStageTrial('philosophers_throne', 2);

    expect(firstAgain).toEqual(first);
    expect(first.type).toBe('moral_dilemma');
    expect(logic.type).toBe('logic_puzzle');
    expect(accusation.type).toBe('accusation');

    const correct = scoreTrialOption(logic.correctOption ?? '', logic);
    const wrongId = logic.options.find((option) => option.id !== logic.correctOption)?.id;
    expect(correct?.score).toBe(logic.points.correct);
    expect(scoreTrialOption(wrongId ?? '', logic)?.score).toBe(logic.points.partial);
  });

  it('uses canonical XP thresholds and applies canonical upgrades to fighter stats', () => {
    initCampaign({ playerCharacter: 'camus', difficulty: 'normal', randomizeOpponents: false });
    const baseStats = getCampaignFighterStats();
    if (!baseStats) throw new Error('campaign stats missing');

    recordFightVictory({ perfect: true, maxCombo: 5, timeBonus: 0 });
    expect(getCampaignState()?.playerStats).toMatchObject({
      level: 2,
      xp: 0,
      xpToNextLevel: 200,
      totalXP: 150,
      totalFightsWon: 1,
      maxComboAchieved: 5,
    });

    expect(applyUpgrade(UPGRADES.stoic_endurance)?.id).toBe('stoic_endurance');
    const upgradedStats = getCampaignFighterStats();
    expect(upgradedStats?.maxHealth).toBe(baseStats.maxHealth + 20);
    expect(upgradedStats?.health).toBe(upgradedStats?.maxHealth);
    expect(applyUpgrade(UPGRADES.stoic_endurance)).toBeNull();
  });

  it('makes fight, trial, reward and stage-completion transitions idempotent under re-entry', () => {
    initCampaign({ playerCharacter: 'camus', difficulty: 'normal', randomizeOpponents: false });
    recordFightVictory({ perfect: false, maxCombo: 4, timeBonus: 0 });
    const afterWin = getCampaignSnapshot();
    recordFightVictory({ perfect: false, maxCombo: 99, timeBonus: 999 });
    expect(getCampaignSnapshot()).toEqual(afterWin);

    const stage = getCurrentStage();
    if (!stage) throw new Error('stage missing');
    const option = stage.trial.options[0];
    if (!option) throw new Error('trial option missing');
    const scored = scoreTrialOption(option.id, stage.trial);
    if (!scored) throw new Error('trial score missing');
    const result = {
      trialId: stage.trial.id,
      stageIndex: 0,
      selectedOption: scored.selectedOption,
      score: scored.score,
      stance: scored.stance,
      consequence: scored.consequence,
      timestamp: 0,
    };

    processTrialResult(result);
    const afterTrial = getCampaignSnapshot();
    processTrialResult(result);
    expect(getCampaignSnapshot()).toEqual(afterTrial);

    const reward = STAGE_ONE_REWARD_IDS[0];
    const otherReward = STAGE_ONE_REWARD_IDS[1];
    if (!reward || !otherReward) throw new Error('Babylon rewards missing');
    expect(claimCampaignReward(reward, STAGE_ONE_REWARD_IDS)).toBe(true);
    expect(claimCampaignReward(reward, STAGE_ONE_REWARD_IDS)).toBe(true);
    expect(claimCampaignReward(otherReward, STAGE_ONE_REWARD_IDS)).toBe(false);
    expect(getCampaignState()?.claimedRewardIds).toEqual([reward]);

    expect(completeCurrentStage()).toBe(true);
    expect(completeCurrentStage()).toBe(false);
    expect(getCampaignState()?.currentStageIndex).toBe(1);
  });

  it('round-trips versioned campaign snapshots without excluding developer/direct protagonists', () => {
    initCampaign({ playerCharacter: 'nietzsche', difficulty: 'normal', randomizeOpponents: false });
    recordFightVictory({ perfect: false, maxCombo: 4, timeBonus: 0 });
    const snapshot = getCampaignSnapshot();

    initCampaign({ playerCharacter: 'kant', difficulty: 'hard', randomizeOpponents: false });
    expect(restoreCampaignState(snapshot)).toBe(true);
    expect(getCampaignState()).toMatchObject({
      schemaVersion: 2,
      routeId: 'babylon',
      playerCharacter: 'nietzsche',
      currentStageIndex: 0,
      currentStageCleared: true,
    });

    expect(restoreCampaignState({ ...snapshot, schemaVersion: 1 })).toBe(false);
    expect(restoreCampaignState({ broken: true })).toBe(false);
    expect(getCampaignState()?.playerCharacter).toBe('nietzsche');
  });
});

describe('campaign persistence and live orchestration', () => {
  it('migrates v1 save defaults without destroying legacy campaign payloads', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    const legacyCampaign = {
      currentStage: 2,
      playerLevel: 3,
      xp: 20,
      xpToNextLevel: 300,
      upgrades: ['iron_will'],
      selectedCharacter: 'camus',
      maxHealth: 100,
      currentHealth: 80,
      stats: { strength: 10, defense: 10, agility: 10, energy: 10 },
    };
    const v1 = {
      ...createDefaultSaveData(),
      version: 1,
      campaignProgress: legacyCampaign,
    };
    Reflect.deleteProperty(v1, 'unlockedItems');
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(v1));

    const loaded = loadSaveData();
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.unlockedItems).toEqual([]);
    expect(loaded.campaignProgress).toMatchObject(legacyCampaign);
    expect(loadLiveCampaignSession()).toBeNull();

    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.PROGRESS) ?? '{}')).toMatchObject({
      format: 1,
      version: 1,
      data: { version: SAVE_VERSION, campaignProgress: legacyCampaign },
    });
    expect(localStorage.getItem(`${STORAGE_KEYS.PROGRESS}.backup`)).toBe(JSON.stringify(v1));
  });

  it('persists and restores the same authoritative v2 scene boundary after a simulated restart', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    startNewLiveCampaign('camus');
    expect(saveFightBoundary()).toBe(true);
    recordLiveCampaignVictory(victory(1000));
    expect(saveFightBoundary()).toBe(true);
    recordLiveCampaignVictory(victory(2000));
    expect(saveFightBoundary()).toBe(true);
    recordLiveCampaignVictory(victory(3000));

    expect(
      saveLiveCampaignSession('trial', {
        pendingFight: { perfect: false, maxCombo: 4, timeBonus: 0 },
        latestResult: victory(),
      })
    ).toBe(true);

    initCampaign({ playerCharacter: 'kant', difficulty: 'hard', randomizeOpponents: false });
    const session = loadLiveCampaignSession();
    expect(session).toMatchObject({
      resumeScene: 'trial',
      pendingFight: { maxCombo: 4 },
      latestResult: { winner: 1, score: 1234 },
      rewardItemId: null,
    });
    expect(getCampaignState()).toMatchObject({
      playerCharacter: 'camus',
      currentStageIndex: 2,
      currentStageCleared: true,
    });
  });

  it('clears malformed current-schema checkpoints but leaves older incompatible checkpoints untouched', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    const malformed = createDefaultSaveData();
    malformed.campaignProgress = {
      currentStage: 99,
      playerLevel: 999,
      xp: 1,
      xpToNextLevel: 1,
      upgrades: ['not-real'],
      selectedCharacter: 'not-a-character',
      maxHealth: 1,
      currentHealth: 1,
      stats: { strength: 1, defense: 1, agility: 1, energy: 1 },
      campaignSnapshot: { broken: true },
      flow: {
        formatVersion: 2,
        resumeScene: 'trial',
        pendingFight: null,
        latestResult: null,
        rewardItemId: null,
      },
    };
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(malformed));
    expect(loadLiveCampaignSession()).toBeNull();
    expect(loadSaveData().campaignProgress).toBeNull();

    const legacy = createDefaultSaveData();
    const currentProgress = malformed.campaignProgress;
    if (!currentProgress) throw new Error('malformed fixture unexpectedly lost campaign progress');
    const legacyProgress = structuredClone(currentProgress);
    Reflect.deleteProperty(legacyProgress, 'flow');
    legacy.campaignProgress = {
      ...legacyProgress,
      campaignSnapshot: { historical: true },
    };
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(legacy));
    expect(loadLiveCampaignSession()).toBeNull();
    expect(loadSaveData().campaignProgress).toMatchObject({
      campaignSnapshot: { historical: true },
    });
  });

  it('runs start -> three wins -> trial/reward -> upgrade -> terminal archive and remains idempotent', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    let view = startNewLiveCampaign('camus');
    expect(view).toMatchObject({ scene: 'stage-intro', encounterIndex: 0, encounterWins: 0 });
    expect(resumeLiveCampaign()).toMatchObject({ scene: 'stage-intro', encounterIndex: 0 });

    expect(saveFightBoundary()).toBe(true);
    let advance = recordLiveCampaignVictory(victory(1000));
    expect(advance.scene).toBe('stage-intro');
    view = requireLiveResume();
    expect(view).toMatchObject({ encounterIndex: 1, encounterWins: 1, latestResult: null });

    expect(saveFightBoundary()).toBe(true);
    advance = recordLiveCampaignVictory(victory(2000));
    expect(advance.scene).toBe('stage-intro');
    view = requireLiveResume();
    expect(view).toMatchObject({ encounterIndex: 2, encounterWins: 2 });

    expect(saveFightBoundary()).toBe(true);
    advance = recordLiveCampaignVictory(victory(3000));
    expect(advance.scene).toBe('trial');
    view = requireLiveResume();
    expect(view).toMatchObject({ scene: 'trial', encounterIndex: 2, encounterWins: 3 });
    expect(() => completeLiveCampaign(null)).toThrow(/not reachable from trial/);

    const reward = STAGE_ONE_REWARD_IDS[0];
    if (!reward) throw new Error('Babylon reward missing');
    expect(() => chooseLiveCampaignReward(reward, victory(9999))).toThrow(/stale fight result/);
    expect(getCampaignState()?.claimedRewardIds).toEqual([]);
    view = chooseLiveCampaignReward(reward, victory(3000));
    expect(view).toMatchObject({ scene: 'upgrade', rewardItemId: reward });
    expect(chooseLiveCampaignReward(reward, victory(3000)).rewardItemId).toBe(reward);
    expect(getCampaignState()?.trialHistory).toHaveLength(1);
    expect(getCampaignState()?.claimedRewardIds).toEqual([reward]);

    const upgradeId = view.upgradeChoices[0]?.id ?? null;
    const complete = completeLiveCampaign(upgradeId);
    expect(complete).toMatchObject({ isActive: false, isComplete: true, currentStageIndex: 2 });
    expect(resumeLiveCampaign()).toBeNull();

    const persisted = loadSaveData();
    expect(persisted.campaignProgress).toBeNull();
    expect(persisted.unlockedItems).toEqual([reward]);
    expect(persisted.bestScores.filter((entry) => entry.character === 'camus')).toHaveLength(1);

    expect(completeLiveCampaign(upgradeId)).toMatchObject({ isComplete: true });
    const replayed = loadSaveData();
    expect(replayed.unlockedItems).toEqual([reward]);
    expect(replayed.bestScores.filter((entry) => entry.character === 'camus')).toHaveLength(1);
  });

  it('defines defeat/retry without granting progression and new-run replacement without reward leakage', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    startNewLiveCampaign('camus');
    expect(saveFightBoundary()).toBe(true);
    const loss = recordLiveCampaignDefeat(defeat());
    expect(loss.scene).toBe('results');
    expect(getCampaignState()?.playerStats.totalFightsWon).toBe(0);
    expect(getCampaignState()?.playerStats.totalXP).toBe(0);
    expect(resumeLiveCampaign()).toMatchObject({ scene: 'results', latestResult: { winner: 2 } });

    expect(retryLiveCampaignEncounter()).toMatchObject({ scene: 'stage-intro' });
    expect(retryLiveCampaignEncounter()).toMatchObject({ scene: 'stage-intro' });
    expect(getCampaignState()).toMatchObject({ currentStageIndex: 0, currentStageCleared: false });
    expect(getCampaignState()?.claimedRewardIds).toEqual([]);

    expect(abandonLiveCampaignRun()).toBe(true);
    expect(getCampaignState()).toMatchObject({ isActive: false, isComplete: false });
    expect(loadSaveData().campaignProgress).toBeNull();

    startNewLiveCampaign('kant');
    expect(getCampaignState()).toMatchObject({ playerCharacter: 'kant', currentStageIndex: 0 });
    expect(getCampaignState()?.playerStats).toMatchObject({ totalXP: 0, totalFightsWon: 0 });
    expect(getCampaignState()?.claimedRewardIds).toEqual([]);
  });

  it('does not advance a second encounter when the same victory callback is replayed', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    startNewLiveCampaign('camus');
    expect(saveFightBoundary()).toBe(true);

    expect(recordLiveCampaignVictory(victory(1000))).toMatchObject({ scene: 'stage-intro' });
    const afterFirst = getCampaignSnapshot();
    expect(afterFirst).toMatchObject({ currentStageIndex: 1, currentStageCleared: false });

    expect(recordLiveCampaignVictory(victory(1000))).toMatchObject({ scene: 'stage-intro' });
    expect(getCampaignSnapshot()).toEqual(afterFirst);
    expect(getCampaignState()?.playerStats.totalFightsWon).toBe(1);
  });

  it('clears an impossible current flow boundary while preserving unrelated save data', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    startNewLiveCampaign('camus');
    const data = loadSaveData();
    if (!data.campaignProgress?.flow) throw new Error('current campaign flow missing');
    data.settings.masterVolume = 0.25;
    data.bestScores = [
      { character: 'kant', score: 777, stage: 3, date: '2026-08-20T00:00:00.000Z' },
    ];
    data.campaignProgress.flow = {
      ...data.campaignProgress.flow,
      resumeScene: 'trial',
      latestResult: victory(),
    };
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(data));

    expect(loadLiveCampaignSession()).toBeNull();
    const preserved = loadSaveData();
    expect(preserved.campaignProgress).toBeNull();
    expect(preserved.settings.masterVolume).toBe(0.25);
    expect(preserved.bestScores).toEqual(data.bestScores);
  });

  it('rejects future save imports instead of silently downgrading them', () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const future = { ...createDefaultSaveData(), version: SAVE_VERSION + 1 };
    expect(importSaveData(JSON.stringify(future))).toBe(false);
    expect(error).toHaveBeenCalledOnce();
    expect(localStorage.getItem(STORAGE_KEYS.PROGRESS)).toBeNull();
  });
});
