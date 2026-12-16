/**
 * LocalStorage persistence wrapper with type safety
 */

import { STORAGE_KEYS } from '@/app/config';
import { createLegacyCompatibleVersionedStore } from '@/runtime/versioned-storage';
import { createStorageAdapter } from '@arcade/runtime/storage';
import {
  BOOTSTRAP_SETTINGS_ARCHIVE,
  readHistoricalBootstrapSettings,
} from './historical-bootstrap-settings';

/**
 * Campaign progress data
 */
export interface CampaignProgress {
  currentStage: number;
  playerLevel: number;
  xp: number;
  xpToNextLevel: number;
  upgrades: string[];
  selectedCharacter: string;
  maxHealth: number;
  currentHealth: number;
  stats: {
    strength: number;
    defense: number;
    agility: number;
    energy: number;
  };
  /** Versioned campaign-controller snapshot used by the live campaign resume flow. */
  campaignSnapshot?: unknown;
  /** Stable live-scene boundary to resume after reload/menu return. */
  flow?: CampaignFlowProgress;
}

function isLocalVersusRecord(value: unknown): value is LocalVersusRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<LocalVersusRecord>;
  return (
    typeof record.player1Character === 'string' &&
    typeof record.player2Character === 'string' &&
    typeof record.matches === 'number' &&
    typeof record.player1Wins === 'number' &&
    typeof record.player2Wins === 'number' &&
    typeof record.bestScore === 'number' &&
    (record.bestScoreWinner === 1 || record.bestScoreWinner === 2) &&
    typeof record.maxCombo === 'number' &&
    typeof record.perfectWins === 'number' &&
    typeof record.lastPlayed === 'string'
  );
}

function parseSaveData(raw: string): Partial<SaveData> {
  return parseSaveDataValue(JSON.parse(raw));
}

function parseSaveDataValue(parsed: unknown): Partial<SaveData> {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid save data');
  }
  const data = parsed as Partial<SaveData>;
  if (
    Object.hasOwn(data, 'format') ||
    (data.version !== undefined && data.version !== 1 && data.version !== SAVE_VERSION)
  ) {
    throw new Error('Unsupported save data version');
  }
  if (
    !Object.keys(createDefaultSaveData()).some(
      (key) => key !== 'version' && Object.hasOwn(data, key)
    )
  ) {
    throw new Error('Unrecognized legacy save data');
  }
  if (
    (data.settings !== undefined &&
      (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) ||
    (data.campaignProgress !== undefined &&
      data.campaignProgress !== null &&
      (typeof data.campaignProgress !== 'object' || Array.isArray(data.campaignProgress))) ||
    (data.bestScores !== undefined &&
      (!Array.isArray(data.bestScores) || !data.bestScores.every(isBestScore))) ||
    (data.localVersusRecords !== undefined &&
      (!Array.isArray(data.localVersusRecords) ||
        !data.localVersusRecords.every(isLocalVersusRecord))) ||
    (data.unlockedCharacters !== undefined &&
      (!Array.isArray(data.unlockedCharacters) ||
        !data.unlockedCharacters.every((id) => typeof id === 'string'))) ||
    (data.unlockedItems !== undefined &&
      (!Array.isArray(data.unlockedItems) ||
        !data.unlockedItems.every((id) => typeof id === 'string'))) ||
    (data.totalPlayTime !== undefined && !Number.isFinite(data.totalPlayTime)) ||
    (data.lastPlayed !== undefined && typeof data.lastPlayed !== 'string')
  )
    throw new Error('Invalid save data fields');
  if (data.settings) {
    for (const [key, value] of Object.entries(data.settings)) {
      const defaultValue = createDefaultSaveData().settings[key as keyof SaveData['settings']];
      if (
        defaultValue !== undefined &&
        (typeof value !== typeof defaultValue ||
          (typeof value === 'number' && !Number.isFinite(value)))
      ) {
        throw new Error('Invalid save settings');
      }
    }
  }
  return data;
}

function hydrateSaveData(parsed: Partial<SaveData>): SaveData {
  const defaults = createDefaultSaveData();
  return {
    ...defaults,
    ...parsed,
    version: SAVE_VERSION,
    settings: { ...defaults.settings, ...parsed.settings },
    campaignProgress:
      parsed.campaignProgress && typeof parsed.campaignProgress === 'object'
        ? parsed.campaignProgress
        : null,
    bestScores: Array.isArray(parsed.bestScores)
      ? parsed.bestScores.filter(isBestScore)
      : defaults.bestScores,
    localVersusRecords: Array.isArray(parsed.localVersusRecords)
      ? parsed.localVersusRecords.filter(isLocalVersusRecord)
      : defaults.localVersusRecords,
    unlockedCharacters: stringArrayOrDefault(
      parsed.unlockedCharacters,
      defaults.unlockedCharacters
    ),
    unlockedItems: stringArrayOrDefault(parsed.unlockedItems, defaults.unlockedItems),
  };
}

function stringArrayOrDefault(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
    ? [...new Set(value)]
    : [...fallback];
}

function isBestScore(value: unknown): value is BestScore {
  if (!value || typeof value !== 'object') return false;
  const score = value as Partial<BestScore>;
  return (
    typeof score.character === 'string' &&
    typeof score.score === 'number' &&
    typeof score.stage === 'number' &&
    typeof score.date === 'string'
  );
}

function mergeBestScore(data: SaveData, score: BestScore): void {
  const existingIndex = data.bestScores.findIndex((entry) => entry.character === score.character);
  const existing = existingIndex >= 0 ? data.bestScores[existingIndex] : undefined;
  if (!existing) data.bestScores.push(score);
  else if (score.score > existing.score) data.bestScores[existingIndex] = score;
  data.bestScores.sort((a, b) => b.score - a.score);
  data.bestScores = data.bestScores.slice(0, 10);
}

/** Persist a claimed item exactly once. */
export function unlockItem(itemId: string): boolean {
  const data = loadSaveData();
  if (!data.unlockedItems.includes(itemId)) {
    data.unlockedItems.push(itemId);
  }
  return saveSaveData(data);
}

/**
 * Atomically archive a completed campaign: score, durable rewards, and the
 * resumable checkpoint are committed in one localStorage write.
 */
export function saveCampaignCompletion(
  score: BestScore,
  rewardItemIds: readonly string[]
): boolean {
  const data = loadSaveData();
  mergeBestScore(data, score);
  for (const itemId of rewardItemIds) {
    if (!data.unlockedItems.includes(itemId)) data.unlockedItems.push(itemId);
  }
  data.campaignProgress = null;
  return saveSaveData(data);
}

export type CampaignResumeScene = 'stage-intro' | 'fight' | 'trial' | 'upgrade' | 'results';

export interface PersistedFightProgress {
  perfect: boolean;
  maxCombo: number;
  timeBonus: number;
}

export interface PersistedFightResult {
  winner: 1 | 2;
  rounds: number;
  totalTime: number;
  maxCombo: number;
  score: number;
  perfect: boolean;
}

export interface CampaignFlowProgress {
  formatVersion: 2;
  resumeScene: CampaignResumeScene;
  pendingFight: PersistedFightProgress | null;
  latestResult: PersistedFightResult | null;
  rewardItemId: string | null;
}

/**
 * Best score record
 */
export interface BestScore {
  character: string;
  score: number;
  stage: number;
  date: string;
}

/**
 * Durable local Versus history. This deliberately stays separate from
 * BestScore because BestScore is the Story completion archive.
 */
export interface LocalVersusRecord {
  player1Character: string;
  player2Character: string;
  matches: number;
  player1Wins: number;
  player2Wins: number;
  bestScore: number;
  bestScoreWinner: 1 | 2;
  maxCombo: number;
  perfectWins: number;
  lastPlayed: string;
}

export interface LocalVersusResultInput {
  winner: 1 | 2;
  score: number;
  maxCombo: number;
  perfect: boolean;
}

export interface LocalVersusRecordUpdate {
  record: LocalVersusRecord;
  previousBestScore: number | null;
  isNewBest: boolean;
}

/**
 * Full save data structure
 */
export interface SaveData {
  version: number;
  settings: {
    masterVolume: number;
    musicVolume: number;
    sfxVolume: number;
    audioLatencyCalibration: number;
    screenShake: boolean;
    showHitboxes?: boolean;
  };
  campaignProgress: CampaignProgress | null;
  bestScores: BestScore[];
  localVersusRecords: LocalVersusRecord[];
  unlockedCharacters: string[];
  unlockedItems: string[];
  totalPlayTime: number;
  lastPlayed: string;
}

/**
 * Current save data version
 */
export const SAVE_VERSION = 2;

/**
 * Create default save data
 */
export function createDefaultSaveData(): SaveData {
  return {
    version: SAVE_VERSION,
    settings: {
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      audioLatencyCalibration: 0,
      screenShake: true,
      showHitboxes: false,
    },
    campaignProgress: null,
    bestScores: [],
    localVersusRecords: [],
    unlockedCharacters: ['camus', 'leibniz', 'machiavelli', 'diogenes'],
    unlockedItems: [],
    totalPlayTime: 0,
    lastPlayed: new Date().toISOString(),
  };
}

function createProgressStore() {
  return createLegacyCompatibleVersionedStore<SaveData>({
    adapter: createStorageAdapter(localStorage),
    key: STORAGE_KEYS.PROGRESS,
    version: 1,
    defaults: createDefaultSaveData,
    validate: (value) => {
      try {
        return parseSaveDataValue(value).version === SAVE_VERSION;
      } catch {
        return false;
      }
    },
    parseLegacy: (raw) => {
      const parsed = parseSaveData(raw);
      return hydrateSaveData({
        ...parsed,
        settings: {
          ...createDefaultSaveData().settings,
          ...readHistoricalBootstrapSettings(localStorage),
          ...parsed.settings,
        },
      });
    },
    onCorruption: (context) =>
      console.error('Failed to read versioned progression store:', context),
  });
}

/**
 * Load save data from localStorage
 */
export function loadSaveData(): SaveData {
  try {
    const store = createProgressStore();
    const result = store.load();
    if (
      result.source === 'default' &&
      [
        STORAGE_KEYS.PROGRESS,
        `${STORAGE_KEYS.PROGRESS}.backup`,
        `${STORAGE_KEYS.PROGRESS}.tmp`,
      ].every((key) => localStorage.getItem(key) === null)
    ) {
      const historical = readHistoricalBootstrapSettings(localStorage);
      if (historical) {
        const data = hydrateSaveData({
          settings: { ...createDefaultSaveData().settings, ...historical },
        });
        // The source is still available even if a quota-limited store rejects migration.
        saveSaveData(data);
        return data;
      }
    }
    return hydrateSaveData(result.data);
  } catch (error) {
    console.error('Failed to load save data:', error);
  }
  return createDefaultSaveData();
}

/**
 * Save data to localStorage
 */
export function saveSaveData(data: SaveData): boolean {
  try {
    const persisted: SaveData = {
      ...data,
      version: SAVE_VERSION,
      lastPlayed: new Date().toISOString(),
    };
    createProgressStore().save(persisted);
    return true;
  } catch (error) {
    console.error('Failed to save data:', error);
    return false;
  }
}

/**
 * Update campaign progress
 */
export function saveCampaignProgress(progress: CampaignProgress): boolean {
  const data = loadSaveData();
  data.campaignProgress = progress;
  return saveSaveData(data);
}

/**
 * Clear campaign progress
 */
export function clearCampaignProgress(): boolean {
  const data = loadSaveData();
  data.campaignProgress = null;
  return saveSaveData(data);
}

/**
 * Save a new best score
 */
export function saveBestScore(score: BestScore): boolean {
  const data = loadSaveData();

  // Check if we already have a score for this character
  const existingIndex = data.bestScores.findIndex((s) => s.character === score.character);

  if (existingIndex >= 0) {
    const existingScore = data.bestScores[existingIndex];
    // Only update if new score is higher
    if (existingScore && score.score > existingScore.score) {
      data.bestScores[existingIndex] = score;
    }
  } else {
    data.bestScores.push(score);
  }

  // Sort by score descending
  data.bestScores.sort((a, b) => b.score - a.score);

  // Keep only top 10
  data.bestScores = data.bestScores.slice(0, 10);

  return saveSaveData(data);
}

/**
 * Get best score for a character
 */
export function getBestScore(character: string): BestScore | null {
  const data = loadSaveData();
  return data.bestScores.find((s) => s.character === character) ?? null;
}

/** Return the exact ordered local matchup record without fabricating history. */
export function getLocalVersusRecord(
  player1Character: string,
  player2Character: string
): LocalVersusRecord | null {
  const data = loadSaveData();
  return (
    data.localVersusRecords.find(
      (record) =>
        record.player1Character === player1Character && record.player2Character === player2Character
    ) ?? null
  );
}

/**
 * Archive one completed local Versus match. The match result score belongs to
 * its winner, so the record stores the winning slot for best-score context.
 */
export function recordLocalVersusResult(
  player1Character: string,
  player2Character: string,
  result: LocalVersusResultInput
): LocalVersusRecordUpdate | null {
  const data = loadSaveData();
  const existingIndex = data.localVersusRecords.findIndex(
    (record) =>
      record.player1Character === player1Character && record.player2Character === player2Character
  );
  const existing = existingIndex >= 0 ? data.localVersusRecords[existingIndex] : undefined;
  const previousBestScore = existing?.bestScore ?? null;
  const isNewBest = previousBestScore === null || result.score > previousBestScore;
  const timestamp = new Date().toISOString();
  const record: LocalVersusRecord = existing
    ? {
        ...existing,
        matches: existing.matches + 1,
        player1Wins: existing.player1Wins + (result.winner === 1 ? 1 : 0),
        player2Wins: existing.player2Wins + (result.winner === 2 ? 1 : 0),
        bestScore: isNewBest ? result.score : existing.bestScore,
        bestScoreWinner: isNewBest ? result.winner : existing.bestScoreWinner,
        maxCombo: Math.max(existing.maxCombo, result.maxCombo),
        perfectWins: existing.perfectWins + (result.perfect ? 1 : 0),
        lastPlayed: timestamp,
      }
    : {
        player1Character,
        player2Character,
        matches: 1,
        player1Wins: result.winner === 1 ? 1 : 0,
        player2Wins: result.winner === 2 ? 1 : 0,
        bestScore: result.score,
        bestScoreWinner: result.winner,
        maxCombo: result.maxCombo,
        perfectWins: result.perfect ? 1 : 0,
        lastPlayed: timestamp,
      };

  if (existingIndex >= 0) data.localVersusRecords[existingIndex] = record;
  else data.localVersusRecords.push(record);
  data.localVersusRecords = data.localVersusRecords.slice(-64);

  if (!saveSaveData(data)) return null;
  return { record, previousBestScore, isNewBest };
}

/**
 * Add play time
 */
export function addPlayTime(seconds: number): void {
  const data = loadSaveData();
  data.totalPlayTime += seconds;
  saveSaveData(data);
}

/**
 * Save settings
 */
export function saveSettings(settings: SaveData['settings']): boolean {
  const data = loadSaveData();
  data.settings = { ...settings };
  return saveSaveData(data);
}

/**
 * Load settings
 */
export function loadSettings(): SaveData['settings'] {
  const data = loadSaveData();
  return data.settings;
}

/**
 * Check if a character is unlocked
 */
export function isCharacterUnlocked(character: string): boolean {
  const data = loadSaveData();
  return data.unlockedCharacters.includes(character);
}

/**
 * Unlock a character
 */
export function unlockCharacter(character: string): boolean {
  const data = loadSaveData();
  if (!data.unlockedCharacters.includes(character)) {
    data.unlockedCharacters.push(character);
    return saveSaveData(data);
  }
  return true;
}

/**
 * Clear all save data
 */
export function clearAllData(confirmed = false): boolean {
  if (!confirmed) return false;
  try {
    for (const key of Object.values(STORAGE_KEYS)) {
      localStorage.removeItem(key);
      localStorage.removeItem(`${key}.backup`);
      localStorage.removeItem(`${key}.tmp`);
    }
    localStorage.removeItem(BOOTSTRAP_SETTINGS_ARCHIVE);
    return true;
  } catch (error) {
    console.error('Failed to clear data:', error);
    return false;
  }
}

/**
 * Export save data as JSON string
 */
export function exportSaveData(): string {
  const data = loadSaveData();
  return JSON.stringify(data, null, 2);
}

/**
 * Import save data from JSON string
 */
export function importSaveData(jsonString: string): boolean {
  try {
    const parsed = parseSaveData(jsonString);
    if (typeof parsed.version !== 'number') {
      throw new Error('Invalid save data: missing version');
    }
    return saveSaveData(hydrateSaveData(parsed));
  } catch (error) {
    console.error('Failed to import save data:', error);
    return false;
  }
}
