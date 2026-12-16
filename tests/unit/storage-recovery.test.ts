import { createFightRuntime } from '@/app/fight-runtime';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { STORAGE_KEYS } from '@/app/config';
import * as bootstrap from '@/app/bootstrap';
import {
  loadAppSettings,
  saveAppSettings,
  toSerializableSettings,
} from '@/app/settings-persistence';
import {
  clearAllData,
  createDefaultSaveData,
  importSaveData,
  loadSaveData,
  saveBestScore,
  saveSettings,
  unlockItem,
} from '@/core/storage/persistence';
import { createStorageAdapter, createVersionedStore } from '@arcade/runtime/storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('persistence recovery without implicit overwrite', () => {
  const settingsKey = STORAGE_KEYS.SETTINGS;
  const progressKey = STORAGE_KEYS.PROGRESS;

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['{broken', 'null', '[]', '{}', '{"format":2}', '{"schemaVersion":99}'])(
    'preserves an unreadable settings primary (%s) even when a backup can be read',
    (raw) => {
      const base = createInitialAppShellState().settings;
      const backup = JSON.stringify(toSerializableSettings({ ...base, impactMotion: 'none' }));
      localStorage.setItem(settingsKey, raw);
      localStorage.setItem(`${settingsKey}.backup`, backup);
      expect(loadAppSettings(base).impactMotion).toBe('none');
      expect(saveAppSettings(base)).toBe(false);
      expect(localStorage.getItem(settingsKey)).toBe(raw);
      expect(localStorage.getItem(`${settingsKey}.backup`)).toBe(backup);
      expect(localStorage.getItem(`${settingsKey}.tmp`)).toBeNull();
    }
  );

  it('reads the temporary recovery candidate without modifying a checksum-damaged primary', () => {
    const base = createInitialAppShellState().settings;
    const runtime = createVersionedStore({
      adapter: createStorageAdapter(localStorage),
      key: settingsKey,
      version: 1,
    });
    runtime.save(toSerializableSettings({ ...base, impactMotion: 'none' }));
    const backup = localStorage.getItem(settingsKey) ?? '';
    runtime.save(toSerializableSettings({ ...base, impactMotion: 'reduced' }));
    const temporary = localStorage.getItem(settingsKey) ?? '';
    const corrupt = JSON.stringify({ ...JSON.parse(temporary), checksum: 'invalid' });
    localStorage.setItem(settingsKey, corrupt);
    localStorage.setItem(`${settingsKey}.tmp`, temporary);
    expect(loadAppSettings(base).impactMotion).toBe('reduced');
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(settingsKey)).toBe(corrupt);
    expect(localStorage.getItem(`${settingsKey}.tmp`)).toBe(temporary);
    expect(localStorage.getItem(`${settingsKey}.backup`)).toBe(backup);
  });

  it('does not downgrade a checksummed future settings envelope', () => {
    const base = createInitialAppShellState().settings;
    createVersionedStore({
      adapter: createStorageAdapter(localStorage),
      key: settingsKey,
      version: 99,
    }).save(toSerializableSettings({ ...base, combatFlashes: 'none' }));
    const raw = localStorage.getItem(settingsKey);
    expect(loadAppSettings(base)).toEqual(base);
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
  });

  it.each([
    '{broken',
    'null',
    '[]',
    '{}',
    '{"version":99}',
    '{"version":"2"}',
    '{"version":2}',
    '{"version":2,"settings":"broken"}',
    '{"version":2,"settings":{"masterVolume":"broken"}}',
    '{"version":2,"bestScores":[null]}',
  ])(
    'preserves unreadable progression (%s) through unrelated settings and rewards writes',
    (raw) => {
      localStorage.setItem(progressKey, raw);
      const defaults = loadSaveData();
      expect(defaults.campaignProgress).toBeNull();
      expect(saveSettings({ ...defaults.settings, masterVolume: 0.1 })).toBe(false);
      expect(unlockItem('synthetic-reward')).toBe(false);
      expect(localStorage.getItem(progressKey)).toBe(raw);
    }
  );

  it('leaves character selection usable when Story persistence rejects a new run', async () => {
    localStorage.setItem(progressKey, '{broken');
    const appState = createInitialAppShellState();
    appState.gameMode = 'stage';
    appState.characterSelectPhase = 1;
    const input = { player1: createEmptyPlayerInput(), player2: createEmptyPlayerInput() };
    const transitionTo = vi.fn(async () => true);
    const scenes = buildAppScenes(
      { fightRuntime: createFightRuntime(), getLatestInput: () => input, transitionTo },
      appState
    );
    const scene = scenes.find((candidate) => candidate.name === 'character-select');
    if (!scene) throw new Error('Missing character selection');
    input.player1.confirm = true;
    scene.update(1);
    expect(appState.campaignBusy).toBe(true);
    await vi.waitFor(() => expect(appState.campaignBusy).toBe(false));
    expect(transitionTo).not.toHaveBeenCalled();
    expect(localStorage.getItem(progressKey)).toBe('{broken');
    expect(console.error).toHaveBeenCalledWith(
      'Failed to start persisted Story campaign:',
      expect.any(Error)
    );
  });

  it('recovers the exact aggregate backup after checksum corruption without promotion', () => {
    expect(saveBestScore({ character: 'camus', score: 123, stage: 1, date: '2026-01-01' })).toBe(
      true
    );
    const previous = localStorage.getItem(progressKey);
    expect(unlockItem('synthetic-reward')).toBe(true);
    expect(localStorage.getItem(`${progressKey}.backup`)).toBe(previous);
    const envelope = JSON.parse(localStorage.getItem(progressKey) ?? '{}');
    const corrupt = JSON.stringify({ ...envelope, checksum: 'invalid' });
    localStorage.setItem(progressKey, corrupt);
    expect(loadSaveData().bestScores[0]?.score).toBe(123);
    expect(loadSaveData().unlockedItems).not.toContain('synthetic-reward');
    expect(unlockItem('another-reward')).toBe(false);
    expect(localStorage.getItem(progressKey)).toBe(corrupt);
    expect(localStorage.getItem(`${progressKey}.backup`)).toBe(previous);
  });

  it('rejects malformed or unknown-version imports without modifying an existing profile', () => {
    expect(unlockItem('keep-me')).toBe(true);
    const original = localStorage.getItem(progressKey);
    for (const raw of [
      '{broken',
      'null',
      '[]',
      '{}',
      '{"version":99}',
      '{"version":"2"}',
      '{"version":2,"settings":"broken"}',
      '{"version":2,"settings":{"masterVolume":"broken"}}',
      '{"version":2,"bestScores":[null]}',
    ]) {
      expect(importSaveData(raw)).toBe(false);
      expect(localStorage.getItem(progressKey)).toBe(original);
    }
  });

  it('retains legacy profile data and audio preferences on save and reload', () => {
    localStorage.setItem(
      progressKey,
      JSON.stringify({
        version: 1,
        settings: { masterVolume: 0.23, musicVolume: 0.45 },
        unlockedItems: ['legacy-reward'],
        totalPlayTime: 123,
      })
    );
    expect(loadSaveData()).toMatchObject({
      version: 2,
      settings: { masterVolume: 0.23, musicVolume: 0.45, audioLatencyCalibration: 0 },
      unlockedItems: ['legacy-reward'],
      totalPlayTime: 123,
    });
    expect(JSON.parse(localStorage.getItem(progressKey) ?? '{}')).toMatchObject({
      format: 1,
      version: 1,
      data: { version: 2, unlockedItems: ['legacy-reward'] },
    });
    expect(JSON.parse(localStorage.getItem(`${progressKey}.backup`) ?? '{}')).toMatchObject({
      version: 1,
    });
    expect(unlockItem('new-reward')).toBe(true);
    expect(loadSaveData()).toMatchObject({
      settings: { masterVolume: 0.23, musicVolume: 0.45 },
      unlockedItems: ['legacy-reward', 'new-reward'],
      totalPlayTime: 123,
    });
  });

  it('removes the duplicate bootstrap settings path and keeps the two stores independent', () => {
    const base = createInitialAppShellState().settings;
    expect(saveAppSettings({ ...base, impactMotion: 'none' })).toBe(true);
    const raw = localStorage.getItem(settingsKey);
    expect(bootstrap).not.toHaveProperty('loadSettings');
    expect(bootstrap).not.toHaveProperty('saveSettings');
    expect(
      saveSettings({ ...loadSaveData().settings, masterVolume: 0.23, showHitboxes: true })
    ).toBe(true);
    expect(loadSaveData().settings).toMatchObject({ masterVolume: 0.23, showHitboxes: true });
    expect(loadSaveData().settings.masterVolume).toBe(0.23);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
    expect(loadAppSettings(base).impactMotion).toBe('none');
  });

  it('returns defaults and reports unsuccessful writes if storage access is denied', () => {
    const denied = () => {
      throw new Error('Storage denied');
    };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied });
    const base = createInitialAppShellState().settings;
    expect(loadAppSettings(base)).toEqual(base);
    expect(saveAppSettings(base)).toBe(false);
    expect(loadSaveData().settings).toEqual(createDefaultSaveData().settings);
    expect(unlockItem('synthetic-reward')).toBe(false);
    expect(clearAllData(true)).toBe(false);
  });

  it('preserves readable legacy preferences when migration writes are denied', () => {
    const base = createInitialAppShellState().settings;
    const raw = JSON.stringify(toSerializableSettings({ ...base, impactMotion: 'none' }));
    const denied = () => {
      throw new Error('Quota denied');
    };
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === settingsKey ? raw : null),
      setItem: denied,
      removeItem: denied,
    });
    expect(loadAppSettings(base).impactMotion).toBe('none');
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
  });

  const historical = {
    masterVolume: 0.21,
    musicVolume: 0.32,
    sfxVolume: 0.43,
    audioLatencyCalibration: 17,
    screenShake: false,
    showHitboxes: true,
  };
  const historicalRaw = JSON.stringify(historical, null, 2);
  const archiveKey = `${settingsKey}.bootstrap`;

  it.each([true, false])(
    'migrates historical bootstrap settings in either load order (%s)',
    (appFirst) => {
      localStorage.setItem(settingsKey, historicalRaw);
      const base = createInitialAppShellState().settings;
      if (appFirst) {
        expect(loadAppSettings(base)).toEqual(base);
        expect(saveAppSettings({ ...base, impactMotion: 'none' })).toBe(true);
      }
      expect(loadSaveData().settings).toEqual(historical);
      const aggregate = localStorage.getItem(progressKey);
      expect(JSON.parse(aggregate ?? '{}')).toMatchObject({
        format: 1,
        data: { settings: historical },
      });
      if (!appFirst) expect(loadAppSettings(base)).toEqual(base);
      expect(saveAppSettings({ ...base, impactMotion: 'reduced' })).toBe(true);
      expect(loadAppSettings(base).impactMotion).toBe('reduced');
      expect(localStorage.getItem(archiveKey)).toBe(historicalRaw);
      expect(loadSaveData().settings).toEqual(historical);
      expect(localStorage.getItem(progressKey)).toBe(aggregate);
      expect(saveSettings({ ...historical, masterVolume: 0.9 })).toBe(true);
      expect(loadSaveData().settings.masterVolume).toBe(0.9);
      expect(clearAllData(false)).toBe(false);
      expect(localStorage.getItem(archiveKey)).toBe(historicalRaw);
      expect(clearAllData(true)).toBe(true);
      expect(localStorage.getItem(archiveKey)).toBeNull();
      expect(loadSaveData().settings).toEqual(createDefaultSaveData().settings);
    }
  );

  it('archives partial historical settings even when a presentation save happens first', () => {
    const raw = '{ "sfxVolume": 0, "screenShake": false }';
    const base = createInitialAppShellState().settings;
    localStorage.setItem(settingsKey, raw);
    expect(saveAppSettings({ ...base, impactMotion: 'none' })).toBe(true);
    expect(saveAppSettings({ ...base, combatFlashes: 'none' })).toBe(true);
    expect(loadSaveData().settings).toEqual({
      ...createDefaultSaveData().settings,
      sfxVolume: 0,
      screenShake: false,
    });
    expect(localStorage.getItem(archiveKey)).toBe(raw);
    expect(loadAppSettings(base).combatFlashes).toBe('none');
  });

  it('does not replace conflicting archived bytes', () => {
    const base = createInitialAppShellState().settings;
    const archived = '{"masterVolume":0.1}';
    localStorage.setItem(archiveKey, archived);
    localStorage.setItem(settingsKey, historicalRaw);
    expect(loadAppSettings(base)).toEqual(base);
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(archiveKey)).toBe(archived);
    expect(localStorage.getItem(settingsKey)).toBe(historicalRaw);
    expect(loadSaveData().settings).toEqual(historical);
  });

  it('does not overwrite a future checksummed aggregate or its backup', () => {
    const runtime = createVersionedStore({
      adapter: createStorageAdapter(localStorage),
      key: progressKey,
      version: 99,
    });
    runtime.save(createDefaultSaveData());
    runtime.save({ ...createDefaultSaveData(), unlockedItems: ['future'] });
    const primary = localStorage.getItem(progressKey);
    const backup = localStorage.getItem(`${progressKey}.backup`);
    localStorage.setItem(settingsKey, historicalRaw);
    expect(loadSaveData().settings).toEqual(createDefaultSaveData().settings);
    expect(unlockItem('reject-me')).toBe(false);
    expect(localStorage.getItem(progressKey)).toBe(primary);
    expect(localStorage.getItem(`${progressKey}.backup`)).toBe(backup);
    expect(localStorage.getItem(settingsKey)).toBe(historicalRaw);
  });

  it('does not replace a corrupt aggregate with historical settings when a canonical backup exists', () => {
    expect(saveSettings({ ...createDefaultSaveData().settings, masterVolume: 0.9 })).toBe(true);
    const backup = localStorage.getItem(progressKey);
    expect(unlockItem('new')).toBe(true);
    const corrupt = JSON.stringify({
      ...JSON.parse(localStorage.getItem(progressKey) ?? '{}'),
      checksum: 'invalid',
    });
    localStorage.setItem(progressKey, corrupt);
    localStorage.setItem(settingsKey, historicalRaw);
    expect(loadSaveData().settings.masterVolume).toBe(0.9);
    expect(unlockItem('reject-me')).toBe(false);
    expect(localStorage.getItem(progressKey)).toBe(corrupt);
    expect(localStorage.getItem(`${progressKey}.backup`)).toBe(backup);
  });

  it('preserves canonical aggregate settings and progression over conflicting bootstrap data', () => {
    const canonical = { ...createDefaultSaveData().settings, masterVolume: 0.91 };
    expect(saveSettings(canonical)).toBe(true);
    expect(unlockItem('keep-me')).toBe(true);
    const original = localStorage.getItem(progressKey);
    localStorage.setItem(settingsKey, historicalRaw);
    expect(loadSaveData()).toMatchObject({ settings: canonical, unlockedItems: ['keep-me'] });
    expect(localStorage.getItem(progressKey)).toBe(original);
    expect(loadAppSettings(createInitialAppShellState().settings)).toBeDefined();
    expect(localStorage.getItem(archiveKey)).toBe(historicalRaw);
  });

  it('fills only missing settings on migration of an existing raw aggregate', () => {
    localStorage.setItem(settingsKey, historicalRaw);
    const raw = JSON.stringify({
      version: 1,
      settings: { masterVolume: 0.9 },
      unlockedItems: ['keep'],
    });
    localStorage.setItem(progressKey, raw);
    expect(loadSaveData()).toMatchObject({
      settings: { ...historical, masterVolume: 0.9 },
      unlockedItems: ['keep'],
    });
    expect(localStorage.getItem(`${progressKey}.backup`)).toBe(raw);
    expect(localStorage.getItem(settingsKey)).toBe(historicalRaw);
  });

  it.each([
    '{"masterVolume":"bad"}',
    '{"masterVolume":0.2,"screenShake":1}',
    '{"masterVolume":0.2,"version":99}',
    '{"masterVolume":0.2,"schemaVersion":99}',
    '{"masterVolume":0.2,"format":1}',
    '{"masterVolume":0.2,"unknown":true}',
    '{"masterVolume":1e999}',
  ])('does not migrate unrecognized bootstrap payload %s', (raw) => {
    const base = createInitialAppShellState().settings;
    localStorage.setItem(settingsKey, raw);
    expect(loadSaveData().settings).toEqual(createDefaultSaveData().settings);
    expect(loadAppSettings(base)).toEqual(base);
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
    expect(localStorage.getItem(archiveKey)).toBeNull();
    expect(localStorage.getItem(progressKey)).toBeNull();
  });

  it.each(['{broken', '{"version":99,"settings":{"masterVolume":0.9}}'])(
    'does not initialize or replace unreadable aggregate with bootstrap settings (%s)',
    (raw) => {
      localStorage.setItem(settingsKey, historicalRaw);
      localStorage.setItem(progressKey, raw);
      expect(loadSaveData().settings).toEqual(createDefaultSaveData().settings);
      expect(unlockItem('reject-me')).toBe(false);
      expect(localStorage.getItem(progressKey)).toBe(raw);
      expect(localStorage.getItem(settingsKey)).toBe(historicalRaw);
    }
  );

  it('keeps readable historical settings on quota failure and retries when writable', () => {
    const base = createInitialAppShellState().settings;
    const originalStorage = localStorage;
    originalStorage.setItem(settingsKey, historicalRaw);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => originalStorage.getItem(key),
      setItem: () => {
        throw new Error('Quota denied');
      },
      removeItem: () => {
        throw new Error('Quota denied');
      },
    });
    expect(loadSaveData().settings).toEqual(historical);
    expect(loadAppSettings(base)).toEqual(base);
    expect(saveAppSettings(base)).toBe(false);
    expect(originalStorage.getItem(settingsKey)).toBe(historicalRaw);
    expect(originalStorage.getItem(progressKey)).toBeNull();
    vi.unstubAllGlobals();
    expect(loadSaveData().settings).toEqual(historical);
    expect(saveAppSettings(base)).toBe(true);
    expect(localStorage.getItem(archiveKey)).toBe(historicalRaw);
  });

  it('makes reset cancellation a no-op and removes only owned keys when confirmed', () => {
    const keys = Object.values(STORAGE_KEYS).flatMap((key) => [key, `${key}.backup`, `${key}.tmp`]);
    for (const key of keys) localStorage.setItem(key, 'keep-until-confirmed');
    localStorage.setItem('unrelated', 'keep');
    expect(clearAllData()).toBe(false);
    expect(clearAllData(false)).toBe(false);
    for (const key of keys) expect(localStorage.getItem(key)).toBe('keep-until-confirmed');
    expect(clearAllData(true)).toBe(true);
    for (const key of keys) expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem('unrelated')).toBe('keep');
    expect(saveAppSettings(createInitialAppShellState().settings)).toBe(true);
  });
});
