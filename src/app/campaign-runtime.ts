import type { FightOutcomeSummary } from '@/app/app-shell/types';
import {
  getFurthestUnlockedStoryRoute,
  getStoryRouteEncounter,
  getStoryRouteEncounters,
  getStoryRouteRewardIds,
} from '@/content/stages/story-route-runtime';
import { getStoryStage, type StoryStageId } from '@/content/stages/story-stage-data';
import { getConvictionFlavor } from '@/content/stages/story-stage-depth';
import { getCharacter, type CharacterId } from '@/content/characters/character-data';
import type { ItemId } from '@/content/items/item-data';
import type { StageIntroViewModel } from '@/ui/screens/app-shell-renderers';
import { loadSaveData } from '@/core/storage/persistence';
import {
  abandonLiveCampaign,
  finalizeLiveCampaign,
  loadLiveCampaignSession,
  saveLiveCampaignSession,
} from './campaign-session';
import {
  applyUpgrade,
  claimCampaignReward,
  completeCurrentStage,
  getCampaignFighterStats,
  getCampaignState,
  getCurrentStage,
  getUpgradeChoices,
  handleFightDefeat,
  initCampaign,
  processTrialResult,
  recordFightVictory,
  retryStage,
  type CampaignState,
  type TrialDefinition,
} from '@/game/campaign';
import type { FighterStats } from '@/game';
import { scoreTrialOption } from '@/game/campaign/trial-controller';

export type LiveCampaignScene = 'stage-intro' | 'fight' | 'trial' | 'upgrade' | 'results';

export interface LiveCampaignView {
  scene: LiveCampaignScene;
  routeId: StoryStageId;
  stageIntro: StageIntroViewModel;
  fightRules: StoryRouteFightRules;
  rewardItemIds: readonly ItemId[];
  arenaTheme: 'babylon' | 'neon_arena';
  philosophicalTheme: string;
  coreQuestion: string;
  playerConvictionFlavor: string;
  opponentConvictionFlavor: string;
  preFightDialogue: readonly { speaker: string; text: string }[];
  combatCommentary: readonly string[];
  postFightVerdict: string;
  playerCharacter: CharacterId;
  encounterIndex: number;
  encounterWins: number;
  opponent: CharacterId;
  latestResult: FightOutcomeSummary | null;
  rewardItemId: ItemId | null;
  trial: TrialDefinition;
  upgradeChoices: CampaignUpgradeChoice[];
}

function sameFightOutcome(left: FightOutcomeSummary, right: FightOutcomeSummary): boolean {
  return (
    left.winner === right.winner &&
    left.rounds === right.rounds &&
    left.totalTime === right.totalTime &&
    left.maxCombo === right.maxCombo &&
    left.score === right.score &&
    left.perfect === right.perfect
  );
}

function requirePersistedLiveBoundary() {
  const session = loadLiveCampaignSession();
  if (!session) throw new Error('No resumable Babylon campaign boundary');
  return session;
}

type StoryRouteFightRules = ReturnType<typeof getStoryRouteEncounter>['mode']['fightRules'];

export interface CampaignUpgradeChoice {
  id: string;
  name: string;
  description: string;
}

export interface CampaignAdvanceResult {
  scene: LiveCampaignScene;
  state: CampaignState;
}

export function startNewLiveCampaign(
  playerCharacter: CharacterId,
  routeId: StoryStageId = getFurthestUnlockedStoryRoute(loadSaveData().unlockedItems)
): LiveCampaignView {
  initCampaign({
    playerCharacter,
    difficulty: 'normal',
    randomizeOpponents: false,
    routeId,
  });
  if (!saveLiveCampaignSession('stage-intro')) {
    throw new Error('Failed to persist new Babylon campaign');
  }
  return requireLiveView('stage-intro', null, null);
}

export function resumeLiveCampaign(): LiveCampaignView | null {
  const session = loadLiveCampaignSession();
  if (!session) return null;
  const state = requireCampaignState();
  const rewardItemId = isRewardItemId(session.rewardItemId, state.routeId)
    ? session.rewardItemId
    : null;
  return requireLiveView(session.resumeScene, session.latestResult, rewardItemId);
}

export function saveFightBoundary(): boolean {
  return saveLiveCampaignSession('fight');
}

/** Progression-adjusted stats used by the next authoritative FightRuntime reset. */
export function getLiveCampaignFighterStats(): FighterStats | null {
  return getCampaignFighterStats();
}

export function recordLiveCampaignVictory(result: FightOutcomeSummary): CampaignAdvanceResult {
  const boundary = requirePersistedLiveBoundary();
  if (boundary.resumeScene !== 'fight') {
    return { scene: boundary.resumeScene, state: requireCampaignState() };
  }
  recordFightVictory({
    perfect: result.perfect,
    maxCombo: result.maxCombo,
    timeBonus: deterministicTimeBonus(result.totalTime),
  });
  const state = requireCampaignState();
  if (state.currentStageIndex < state.stages.length - 1) {
    if (!completeCurrentStage()) throw new Error('Cleared Babylon encounter could not advance');
    if (!saveLiveCampaignSession('stage-intro', { latestResult: null })) {
      throw new Error('Failed to persist advanced Babylon encounter');
    }
    return { scene: 'stage-intro', state: requireCampaignState() };
  }

  if (!saveLiveCampaignSession('trial', { latestResult: result })) {
    throw new Error('Failed to persist Babylon clear trial boundary');
  }
  return { scene: 'trial', state };
}

export function recordLiveCampaignDefeat(result: FightOutcomeSummary): CampaignAdvanceResult {
  const boundary = requirePersistedLiveBoundary();
  if (boundary.resumeScene !== 'fight') {
    return { scene: boundary.resumeScene, state: requireCampaignState() };
  }
  handleFightDefeat();
  const state = requireCampaignState();
  if (!saveLiveCampaignSession('results', { latestResult: result })) {
    throw new Error('Failed to persist Babylon defeat boundary');
  }
  return { scene: 'results', state };
}

export function retryLiveCampaignEncounter(): CampaignAdvanceResult {
  const boundary = requirePersistedLiveBoundary();
  if (boundary.resumeScene !== 'results') {
    return { scene: boundary.resumeScene, state: requireCampaignState() };
  }
  if (boundary.latestResult?.winner !== 2) {
    throw new Error('Babylon retry requires a persisted defeat result');
  }
  retryStage();
  const state = requireCampaignState();
  if (!saveLiveCampaignSession('stage-intro')) {
    throw new Error('Failed to persist Babylon retry boundary');
  }
  return { scene: 'stage-intro', state };
}

export function chooseLiveCampaignReward(
  rewardItemId: ItemId,
  latestResult: FightOutcomeSummary | null
): LiveCampaignView {
  const state = requireCampaignState();
  const rewardIds = getStoryRouteRewardIds(state.routeId);
  if (!isRewardItemId(rewardItemId, state.routeId)) {
    throw new Error(`Invalid ${state.routeId} reward: ${rewardItemId}`);
  }
  const boundary = requirePersistedLiveBoundary();
  if (boundary.resumeScene === 'upgrade') {
    if (boundary.rewardItemId !== rewardItemId) {
      throw new Error(`Babylon reward already fixed at ${boundary.rewardItemId ?? 'none'}`);
    }
    return requireLiveView('upgrade', boundary.latestResult, rewardItemId);
  }
  if (boundary.resumeScene !== 'trial') {
    throw new Error(`Babylon reward selection is not reachable from ${boundary.resumeScene}`);
  }
  const persistedResult = boundary.latestResult;
  if (persistedResult?.winner !== 1) {
    throw new Error('Babylon reward selection requires the persisted final victory');
  }
  if (latestResult && !sameFightOutcome(latestResult, persistedResult)) {
    throw new Error('Babylon reward selection received a stale fight result');
  }
  const stage = getCurrentStage();
  if (!stage) throw new Error('No active Babylon stage for trial');
  const optionIndex = rewardIds.indexOf(rewardItemId);
  const option = stage.trial.options[optionIndex % Math.max(1, stage.trial.options.length)];
  if (!option) throw new Error('Current Babylon trial has no selectable option');
  const scored = scoreTrialOption(option.id, stage.trial);
  if (!scored) throw new Error('Current Babylon trial option could not be scored');

  if (!claimCampaignReward(rewardItemId, rewardIds)) {
    throw new Error('Babylon reward could not be claimed');
  }
  processTrialResult({
    trialId: stage.trial.id,
    stageIndex: state.currentStageIndex,
    selectedOption: scored.selectedOption,
    score: scored.score,
    stance: scored.stance,
    consequence: scored.consequence,
    timestamp: state.currentStageIndex,
  });
  if (!saveLiveCampaignSession('upgrade', { rewardItemId, latestResult: persistedResult })) {
    throw new Error('Failed to persist Babylon reward boundary');
  }
  return requireLiveView('upgrade', persistedResult, rewardItemId);
}

export function completeLiveCampaign(upgradeId: string | null): CampaignState {
  const initialState = requireCampaignState();
  if (initialState.isComplete) {
    if (!finalizeLiveCampaign()) throw new Error('Failed to re-archive completed Babylon campaign');
    return initialState;
  }

  const boundary = requirePersistedLiveBoundary();
  if (boundary.resumeScene !== 'upgrade') {
    throw new Error(`Babylon completion is not reachable from ${boundary.resumeScene}`);
  }

  if (upgradeId) {
    const upgrade = getUpgradeChoices().find((choice) => choice.id === upgradeId);
    if (!upgrade) throw new Error(`Unavailable campaign upgrade: ${upgradeId}`);
    // Re-entry is safe: applyUpgrade returns null for an already-applied upgrade.
    if (
      !applyUpgrade(upgrade) &&
      !requireCampaignState().playerStats.appliedUpgrades.some((entry) => entry.id === upgradeId)
    ) {
      throw new Error(`Campaign upgrade could not be applied: ${upgradeId}`);
    }
  }

  const before = requireCampaignState();
  if (before.isActive && before.currentStageCleared && !completeCurrentStage()) {
    throw new Error('Babylon campaign could not reach its terminal state');
  }
  const completed = requireCampaignState();
  if (!completed.isComplete) throw new Error('Babylon campaign did not reach completion');
  if (!finalizeLiveCampaign()) throw new Error('Failed to archive completed Babylon campaign');
  return completed;
}

export function abandonLiveCampaignRun(): boolean {
  return abandonLiveCampaign();
}

export function getLiveCampaignView(
  scene: LiveCampaignScene,
  latestResult: FightOutcomeSummary | null = null,
  rewardItemId: ItemId | null = null
): LiveCampaignView {
  return requireLiveView(scene, latestResult, rewardItemId);
}

function requireLiveView(
  scene: LiveCampaignScene,
  latestResult: FightOutcomeSummary | null,
  rewardItemId: ItemId | null
): LiveCampaignView {
  const state = requireCampaignState();
  const stage = getCurrentStage();
  if (!stage) throw new Error(`${state.routeId} campaign has no current encounter`);
  const stageDefinition = getStoryStage(state.routeId);
  const encounter = getStoryRouteEncounter(state.routeId, state.currentStageIndex);
  const narrative = encounter.narrative;
  const preFightExchange = narrative?.preFight
    .map((line) => `${line.speaker}: ${line.text}`)
    .join(' // ');
  const stageIntro: StageIntroViewModel = {
    stageId: state.routeId,
    stageNumber: stageDefinition.order,
    stageName: stageDefinition.name,
    tagline: stageDefinition.tagline,
    wave: encounter.wave,
    waveCount: getStoryRouteEncounters(state.routeId).length,
    encounterTitle: encounter.title,
    playerCharacterId: state.playerCharacter,
    playerName: getCharacter(state.playerCharacter).name,
    enemyCharacterId: encounter.enemyCharacterId,
    enemyName: getCharacter(encounter.enemyCharacterId).name,
    enemyArchetypes: encounter.enemyArchetypes,
    note: state.routeId === 'babylon' || !preFightExchange ? encounter.note : preFightExchange,
    aiDifficulty: encounter.aiDifficulty,
    modeLabel: encounter.mode.label,
    modeDescription: encounter.mode.description,
    ruleSummary: encounter.mode.ruleSummary,
  };
  return {
    scene,
    routeId: state.routeId,
    stageIntro,
    fightRules: encounter.mode.fightRules,
    rewardItemIds: getStoryRouteRewardIds(state.routeId),
    arenaTheme:
      state.routeId === 'babylon' || state.routeId === 'babylon_postapocalypse'
        ? 'babylon'
        : 'neon_arena',
    philosophicalTheme: stageDefinition.depth.philosophicalTheme,
    coreQuestion: stageDefinition.depth.coreQuestion,
    playerConvictionFlavor: getConvictionFlavor(state.playerCharacter),
    opponentConvictionFlavor: getConvictionFlavor(stage.opponent),
    preFightDialogue: narrative?.preFight ?? [],
    combatCommentary: narrative?.combatCommentary ?? [],
    postFightVerdict: narrative?.postFightVerdict ?? '',
    playerCharacter: state.playerCharacter,
    encounterIndex: state.currentStageIndex,
    encounterWins: state.playerStats.totalFightsWon,
    opponent: stage.opponent,
    latestResult,
    rewardItemId,
    trial: stage.trial,
    upgradeChoices: getUpgradeChoices().map((upgrade) => ({
      id: upgrade.id,
      name: upgrade.name,
      description: upgrade.description,
    })),
  };
}

function requireCampaignState(): CampaignState {
  const state = getCampaignState();
  if (!state) throw new Error('No active campaign state');
  return state;
}

function deterministicTimeBonus(totalTime: number): number {
  if (!Number.isFinite(totalTime)) return 0;
  return Math.max(0, 100 - Math.floor(Math.max(0, totalTime)));
}

function isRewardItemId(value: string | null, routeId: StoryStageId): value is ItemId {
  return value !== null && getStoryRouteRewardIds(routeId).some((itemId) => itemId === value);
}
