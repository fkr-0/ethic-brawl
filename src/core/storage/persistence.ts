/**
 * LocalStorage persistence wrapper with type safety
 */

import { STORAGE_KEYS } from '@/app/config';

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
    unlockedCharacters: ['camus', 'leibniz', 'machiavelli', 'diogenes'],
    unlockedItems: [],
    totalPlayTime: 0,
    lastPlayed: new Date().toISOString(),
  };
}

/**
 * Load save data from localStorage
 */
export function loadSaveData(): SaveData {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.PROGRESS);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<SaveData>;
      return hydrateSaveData(parsed);
    }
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
    localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(persisted));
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
export function clearAllData(): boolean {
  try {
    localStorage.removeItem(STORAGE_KEYS.PROGRESS);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    localStorage.removeItem(STORAGE_KEYS.BEST_SCORES);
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
    const parsed = JSON.parse(jsonString) as Partial<SaveData>;
    if (typeof parsed.version !== 'number') {
      throw new Error('Invalid save data: missing version');
    }
    if (parsed.version > SAVE_VERSION) {
      throw new Error(`Unsupported save data version: ${parsed.version}`);
    }
    return saveSaveData(hydrateSaveData(parsed));
  } catch (error) {
    console.error('Failed to import save data:', error);
    return false;
  }
}
