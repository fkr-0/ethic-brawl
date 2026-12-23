/** Full sprite API for content authoring and inspection.
 * Browser runtime callers use ./runtime so manifest construction stays lazy.
 */
export * from './runtime';
export {
  CHARACTER_SPRITE_PATHS,
  createCharacterSpriteManifest,
  type AnimationV2ActionKind,
  type AuthoredActionSheetDescriptor,
  type CharacterSpriteDescriptor,
} from './sprite-integration';
