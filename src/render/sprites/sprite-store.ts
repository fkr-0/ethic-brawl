/** Sprite request state is available before the atlas implementation is needed. */
import { type CharacterId, getCharacterIds } from '@/content/characters/character-data';
import type { CharacterAnimationMap } from './types';

export interface SpriteLoadReport {
  requested: number;
  loaded: CharacterId[];
  failed: Array<{ characterId: CharacterId; reason: string }>;
}

export function getSpriteLoadReport(): SpriteLoadReport {
  const characterIds = [...spriteLoadRequests];
  return {
    requested: characterIds.length,
    loaded: characterIds.filter((id) => characterHasSpriteAssets(id)),
    failed: characterIds.flatMap((characterId) => {
      const reason = spriteLoadFailures.get(characterId);
      return reason ? [{ characterId, reason }] : [];
    }),
  };
}

/**
 * Player-adjustable multiplier applied after each atlas is normalized to a
 * consistent visible fighter height. A value of 1 is the authored default.
 */
let SPRITE_SCALE_FACTOR = 1;

/**
 * Grid spacing adjustment - pixels to subtract from frame dimensions to avoid overlap
 */
let GRID_SPACING = 0;

export function setGridSpacing(spacing: number): void {
  GRID_SPACING = spacing;
  console.info(`🔍 Grid spacing: ${GRID_SPACING}px (subtracted from frame dimensions)`);
}

export function getGridSpacing(): number {
  return GRID_SPACING;
}

export function setSpriteScaleFactor(scale: number): void {
  SPRITE_SCALE_FACTOR = Math.max(0.6, Math.min(1.5, scale));
}

export function getSpriteScaleFactor(): number {
  return SPRITE_SCALE_FACTOR;
}

/**
 * Global character animation map cache
 */
const characterAnimationMapCache = new Map<CharacterId, CharacterAnimationMap>();
const spriteLoadFailures = new Map<CharacterId, string>();
const spriteLoadRequests = new Set<CharacterId>();
const characterSpriteLoadPromises = new Map<CharacterId, Promise<CharacterAnimationMap>>();

export async function initializeCharacterSprites(
  characterId: CharacterId
): Promise<CharacterAnimationMap> {
  spriteLoadRequests.add(characterId);
  const cached = characterAnimationMapCache.get(characterId);
  if (cached) return cached;
  const pending = characterSpriteLoadPromises.get(characterId);
  if (pending) return pending;
  const load = import('./sprite-integration')
    .then(({ loadCharacterSprites }) =>
      loadCharacterSprites(characterId, (reason) => spriteLoadFailures.set(characterId, reason))
    )
    .then((animMap) => {
      characterAnimationMapCache.set(characterId, animMap);
      if (animMap.atlas) spriteLoadFailures.delete(characterId);
      return animMap;
    })
    .catch((error: unknown) => {
      spriteLoadFailures.set(characterId, error instanceof Error ? error.message : String(error));
      throw error;
    })
    .finally(() => {
      characterSpriteLoadPromises.delete(characterId);
    });
  characterSpriteLoadPromises.set(characterId, load);
  return load;
}

/**
 * Get character animation map
 */
export function getCharacterAnimationMap(characterId: CharacterId): CharacterAnimationMap | null {
  return characterAnimationMapCache.get(characterId) ?? null;
}

/**
 * Initialize all character sprites
 */
export async function initializeAllCharacterSprites(): Promise<void> {
  const characterIds = getCharacterIds();

  console.info('🎮 Initializing character sprites...');
  let successCount = 0;
  let fallbackCount = 0;

  await Promise.all(
    characterIds.map(async (id) => {
      try {
        const animMap = await initializeCharacterSprites(id);
        if (animMap.atlas && animMap.atlas.image.width > 0) {
          successCount++;
          console.info(
            `✓ Loaded sprite assets for ${id} (${animMap.atlas.image.width}x${animMap.atlas.image.height})`
          );
        } else {
          fallbackCount++;
          console.warn(`⚠ Using procedural fallback for ${id} (no sprite image)`);
        }
      } catch (error) {
        fallbackCount++;
        console.warn(`✗ Failed to load sprite assets for ${id}:`, error);
      }
    })
  );

  console.info(
    `📊 Sprite loading complete: ${successCount} loaded, ${fallbackCount} using procedural fallback`
  );
}

/**
 * Check if character has sprite assets
 */
export function characterHasSpriteAssets(characterId: CharacterId): boolean {
  const animMap = characterAnimationMapCache.get(characterId);
  return animMap !== undefined && animMap !== null && animMap.atlas !== null;
}
