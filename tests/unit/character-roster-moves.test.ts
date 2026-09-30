import { CHARACTERS } from '@/content/characters';
import { resolveHit, type FighterCombatState } from '@/game/fight/combat';
import { applyCombatIntent } from '@/game/fight/combat-intent';
import { createFightController } from '@/game/fight/fight-controller';
import { Fighter } from '@/game/fight/fighter';
import { createActiveHitbox } from '@/game/fight/hitbox';
import { createCharacterGrab, getCharacterMoveKit } from '@/game/specials/roster-moves';
import { energyStatToMaxEnergy } from '@/game/specials/runtime-state';
import { describe, expect, it } from 'vitest';

const CORE_ROSTER = ['camus', 'leibniz', 'machiavelli', 'diogenes'] as const;

function combatState(fighter: Fighter): FighterCombatState {
  return {
    x: fighter.x,
    y: fighter.getWorldY(),
    lane: fighter.lane,
    health: fighter.health,
    maxHealth: fighter.stats.maxHealth,
    stats: fighter.stats,
    state: fighter.state,
    stateFrame: fighter.stateFrame,
    facing: fighter.facing,
    velocityX: fighter.velocityX,
    velocityY: fighter.velocityY,
    isGrounded: fighter.isGrounded,
    isBlocking: fighter.isBlocking,
    blockStartedFrame: fighter.blockStartedFrame,
    hitstunFrames: fighter.hitstunFrames,
    combo: fighter.combo,
    currentAttackId: fighter.currentAttack?.id ?? null,
    attackFrame: fighter.attackFrame,
    abilities: fighter.character.abilities ?? [],
  };
}

const EMPTY_INPUT = {
  moveLeft: false,
  moveRight: false,
  moveUp: false,
  moveDown: false,
  jump: false,
  jumpPressed: false,
  attack: false,
  attackPressed: false,
  block: false,
  blockPressed: false,
  special: false,
  specialPressed: false,
};

describe('core fighter roster move kits', () => {
  it('authors distinct light, heavy, grab, and meter super identities for four fighters', () => {
    const ids = new Set<string>();
    for (const id of CORE_ROSTER) {
      const kit = getCharacterMoveKit(CHARACTERS[id]);
      expect(kit.light.type).toBe('light');
      expect(kit.heavy.type).toBe('heavy');
      expect(kit.grab?.isGrab).toBe(true);
      expect(kit.grab?.range).toBeLessThanOrEqual(50);
      expect(kit.superMove?.energyCost).toBeGreaterThanOrEqual(14);
      expect(kit.superMove?.energyCost).toBeLessThanOrEqual(
        energyStatToMaxEnergy(CHARACTERS[id].baseStats.energy)
      );
      for (const moveId of [kit.light.id, kit.heavy.id, kit.grab?.id, kit.superMove?.id]) {
        expect(moveId).toBeTruthy();
        expect(ids.has(moveId as string)).toBe(false);
        ids.add(moveId as string);
      }
    }
  });

  it('routes neutral Block+Attack to the authored grounded unblockable grab', () => {
    const attacker = new Fighter('p1', 'camus', 1, CHARACTERS.camus, 100, 1);
    const defender = new Fighter('p2', 'machiavelli', 2, CHARACTERS.machiavelli, 142, 1);
    defender.isBlocking = true;
    defender.state = 'blocking';
    const grab = createCharacterGrab(CHARACTERS.camus);
    if (!grab) throw new Error('missing Camus grab');
    applyCombatIntent(attacker, {
      attackPressed: true,
      block: true,
      specialPressed: false,
      jumpPressed: false,
      command: null,
      currentFrame: 1,
    });
    expect(attacker.currentAttack?.id).toBe(grab.id);
    const hitbox = createActiveHitbox(
      attacker.id,
      { x: attacker.x, y: attacker.getWorldY() },
      attacker.facing,
      attacker.currentAttack ?? grab
    );
    expect(hitbox.isGrab).toBe(true);
    expect(
      resolveHit(combatState(attacker), combatState(defender), hitbox, defender.getHurtbox(), 1)
        .type
    ).toBe('hit');
  });

  it('routes Block+Special to the highest-cost authored super and consumes meter', () => {
    const fighter = new Fighter('p1', 'camus', 1, CHARACTERS.camus, 100, 1);
    const kit = getCharacterMoveKit(CHARACTERS.camus);
    const before = fighter.specialState.currentEnergy;
    applyCombatIntent(fighter, {
      attackPressed: false,
      block: true,
      specialPressed: true,
      jumpPressed: false,
      command: null,
      currentFrame: 1,
    });
    expect(fighter.currentAttack?.id).toBe(kit.superMove?.id);
    expect(fighter.specialState.currentEnergy).toBe(before - (kit.superMove?.energyCost ?? 0));
  });

  it('earns bounded conviction from combat after meter is spent', () => {
    const p1 = new Fighter('p1', 'camus', 1, CHARACTERS.camus, 100, 1);
    const p2 = new Fighter('p2', 'machiavelli', 2, CHARACTERS.machiavelli, 142, 1);
    p1.specialState.currentEnergy = 0;
    p2.specialState.currentEnergy = 0;
    const controller = createFightController();
    controller.init(p1, p2);
    p1.currentAttack = {
      ...getCharacterMoveKit(CHARACTERS.camus).light,
      startup: 0,
      active: 8,
      recovery: 1,
      hitbox: { offsetX: 10, offsetY: -70, width: 80, height: 60 },
    };
    p1.state = 'attacking';
    controller.update(1000 / 60, EMPTY_INPUT, EMPTY_INPUT);
    expect(p1.specialState.currentEnergy).toBeGreaterThan(0);
    expect(p2.specialState.currentEnergy).toBeGreaterThan(0);
    expect(p1.specialState.currentEnergy).toBeLessThanOrEqual(p1.specialState.maxEnergy);
    expect(p2.specialState.currentEnergy).toBeLessThanOrEqual(p2.specialState.maxEnergy);
  });
});
