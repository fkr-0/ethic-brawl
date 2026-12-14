import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterAnimationMap } from '@/render/sprites/types';

const { load, moduleLoaded } = vi.hoisted(() => ({
  load: vi.fn(),
  moduleLoaded: vi.fn(),
}));

vi.mock('@/render/sprites/sprite-integration', () => {
  moduleLoaded();
  return { loadCharacterSprites: load };
});

const loadedMap = {
  characterId: 'camus',
  atlas: { image: { width: 512 } },
} as CharacterAnimationMap;
const fallbackMap = { characterId: 'camus', atlas: null } as CharacterAnimationMap;

describe('on-demand sprite atlas loading', () => {
  beforeEach(() => {
    vi.resetModules();
    load.mockReset();
  });

  it('keeps the atlas implementation unloaded during initial cache inspection', async () => {
    const store = await import('@/render/sprites/sprite-store');
    expect(store.getSpriteLoadReport()).toEqual({ requested: 0, loaded: [], failed: [] });
    expect(store.getCharacterAnimationMap('camus')).toBeNull();
    expect(moduleLoaded).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it('shares in-flight construction and caches the resolved animation map', async () => {
    const store = await import('@/render/sprites/sprite-store');
    load.mockResolvedValue(loadedMap);
    const first = store.initializeCharacterSprites('camus');
    const second = store.initializeCharacterSprites('camus');
    expect(await Promise.all([first, second])).toEqual([loadedMap, loadedMap]);
    expect(load).toHaveBeenCalledOnce();
    expect(await store.initializeCharacterSprites('camus')).toBe(loadedMap);
    expect(store.getCharacterAnimationMap('camus')).toBe(loadedMap);
    expect(store.getSpriteLoadReport()).toEqual({ requested: 1, loaded: ['camus'], failed: [] });
    expect(load).toHaveBeenCalledOnce();
  });

  it('retains the procedural fallback and the original image failure diagnostic', async () => {
    const store = await import('@/render/sprites/sprite-store');
    load.mockImplementation(async (_id: string, onFailure: (reason: string) => void) => {
      onFailure('image missing');
      return fallbackMap;
    });
    expect(await store.initializeCharacterSprites('camus')).toBe(fallbackMap);
    expect(store.getCharacterAnimationMap('camus')).toBe(fallbackMap);
    expect(store.getSpriteLoadReport()).toEqual({
      requested: 1,
      loaded: [],
      failed: [{ characterId: 'camus', reason: 'image missing' }],
    });
    expect(await store.initializeCharacterSprites('camus')).toBe(fallbackMap);
    expect(load).toHaveBeenCalledOnce();
  });

  it('records a rejected load without caching a false success and permits retry', async () => {
    const store = await import('@/render/sprites/sprite-store');
    load.mockRejectedValueOnce(new Error('atlas unavailable')).mockResolvedValueOnce(loadedMap);
    await expect(store.initializeCharacterSprites('camus')).rejects.toThrow('atlas unavailable');
    expect(store.getCharacterAnimationMap('camus')).toBeNull();
    expect(store.getSpriteLoadReport()).toEqual({
      requested: 1,
      loaded: [],
      failed: [{ characterId: 'camus', reason: 'atlas unavailable' }],
    });
    expect(await store.initializeCharacterSprites('camus')).toBe(loadedMap);
    expect(store.getSpriteLoadReport()).toEqual({ requested: 1, loaded: ['camus'], failed: [] });
    expect(load).toHaveBeenCalledTimes(2);
  });
});
