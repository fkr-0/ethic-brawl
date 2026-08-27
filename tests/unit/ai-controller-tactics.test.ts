import {
  getCharacter,
  getCharacterIds,
  getCharacterNormalChain,
  type CharacterId,
} from '@/content/characters/character-data';
import { getSpecialsForCharacter } from '@/content/specials/special-data';
import {
  AI_CHARACTER_PROFILES,
  AI_DIFFICULTY_CONFIG,
  createAIController,
  getAICharacterProfile,
  type AIConfig,
} from '@/game/ai/ai-controller';
import { createFightController, Fighter, type FightRuleSet, type PlayerInput } from '@/game/fight';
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

const LONG_TRAINING_RULES: FightRuleSet = {
  id: 'ai_combo_training',
  label: 'AI Combo Training',
  roundTimeSeconds: 120,
  player1StartEnergyRatio: 1,
  player2StartEnergyRatio: 1,
  player1StartSpecialCooldownRatio: 0,
  player2StartSpecialCooldownRatio: 0,
  player1HealthMultiplier: 8,
  player2HealthMultiplier: 8,
};

const COMBO_TEST_CONFIG: AIConfig = {
  ...AI_DIFFICULTY_CONFIG.hard,
  reactionTime: 0,
  aggressiveness: 1,
  blockChance: 0,
  specialUsage: 0,
  comboAbility: 1,
  optimalRange: 72,
  retreatThreshold: 0,
};

const PROFILE_BEHAVIOR_CONFIG: AIConfig = {
  ...AI_DIFFICULTY_CONFIG.hard,
  reactionTime: 0,
  aggressiveness: 1,
  defenseChance: 0,
  blockChance: 0,
  specialUsage: 0,
  comboAbility: 0,
  retreatThreshold: 0,
};

function makeFighter(id: CharacterId, playerId: 1 | 2, x: number, lane: 0 | 1 | 2 = 1): Fighter {
  return new Fighter(`p${playerId}`, id, playerId, getCharacter(id), x, lane);
}

function firstDefensiveReactionFrame(difficulty: 'easy' | 'medium' | 'hard'): number | null {
  const fighter = makeFighter('kant', 1, 430);
  const target = makeFighter('socrates', 2, 480);
  fighter.specialState.currentEnergy = 0;
  target.setState('attacking');
  const ai = createAIController({
    ...AI_DIFFICULTY_CONFIG[difficulty],
    defenseChance: 1,
    blockChance: 1,
  });

  for (let frame = 1; frame <= 40; frame++) {
    ai.update(fighter, target, frame);
    if (['block', 'evade_lane'].includes(ai.getCurrentAction())) return frame;
  }
  return null;
}

function deterministicTrace() {
  const fighter = makeFighter('machiavelli', 1, 430);
  const target = makeFighter('kant', 2, 500);
  const ai = createAIController(AI_DIFFICULTY_CONFIG.medium);
  const trace: Array<{ action: string; input: PlayerInput; specialId: string | null }> = [];

  for (let frame = 1; frame <= 240; frame++) {
    const input = ai.update(fighter, target, frame);
    trace.push({
      action: ai.getCurrentAction(),
      input: { ...input },
      specialId: ai.getDiagnostics().activeSpecialId,
    });
  }
  return trace;
}

function countComboBufferPresses(difficulty: 'easy' | 'medium' | 'hard'): number {
  const fighter = makeFighter('nietzsche', 1, 430);
  const target = makeFighter('socrates', 2, 490);
  fighter.specialState.currentEnergy = 0;
  const ai = createAIController({
    ...AI_DIFFICULTY_CONFIG[difficulty],
    reactionTime: 0,
    aggressiveness: 1,
    defenseChance: 0,
    specialUsage: 0,
    comboAbility: 1,
    retreatThreshold: 0,
  });

  let frame = 1;
  for (; frame <= 320 && ai.getCurrentAction() !== 'combo'; frame++) {
    ai.update(fighter, target, frame);
  }
  if (ai.getCurrentAction() !== 'combo') {
    throw new Error(`${difficulty} AI never entered authored combo routing`);
  }

  const authoredNormal = getCharacterNormalChain(fighter.character)[0];
  if (!authoredNormal) throw new Error('Nietzsche must have an authored normal');
  fighter.currentAttack = { ...authoredNormal };
  fighter.setState('attacking');

  let bufferedPresses = 0;
  for (let sample = 0; sample < 18; sample++, frame++) {
    const input = ai.update(fighter, target, frame);
    if (input.attackPressed) bufferedPresses++;
  }
  return bufferedPresses;
}

describe('tactical AI controller', () => {
  it('maps every current character to an explicit reviewed archetype profile', () => {
    expect(Object.keys(AI_CHARACTER_PROFILES).sort()).toEqual([...getCharacterIds()].sort());

    expect(getAICharacterProfile('nietzsche').archetype).toBe('aggressive');
    expect(getAICharacterProfile('machiavelli').archetype).toBe('aggressive');
    expect(getAICharacterProfile('kant').archetype).toBe('defensive');
    expect(getAICharacterProfile('aquinas').archetype).toBe('defensive');
    expect(getAICharacterProfile('aristotle').archetype).toBe('technical');
    expect(getAICharacterProfile('foucault').archetype).toBe('technical');
    expect(getAICharacterProfile('camus').archetype).toBe('chaotic');
    expect(getAICharacterProfile('kierkegaard').archetype).toBe('chaotic');
  });

  it('preserves distinct family tendencies instead of flattening difficulty into one style', () => {
    const aggressive = getAICharacterProfile('nietzsche');
    const defensive = getAICharacterProfile('kant');
    const technical = getAICharacterProfile('foucault');
    const chaotic = getAICharacterProfile('kierkegaard');

    expect(aggressive.pressure).toBeGreaterThan(defensive.pressure);
    expect(defensive.defense).toBeGreaterThan(aggressive.defense);
    expect(technical.whiffPunish).toBeGreaterThan(chaotic.whiffPunish);
    expect(chaotic.unpredictability).toBeGreaterThan(technical.unpredictability);
    expect(chaotic.riskTaking).toBeGreaterThan(defensive.riskTaking);

    const rushdown = createAIController(PROFILE_BEHAVIOR_CONFIG);
    rushdown.update(makeFighter('nietzsche', 1, 430), makeFighter('socrates', 2, 530), 1);
    expect(rushdown.getCurrentAction()).toBe('dash_approach');

    const turtle = createAIController(PROFILE_BEHAVIOR_CONFIG);
    turtle.update(makeFighter('kant', 1, 430), makeFighter('socrates', 2, 460), 1);
    expect(['retreat', 'circle']).toContain(turtle.getCurrentAction());

    const technicianFighter = makeFighter('foucault', 1, 430);
    const recoveringTarget = makeFighter('socrates', 2, 495);
    const recoveringAttack = getCharacterNormalChain(recoveringTarget.character)[0];
    if (!recoveringAttack) throw new Error('Socrates must have an authored normal');
    recoveringTarget.currentAttack = { ...recoveringAttack };
    recoveringTarget.attackFrame = recoveringAttack.startup + recoveringAttack.active + 1;
    recoveringTarget.setState('attacking');
    const technician = createAIController(PROFILE_BEHAVIOR_CONFIG);
    technician.update(technicianFighter, recoveringTarget, 1);
    expect(technician.getCurrentAction()).toBe('whiff_punish');
  });

  it('scales defensive reliability with difficulty instead of granting universal reads', () => {
    expect(AI_DIFFICULTY_CONFIG.easy.defenseChance).toBeLessThan(
      AI_DIFFICULTY_CONFIG.medium.defenseChance
    );
    expect(AI_DIFFICULTY_CONFIG.medium.defenseChance).toBeLessThan(
      AI_DIFFICULTY_CONFIG.hard.defenseChance
    );
  });

  it('cycles every authored normal in every coded fighter chain on hard combo routing', () => {
    const failures: string[] = [];

    for (const characterId of getCharacterIds()) {
      const character = getCharacter(characterId);
      const targetCharacter = getCharacter(characterId === 'socrates' ? 'camus' : 'socrates');
      const fighter = new Fighter('p1', characterId, 1, character, 430, 1);
      const target = new Fighter('p2', targetCharacter.id, 2, targetCharacter, 500, 1);
      const controller = createFightController();
      const ai = createAIController(COMBO_TEST_CONFIG);
      controller.init(fighter, target, LONG_TRAINING_RULES);
      fighter.specialState.currentEnergy = 0;

      const expected = getCharacterNormalChain(character).map(({ id }) => id);
      const seen = new Set<string>();

      for (let frame = 0; frame < 720 && seen.size < expected.length; frame++) {
        const state = controller.getState();
        if (!state?.round.isActive) break;
        if (state.player1.currentAttack?.type !== 'special') {
          const attackId = state.player1.currentAttack?.id;
          if (attackId) seen.add(attackId);
        }
        const aiInput = ai.update(state.player1, state.player2, state.frameCount + 1);
        controller.update(1000 / 60, aiInput, EMPTY_INPUT);
      }

      const missing = expected.filter((attackId) => !seen.has(attackId));
      if (missing.length > 0) failures.push(`${characterId}: ${missing.join(', ')}`);
    }

    expect(failures).toEqual([]);
  });

  it('selects and actually issues an affordable authored special instead of cycling generic slots', () => {
    const fighter = makeFighter('camus', 1, 430);
    const target = makeFighter('socrates', 2, 500);
    const controller = createFightController();
    controller.init(fighter, target, LONG_TRAINING_RULES);
    fighter.specialState.currentEnergy = 14;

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
    for (let frame = 1; frame <= 240; frame++) {
      const input = ai.update(fighter, target, frame);
      if (ai.getCurrentAction() === 'command_special' && input.blockPressed) {
        commandInput = input;
        break;
      }
    }

    expect(commandInput).not.toBeNull();
    expect(ai.getDiagnostics().activeSpecialId).toBe('camus_invincible_summer_dash');
    expect(ai.getDiagnostics().activeCommandSlot).toBe('BFJ');
    expect(getSpecialsForCharacter('camus').map(({ id }) => id)).toContain(
      ai.getDiagnostics().activeSpecialId
    );

    controller.update(1000 / 60, commandInput as PlayerInput, EMPTY_INPUT);
    expect(controller.getState()?.player1.currentAttack?.id).toBe('camus_invincible_summer_dash');
  });

  it('uses profile-tag scoring to choose materially different authored tools', () => {
    const cases: ReadonlyArray<readonly [CharacterId, string[]]> = [
      ['nietzsche', ['dash', 'storm', 'projectile']],
      ['kant', ['counter', 'reflect', 'trap', 'field']],
      ['foucault', ['beam', 'field', 'slow']],
      ['kierkegaard', ['field', 'buff', 'launcher']],
    ];

    for (const [characterId, expectedTags] of cases) {
      const fighter = makeFighter(characterId, 1, 430);
      const target = makeFighter('socrates', 2, 500);
      const ai = createAIController({
        ...AI_DIFFICULTY_CONFIG.hard,
        reactionTime: 0,
        specialUsage: 0,
        comboAbility: 0,
      });

      let selectedId: string | null = null;
      for (let frame = 1; frame <= 240; frame++) {
        ai.update(fighter, target, frame);
        selectedId = ai.getDiagnostics().activeSpecialId;
        if (ai.getCurrentAction() === 'command_special' && selectedId) break;
      }

      const selected = getSpecialsForCharacter(characterId).find(({ id }) => id === selectedId);
      expect(selected, `${characterId} should select an authored special`).toBeDefined();
      expect(
        selected?.tags.some((tag) => expectedTags.includes(tag)),
        `${characterId}:${selected?.id} should match its profile tags`
      ).toBe(true);
    }
  });

  it('makes easy, medium and hard defend on visibly different authored reaction windows', () => {
    const easyFrame = firstDefensiveReactionFrame('easy');
    const mediumFrame = firstDefensiveReactionFrame('medium');
    const hardFrame = firstDefensiveReactionFrame('hard');

    expect(hardFrame).toBe(1 + AI_DIFFICULTY_CONFIG.hard.reactionTime);
    expect(mediumFrame).toBe(1 + AI_DIFFICULTY_CONFIG.medium.reactionTime);
    expect(easyFrame).toBe(1 + AI_DIFFICULTY_CONFIG.easy.reactionTime);
    expect(hardFrame as number).toBeLessThan(mediumFrame as number);
    expect(mediumFrame as number).toBeLessThan(easyFrame as number);
  });

  it('buffers authored combo follow-ups more tightly as difficulty increases', () => {
    const easyPresses = countComboBufferPresses('easy');
    const mediumPresses = countComboBufferPresses('medium');
    const hardPresses = countComboBufferPresses('hard');

    expect(easyPresses).toBeLessThan(mediumPresses);
    expect(mediumPresses).toBeLessThan(hardPresses);
  });

  it('is repeatable for identical seeds and identical observed state', () => {
    expect(deterministicTrace()).toEqual(deterministicTrace());
  });

  it('respects authored reaction latency before defending against a close attack', () => {
    const fighter = makeFighter('camus', 1, 430);
    const target = makeFighter('socrates', 2, 480);
    target.setState('attacking');
    const ai = createAIController({ ...AI_DIFFICULTY_CONFIG.medium, defenseChance: 1 });

    const firstInput = ai.update(fighter, target, 1);
    expect(ai.getCurrentAction()).toBe('idle');
    expect(
      firstInput.block ||
        firstInput.moveUp ||
        firstInput.moveDown ||
        firstInput.moveLeft ||
        firstInput.moveRight
    ).toBe(false);

    let reacted = false;
    for (let frame = 2; frame <= 1 + AI_DIFFICULTY_CONFIG.medium.reactionTime; frame++) {
      const input = ai.update(fighter, target, frame);
      reacted ||=
        ['block', 'evade_lane', 'command_special'].includes(ai.getCurrentAction()) &&
        (input.block || input.moveUp || input.moveDown || input.moveLeft || input.moveRight);
    }

    expect(reacted).toBe(true);
  });

  it('prevents authored command specials from starving during a readable close-range fight', () => {
    const fighter = makeFighter('camus', 1, 430);
    const target = makeFighter('socrates', 2, 492);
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
    let firstSpecialFrame: number | null = null;

    for (let frame = 1; frame <= 240; frame++) {
      ai.update(fighter, target, frame);
      if (ai.getCurrentAction() === 'command_special') {
        firstSpecialFrame = frame;
        break;
      }
    }

    expect(firstSpecialFrame).not.toBeNull();
    expect(firstSpecialFrame).toBeGreaterThanOrEqual(180);
    expect(firstSpecialFrame).toBeLessThanOrEqual(210);
    expect(getSpecialsForCharacter('camus').map(({ id }) => id)).toContain(
      ai.getDiagnostics().activeSpecialId
    );
  });
});
