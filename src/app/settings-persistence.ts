import type { SerializableSettingsState, SettingsState } from '@/app/app-shell/types';
import { deserializeInputBinding, serializeInputBinding } from '@/core/input/input-binding';
import { createLegacyCompatibleVersionedStore } from '@/runtime/versioned-storage';
import { createStorageAdapter } from '@arcade/runtime/storage';
import { DEFAULT_SETTINGS, type GameSettings, STORAGE_KEYS } from './config';

const SETTINGS_SCHEMA_VERSION = 2 as const;
const SETTINGS_STORE_VERSION = 1 as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<Value extends string>(value: unknown, values: readonly Value[]): value is Value {
  return typeof value === 'string' && values.includes(value as Value);
}

export function parseSerializableSettings(
  value: unknown
): Partial<SerializableSettingsState> | null {
  if (!isRecord(value)) return null;
  const parsed: Partial<SerializableSettingsState> = {};
  if (value.schemaVersion === SETTINGS_SCHEMA_VERSION)
    parsed.schemaVersion = SETTINGS_SCHEMA_VERSION;
  if (typeof value.skipStageIntro === 'boolean') parsed.skipStageIntro = value.skipStageIntro;
  if (isOneOf(value.impactMotion, ['full', 'reduced', 'none'])) {
    parsed.impactMotion = value.impactMotion;
  }
  if (isOneOf(value.combatFlashes, ['full', 'reduced', 'none'])) {
    parsed.combatFlashes = value.combatFlashes;
  }
  if (isOneOf(value.spectatorDetail, ['minimal', 'tactical', 'lab'])) {
    parsed.spectatorDetail = value.spectatorDetail;
  }
  if (isRecord(value.bindings)) {
    parsed.bindings = value.bindings as SerializableSettingsState['bindings'];
  }
  return parsed;
}

export function toSerializableSettings(settings: SettingsState): SerializableSettingsState {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    skipStageIntro: settings.skipStageIntro,
    impactMotion: settings.impactMotion,
    combatFlashes: settings.combatFlashes,
    spectatorDetail: settings.spectatorDetail,
    bindings: {
      player1: serializeInputBinding(settings.bindings.player1),
      player2: serializeInputBinding(settings.bindings.player2),
    },
  };
}

export function applySerializableSettings(
  settings: SettingsState,
  persisted: Partial<SerializableSettingsState> | null | undefined
): SettingsState {
  if (!persisted) return settings;
  return {
    ...settings,
    skipStageIntro: persisted.skipStageIntro ?? settings.skipStageIntro,
    impactMotion: persisted.impactMotion ?? settings.impactMotion,
    combatFlashes: persisted.combatFlashes ?? settings.combatFlashes,
    spectatorDetail: persisted.spectatorDetail ?? settings.spectatorDetail,
    bindings: {
      player1: deserializeInputBinding(1, persisted.bindings?.player1, settings.bindings.player1),
      player2: deserializeInputBinding(2, persisted.bindings?.player2, settings.bindings.player2),
    },
  };
}

type StoredSettings = Partial<SerializableSettingsState & GameSettings>;

function parseStoredSettings(value: unknown): StoredSettings | null {
  if (!isRecord(value)) return null;
  const parsed: StoredSettings = parseSerializableSettings(value) ?? {};
  for (const key of [
    'masterVolume',
    'musicVolume',
    'sfxVolume',
    'audioLatencyCalibration',
  ] as const) {
    const entry = value[key];
    if (typeof entry === 'number' && Number.isFinite(entry)) parsed[key] = entry;
  }
  for (const key of ['screenShake', 'showHitboxes'] as const) {
    const entry = value[key];
    if (typeof entry === 'boolean') parsed[key] = entry;
  }
  return Object.keys(parsed).length > 0 ? parsed : null;
}

function createSettingsStore() {
  return createLegacyCompatibleVersionedStore<StoredSettings>({
    adapter: createStorageAdapter(localStorage),
    key: STORAGE_KEYS.SETTINGS,
    version: SETTINGS_STORE_VERSION,
    defaults: {},
    validate: (value) => parseStoredSettings(value) !== null,
    parseLegacy: (raw) => parseStoredSettings(JSON.parse(raw)),
    isNewerPayload: (value) =>
      isRecord(value) &&
      typeof value.schemaVersion === 'number' &&
      value.schemaVersion > SETTINGS_SCHEMA_VERSION,
    onCorruption: (context) => {
      console.error('Failed to read versioned settings store:', context);
    },
  });
}

function updateSettings(patch: StoredSettings): boolean {
  try {
    const store = createSettingsStore();
    store.save({ ...store.load().data, ...patch });
    return true;
  } catch (error) {
    console.error('Failed to save settings:', error);
    return false;
  }
}

export function loadAppSettings(base: SettingsState): SettingsState {
  try {
    return applySerializableSettings(base, createSettingsStore().load().data);
  } catch (error) {
    console.error('Failed to load app settings:', error);
    return base;
  }
}

export function saveAppSettings(settings: SettingsState): boolean {
  return updateSettings(toSerializableSettings(settings));
}

/** Compatibility projection for the original bootstrap/audio settings model. */
export function loadGameSettings(base: GameSettings = DEFAULT_SETTINGS): GameSettings {
  try {
    const stored = createSettingsStore().load().data;
    return {
      masterVolume: stored.masterVolume ?? base.masterVolume,
      musicVolume: stored.musicVolume ?? base.musicVolume,
      sfxVolume: stored.sfxVolume ?? base.sfxVolume,
      audioLatencyCalibration: stored.audioLatencyCalibration ?? base.audioLatencyCalibration,
      screenShake: stored.screenShake ?? base.screenShake,
      showHitboxes: stored.showHitboxes ?? base.showHitboxes,
    };
  } catch (error) {
    console.error('Failed to load game settings:', error);
    return { ...base };
  }
}

export function saveGameSettings(settings: Partial<GameSettings>): boolean {
  return updateSettings(settings);
}

export function clearAppSettings(): void {
  createSettingsStore().clear();
}
