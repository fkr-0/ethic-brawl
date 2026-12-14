import { createVersionedStore, type ArcadeStorageAdapter } from '@arcade/runtime/storage';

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

function hasEnvelopeMarker(value: unknown): boolean {
  return typeof value === 'object' && value !== null && Object.hasOwn(value, 'format');
}

/**
 * Runtime's versioned store deliberately rejects pre-envelope JSON. Ethic Brawl
 * already has raw localStorage payloads in the wild, so this bridge performs a
 * one-time parse of that legacy payload before the Runtime store loads it.
 *
 * Calling Runtime `save()` while the raw legacy value is still at the primary
 * key naturally preserves that value at Runtime's backup key before replacing
 * the primary with the checksummed envelope.
 */
export function createLegacyCompatibleVersionedStore<T>(
  options: LegacyCompatibleVersionedStoreOptions<T>
) {
  const createStore = (adapter: ArcadeStorageAdapter) =>
    createVersionedStore<T>({
      adapter,
      key: options.key,
      version: options.version,
      ...(options.defaults === undefined ? {} : { defaults: options.defaults }),
      ...(options.migrations === undefined ? {} : { migrations: options.migrations }),
      ...(options.validate === undefined ? {} : { validate: options.validate }),
      ...(options.backupKey === undefined ? {} : { backupKey: options.backupKey }),
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.onCorruption === undefined ? {} : { onCorruption: options.onCorruption }),
      preEnvelopeMigration: (record) => {
        if (hasEnvelopeMarker(record)) throw new Error('Unsupported storage envelope');
        const legacy = options.parseLegacy(JSON.stringify(record));
        if (legacy === null) throw new Error('Invalid legacy storage payload');
        return { data: legacy, version: options.version };
      },
    });
  const store = createStore(options.adapter);
  // Runtime recovery normally promotes backup/temp to primary. Probe through a
  // read-only adapter instead: a damaged or newer primary must remain intact.
  const reader = createStore({
    getItem: (key) => options.adapter.getItem(key),
    setItem: () => {},
    removeItem: () => {},
  });
  const keys = [options.key, options.backupKey ?? `${options.key}.backup`, `${options.key}.tmp`];

  return Object.freeze({
    save(data: T, metadata?: Parameters<typeof store.save>[1]) {
      if (
        keys.some((key) => options.adapter.getItem(key) !== null) &&
        reader.load().source !== 'primary'
      ) {
        throw new Error('Storage recovery requires an explicit reset');
      }
      return store.save(data, metadata);
    },
    clear: store.clear,
    inspect: store.inspect,
    load() {
      const result = reader.load();
      const raw = options.adapter.getItem(options.key);
      const legacyUpgraded =
        result.source === 'primary' && raw !== null && !hasEnvelopeMarker(JSON.parse(raw));
      if (result.source === 'primary' && result.migrated) {
        try {
          if (legacyUpgraded) {
            store.save(result.data, { revision: 0 });
          } else {
            // Commit the already validated primary migration once. Calling the
            // writable Runtime load here could retry backup promotion on a write failure.
            const envelope = JSON.parse(raw ?? '{}') as { savedAt?: number; revision?: number };
            store.save(result.data, {
              ...(typeof envelope.savedAt === 'number' ? { savedAt: envelope.savedAt } : {}),
              ...(typeof envelope.revision === 'number' ? { revision: envelope.revision + 1 } : {}),
            });
          }
        } catch {
          // A read-only or quota-limited store can still supply usable data.
          return Object.freeze({ ...result, legacyUpgraded: false });
        }
      }
      return Object.freeze({
        ...result,
        migrated: legacyUpgraded ? false : result.migrated,
        legacyUpgraded,
      });
    },
  });
}

export type LegacyCompatibleVersionedStore<T> = ReturnType<
  typeof createLegacyCompatibleVersionedStore<T>
>;
