import {
  getCharacter,
  getCharacterNormalChain,
  type CharacterId,
} from '@/content/characters/character-data';
import { getSpecialsForCharacter } from '@/content/specials/special-data';
import {
  AI_ADVANCED_TUNING,
  AI_DIFFICULTY_CONFIG,
  createAIController,
  type AIAdvancedTuning,
  type AIConfig,
} from '@/game/ai/ai-controller';
import { createFightController, Fighter, type FightRuleSet, type PlayerInput } from '@/game/fight';
import type { AttackData } from '@/game/fight/fighter-state';
import { spawnField } from '@/game/specials/field-system';
import { spawnProjectile } from '@/game/specials/projectile-system';
import { getCharacterSuperMove } from '@/game/specials/roster-moves';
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

const TRAINING_RULES: FightRuleSet = {
  id: 'ai_advanced_training',
  label: 'AI Advanced Training',
  roundTimeSeconds: 120,
  player1StartEnergyRatio: 1,
  player2StartEnergyRatio: 1,
  player1StartSpecialCooldownRatio: 0,
  player2StartSpecialCooldownRatio: 0,
  player1HealthMultiplier: 8,
  player2HealthMultiplier: 8,
};

/** Hard AI with every base-loop habit switched off so one tactic is isolated. */
const QUIET_HARD: AIConfig = {
  ...AI_DIFFICULTY_CONFIG.hard,
  reactionTime: 0,
  aggressiveness: 0,
  defenseChance: 0,
  blockChance: 0,
  specialUsage: 0,
  comboAbility: 0,
  retreatThreshold: 0,
};

/** Probabilities >= 1 saturate the deterministic rolls (profile scalars are < 1). */
const ALWAYS: Partial<AIAdvancedTuning> = {
  projectileAwareness: 2,
  throwUsage: 2,
  superUsage: 2,
  rollUsage: 2,
  riposteUsage: 2,
  antiAirUsage: 2,
  punishUsage: 2,
  hitConfirm: 2,
  defenseIQ: 2,
};

function makeFighter(id: CharacterId, playerId: 1 | 2, x: number, lane: 0 | 1 | 2 = 1): Fighter {
  const fighter = new Fighter(`p${playerId}`, id, playerId, getCharacter(id), x, lane);
  fighter.setFacing(playerId === 1 ? 'right' : 'left');
  return fighter;
}

function firstNormal(id: CharacterId): AttackData {
  const attack = getCharacterNormalChain(getCharacter(id))[0];
  if (!attack) throw new Error(`${id} must have an authored normal`);
  return { ...attack };
}

function initFight(p1: Fighter, p2: Fighter) {
  const controller = createFightController();
  controller.init(p1, p2, TRAINING_RULES);
  const state = controller.getState();
  if (!state) throw new Error('fight failed to initialize');
  return { controller, state };
}

function hasDirection(input: PlayerInput): boolean {
  return input.moveLeft || input.moveRight || input.moveUp || input.moveDown;
}

describe('advanced AI tactics', () => {
  describe('1. projectile and field awareness', () => {
    const leibnizProjectile = getSpecialsForCharacter('leibniz').find((move) => move.projectile);

    it('reacts to an incoming hostile projectile when given a world snapshot', () => {
      if (!leibnizProjectile?.projectile) throw new Error('Leibniz needs a projectile special');
      const ai = createAIController(
        { ...QUIET_HARD, blockChance: 1 },
        { tuning: { projectileAwareness: 2 } }
      );
      const kant = makeFighter('kant', 1, 300);
      const leibniz = makeFighter('leibniz', 2, 760);
      const projectile = {
        ...spawnProjectile(leibnizProjectile.projectile, 'p2', 420, 300, 1, 'left'),
        definition: { ...leibnizProjectile.projectile, laneBehavior: 'same_lane' as const },
      };

      ai.update(kant, leibniz, 1, { projectiles: [projectile] });
      expect(['block', 'evade_lane', 'command_special']).toContain(ai.getCurrentAction());
      expect(ai.getDiagnostics().tactics.projectileReactions).toBe(1);
    });

    it('ignores projectiles that are its own or already moving away', () => {
      if (!leibnizProjectile?.projectile) throw new Error('Leibniz needs a projectile special');
      const ai = createAIController(QUIET_HARD, { tuning: { projectileAwareness: 2 } });
      const kant = makeFighter('kant', 1, 300);
      const leibniz = makeFighter('leibniz', 2, 760);
      const passed = spawnProjectile(leibnizProjectile.projectile, 'p2', 200, 300, 1, 'left');
      const own = spawnProjectile(leibnizProjectile.projectile, 'p1', 420, 300, 1, 'left');

      ai.update(kant, leibniz, 1, { projectiles: [passed, own] });
      expect(ai.getDiagnostics().tactics.projectileReactions).toBe(0);
      // Without a snapshot the AI is blind to projectiles (legacy callers).
      ai.update(kant, leibniz, 2);
      expect(ai.getDiagnostics().tactics.projectileReactions).toBe(0);
    });

    it('waits for its reaction time before answering a projectile', () => {
      if (!leibnizProjectile?.projectile) throw new Error('Leibniz needs a projectile special');
      const reactionTime = 6;
      const ai = createAIController(
        { ...QUIET_HARD, reactionTime, blockChance: 1 },
        { tuning: { projectileAwareness: 2 } }
      );
      const kant = makeFighter('kant', 1, 300);
      const leibniz = makeFighter('leibniz', 2, 760);
      const projectile = spawnProjectile(leibnizProjectile.projectile, 'p2', 520, 300, 1, 'left');
      let reactedAt: number | null = null;
      for (let frame = 1; frame <= 20 && reactedAt === null; frame++) {
        ai.update(kant, leibniz, frame, { projectiles: [projectile] });
        if (ai.getDiagnostics().tactics.projectileReactions > 0) reactedAt = frame;
      }
      expect(reactedAt).toBe(1 + reactionTime);
    });

    it('steps out of a hostile field lane', () => {
      const fieldMove = getSpecialsForCharacter('foucault').find((move) => move.field);
      if (!fieldMove?.field) throw new Error('Foucault needs a field special');
      const ai = createAIController(QUIET_HARD, { tuning: { projectileAwareness: 2 } });
      const kant = makeFighter('kant', 1, 430);
      const foucault = makeFighter('foucault', 2, 520);
      const field = spawnField(fieldMove.field, 'p2', fieldMove.id, 470, 300, 1, 2, []);

      const input = ai.update(kant, foucault, 1, { fields: [field] });
      expect(ai.getCurrentAction()).toBe('evade_lane');
      expect(input.moveUp || input.moveDown).toBe(true);
      expect(ai.getDiagnostics().tactics.fieldEscapes).toBe(1);
    });
  });

  describe('2. throws', () => {
    it('throws a blocking opponent at close range and the throw beats the block', () => {
      const camus = makeFighter('camus', 1, 430);
      const socrates = makeFighter('socrates', 2, 472);
      const { controller } = initFight(camus, socrates);
      const ai = createAIController(QUIET_HARD, { tuning: { throwUsage: 2 } });
      socrates.startBlocking(0);
      const startHealth = socrates.health;

      const first = ai.update(camus, socrates, 1);
      expect(ai.getCurrentAction()).toBe('throw');
      expect(first.block && first.attack && first.attackPressed).toBe(true);
      expect(hasDirection(first)).toBe(false);

      controller.update(1000 / 60, first, { ...EMPTY_INPUT, block: true });
      expect(camus.currentAttack?.isGrab).toBe(true);
      for (let frame = 2; frame <= 30; frame++) {
        const state = controller.getState();
        if (!state) break;
        controller.update(
          1000 / 60,
          ai.update(state.player1, state.player2, state.frameCount + 1),
          { ...EMPTY_INPUT, block: true }
        );
      }
      expect(socrates.health).toBeLessThan(startHealth);
      expect(ai.getDiagnostics().tactics.throws).toBeGreaterThanOrEqual(1);
    });

    it('does not throw opponents who are not blocking and have no blocking habit', () => {
      const ai = createAIController(QUIET_HARD, { tuning: { throwUsage: 2 } });
      ai.update(makeFighter('camus', 1, 430), makeFighter('socrates', 2, 472), 1);
      expect(ai.getCurrentAction()).not.toBe('throw');
    });

    it('never tries to throw with a character that has no authored grab', () => {
      const socrates = makeFighter('socrates', 2, 472);
      socrates.startBlocking(0);
      const ai = createAIController(QUIET_HARD, { tuning: { throwUsage: 2 } });
      ai.update(makeFighter('nietzsche', 1, 430), socrates, 1);
      expect(ai.getCurrentAction()).not.toBe('throw');
    });
  });

  describe('3. supers', () => {
    it('spends meter on the Block+Special super against an opponent in hitstun', () => {
      const camus = makeFighter('camus', 1, 430);
      const socrates = makeFighter('socrates', 2, 490);
      const { controller } = initFight(camus, socrates);
      camus.specialState = { ...camus.specialState, currentEnergy: camus.specialState.maxEnergy };
      socrates.hitstunFrames = 20;
      const ai = createAIController(
        { ...QUIET_HARD, specialUsage: AI_DIFFICULTY_CONFIG.hard.specialUsage },
        { tuning: { superUsage: 2 } }
      );

      const input = ai.update(camus, socrates, 1);
      expect(ai.getCurrentAction()).toBe('super');
      expect(input.block && input.specialPressed).toBe(true);
      expect(input.blockPressed).toBe(false);

      controller.update(1000 / 60, input, EMPTY_INPUT);
      const superMove = getCharacterSuperMove('camus', camus.specialState.maxEnergy);
      expect(camus.currentAttack?.id).toBe(superMove?.id);
      expect(ai.getDiagnostics().tactics.supers).toBe(1);
    });

    it('uses the super as a finisher and never when special usage is disabled', () => {
      const finisher = createAIController(
        { ...QUIET_HARD, specialUsage: AI_DIFFICULTY_CONFIG.hard.specialUsage },
        { tuning: { superUsage: 2 } }
      );
      const camus = makeFighter('camus', 1, 430);
      const weak = makeFighter('socrates', 2, 490);
      camus.specialState = { ...camus.specialState, currentEnergy: camus.specialState.maxEnergy };
      weak.health = Math.round(weak.stats.maxHealth * 0.1);
      finisher.update(camus, weak, 1);
      expect(finisher.getCurrentAction()).toBe('super');

      const disabled = createAIController(QUIET_HARD, { tuning: { superUsage: 2 } });
      const stunned = makeFighter('socrates', 2, 490);
      stunned.hitstunFrames = 20;
      stunned.health = 1;
      disabled.update(camus, stunned, 1);
      expect(disabled.getCurrentAction()).not.toBe('super');
    });

    it('does not super without enough meter', () => {
      const ai = createAIController(
        { ...QUIET_HARD, specialUsage: AI_DIFFICULTY_CONFIG.hard.specialUsage },
        { tuning: { superUsage: 2 } }
      );
      const camus = makeFighter('camus', 1, 430);
      camus.specialState = { ...camus.specialState, currentEnergy: 0 };
      const socrates = makeFighter('socrates', 2, 490);
      socrates.hitstunFrames = 20;
      ai.update(camus, socrates, 1);
      expect(ai.getCurrentAction()).not.toBe('super');
    });
  });

  describe('4. rolls', () => {
    function rollSetup(id: CharacterId) {
      const runner = makeFighter(id, 1, 430);
      const socrates = makeFighter('socrates', 2, 500);
      const { controller } = initFight(runner, socrates);
      runner.isRunning = true;
      runner.setState('running');
      socrates.currentAttack = { ...firstNormal('socrates'), startup: 10, active: 3 };
      socrates.attackFrame = 4;
      socrates.setState('attacking');
      return { controller, runner, socrates };
    }

    it('aggressive runners roll through a committed attack timed into the invulnerability', () => {
      const { controller, runner, socrates } = rollSetup('nietzsche');
      const ai = createAIController({ ...QUIET_HARD, defenseChance: 2 }, { tuning: ALWAYS });
      const input = ai.update(runner, socrates, 1);
      expect(ai.getCurrentAction()).toBe('roll');
      expect(input.blockPressed).toBe(true);
      controller.update(1000 / 60, input, EMPTY_INPUT);
      expect(runner.rollFrames).toBeGreaterThan(0);
      expect(ai.getDiagnostics().tactics.rolls).toBe(1);
    });

    it('defensive profiles and easy AIs do not roll', () => {
      const defensive = rollSetup('kant');
      const turtle = createAIController({ ...QUIET_HARD, defenseChance: 2 }, { tuning: ALWAYS });
      turtle.update(defensive.runner, defensive.socrates, 1);
      expect(turtle.getCurrentAction()).not.toBe('roll');

      const easy = rollSetup('nietzsche');
      const easyAI = createAIController({
        ...AI_DIFFICULTY_CONFIG.easy,
        reactionTime: 0,
        defenseChance: 2,
      });
      easyAI.update(easy.runner, easy.socrates, 1);
      expect(easyAI.getCurrentAction()).not.toBe('roll');
      expect(AI_ADVANCED_TUNING.easy.rollUsage).toBe(0);
    });
  });

  it('5. attacks immediately while a perfect-block riposte window is open', () => {
    const camus = makeFighter('camus', 1, 430);
    const socrates = makeFighter('socrates', 2, 480);
    const { controller } = initFight(camus, socrates);
    camus.grantRiposte(30);
    const ai = createAIController(QUIET_HARD);

    const input = ai.update(camus, socrates, 1);
    expect(ai.getCurrentAction()).toBe('riposte');
    expect(input.attackPressed).toBe(true);
    controller.update(1000 / 60, input, EMPTY_INPUT);
    expect(camus.currentAttack).not.toBeNull();
    expect(camus.riposteAttackActive).toBe(true);
    expect(ai.getDiagnostics().tactics.ripostes).toBe(1);
  });

  describe('6. anti-air', () => {
    function airborneOpponent(x: number): Fighter {
      const jumper = makeFighter('socrates', 2, x);
      jumper.isGrounded = false;
      jumper.velocityX = -4;
      jumper.setState('jumping');
      return jumper;
    }

    it('answers a closing jump with an anti_air-tagged special when one is ready', () => {
      const aristotle = makeFighter('aristotle', 1, 430);
      aristotle.specialState = {
        ...aristotle.specialState,
        currentEnergy: aristotle.specialState.maxEnergy,
      };
      const ai = createAIController(QUIET_HARD, { tuning: { antiAirUsage: 2 } });
      ai.update(aristotle, airborneOpponent(530), 1);
      expect(ai.getCurrentAction()).toBe('anti_air');
      const selected = getSpecialsForCharacter('aristotle').find(
        ({ id }) => id === ai.getDiagnostics().activeSpecialId
      );
      expect(selected?.tags).toContain('anti_air');
    });

    it('blocks or backs off when no anti-air tool is available', () => {
      const kant = makeFighter('kant', 1, 430);
      const ai = createAIController(QUIET_HARD, { tuning: { antiAirUsage: 2 } });
      ai.update(kant, airborneOpponent(500), 1);
      expect(['block', 'retreat']).toContain(ai.getCurrentAction());
      expect(ai.getDiagnostics().tactics.antiAir).toBe(1);
    });

    it('ignores jumps that move away', () => {
      const kant = makeFighter('kant', 1, 430);
      const away = airborneOpponent(500);
      away.velocityX = 4;
      const ai = createAIController(QUIET_HARD, { tuning: { antiAirUsage: 2 } });
      ai.update(kant, away, 1);
      expect(ai.getDiagnostics().tactics.antiAir).toBe(0);
    });
  });

  it('7. punishes an attack it just blocked once the attacker is recovering', () => {
    const nietzsche = makeFighter('nietzsche', 1, 430);
    const socrates = makeFighter('socrates', 2, 480);
    const attack = firstNormal('socrates');
    const ai = createAIController(QUIET_HARD, { tuning: { punishUsage: 2 } });

    nietzsche.blockstunFrames = 2;
    ai.update(nietzsche, socrates, 1);
    nietzsche.blockstunFrames = 0;
    socrates.currentAttack = attack;
    socrates.attackFrame = attack.startup + attack.active + 1;
    socrates.setState('attacking');

    const input = ai.update(nietzsche, socrates, 2);
    expect(ai.getCurrentAction()).toBe('punish');
    expect(input.attack).toBe(true);
    expect(ai.getDiagnostics().tactics.punishes).toBe(1);

    // The same recovering attack is never re-rolled.
    socrates.attackFrame++;
    ai.update(nietzsche, socrates, 3);
    expect(ai.getDiagnostics().tactics.punishes).toBe(1);
  });

  it('8. decays opponent-habit observations so adaptation tracks recent behaviour', () => {
    const ai = createAIController(QUIET_HARD);
    const kant = makeFighter('kant', 1, 300);
    const blocker = makeFighter('socrates', 2, 700);
    let frame = 1;
    for (let toggle = 0; toggle < 12; toggle++, frame++) {
      blocker.isBlocking = toggle % 2 === 0;
      ai.update(kant, blocker, frame);
    }
    blocker.isBlocking = false;
    const peak = ai.getDiagnostics().opponentBlockObservations;
    expect(peak).toBeGreaterThanOrEqual(5);

    const decayFrames = AI_ADVANCED_TUNING.hard.habitDecayFrames;
    for (const end = frame + decayFrames * 3; frame <= end; frame++) {
      ai.update(kant, blocker, frame);
    }
    expect(ai.getDiagnostics().opponentBlockObservations).toBeLessThanOrEqual(peak - 3);
    expect(AI_ADVANCED_TUNING.easy.habitDecayFrames).toBeGreaterThan(decayFrames);
  });

  describe('9. arena bounds', () => {
    it('escapes along the lanes instead of retreating into the wall', () => {
      const ai = createAIController({ ...QUIET_HARD, aggressiveness: 1 });
      const kant = makeFighter('kant', 1, 60);
      const input = ai.update(kant, makeFighter('socrates', 2, 90), 1);
      expect(ai.getCurrentAction()).toBe('circle');
      expect(input.moveLeft).toBe(false);
      expect(ai.getDiagnostics().tactics.cornerEscapes).toBe(1);
    });

    it('honours arena bounds supplied by the world snapshot', () => {
      const ai = createAIController({ ...QUIET_HARD, aggressiveness: 1 });
      ai.update(makeFighter('kant', 1, 430), makeFighter('socrates', 2, 460), 1, {
        arenaMinX: 400,
        arenaMaxX: 900,
      });
      expect(ai.getCurrentAction()).toBe('circle');

      const open = createAIController({ ...QUIET_HARD, aggressiveness: 1 });
      open.update(makeFighter('kant', 1, 430), makeFighter('socrates', 2, 460), 1);
      expect(['retreat', 'circle']).toContain(open.getCurrentAction());
      expect(open.getDiagnostics().tactics.cornerEscapes).toBe(0);
    });
  });

  describe('10. hit-confirm', () => {
    function enterCombo(id: CharacterId) {
      const fighter = makeFighter(id, 1, 430);
      const target = makeFighter('socrates', 2, 480);
      fighter.specialState = { ...fighter.specialState, currentEnergy: 0 };
      const ai = createAIController(
        { ...QUIET_HARD, aggressiveness: 1, comboAbility: 1 },
        { tuning: { hitConfirm: 2, throwUsage: 0 } }
      );
      let frame = 1;
      for (; frame <= 320 && ai.getCurrentAction() !== 'combo'; frame++) {
        ai.update(fighter, target, frame);
      }
      if (ai.getCurrentAction() !== 'combo') throw new Error(`${id} never entered combo`);
      fighter.currentAttack = firstNormal(id);
      fighter.setState('attacking');
      ai.update(fighter, target, frame++);
      ai.update(fighter, target, frame++);
      return { ai, fighter, target, frame };
    }

    it('stops mashing a blocked string and throws instead when a grab exists', () => {
      const { ai, fighter, target, frame } = enterCombo('camus');
      target.blockstunFrames = 10;
      target.isBlocking = true;
      ai.update(fighter, target, frame);
      expect(ai.getCurrentAction()).toBe('throw');
      expect(ai.getDiagnostics().tactics.hitConfirmBreaks).toBe(1);
    });

    it('backs off from a blocked string when the character has no grab', () => {
      const { ai, fighter, target, frame } = enterCombo('nietzsche');
      target.blockstunFrames = 10;
      ai.update(fighter, target, frame);
      expect(['retreat', 'circle']).toContain(ai.getCurrentAction());
    });

    it('keeps the combo going when the hits are connecting', () => {
      const { ai, fighter, target, frame } = enterCombo('nietzsche');
      target.hitstunFrames = 10;
      ai.update(fighter, target, frame);
      expect(ai.getCurrentAction()).toBe('combo');
    });
  });

  describe('input hygiene', () => {
    it('aims at the destination of an opponent lane change instead of swapping lanes', () => {
      const ai = createAIController(QUIET_HARD);
      const fighter = makeFighter('nietzsche', 1, 300, 0);
      const target = makeFighter('socrates', 2, 700, 1);
      target.laneChangeTimer = 8;
      target.targetLane = 0;
      const input = ai.update(fighter, target, 1);
      expect(input.moveUp || input.moveDown).toBe(false);
    });

    it('re-presses a held lane direction so lane changes always fire', () => {
      const ai = createAIController(QUIET_HARD);
      const fighter = makeFighter('nietzsche', 1, 300, 0);
      const target = makeFighter('socrates', 2, 700, 2);
      fighter.previousVerticalInput = 1;
      const released = ai.update(fighter, target, 1);
      expect(released.moveUp).toBe(false);
      fighter.previousVerticalInput = 0;
      const pressed = ai.update(fighter, target, 2);
      expect(pressed.moveUp).toBe(true);
    });

    it('does not turn a command special into a roll while running', () => {
      const camus = makeFighter('camus', 1, 430);
      camus.isRunning = true;
      const ai = createAIController({
        ...AI_DIFFICULTY_CONFIG.medium,
        reactionTime: 0,
        aggressiveness: 0,
        defenseChance: 0,
        blockChance: 0,
        specialUsage: 0,
        comboAbility: 0,
        retreatThreshold: 0,
      });
      let commandInput: PlayerInput | null = null;
      for (let frame = 1; frame <= 240 && !commandInput; frame++) {
        const input = ai.update(camus, makeFighter('socrates', 2, 500), frame);
        if (ai.getCurrentAction() === 'command_special' && input.block) commandInput = input;
      }
      expect(commandInput?.block).toBe(true);
      expect(commandInput?.blockPressed).toBe(false);
    });
  });

  it('keeps difficulty ordering meaningful for every advanced technique', () => {
    const keys: Array<keyof AIAdvancedTuning> = [
      'projectileAwareness',
      'throwUsage',
      'superUsage',
      'rollUsage',
      'riposteUsage',
      'antiAirUsage',
      'punishUsage',
      'hitConfirm',
      'defenseIQ',
    ];
    for (const key of keys) {
      expect(AI_ADVANCED_TUNING.easy[key], key).toBeLessThan(AI_ADVANCED_TUNING.medium[key]);
      expect(AI_ADVANCED_TUNING.medium[key], key).toBeLessThan(AI_ADVANCED_TUNING.hard[key]);
    }
    expect(AI_ADVANCED_TUNING.easy.throwUsage).toBeLessThanOrEqual(0.1);
    expect(AI_ADVANCED_TUNING.easy.superUsage).toBeLessThanOrEqual(0.15);
  });

  it('stays deterministic with a world snapshot', () => {
    const leibnizProjectile = getSpecialsForCharacter('leibniz').find((move) => move.projectile);
    if (!leibnizProjectile?.projectile) throw new Error('Leibniz needs a projectile special');
    const definition = leibnizProjectile.projectile;
    const trace = () => {
      const ai = createAIController(AI_DIFFICULTY_CONFIG.hard);
      const kant = makeFighter('kant', 1, 300);
      const leibniz = makeFighter('leibniz', 2, 600);
      const out: string[] = [];
      for (let frame = 1; frame <= 200; frame++) {
        const projectile = spawnProjectile(
          definition,
          'p2',
          560 - (frame % 60) * 4,
          300,
          1,
          'left'
        );
        const input = ai.update(kant, leibniz, frame, { projectiles: [projectile] });
        out.push(`${ai.getCurrentAction()}:${JSON.stringify(input)}`);
      }
      return out;
    };
    expect(trace()).toEqual(trace());
  });
});
