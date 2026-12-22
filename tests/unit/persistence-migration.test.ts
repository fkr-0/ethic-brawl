import { createInitialAppShellState } from '@/app/app-shell/scene-factory';
import { loadSettings, saveSettings } from '@/app/bootstrap';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '@/app/config';
import { loadAppSettings, saveAppSettings } from '@/app/settings-persistence';
import { beforeEach, describe, expect, it } from 'vitest';

describe('persistence migration', () => {
  beforeEach(() => localStorage.clear());

  it('keeps both settings models when the bootstrap compatibility writer runs', () => {
    const base = createInitialAppShellState().settings;
    expect(saveAppSettings({ ...base, skipStageIntro: true, impactMotion: 'none' })).toBe(true);
    saveSettings({ ...DEFAULT_SETTINGS, masterVolume: 0.25 });
    expect(loadAppSettings(base)).toMatchObject({ skipStageIntro: true, impactMotion: 'none' });
    expect(loadSettings().masterVolume).toBe(0.25);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) ?? '{}').format).toBe(1);
  });

  it('reads legacy bootstrap settings after the app writer saves its preferences', () => {
    const base = createInitialAppShellState().settings;
    localStorage.setItem(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ ...DEFAULT_SETTINGS, masterVolume: 0.3 })
    );
    expect(saveAppSettings({ ...base, skipStageIntro: true })).toBe(true);
    expect(loadSettings().masterVolume).toBe(0.3);
    expect(loadAppSettings(base).skipStageIntro).toBe(true);
  });
});
