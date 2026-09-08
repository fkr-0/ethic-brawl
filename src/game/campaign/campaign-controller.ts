/**
 * Campaign controller - manages campaign flow and progression
 */

import {
  type CharacterId,
  getCharacter,
  getCharacterIds,
} from '@/content/characters/character-data';
import { getReleaseRosterIds } from '@/content/characters/release-roster';
import {
  getStoryRouteEncounters,
  getStoryRouteRewardIds,
} from '@/content/stages/story-route-runtime';
import { STORY_STAGE_ORDER, type StoryStageId } from '@/content/stages/story-stage-data';
import type { AIDifficulty } from '../ai/ai-controller';
import type { FighterStats } from '../fight/fighter-state';
import {
  LEVEL_BONUSES,
  LEVEL_THRESHOLDS,
  getLevelFromXP,
  getXPToNextLevel,
} from '../progression/experience';
import {
  type AppliedUpgrade as ProgressionAppliedUpgrade,
  UPGRADES,
  type Upgrade,
  applyUpgradeToStats,
  canApplyUpgrade,
  createAppliedUpgrade,
} from '../progression/upgrades';
import { generateStageClues } from './clue-generator';
import { generateStageTrial } from './trial-controller';

/**
 * Campaign stage definition
 */
export interface CampaignStage {
  id: string;
  name: string;
  description: string;
  theme: StageTheme;
  opponent: CharacterId;
  difficulty: AIDifficulty;
  clues: CampaignClue[];
  trial: TrialDefinition;
  background: StageBackground;
  reward: StageReward;
}

/**
 * Stage themes
 */
export type StageTheme =
  | 'neon_streets'
  | 'data_cathedral'
  | 'algorithmic_arena'
  | 'philosophers_throne';

/**
 * Campaign clue
 */
export interface CampaignClue {
  id: string;
  type: 'headline' | 'propaganda' | 'sign' | 'dialogue';
  text: string;
  position: { x: number; y: number };
  style: ClueStyle;
}

/**
 * Clue styling
 */
export interface ClueStyle {
  color: string;
  font: string;
  background?: string;
  border?: string;
  glow?: string;
}

/**
 * Trial definition
 */
export interface TrialDefinition {
  id: string;
  type: TrialType;
  prompt: string;
  context: string;
  options: TrialOption[];
  correctOption?: string;
  keywords?: string[];
  stanceKeywords?: {
    idealist: string[];
    pragmatist: string[];
    cynic: string[];
  };
  points: {
    correct: number;
    partial: number;
    creative: number;
  };
}

/**
 * Trial types
 */
export type TrialType = 'moral_dilemma' | 'logic_puzzle' | 'accusation';

/**
 * Trial option
 */
export interface TrialOption {
  id: string;
  text: string;
  stance: 'idealist' | 'pragmatist' | 'cynic';
  consequence: TrialConsequence;
}

/**
 * Trial consequence
 */
export interface TrialConsequence {
  type: 'buff' | 'debuff' | 'xp_bonus' | 'xp_penalty' | 'unlock';
  value: number;
  description: string;
}

/**
 * Stage background config
 */
export interface StageBackground {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  hasRain: boolean;
  hasNeonSigns: boolean;
  hasHolograms: boolean;
}

/**
 * Stage reward
 */
export interface StageReward {
  baseXP: number;
  bonusXPForPerfect: number;
  unlockId?: string;
  moduleReward?: string;
}

/**
 * Campaign state
 */
export interface CampaignState {
  schemaVersion: 2;
  routeId: StoryStageId;
  currentStageIndex: number;
  stages: CampaignStage[];
  playerCharacter: CharacterId;
  playerStats: PlayerCampaignStats;
  trialHistory: TrialResult[];
  claimedRewardIds: string[];
  currentStageCleared: boolean;
  isActive: boolean;
  isComplete: boolean;
  finalScore: number;
}

/**
 * Player campaign stats
 */
export interface PlayerCampaignStats {
  level: number;
  xp: number;
  xpToNextLevel: number;
  totalXP: number;
  totalFightsWon: number;
  totalTrialsPassed: number;
  maxComboAchieved: number;
  appliedUpgrades: ProgressionAppliedUpgrade[];
  activeBuffs: ActiveBuff[];
}

/**
 * Applied upgrade from the canonical progression upgrade system.
 */
export type AppliedUpgrade = ProgressionAppliedUpgrade;

/**
 * Active buff from trials
 */
export interface ActiveBuff {
  id: string;
  name: string;
  type: 'damage' | 'defense' | 'speed' | 'special';
  value: number;
  duration: 'permanent' | 'next_fight';
}

/**
 * Trial result
 */
export interface TrialResult {
  trialId: string;
  stageIndex: number;
  selectedOption?: string;
  typedResponse?: string;
  score: number;
  stance: 'idealist' | 'pragmatist' | 'cynic' | 'neutral';
  consequence: TrialConsequence;
  timestamp: number;
}

/**
 * Campaign configuration
 */
export interface CampaignConfig {
  playerCharacter: CharacterId;
  difficulty: 'normal' | 'hard';
  randomizeOpponents: boolean;
  /** Defaults to Babylon for backwards compatibility with the released route. */
  routeId?: StoryStageId;
}

// Callback types
type StageStartCallback = (stage: CampaignStage) => void;
type FightEndCallback = (won: boolean) => void;
type TrialEndCallback = (result: TrialResult) => void;
type CampaignEndCallback = (completed: boolean, score: number) => void;

// Module-level state
let state: CampaignState | null = null;
let onStageStart: StageStartCallback | null = null;
let onFightEnd: FightEndCallback | null = null;
let onTrialEnd: TrialEndCallback | null = null;
let onCampaignEnd: CampaignEndCallback | null = null;

/**
 * Initialize a new campaign
 */
export function initCampaign(config: CampaignConfig): void {
  const routeId = config.routeId ?? 'babylon';
  const stages = generateCampaignStages(config, routeId);

  state = {
    schemaVersion: 2,
    routeId,
    currentStageIndex: 0,
    stages,
    playerCharacter: config.playerCharacter,
    playerStats: {
      level: 1,
      xp: 0,
      xpToNextLevel: 150,
      totalXP: 0,
      totalFightsWon: 0,
      totalTrialsPassed: 0,
      maxComboAchieved: 0,
      appliedUpgrades: [],
      activeBuffs: [],
    },
    trialHistory: [],
    claimedRewardIds: [],
    currentStageCleared: false,
    isActive: true,
    isComplete: false,
    finalScore: 0,
  };

  if (onStageStart && stages[0]) {
    onStageStart(stages[0]);
  }
}

/**
 * Get current stage
 */
export function getCurrentStage(): CampaignStage | null {
  if (!state) return null;
  return state.stages[state.currentStageIndex] ?? null;
}

/**
 * Get current stage number (1-based)
 */
export function getCurrentStageNumber(): number {
  return state ? state.currentStageIndex + 1 : 0;
}

/**
 * Get total stages
 */
export function getTotalStages(): number {
  return state?.stages.length ?? 0;
}

/**
 * Record the current stage fight victory without advancing past its trial/upgrade flow.
 */
export function recordFightVictory(fightData: {
  perfect: boolean;
  maxCombo: number;
  timeBonus: number;
}): void {
  if (!state?.isActive || state.currentStageCleared) return;

  const stage = getCurrentStage();
  if (stage) {
    let xpGain = stage.reward.baseXP;
    if (fightData.perfect) {
      xpGain += stage.reward.bonusXPForPerfect;
    }
    xpGain += fightData.timeBonus;
    awardXP(xpGain);
  }

  state.playerStats.totalFightsWon++;
  if (fightData.maxCombo > state.playerStats.maxComboAchieved) {
    state.playerStats.maxComboAchieved = fightData.maxCombo;
  }

  state.currentStageCleared = true;
  if (onFightEnd) {
    onFightEnd(true);
  }
}

/**
 * Complete the cleared stage after its trial/upgrade flow.
 */
export function completeCurrentStage(): boolean {
  if (!state?.isActive || !state.currentStageCleared) return false;

  if (state.currentStageIndex >= state.stages.length - 1) {
    state.isComplete = true;
    state.isActive = false;
    state.finalScore = calculateFinalScore();
    if (onCampaignEnd) {
      onCampaignEnd(true, state.finalScore);
    }
  } else {
    state.currentStageIndex++;
    state.currentStageCleared = false;
    const nextStage = getCurrentStage();
    if (onStageStart && nextStage) {
      onStageStart(nextStage);
    }
  }

  return true;
}

/**
 * Backwards-compatible one-shot stage advancement.
 */
export function advanceStage(fightData: {
  perfect: boolean;
  maxCombo: number;
  timeBonus: number;
}): void {
  recordFightVictory(fightData);
  completeCurrentStage();
}

/**
 * Handle fight defeat
 */
export function handleFightDefeat(): void {
  if (!state?.isActive) return;
  state.currentStageCleared = false;
  if (onFightEnd) {
    onFightEnd(false);
  }
}

/**
 * Retry current stage
 */
export function retryStage(): void {
  if (!state?.isActive) return;
  state.currentStageCleared = false;
  const stage = getCurrentStage();
  if (onStageStart && stage) {
    onStageStart(stage);
  }
}

/**
 * Process trial result
 */
export function processTrialResult(result: TrialResult): void {
  if (!state?.isActive || !state.currentStageCleared) return;
  const currentState = state;
  if (
    currentState.trialHistory.some(
      (entry) =>
        entry.stageIndex === currentState.currentStageIndex && entry.trialId === result.trialId
    )
  ) {
    return;
  }

  const recordedResult: TrialResult = {
    ...result,
    stageIndex: currentState.currentStageIndex,
  };
  currentState.trialHistory.push(recordedResult);

  applyConsequence(recordedResult.consequence);

  if (recordedResult.score >= 50) {
    currentState.playerStats.totalTrialsPassed++;
    awardXP(Math.floor(recordedResult.score / 5));
  }

  if (onTrialEnd) {
    onTrialEnd(recordedResult);
  }
}

/** Record a release-authored clear reward exactly once for the active run. */
export function claimCampaignReward(
  rewardId: string,
  allowedRewardIds: readonly string[]
): boolean {
  if (!state?.isActive || !state.currentStageCleared || !allowedRewardIds.includes(rewardId)) {
    return false;
  }
  if (state.claimedRewardIds.length > 0) {
    return state.claimedRewardIds.includes(rewardId);
  }
  state.claimedRewardIds.push(rewardId);
  return true;
}

/**
 * Award XP and check for level up
 */
function awardXP(amount: number): void {
  if (!state) return;

  const totalXP = Math.max(0, state.playerStats.totalXP + amount);
  const level = getLevelFromXP(totalXP);
  const levelThreshold = LEVEL_THRESHOLDS[level - 1] ?? 0;

  state.playerStats.totalXP = totalXP;
  state.playerStats.level = level;
  state.playerStats.xp = Math.max(0, totalXP - levelThreshold);
  state.playerStats.xpToNextLevel = getXPToNextLevel(level);
}

/**
 * Apply trial consequence
 */
function applyConsequence(consequence: TrialConsequence): void {
  if (!state) return;

  switch (consequence.type) {
    case 'buff':
      state.playerStats.activeBuffs.push({
        id: `trial_buff_${state.currentStageIndex}_${state.trialHistory.length}`,
        name: consequence.description,
        type: 'damage',
        value: consequence.value,
        duration: 'next_fight',
      });
      break;
    case 'debuff':
      state.playerStats.activeBuffs.push({
        id: `trial_debuff_${state.currentStageIndex}_${state.trialHistory.length}`,
        name: consequence.description,
        type: 'damage',
        value: -Math.abs(consequence.value),
        duration: 'next_fight',
      });
      break;
    case 'xp_bonus':
      awardXP(consequence.value);
      break;
    case 'xp_penalty':
      awardXP(-consequence.value);
      break;
    case 'unlock':
      // The authored consequence does not identify a concrete unlock target.
      // Preserve it in trialHistory rather than inventing incompatible semantics.
      break;
  }
}

/**
 * Apply upgrade selection
 */
export function applyUpgrade(upgrade: Upgrade): ProgressionAppliedUpgrade | null {
  if (!state) return null;

  const stats = getCampaignFighterStats();
  if (!stats || !canApplyUpgrade(upgrade, state.playerStats.appliedUpgrades, stats)) {
    return null;
  }

  if (state.playerStats.appliedUpgrades.some((applied) => applied.id === upgrade.id)) {
    return null;
  }

  const applied = createAppliedUpgrade(
    upgrade,
    state.currentStageIndex + 1,
    state.playerStats.level
  );
  state.playerStats.appliedUpgrades.push(applied);
  return applied;
}

/**
 * Get available upgrades
 */
export function getAvailableUpgrades(): Upgrade[] {
  if (!state) return [];
  const currentState = state;

  const stats = getCampaignFighterStats();
  if (!stats) return [];

  return Object.values(UPGRADES).filter(
    (upgrade) =>
      !currentState.playerStats.appliedUpgrades.some((applied) => applied.id === upgrade.id) &&
      canApplyUpgrade(upgrade, currentState.playerStats.appliedUpgrades, stats)
  );
}

/**
 * Return a deterministic subset for the live upgrade choice screen.
 */
export function getUpgradeChoices(count = 3): Upgrade[] {
  const available = getAvailableUpgrades();
  if (!state || available.length <= count) return available.slice(0, count);

  const start = state.currentStageIndex % available.length;
  const choices: Upgrade[] = [];
  for (let i = 0; i < count; i++) {
    const choice = available[(start + i) % available.length];
    if (choice) choices.push(choice);
  }
  return choices;
}

/**
 * Apply level stat bonuses, canonical upgrades, and supported trial buffs to base fighter stats.
 */
export function getCampaignFighterStats(): FighterStats | null {
  if (!state) return null;

  let stats: FighterStats = { ...getCharacter(state.playerCharacter).baseStats };

  for (const levelBonus of LEVEL_BONUSES) {
    const bonus = levelBonus.bonus;
    if (levelBonus.level > state.playerStats.level || bonus.type !== 'stat_boost' || !bonus.stat) {
      continue;
    }
    stats = {
      ...stats,
      [bonus.stat]: Math.max(0, stats[bonus.stat] + bonus.value),
    };
  }

  for (const upgrade of state.playerStats.appliedUpgrades) {
    stats = applyUpgradeToStats(stats, upgrade);
  }

  for (const buff of state.playerStats.activeBuffs) {
    const targetStat =
      buff.type === 'damage'
        ? 'strength'
        : buff.type === 'defense'
          ? 'defense'
          : buff.type === 'speed'
            ? 'agility'
            : 'energy';
    stats = {
      ...stats,
      [targetStat]: Math.max(0, stats[targetStat] + buff.value),
    };
  }

  stats.health = stats.maxHealth;
  return stats;
}

/** Consume one-fight trial effects after the next fight is initialized. */
export function consumeNextFightBuffs(): void {
  if (!state) return;
  state.playerStats.activeBuffs = state.playerStats.activeBuffs.filter(
    (buff) => buff.duration === 'permanent'
  );
}

/** End the active run without pretending it was completed. */
export function endCampaign(completed = false): void {
  if (!state) return;
  state.isActive = false;
  state.isComplete = completed;
  state.finalScore = calculateFinalScore();
  onCampaignEnd?.(completed, state.finalScore);
}

/**
 * Calculate final score
 */
function calculateFinalScore(): number {
  if (!state) return 0;

  let score = 1000 * state.stages.length;
  score += state.playerStats.totalXP;
  score += state.playerStats.level * 100;
  score += state.playerStats.totalTrialsPassed * 50;
  score += state.playerStats.maxComboAchieved * 10;

  const perfectTrials = state.trialHistory.filter((t) => t.score >= 90).length;
  score += perfectTrials * 100;

  return score;
}

/**
 * Get state
 */
export function getCampaignState(): CampaignState | null {
  return state;
}

/**
 * Create a persistence-safe snapshot of the current campaign state.
 */
export function getCampaignSnapshot(): CampaignState | null {
  if (!state) return null;
  return JSON.parse(JSON.stringify(state)) as CampaignState;
}

/**
 * Restore a persisted campaign snapshot after validating its critical domain shape.
 */
export function restoreCampaignState(candidate: unknown): boolean {
  if (!isCampaignState(candidate)) {
    return false;
  }

  state = JSON.parse(JSON.stringify(candidate)) as CampaignState;
  return true;
}

/**
 * Set callbacks
 */
export function setOnStageStart(callback: StageStartCallback): void {
  onStageStart = callback;
}

export function setOnFightEnd(callback: FightEndCallback): void {
  onFightEnd = callback;
}

export function setOnTrialEnd(callback: TrialEndCallback): void {
  onTrialEnd = callback;
}

export function setOnCampaignEnd(callback: CampaignEndCallback): void {
  onCampaignEnd = callback;
}

/**
 * Generate campaign stages
 */
function generateCampaignStages(config: CampaignConfig, routeId: StoryStageId): CampaignStage[] {
  const releaseOpponents = getReleaseRosterIds().filter((id) => id !== config.playerCharacter);
  const routeEncounters = getStoryRouteEncounters(routeId);
  const themes = getRouteThemes(routeId);

  return routeEncounters.map((encounter, index): CampaignStage => {
    const theme = themes[index] ?? 'philosophers_throne';
    const opponent = config.randomizeOpponents
      ? getStageOpponent(releaseOpponents, index, config.playerCharacter)
      : encounter.enemyCharacterId;
    const difficulty =
      config.difficulty === 'hard'
        ? promoteDifficulty(encounter.aiDifficulty)
        : encounter.aiDifficulty;

    return {
      id: `${routeId}_${encounter.mode.id}`,
      name: encounter.title,
      description: encounter.note,
      theme,
      opponent,
      difficulty,
      clues: generateStageClues(theme, index),
      trial: generateStageTrial(theme, index),
      background: getStageBackground(theme),
      reward: {
        baseXP: 100 + index * 25,
        bonusXPForPerfect: 50 + index * 25,
      },
    };
  });
}

function getRouteThemes(routeId: StoryStageId): readonly StageTheme[] {
  switch (routeId) {
    case 'babylon':
      return ['neon_streets', 'data_cathedral', 'philosophers_throne'];
    case 'babylon_postapocalypse':
      return ['neon_streets', 'algorithmic_arena', 'philosophers_throne'];
    case 'sprawl':
      return ['neon_streets', 'neon_streets', 'data_cathedral'];
    case 'arcology_entrance':
      return ['data_cathedral', 'algorithmic_arena', 'philosophers_throne'];
    case 'arcology_labs':
      return ['algorithmic_arena', 'data_cathedral', 'philosophers_throne'];
    case 'arcology_penthouse':
      return ['philosophers_throne', 'data_cathedral', 'philosophers_throne'];
  }
}

function promoteDifficulty(difficulty: AIDifficulty): AIDifficulty {
  return difficulty === 'easy' ? 'medium' : 'hard';
}

function getStageOpponent(
  availableOpponents: readonly CharacterId[],
  index: number,
  playerCharacter: CharacterId
): CharacterId {
  if (availableOpponents.length === 0) {
    return playerCharacter;
  }

  return availableOpponents[index % availableOpponents.length] ?? playerCharacter;
}

function getStageBackground(theme: StageTheme): StageBackground {
  const backgrounds: Record<StageTheme, StageBackground> = {
    neon_streets: {
      primaryColor: '#1A0A2E',
      secondaryColor: '#2D1B4E',
      accentColor: '#FF00FF',
      hasRain: true,
      hasNeonSigns: true,
      hasHolograms: false,
    },
    data_cathedral: {
      primaryColor: '#0A0A1E',
      secondaryColor: '#1A1A3E',
      accentColor: '#00F5FF',
      hasRain: false,
      hasNeonSigns: false,
      hasHolograms: true,
    },
    algorithmic_arena: {
      primaryColor: '#0D0518',
      secondaryColor: '#2D0A2E',
      accentColor: '#39FF14',
      hasRain: false,
      hasNeonSigns: true,
      hasHolograms: true,
    },
    philosophers_throne: {
      primaryColor: '#1A0A2E',
      secondaryColor: '#3D1B5E',
      accentColor: '#FFD700',
      hasRain: false,
      hasNeonSigns: true,
      hasHolograms: true,
    },
  };
  return backgrounds[theme];
}

function isCampaignState(value: unknown): value is CampaignState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CampaignState>;
  const characterIds = new Set(getCharacterIds());
  const themes = new Set<StageTheme>([
    'neon_streets',
    'data_cathedral',
    'algorithmic_arena',
    'philosophers_throne',
  ]);
  if (!candidate.routeId || !STORY_STAGE_ORDER.some((routeId) => routeId === candidate.routeId)) {
    return false;
  }
  const routeEncounters = getStoryRouteEncounters(candidate.routeId);
  const routeRewardIds = getStoryRouteRewardIds(candidate.routeId);

  if (
    candidate.schemaVersion !== 2 ||
    !Number.isInteger(candidate.currentStageIndex) ||
    (candidate.currentStageIndex ?? -1) < 0 ||
    (candidate.currentStageIndex ?? routeEncounters.length) >= routeEncounters.length ||
    !candidate.playerCharacter ||
    !characterIds.has(candidate.playerCharacter) ||
    !Array.isArray(candidate.stages) ||
    candidate.stages.length !== routeEncounters.length ||
    !Array.isArray(candidate.trialHistory) ||
    !Array.isArray(candidate.claimedRewardIds) ||
    typeof candidate.currentStageCleared !== 'boolean' ||
    typeof candidate.isActive !== 'boolean' ||
    typeof candidate.isComplete !== 'boolean' ||
    !Number.isFinite(candidate.finalScore)
  ) {
    return false;
  }

  if (
    (candidate.isActive && candidate.isComplete) ||
    (candidate.isComplete &&
      (candidate.isActive ||
        candidate.currentStageIndex !== routeEncounters.length - 1 ||
        !candidate.currentStageCleared))
  ) {
    return false;
  }

  const releaseRoster = new Set(getReleaseRosterIds());
  if (!candidate.stages.every((stage) => releaseRoster.has(stage.opponent))) {
    return false;
  }

  if (
    !candidate.stages.every(
      (stage) =>
        Boolean(stage) &&
        typeof stage.id === 'string' &&
        typeof stage.name === 'string' &&
        themes.has(stage.theme) &&
        characterIds.has(stage.opponent) &&
        Array.isArray(stage.clues) &&
        Boolean(stage.trial) &&
        Array.isArray(stage.trial.options)
    )
  ) {
    return false;
  }

  const stats = candidate.playerStats;
  if (
    !stats ||
    !Number.isInteger(stats.level) ||
    stats.level < 1 ||
    !Number.isFinite(stats.xp) ||
    stats.xp < 0 ||
    !(Number.isFinite(stats.xpToNextLevel) || stats.xpToNextLevel === Number.POSITIVE_INFINITY) ||
    !Number.isFinite(stats.totalXP) ||
    stats.totalXP < 0 ||
    !Number.isInteger(stats.totalFightsWon) ||
    stats.totalFightsWon < 0 ||
    stats.totalFightsWon > routeEncounters.length ||
    !Number.isInteger(stats.totalTrialsPassed) ||
    stats.totalTrialsPassed < 0 ||
    !Number.isFinite(stats.maxComboAchieved) ||
    stats.maxComboAchieved < 0 ||
    !Array.isArray(stats.appliedUpgrades) ||
    !Array.isArray(stats.activeBuffs)
  ) {
    return false;
  }

  const upgradeIds = new Set(Object.keys(UPGRADES));
  const appliedUpgradeIds = new Set<string>();
  const validAppliedUpgrades = stats.appliedUpgrades.every((upgrade) => {
    if (
      !upgrade ||
      typeof upgrade.id !== 'string' ||
      !upgradeIds.has(upgrade.id) ||
      appliedUpgradeIds.has(upgrade.id) ||
      !upgrade.appliedAt ||
      !Number.isInteger(upgrade.appliedAt.stage) ||
      !Number.isInteger(upgrade.appliedAt.level)
    ) {
      return false;
    }
    appliedUpgradeIds.add(upgrade.id);
    return true;
  });
  if (!validAppliedUpgrades) return false;

  if (
    !stats.activeBuffs.every(
      (buff) =>
        Boolean(buff) &&
        typeof buff.id === 'string' &&
        typeof buff.name === 'string' &&
        ['damage', 'defense', 'speed', 'special'].includes(buff.type) &&
        Number.isFinite(buff.value) &&
        (buff.duration === 'permanent' || buff.duration === 'next_fight')
    )
  ) {
    return false;
  }

  if (
    candidate.claimedRewardIds.length > 1 ||
    !candidate.claimedRewardIds.every(
      (rewardId) =>
        typeof rewardId === 'string' && routeRewardIds.some((allowed) => allowed === rewardId)
    )
  ) {
    return false;
  }

  const seenTrials = new Set<string>();
  if (
    !candidate.trialHistory.every((entry) => {
      if (
        !entry ||
        typeof entry.trialId !== 'string' ||
        !Number.isInteger(entry.stageIndex) ||
        entry.stageIndex < 0 ||
        entry.stageIndex >= routeEncounters.length ||
        !Number.isFinite(entry.score) ||
        !['idealist', 'pragmatist', 'cynic', 'neutral'].includes(entry.stance) ||
        !entry.consequence ||
        !Number.isFinite(entry.consequence.value)
      ) {
        return false;
      }
      const key = `${entry.stageIndex}:${entry.trialId}`;
      if (seenTrials.has(key)) return false;
      seenTrials.add(key);
      return true;
    })
  ) {
    return false;
  }

  return true;
}
