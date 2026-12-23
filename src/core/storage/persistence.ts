/**
 * LocalStorage persistence wrapper with type safety
 */

import { DEFAULT_SETTINGS, STORAGE_KEYS } from '@/app/config';
import { clearAppSettings, loadGameSettings, saveGameSettings } from '@/app/settings-persistence';
import { createLegacyCompatibleVersionedStore } from '@/runtime/versioned-storage';
import { createStorageAdapter } from '@arcade/runtime/storage';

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
    isFiniteNumber(record.matches) &&
    isFiniteNumber(record.player1Wins) &&
    isFiniteNumber(record.player2Wins) &&
    isFiniteNumber(record.bestScore) &&
    (record.bestScoreWinner === 1 || record.bestScoreWinner === 2) &&
    isFiniteNumber(record.maxCombo) &&
    isFiniteNumber(record.perfectWins) &&
    typeof record.lastPlayed === 'string'
  );
}

function hydrateSaveData(parsed: Partial<SaveData>): SaveData {
  if (typeof parsed.version === 'number' && parsed.version > SAVE_VERSION) {
    throw new Error(`Unsupported save data version: ${parsed.version}`);
  }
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
    isFiniteNumber(score.score) &&
    isFiniteNumber(score.stage) &&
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isCampaignProgress(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.stats)) return false;
  return (
    ['currentStage', 'playerLevel', 'xp', 'xpToNextLevel', 'maxHealth', 'currentHealth'].every(
      (key) => isFiniteNumber(value[key])
    ) &&
    ['strength', 'defense', 'agility', 'energy'].every(
      (key) => isRecord(value.stats) && isFiniteNumber(value.stats[key])
    ) &&
    isStringArray(value.upgrades) &&
    typeof value.selectedCharacter === 'string' &&
    (value.flow === undefined || isRecord(value.flow))
  );
}

function isAudioSettings(value: unknown, partial = false): boolean {
  if (!isRecord(value)) return false;
  return (
    ['masterVolume', 'musicVolume', 'sfxVolume', 'audioLatencyCalibration'].every(
      (key) => (partial && value[key] === undefined) || isFiniteNumber(value[key])
    ) &&
    ((partial && value.screenShake === undefined) || typeof value.screenShake === 'boolean')
  );
}

/** Strict on present fields; old save versions may lack newly introduced fields. */
function isSavePayload(value: unknown, legacy = false): value is SaveData {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.version) ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    value.version > SAVE_VERSION
  ) {
    return false;
  }
  const optional = legacy && value.version < SAVE_VERSION;
  return (
    isAudioSettings(value.settings, optional) &&
    (value.campaignProgress === null || isCampaignProgress(value.campaignProgress)) &&
    Array.isArray(value.bestScores) &&
    value.bestScores.every(isBestScore) &&
    ((optional && value.localVersusRecords === undefined) ||
      (Array.isArray(value.localVersusRecords) &&
        value.localVersusRecords.every(isLocalVersusRecord))) &&
    isStringArray(value.unlockedCharacters) &&
    ((optional && value.unlockedItems === undefined) || isStringArray(value.unlockedItems)) &&
    isFiniteNumber(value.totalPlayTime) &&
    typeof value.lastPlayed === 'string'
  );
}

function parseLegacySave(raw: string): SaveData | null {
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value)) return null;
  const { version: _version, ...defaults } = createDefaultSaveData();
  if (!Object.keys(defaults).some((key) => Object.hasOwn(value, key))) return null;
  // Older saves lack fields introduced later. Supply only what is missing, just
  // as the old loader did, instead of rejecting the player's whole profile.
  const candidate = { ...defaults, ...value };
  if (!isSavePayload(candidate, true)) return null;
  return hydrateSaveData(candidate);
}

function createProgressStore() {
  return createLegacyCompatibleVersionedStore<SaveData>({
    adapter: createStorageAdapter(localStorage),
    key: STORAGE_KEYS.PROGRESS,
    // Envelope schema and historical payload version are independent.
    version: 1,
    defaults: createDefaultSaveData,
    validate: (value) => isSavePayload(value) && value.version === SAVE_VERSION,
    parseLegacy: parseLegacySave,
    isNewerPayload: (value) =>
      isRecord(value) && isFiniteNumber(value.version) && value.version > SAVE_VERSION,
    onCorruption: (context) => console.error('Failed to read versioned progress:', context),
  });
}

/** Load campaign progress, score archive and rewards through Runtime storage. */
export function loadSaveData(): SaveData {
  try {
    return createProgressStore().load().data;
  } catch (error) {
    console.error('Failed to load save data:', error);
    return createDefaultSaveData();
  }
}

/** Save the aggregate with Runtime checksum, temporary write and backup. */
export function saveSaveData(data: SaveData): boolean {
  try {
    createProgressStore().save({
      ...data,
      version: SAVE_VERSION,
      lastPlayed: new Date().toISOString(),
    });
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
  return saveGameSettings(settings);
}

/**
 * Load settings
 */
export function loadSettings(): SaveData['settings'] {
  const legacy = loadSaveData().settings;
  const { masterVolume, musicVolume, sfxVolume, audioLatencyCalibration, screenShake } =
    loadGameSettings({ ...DEFAULT_SETTINGS, ...legacy });
  return { masterVolume, musicVolume, sfxVolume, audioLatencyCalibration, screenShake };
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
export function clearAllData(): boolean {
  try {
    createProgressStore().clear();
    clearAppSettings();
    for (const suffix of ['', '.backup', '.tmp']) {
      localStorage.removeItem(STORAGE_KEYS.BEST_SCORES + suffix);
    }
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
    const parsed: unknown = JSON.parse(jsonString);
    if (!isSavePayload(parsed, true)) {
      throw new Error('Invalid or unsupported save data');
    }
    return saveSaveData(hydrateSaveData(parsed));
  } catch (error) {
    console.error('Failed to import save data:', error);
    return false;
  }
}
