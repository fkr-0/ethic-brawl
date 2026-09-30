import { getCharacter, getCharacterNormalChain } from '@/content/characters/character-data';
import { createFightController, type PlayerInput } from '@/game/fight/fight-controller';
import { Fighter } from '@/game/fight/fighter';
import { FRAME_DATA } from '@/game/fight/fighter-state';
import { describe, expect, it } from 'vitest';

const EMPTY_INPUT: PlayerInput = {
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

describe('perfect-block riposte advantage', () => {
  it('turns an authored perfect block into a short offensive timing window', () => {
    const controller = createFightController();
    const attacker = new Fighter('p1', 'camus', 1, getCharacter('camus'), 300, 1);
    const defender = new Fighter('p2', 'machiavelli', 2, getCharacter('machiavelli'), 340, 1);
    controller.init(attacker, defender);

    expect(attacker.startAttack(0, 0)).toBe(true);
    for (let frame = 1; attacker.attackPhaseState?.phase !== 'active' && frame < 60; frame++) {
      attacker.update(1000 / 60, frame);
    }
    expect(attacker.attackPhaseState?.phase).toBe('active');

    expect(defender.startBlocking(1)).toBe(true);
    controller.update(1000 / 60, EMPTY_INPUT);

    expect(defender.health).toBe(defender.stats.maxHealth);
    expect(defender.riposteFrames).toBe(FRAME_DATA.RIPOSTE_ADVANTAGE);
  });

  it('clears pending riposte advantage at a round boundary', () => {
    const controller = createFightController();
    const player1 = new Fighter('p1', 'camus', 1, getCharacter('camus'), 300, 1);
    const player2 = new Fighter('p2', 'machiavelli', 2, getCharacter('machiavelli'), 660, 1);
    controller.init(player1, player2);

    player1.grantRiposte();
    player2.grantRiposte();
    controller.startNextRound();

    expect(player1.riposteFrames).toBe(0);
    expect(player2.riposteFrames).toBe(0);
  });

  it('consumes the window on the next strike and cuts startup without changing authored data', () => {
    const baseline = new Fighter('baseline', 'machiavelli', 1, getCharacter('machiavelli'), 300, 1);
    const riposte = new Fighter('riposte', 'machiavelli', 1, getCharacter('machiavelli'), 300, 1);

    expect(baseline.startAttack(0, 0)).toBe(true);
    const baselineStartup = baseline.currentAttack?.startup ?? 0;

    riposte.grantRiposte();
    expect(riposte.startAttack(0, 0)).toBe(true);

    expect(riposte.riposteFrames).toBe(0);
    expect(riposte.riposteAttackActive).toBe(true);
    expect(riposte.currentAttack?.startup).toBe(
      Math.max(1, baselineStartup - FRAME_DATA.RIPOSTE_STARTUP_REDUCTION)
    );
    expect(getCharacterNormalChain(getCharacter('machiavelli'))[0]?.startup).toBeGreaterThan(
      riposte.currentAttack?.startup ?? 0
    );
  });
});
