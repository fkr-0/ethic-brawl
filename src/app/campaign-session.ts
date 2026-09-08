import type { FightOutcomeSummary } from '@/app/app-shell/types';
import { getStoryRouteRewardIds } from '@/content/stages/story-route-runtime';
import {
  type CampaignFlowProgress,
  type CampaignProgress,
  type CampaignResumeScene,
  type PersistedFightProgress,
  clearCampaignProgress,
  loadSaveData,
  saveCampaignCompletion,
  saveCampaignProgress,
} from '@/core/storage/persistence';
import {
  type CampaignState,
  endCampaign,
  getCampaignFighterStats,
  getCampaignSnapshot,
  getCampaignState,
  restoreCampaignState,
} from '@/game/campaign';

export interface LiveCampaignSession {
  resumeScene: CampaignResumeScene;
  pendingFight: PersistedFightProgress | null;
  latestResult: FightOutcomeSummary | null;
  rewardItemId: string | null;
}

export interface SaveLiveCampaignOptions {
  pendingFight?: PersistedFightProgress | null;
  latestResult?: FightOutcomeSummary | null;
  rewardItemId?: string | null;
}

/** Persist the authoritative campaign-controller state at a stable scene boundary. */
export function saveLiveCampaignSession(
  resumeScene: CampaignResumeScene,
  options: SaveLiveCampaignOptions = {}
): boolean {
  const state = getCampaignState();
  const snapshot = getCampaignSnapshot();
  const stats = getCampaignFighterStats();
  if (!state || !snapshot || !stats || state.isComplete || !state.isActive) {
    return false;
  }

  const flow: CampaignFlowProgress = {
    formatVersion: 2,
    resumeScene,
    pendingFight: options.pendingFight ?? null,
    latestResult: options.latestResult ?? null,
    rewardItemId: options.rewardItemId ?? null,
  };
  if (!isCampaignFlowConsistent(state, flow)) {
    return false;
  }

  const progress: CampaignProgress = {
    currentStage: state.currentStageIndex + 1,
    playerLevel: state.playerStats.level,
    xp: state.playerStats.xp,
    xpToNextLevel: state.playerStats.xpToNextLevel,
    upgrades: state.playerStats.appliedUpgrades.map((upgrade) => upgrade.id),
    selectedCharacter: state.playerCharacter,
    maxHealth: stats.maxHealth,
    currentHealth: stats.health,
    stats: {
      strength: stats.strength,
      defense: stats.defense,
      agility: stats.agility,
      energy: stats.energy,
    },
    campaignSnapshot: snapshot,
    flow,
  };

  return saveCampaignProgress(progress);
}

/**
 * Restore a persisted live campaign. Legacy payloads are left intact rather than
 * being silently reinterpreted as the current Babylon snapshot schema.
 */
export function loadLiveCampaignSession(): LiveCampaignSession | null {
  const progress = loadSaveData().campaignProgress;
  if (!progress) {
    return null;
  }
  if (!isCampaignFlowProgress(progress.flow)) {
    return null;
  }

  if (!restoreCampaignState(progress.campaignSnapshot)) {
    clearCampaignProgress();
    return null;
  }

  const state = getCampaignState();
  if (!state?.isActive || state.isComplete) {
    clearCampaignProgress();
    return null;
  }
  if (!isCampaignFlowConsistent(state, progress.flow)) {
    clearCampaignProgress();
    return null;
  }

  return {
    resumeScene: progress.flow.resumeScene,
    pendingFight: progress.flow.pendingFight,
    latestResult: progress.flow.latestResult,
    rewardItemId: progress.flow.rewardItemId,
  };
}

/** Record a completed run in best scores and remove its resumable checkpoint. */
export function finalizeLiveCampaign(): boolean {
  const state = getCampaignState();
  if (!state?.isComplete) return false;

  return saveCampaignCompletion(
    {
      character: state.playerCharacter,
      score: state.finalScore,
      stage: state.stages.length,
      date: new Date().toISOString(),
    },
    state.claimedRewardIds
  );
}

function isCampaignFlowConsistent(state: CampaignState, flow: CampaignFlowProgress): boolean {
  const finalStageIndex = state.stages.length - 1;
  const onFinalStage = state.currentStageIndex === finalStageIndex;
  const latestWinner = flow.latestResult?.winner ?? null;
  const claimedRewards = state.claimedRewardIds;

  if (flow.resumeScene === 'stage-intro' || flow.resumeScene === 'fight') {
    return (
      !state.currentStageCleared &&
      flow.latestResult === null &&
      flow.rewardItemId === null &&
      claimedRewards.length === 0
    );
  }

  if (flow.resumeScene === 'results') {
    return (
      !state.currentStageCleared &&
      latestWinner === 2 &&
      flow.rewardItemId === null &&
      claimedRewards.length === 0
    );
  }

  if (flow.resumeScene === 'trial') {
    return (
      onFinalStage &&
      state.currentStageCleared &&
      latestWinner === 1 &&
      flow.rewardItemId === null &&
      claimedRewards.length === 0
    );
  }

  if (flow.resumeScene === 'upgrade') {
    const rewardItemId = flow.rewardItemId;
    const currentTrialId = state.stages[state.currentStageIndex]?.trial.id;
    return (
      onFinalStage &&
      state.currentStageCleared &&
      latestWinner === 1 &&
      typeof rewardItemId === 'string' &&
      getStoryRouteRewardIds(state.routeId).some((itemId) => itemId === rewardItemId) &&
      claimedRewards.length === 1 &&
      claimedRewards[0] === rewardItemId &&
      state.trialHistory.some(
        (entry) => entry.stageIndex === state.currentStageIndex && entry.trialId === currentTrialId
      )
    );
  }

  return false;
}

/** Explicitly abandon the current resumable campaign. */
export function abandonLiveCampaign(): boolean {
  const cleared = clearCampaignProgress();
  if (cleared) endCampaign(false);
  return cleared;
}

export function isPersistableCampaignState(state: CampaignState | null): state is CampaignState {
  return Boolean(state?.isActive && !state.isComplete);
}

function isCampaignFlowProgress(value: unknown): value is CampaignFlowProgress {
  if (!value || typeof value !== 'object') return false;
  const flow = value as Partial<CampaignFlowProgress>;
  if (flow.formatVersion !== 2) return false;
  const scenes = new Set<CampaignResumeScene>([
    'stage-intro',
    'fight',
    'trial',
    'upgrade',
    'results',
  ]);

  if (!flow.resumeScene || !scenes.has(flow.resumeScene)) return false;
  if (flow.pendingFight !== null && !isPersistedFightProgress(flow.pendingFight)) return false;
  if (flow.latestResult !== null && !isFightOutcomeSummary(flow.latestResult)) return false;
  if (flow.rewardItemId !== null && typeof flow.rewardItemId !== 'string') return false;
  return true;
}

function isPersistedFightProgress(value: unknown): value is PersistedFightProgress {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<PersistedFightProgress>;
  return (
    typeof result.perfect === 'boolean' &&
    Number.isFinite(result.maxCombo) &&
    Number.isFinite(result.timeBonus)
  );
}

function isFightOutcomeSummary(value: unknown): value is FightOutcomeSummary {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<FightOutcomeSummary>;
  return (
    (result.winner === 1 || result.winner === 2) &&
    Number.isFinite(result.rounds) &&
    Number.isFinite(result.totalTime) &&
    Number.isFinite(result.maxCombo) &&
    Number.isFinite(result.score) &&
    typeof result.perfect === 'boolean'
  );
}
