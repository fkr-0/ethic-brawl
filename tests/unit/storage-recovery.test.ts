import { buildAppScenes, createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { STORAGE_KEYS } from '@/app/config';
import { createFightRuntime } from '@/app/fight-runtime';
import {
  loadAppSettings,
  saveAppSettings,
  toSerializableSettings,
} from '@/app/settings-persistence';
import { createEmptyPlayerInput } from '@/core/input/input-binding';
import {
  createDefaultSaveData,
  importSaveData,
  loadSaveData,
  unlockItem,
} from '@/core/storage/persistence';
import { createStorageAdapter, createVersionedStore } from '@arcade/runtime/storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('persistence recovery', () => {
  const settingsKey = STORAGE_KEYS.SETTINGS;
  const progressKey = STORAGE_KEYS.PROGRESS;
  const newerSave = JSON.stringify({ ...createDefaultSaveData(), version: 99 });

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('never overwrites progress written by a newer release', () => {
    localStorage.setItem(progressKey, newerSave);
    expect(unlockItem('reject-me')).toBe(false);
    expect(localStorage.getItem(progressKey)).toBe(newerSave);

    localStorage.clear();
    const runtime = createVersionedStore({
      adapter: createStorageAdapter(localStorage),
      key: progressKey,
      version: 99,
    });
    runtime.save({ ...createDefaultSaveData(), unlockedItems: ['future'] });
    const raw = localStorage.getItem(progressKey);
    expect(unlockItem('reject-me')).toBe(false);
    expect(localStorage.getItem(progressKey)).toBe(raw);
  });

  it('never overwrites settings written by a newer release', () => {
    const base = createInitialAppShellState().settings;
    const raw = JSON.stringify({ ...toSerializableSettings(base), schemaVersion: 99 });
    localStorage.setItem(settingsKey, raw);
    loadAppSettings(base);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
    expect(saveAppSettings(base)).toBe(false);
    expect(localStorage.getItem(settingsKey)).toBe(raw);
  });

  it('still lets a player save after a damaged record', () => {
    localStorage.setItem(progressKey, '{broken');
    expect(unlockItem('reward')).toBe(true);
    expect(loadSaveData().unlockedItems).toEqual(['reward']);
  });

  it('leaves character selection usable when Story persistence rejects a new run', async () => {
    localStorage.setItem(progressKey, newerSave);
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
    expect(localStorage.getItem(progressKey)).toBe(newerSave);
    expect(console.error).toHaveBeenCalledWith(
      'Failed to start persisted Story campaign:',
      expect.any(Error)
    );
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
});
