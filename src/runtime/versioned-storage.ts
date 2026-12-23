import {
  createMemoryStorageAdapter,
  createVersionedStore,
  type ArcadeStorageAdapter,
} from '@arcade/runtime/storage';

export interface LegacyCompatibleVersionedStoreOptions<T> {
  adapter: ArcadeStorageAdapter;
  key: string;
  version: number;
  defaults?: T | (() => T);
  migrations?: Record<
    number,
    (data: unknown, context: Readonly<{ from: number; to: number }>) => unknown
  >;
  validate?: (data: unknown) => boolean;
  backupKey?: string;
  now?: () => number;
  onCorruption?: (context: unknown) => void;
  parseLegacy: (raw: string) => T | null;
  /** Recognizes payloads written by a newer release, with or without envelope. */
  isNewerPayload?: (payload: unknown) => boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Runtime owns envelope validation, revisions and recovery. The legacy hook
 * applies to every candidate, including the raw backup left by a first upgrade.
 */
export function createLegacyCompatibleVersionedStore<T>(
  options: LegacyCompatibleVersionedStoreOptions<T>
) {
  const backupKey = options.backupKey ?? `${options.key}.backup`;
  const tempKey = `${options.key}.tmp`;
  const makeStore = (adapter: ArcadeStorageAdapter) =>
    createVersionedStore<T>({
      adapter,
      key: options.key,
      version: options.version,
      ...(options.defaults === undefined ? {} : { defaults: options.defaults }),
      ...(options.migrations === undefined ? {} : { migrations: options.migrations }),
      ...(options.validate === undefined ? {} : { validate: options.validate }),
      backupKey,
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.onCorruption === undefined ? {} : { onCorruption: options.onCorruption }),
      preEnvelopeMigration: (value) => {
        const data = options.parseLegacy(JSON.stringify(value));
        if (data === null) throw new Error('Invalid legacy storage payload');
        return { data, version: options.version };
      },
    });

  const store = makeStore(options.adapter);
  const isFromNewerRelease = (raw: string | null): boolean => {
    if (raw === null) return false;
    try {
      const value: unknown = JSON.parse(raw);
      if (!isRecord(value)) return false;
      if (typeof value.format !== 'number') return options.isNewerPayload?.(value) ?? false;
      return (
        value.format > 1 ||
        (typeof value.version === 'number' && value.version > options.version) ||
        (options.isNewerPayload?.(value.data) ?? false)
      );
    } catch {
      return false;
    }
  };
  /** Read every candidate without letting Runtime repair or migrate the disk. */
  const loadDetached = () => {
    const seed: Record<string, string> = {};
    for (const key of [options.key, tempKey, backupKey]) {
      const value = options.adapter.getItem(key);
      if (value !== null) seed[key] = value;
    }
    return makeStore(createMemoryStorageAdapter(seed)).load();
  };
  const load = () => {
    const raw = options.adapter.getItem(options.key);
    if (isFromNewerRelease(raw)) {
      return Object.freeze({ ...loadDetached(), legacyUpgraded: false });
    }
    let legacyPrimary = false;
    if (raw !== null) {
      try {
        legacyPrimary = JSON.parse(raw)?.format !== 1 && options.parseLegacy(raw) !== null;
      } catch {
        // Runtime will try temporary and backup candidates.
      }
    }
    const result = store.load();
    if (result.source === 'default') {
      // Runtime repairs recovered candidates on read. If quota prevents that
      // repair, recover the readable data in memory without touching disk.
      const fallback = loadDetached();
      if (fallback.source !== 'default') {
        return Object.freeze({ ...fallback, legacyUpgraded: false });
      }
    }
    const legacyUpgraded = legacyPrimary && result.source === 'primary' && result.migrated;
    return Object.freeze({
      ...result,
      migrated: legacyUpgraded ? false : result.migrated,
      legacyUpgraded,
    });
  };

  return Object.freeze({
    save(data: T, metadata?: Parameters<typeof store.save>[1]) {
      // Damaged records are repaired, but a newer release's data is intact and
      // merely unknown here: an older build must not replace it.
      if (isFromNewerRelease(options.adapter.getItem(options.key))) {
        throw new Error(`Refusing to overwrite ${options.key} written by a newer release`);
      }
      // Repair a corrupt primary before saving so the last good backup is not
      // replaced by the damaged record. If repair cannot persist, fail closed.
      const result = load();
      if (result.source !== 'default' && store.load().source === 'default') {
        throw new Error('Cannot persist recovered storage');
      }
      return store.save(data, metadata);
    },
    clear: store.clear,
    inspect: store.inspect,
    load,
    store,
  });
}

export type LegacyCompatibleVersionedStore<T> = ReturnType<
  typeof createLegacyCompatibleVersionedStore<T>
>;
