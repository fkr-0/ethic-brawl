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
  const load = () => {
    const raw = options.adapter.getItem(options.key);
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
      const seed: Record<string, string> = {};
      for (const key of [options.key, tempKey, backupKey]) {
        const value = options.adapter.getItem(key);
        if (value !== null) seed[key] = value;
      }
      if (Object.keys(seed).length > 0) {
        const fallback = makeStore(createMemoryStorageAdapter(seed)).load();
        if (fallback.source !== 'default') {
          return Object.freeze({ ...fallback, legacyUpgraded: false });
        }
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
