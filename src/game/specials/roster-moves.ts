import type { CharacterDefinition, CharacterId } from '@/content/characters/character-data';
import { getCharacterNormalChain } from '@/content/characters/character-data';
import type { SpecialMoveDefinition } from '@/content/specials';
import { getSpecialsForCharacter } from '@/content/specials';
import type { AttackData } from '@/game/fight/fighter-state';
import { energyStatToMaxEnergy } from '@/game/specials/runtime-state';

export interface FighterMoveKit {
  light: AttackData;
  heavy: AttackData;
  grab: AttackData | null;
  superMove: SpecialMoveDefinition | null;
}

const AUTHORED_GRABS: Partial<Record<CharacterId, AttackData>> = {
  camus: {
    id: 'camus_absurd_clinch',
    name: 'Absurd Clinch',
    damage: 12,
    hitstun: 18,
    knockbackX: 4,
    knockbackY: 0,
    range: 46,
    startup: 7,
    active: 3,
    recovery: 20,
    type: 'heavy',
    isGrab: true,
    moveClassPreset: 'pressure_string',
    presentationPreset: 'rebel_wave',
    hitbox: { offsetX: 18, offsetY: -64, width: 38, height: 48 },
  },
  leibniz: {
    id: 'leibniz_monad_bind',
    name: 'Monad Bind',
    damage: 10,
    hitstun: 20,
    knockbackX: 3,
    knockbackY: 0,
    range: 48,
    startup: 6,
    active: 4,
    recovery: 19,
    type: 'heavy',
    isGrab: true,
    moveClassPreset: 'pressure_string',
    presentationPreset: 'monad_sweep',
    hitbox: { offsetX: 18, offsetY: -66, width: 40, height: 50 },
  },
  machiavelli: {
    id: 'machiavelli_court_seizure',
    name: 'Court Seizure',
    damage: 14,
    hitstun: 17,
    knockbackX: 6,
    knockbackY: 1,
    range: 44,
    startup: 8,
    active: 3,
    recovery: 22,
    type: 'heavy',
    isGrab: true,
    moveClassPreset: 'launcher',
    presentationPreset: 'launcher_crack',
    hitbox: { offsetX: 16, offsetY: -62, width: 38, height: 48 },
  },
  diogenes: {
    id: 'diogenes_cynic_hook',
    name: 'Cynic Hook',
    damage: 11,
    hitstun: 19,
    knockbackX: 5,
    knockbackY: 0,
    range: 50,
    startup: 7,
    active: 4,
    recovery: 18,
    type: 'heavy',
    isGrab: true,
    moveClassPreset: 'pressure_string',
    presentationPreset: 'cynic_flurry',
    hitbox: { offsetX: 18, offsetY: -60, width: 42, height: 46 },
  },
};

export function createCharacterGrab(character: CharacterDefinition): AttackData | null {
  const grab = AUTHORED_GRABS[character.id];
  return grab ? { ...grab, ...(grab.hitbox ? { hitbox: { ...grab.hitbox } } : {}) } : null;
}

/** The highest-investment authored command move is the fighter's meter super. */
export function getCharacterSuperMove(
  characterId: CharacterId,
  maxEnergy = Number.POSITIVE_INFINITY
): SpecialMoveDefinition | null {
  const specials = getSpecialsForCharacter(characterId).filter(
    (move) => move.energyCost <= maxEnergy
  );
  return (
    [...specials].sort(
      (a, b) =>
        b.energyCost - a.energyCost ||
        b.cooldownFrames - a.cooldownFrames ||
        a.id.localeCompare(b.id)
    )[0] ?? null
  );
}

export function getCharacterMoveKit(character: CharacterDefinition): FighterMoveKit {
  const chain = getCharacterNormalChain(character);
  const light = chain.find((attack) => attack.type === 'light') ?? chain[0];
  const heavy = [...chain].reverse().find((attack) => attack.type === 'heavy') ?? chain.at(-1);
  if (!light || !heavy) {
    throw new Error(`character ${character.id} has no playable normal chain`);
  }
  return {
    light: { ...light },
    heavy: { ...heavy },
    grab: createCharacterGrab(character),
    superMove: getCharacterSuperMove(
      character.id,
      energyStatToMaxEnergy(character.baseStats.energy)
    ),
  };
}
