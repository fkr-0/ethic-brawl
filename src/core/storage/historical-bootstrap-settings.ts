import { DEFAULT_SETTINGS, type GameSettings, STORAGE_KEYS } from '@/app/config';

// Unlike the rolling Runtime backup, this archive survives subsequent presentation saves.
export const BOOTSTRAP_SETTINGS_ARCHIVE = `${STORAGE_KEYS.SETTINGS}.bootstrap`;

export function parseHistoricalBootstrapSettings(raw: string | null): Partial<GameSettings> | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const entries = Object.entries(value);
    if (!entries.length) return null;
    for (const [key, field] of entries) {
      if (!Object.hasOwn(DEFAULT_SETTINGS, key)) return null;
      if (
        typeof field !== typeof DEFAULT_SETTINGS[key as keyof GameSettings] ||
        (typeof field === 'number' && !Number.isFinite(field))
      )
        return null;
    }
    return value as Partial<GameSettings>;
  } catch {
    return null;
  }
}

// Secure the exact original bytes before allowing the settings store to replace them.
export function archiveHistoricalBootstrapSettings(storage: Storage): void {
  const raw = storage.getItem(STORAGE_KEYS.SETTINGS);
  if (raw === null || !parseHistoricalBootstrapSettings(raw)) return;
  const archived = storage.getItem(BOOTSTRAP_SETTINGS_ARCHIVE);
  if (archived === raw) return;
  if (archived !== null) throw new Error('Conflicting historical bootstrap settings archive');
  storage.setItem(BOOTSTRAP_SETTINGS_ARCHIVE, raw);
}

export function readHistoricalBootstrapSettings(storage: Storage): Partial<GameSettings> | null {
  try {
    return (
      parseHistoricalBootstrapSettings(storage.getItem(STORAGE_KEYS.SETTINGS)) ??
      parseHistoricalBootstrapSettings(storage.getItem(BOOTSTRAP_SETTINGS_ARCHIVE))
    );
  } catch {
    return null;
  }
}
