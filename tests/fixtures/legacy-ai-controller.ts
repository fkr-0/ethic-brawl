/**
 * FROZEN COPY of src/game/ai/ai-controller.ts at commit 9e53636 (pre AI
 * improvements). Used only by tests/unit/ai-vs-legacy-eval.test.ts as the
 * baseline opponent for AI-vs-AI win-rate evaluation. Do not edit.
 */

/**
 * Deterministic tactical AI controller for computer-controlled fighters.
 *
 * AI decisions stay on the normal PlayerInput boundary: the controller chooses
 * spacing, defense, normal-chain pressure, and authored command specials, while
 * FightController/Fighter remain the sole combat authority.
 */

import { type CharacterId, getCharacterNormalChain } from '@/content/characters/character-data';
import {
  type SpecialMoveDefinition,
  type SpecialTag,
  getSpecialsForCharacter,
} from '@/content/specials/special-data';
import type { CommandSlot } from '@/game/fight/command-input';
import type { PlayerInput } from '@/game/fight/fight-controller';
import type { Fighter } from '@/game/fight/fighter';

export type AIDifficulty = 'easy' | 'medium' | 'hard';
export type AIArchetype = 'aggressive' | 'defensive' | 'technical' | 'chaotic';

export interface AIConfig {
  difficulty: AIDifficulty;
  reactionTime: number;
  aggressiveness: number;
  defenseChance: number;
  blockChance: number;
  specialUsage: number;
  comboAbility: number;
  optimalRange: number;
  retreatThreshold: number;
}

export interface AICharacterProfile {
  archetype: AIArchetype;
  spacingScale: number;
  pressure: number;
  defense: number;
  comboRouting: number;
  whiffPunish: number;
  riskTaking: number;
  unpredictability: number;
  tagWeights: Partial<Record<SpecialTag, number>>;
}

export const AI_DIFFICULTY_CONFIG: Record<AIDifficulty, AIConfig> = {
  easy: {
    difficulty: 'easy',
    reactionTime: 18,
    aggressiveness: 0.34,
    defenseChance: 0.28,
    blockChance: 0.35,
    specialUsage: 0.14,
    comboAbility: 0.18,
    optimalRange: 76,
    retreatThreshold: 0.2,
  },
  medium: {
    difficulty: 'medium',
    reactionTime: 7,
    aggressiveness: 0.78,
    defenseChance: 0.72,
    blockChance: 0.48,
    specialUsage: 0.46,
    comboAbility: 0.86,
    optimalRange: 62,
    retreatThreshold: 0.24,
  },
  hard: {
    difficulty: 'hard',
    reactionTime: 3,
    aggressiveness: 0.9,
    defenseChance: 0.92,
    blockChance: 0.62,
    specialUsage: 0.64,
    comboAbility: 0.96,
    optimalRange: 56,
    retreatThreshold: 0.28,
  },
};

const AGGRESSIVE_TAGS: Partial<Record<SpecialTag, number>> = {
  dash: 2.6,
  launcher: 2.2,
  burn: 1.5,
  shock: 1.1,
  projectile: 0.8,
  field: 0.4,
};

const DEFENSIVE_TAGS: Partial<Record<SpecialTag, number>> = {
  counter: 2.8,
  reflect: 2.5,
  armor: 2.3,
  field: 1.9,
  trap: 1.5,
  slow: 1.2,
  projectile: 0.8,
};

const TECHNICAL_TAGS: Partial<Record<SpecialTag, number>> = {
  counter: 2.2,
  anti_air: 2.0,
  launcher: 1.8,
  trap: 1.7,
  debuff: 1.6,
  beam: 1.5,
  field: 1.2,
  projectile: 1.0,
};

const CHAOTIC_TAGS: Partial<Record<SpecialTag, number>> = {
  dash: 2.0,
  teleport: 2.0,
  storm: 1.9,
  summon: 1.7,
  field: 1.4,
  buff: 1.2,
  launcher: 1.1,
  trap: 1.0,
};

function aggressiveProfile(overrides: Partial<AICharacterProfile> = {}): AICharacterProfile {
  return {
    archetype: 'aggressive',
    spacingScale: 0.9,
    pressure: 0.95,
    defense: 0.45,
    comboRouting: 0.95,
    whiffPunish: 0.68,
    riskTaking: 0.82,
    unpredictability: 0.35,
    tagWeights: AGGRESSIVE_TAGS,
    ...overrides,
  };
}

function defensiveProfile(overrides: Partial<AICharacterProfile> = {}): AICharacterProfile {
  return {
    archetype: 'defensive',
    spacingScale: 1.18,
    pressure: 0.48,
    defense: 0.95,
    comboRouting: 0.58,
    whiffPunish: 0.82,
    riskTaking: 0.28,
    unpredictability: 0.18,
    tagWeights: DEFENSIVE_TAGS,
    ...overrides,
  };
}

function technicalProfile(overrides: Partial<AICharacterProfile> = {}): AICharacterProfile {
  return {
    archetype: 'technical',
    spacingScale: 1.08,
    pressure: 0.7,
    defense: 0.78,
    comboRouting: 0.84,
    whiffPunish: 0.98,
    riskTaking: 0.45,
    unpredictability: 0.22,
    tagWeights: TECHNICAL_TAGS,
    ...overrides,
  };
}

function chaoticProfile(overrides: Partial<AICharacterProfile> = {}): AICharacterProfile {
  return {
    archetype: 'chaotic',
    spacingScale: 0.98,
    pressure: 0.74,
    defense: 0.5,
    comboRouting: 0.68,
    whiffPunish: 0.62,
    riskTaking: 0.9,
    unpredictability: 0.92,
    tagWeights: CHAOTIC_TAGS,
    ...overrides,
  };
}

/** Every current CharacterId has a deliberate reviewed tactical identity. */
export const AI_CHARACTER_PROFILES = {
  camus: chaoticProfile({
    spacingScale: 1.0,
    whiffPunish: 0.7,
    tagWeights: { ...CHAOTIC_TAGS, counter: 1.5, projectile: 1.3, slow: 1.4 },
  }),
  leibniz: technicalProfile({
    spacingScale: 1.22,
    pressure: 0.58,
    tagWeights: { ...TECHNICAL_TAGS, projectile: 2.4, orb: 2.1, counter: 1.8 },
  }),
  machiavelli: aggressiveProfile({
    whiffPunish: 0.9,
    unpredictability: 0.48,
    tagWeights: { ...AGGRESSIVE_TAGS, dash: 3.0, counter: 1.7, trap: 1.5, debuff: 1.3 },
  }),
  diogenes: defensiveProfile({
    spacingScale: 1.12,
    pressure: 0.38,
    unpredictability: 0.42,
    tagWeights: { ...DEFENSIVE_TAGS, beam: 1.8, dash: 1.4, launcher: 1.2 },
  }),
  aristotle: technicalProfile({
    spacingScale: 1.05,
    comboRouting: 0.94,
    tagWeights: { ...TECHNICAL_TAGS, counter: 2.5, anti_air: 2.4, buff: 1.4 },
  }),
  aquinas: defensiveProfile({
    spacingScale: 1.2,
    riskTaking: 0.18,
    tagWeights: { ...DEFENSIVE_TAGS, armor: 3.0, field: 2.4, beam: 1.3 },
  }),
  anselm: technicalProfile({
    spacingScale: 1.18,
    pressure: 0.6,
    tagWeights: { ...TECHNICAL_TAGS, beam: 2.2, counter: 2.0, slow: 1.5 },
  }),
  hegel: technicalProfile({
    pressure: 0.76,
    comboRouting: 0.9,
    tagWeights: { ...TECHNICAL_TAGS, projectile: 1.7, counter: 1.9, dash: 1.5, field: 1.5 },
  }),
  nietzsche: aggressiveProfile({
    spacingScale: 0.84,
    pressure: 1,
    riskTaking: 0.96,
    tagWeights: { ...AGGRESSIVE_TAGS, dash: 3.2, storm: 2.3, burn: 2.1, counter: 0.9 },
  }),
  foucault: technicalProfile({
    spacingScale: 1.28,
    pressure: 0.52,
    defense: 0.86,
    tagWeights: { ...TECHNICAL_TAGS, beam: 2.4, field: 2.5, slow: 2.0, dash: 0.8 },
  }),
  deleuze_guattari: chaoticProfile({
    spacingScale: 1.04,
    tagWeights: { ...CHAOTIC_TAGS, dash: 2.4, field: 2.0, anti_air: 1.5 },
  }),
  marx: aggressiveProfile({
    spacingScale: 0.94,
    pressure: 0.92,
    tagWeights: { ...AGGRESSIVE_TAGS, trap: 1.8, field: 1.7, projectile: 1.5 },
  }),
  bakunin: aggressiveProfile({
    spacingScale: 0.86,
    riskTaking: 0.98,
    unpredictability: 0.55,
    tagWeights: { ...AGGRESSIVE_TAGS, dash: 3.0, storm: 2.2, burn: 2.0, trap: 1.6 },
  }),
  schmitt: defensiveProfile({
    spacingScale: 1.14,
    pressure: 0.54,
    tagWeights: { ...DEFENSIVE_TAGS, trap: 2.4, field: 2.3, beam: 1.4 },
  }),
  socrates: technicalProfile({
    spacingScale: 1.15,
    whiffPunish: 1,
    unpredictability: 0.4,
    tagWeights: { ...TECHNICAL_TAGS, counter: 2.8, reflect: 2.4, trap: 2.1, dash: 1.1 },
  }),
  kant: defensiveProfile({
    spacingScale: 1.26,
    defense: 1,
    unpredictability: 0.08,
    tagWeights: { ...DEFENSIVE_TAGS, counter: 3.0, reflect: 2.8, trap: 2.2, field: 2.1 },
  }),
  kierkegaard: chaoticProfile({
    spacingScale: 0.92,
    riskTaking: 1,
    unpredictability: 1,
    tagWeights: { ...CHAOTIC_TAGS, launcher: 2.1, anti_air: 1.9, field: 1.8 },
  }),
  stirner: chaoticProfile({
    spacingScale: 0.96,
    whiffPunish: 0.76,
    tagWeights: { ...CHAOTIC_TAGS, counter: 1.9, reflect: 1.7, dash: 2.4 },
  }),
} satisfies Record<CharacterId, AICharacterProfile>;

export function getAICharacterProfile(characterId: CharacterId): AICharacterProfile {
  return AI_CHARACTER_PROFILES[characterId];
}

type AIAction =
  | 'idle'
  | 'dash_approach'
  | 'approach'
  | 'retreat'
  | 'attack'
  | 'combo'
  | 'whiff_punish'
  | 'block'
  | 'evade_lane'
  | 'jump_attack'
  | 'command_special'
  | 'circle';

type SpecialTacticalContext = 'neutral' | 'pressure' | 'whiff_punish' | 'defense';

interface NormalMetrics {
  maxRange: number;
  averageStartup: number;
  totalChainFrames: number;
  chainLength: number;
}

interface AIState {
  currentAction: AIAction;
  characterId: CharacterId | null;
  actionTimer: number;
  actionAge: number;
  actionCommitted: boolean;
  lastDecisionFrame: number;
  evadeLaneDirection: -1 | 1;
  activeCommandSlot: CommandSlot;
  activeSpecialId: string | null;
  lastSpecialId: string | null;
  lastCommandSpecialFrame: number;
  threatObservedFrame: number | null;
  opponentWasAttacking: boolean;
  opponentWasBlocking: boolean;
  opponentAttackObservations: number;
  opponentBlockObservations: number;
  opponentRetreatSamples: number;
  previousDistance: number | null;
  randomState: number;
  initialized: boolean;
}

const COMMAND_SPECIAL_STARVATION_FRAMES = 180;
const ATTACKING_STATES = new Set(['attacking', 'special']);
const DIFFICULTY_COMBO_BUFFER_CADENCE: Record<AIDifficulty, number> = {
  easy: 18,
  medium: 9,
  hard: 4,
};
const DIFFICULTY_COMBO_SCALAR: Record<AIDifficulty, number> = {
  easy: 0.58,
  medium: 0.9,
  hard: 1.08,
};
const DIFFICULTY_DEFENSE_DURATION_BONUS: Record<AIDifficulty, number> = {
  easy: 0,
  medium: 2,
  hard: 4,
};

function createInitialState(): AIState {
  return {
    currentAction: 'idle',
    characterId: null,
    actionTimer: 0,
    actionAge: 0,
    actionCommitted: false,
    lastDecisionFrame: Number.NEGATIVE_INFINITY,
    evadeLaneDirection: 1,
    activeCommandSlot: 'BFA',
    activeSpecialId: null,
    lastSpecialId: null,
    lastCommandSpecialFrame: 0,
    threatObservedFrame: null,
    opponentWasAttacking: false,
    opponentWasBlocking: false,
    opponentAttackObservations: 0,
    opponentBlockObservations: 0,
    opponentRetreatSamples: 0,
    previousDistance: null,
    randomState: 0,
    initialized: false,
  };
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0 || 0x9e3779b9;
}

function createEmptyInput(): PlayerInput {
  return {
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
}

function moveToward(input: PlayerInput, ai: Fighter, player: Fighter): void {
  if (ai.x > player.x) input.moveLeft = true;
  else if (ai.x < player.x) input.moveRight = true;
}

function moveAway(input: PlayerInput, ai: Fighter, player: Fighter): void {
  if (ai.x > player.x) input.moveRight = true;
  else input.moveLeft = true;
}

function alignLane(input: PlayerInput, ai: Fighter, player: Fighter): void {
  if (player.lane > ai.lane) input.moveUp = true;
  else if (player.lane < ai.lane) input.moveDown = true;
}

function moveInLaneDirection(input: PlayerInput, direction: -1 | 1): void {
  if (direction > 0) input.moveUp = true;
  else input.moveDown = true;
}

function relativeHorizontal(ai: Fighter, direction: 'forward' | 'back'): -1 | 1 {
  const facingForward = ai.facing === 'right' ? 1 : -1;
  return direction === 'forward' ? facingForward : facingForward === 1 ? -1 : 1;
}

function applyHorizontal(input: PlayerInput, direction: -1 | 1): void {
  if (direction < 0) input.moveLeft = true;
  else input.moveRight = true;
}

function executeCommandInput(input: PlayerInput, ai: Fighter, slot: CommandSlot): void {
  input.block = true;
  input.blockPressed = true;

  switch (slot) {
    case 'BFA':
    case 'BFJ':
      applyHorizontal(input, relativeHorizontal(ai, 'forward'));
      break;
    case 'BBA':
    case 'BBJ':
      applyHorizontal(input, relativeHorizontal(ai, 'back'));
      break;
    case 'BUA':
    case 'BUJ':
      input.moveUp = true;
      break;
    case 'BDA':
    case 'BDJ':
      input.moveDown = true;
      break;
  }

  if (slot.endsWith('A')) {
    input.attack = true;
    input.attackPressed = true;
  } else {
    input.jump = true;
    input.jumpPressed = true;
  }
}

function getNormalMetrics(ai: Fighter): NormalMetrics {
  const chain = getCharacterNormalChain(ai.character);
  return {
    maxRange: Math.max(...chain.map((attack) => attack.range), 56),
    averageStartup:
      chain.reduce((total, attack) => total + attack.startup, 0) / Math.max(1, chain.length),
    totalChainFrames: chain.reduce(
      (total, attack) => total + attack.startup + attack.active + attack.recovery,
      0
    ),
    chainLength: Math.max(1, chain.length),
  };
}

function estimateSpecialRange(special: SpecialMoveDefinition, normalRange: number): number {
  if (special.field) return Math.max(80, special.field.radius);
  if (special.projectile?.kind === 'laser') return 220;
  if (special.projectile) {
    const travel = Math.abs(special.projectile.speedX) * special.projectile.lifetimeFrames;
    return Math.max(100, Math.min(260, travel));
  }
  if (special.tags.includes('dash') || special.tags.includes('teleport')) {
    return normalRange + 54;
  }
  if (special.tags.includes('counter') || special.tags.includes('armor')) {
    return normalRange + 14;
  }
  return normalRange + 28;
}

function isSpecialReady(ai: Fighter, special: SpecialMoveDefinition): boolean {
  return (
    ai.specialCooldown === 0 &&
    (ai.specialState.cooldowns[special.id] ?? 0) <= 0 &&
    ai.specialState.currentEnergy >= special.energyCost
  );
}

function canIssueSpecial(ai: Fighter): boolean {
  return (
    ai.isGrounded &&
    ai.currentAttack === null &&
    ai.hitstunFrames === 0 &&
    ai.blockstunFrames === 0 &&
    ai.rollFrames === 0 &&
    !ai.isBlocking
  );
}

function opponentAttackInRecovery(player: Fighter): boolean {
  const attack = player.currentAttack;
  if (!attack) return false;
  return player.attackFrame > attack.startup + attack.active;
}

export function createAIController(config: AIConfig) {
  let state = createInitialState();

  function nextRandom(): number {
    let value = state.randomState || 0x9e3779b9;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    state.randomState = value >>> 0;
    return state.randomState / 0x1_0000_0000;
  }

  function getProfile(ai: Fighter): AICharacterProfile {
    return getAICharacterProfile(ai.character.id);
  }

  function initialize(ai: Fighter, player: Fighter, currentFrame: number): void {
    if (state.initialized) return;
    const profile = getProfile(ai);
    state.characterId = ai.character.id;
    state.randomState = hashSeed(
      `${config.difficulty}:${profile.archetype}:${ai.id}:${ai.characterId}:${player.characterId}:${ai.playerId}`
    );
    state.evadeLaneDirection = ai.lane >= 2 ? -1 : 1;
    state.lastCommandSpecialFrame = currentFrame;
    state.initialized = true;
  }

  function setAction(action: AIAction, duration: number, currentFrame: number): void {
    state.currentAction = action;
    state.actionTimer = Math.max(1, duration);
    state.actionAge = 0;
    state.actionCommitted = false;
    state.lastDecisionFrame = currentFrame;
  }

  function chooseEvadeLane(ai: Fighter): -1 | 1 {
    if (ai.lane <= 0) return 1;
    if (ai.lane >= 2) return -1;
    return nextRandom() < 0.5 ? -1 : 1;
  }

  function observeOpponent(ai: Fighter, player: Fighter): void {
    const attacking = ATTACKING_STATES.has(player.state) && player.currentAttack !== null;
    if (attacking && !state.opponentWasAttacking) {
      state.opponentAttackObservations = Math.min(12, state.opponentAttackObservations + 1);
    }
    state.opponentWasAttacking = attacking;

    if (player.isBlocking && !state.opponentWasBlocking) {
      state.opponentBlockObservations = Math.min(12, state.opponentBlockObservations + 1);
    }
    state.opponentWasBlocking = player.isBlocking;

    const distance = Math.abs(ai.x - player.x);
    if (state.previousDistance !== null) {
      if (distance > state.previousDistance + 0.45) {
        state.opponentRetreatSamples = Math.min(30, state.opponentRetreatSamples + 1);
      } else if (distance < state.previousDistance - 0.45) {
        state.opponentRetreatSamples = Math.max(0, state.opponentRetreatSamples - 1);
      }
    }
    state.previousDistance = distance;
  }

  function getEffectiveOptimalRange(ai: Fighter): number {
    const metrics = getNormalMetrics(ai);
    const profile = getProfile(ai);
    const authoredBase = Math.max(config.optimalRange, metrics.maxRange * 0.92);
    return Math.round(authoredBase * profile.spacingScale);
  }

  function isImmediateThreat(ai: Fighter, player: Fighter): boolean {
    if (ai.lane !== player.lane || !ATTACKING_STATES.has(player.state)) return false;
    const attack = player.currentAttack;
    if (attack && player.attackFrame > attack.startup + attack.active) return false;
    const distance = Math.abs(ai.x - player.x);
    const threatRange = Math.max(
      getEffectiveOptimalRange(ai) + 18,
      (attack?.range ?? config.optimalRange) + 18
    );
    return distance <= threatRange;
  }

  function canWhiffPunish(ai: Fighter, player: Fighter): boolean {
    if (ai.lane !== player.lane || !opponentAttackInRecovery(player)) return false;
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    return distance <= metrics.maxRange + 38;
  }

  function specialScore(
    ai: Fighter,
    player: Fighter,
    special: SpecialMoveDefinition,
    context: SpecialTacticalContext
  ): number {
    const profile = getProfile(ai);
    const normalMetrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    const specialRange = estimateSpecialRange(special, normalMetrics.maxRange);
    const rangeFit = Math.max(
      -1.5,
      1 - Math.abs(distance - specialRange) / Math.max(80, specialRange)
    );
    const timingCommitment = special.startupFrames + special.recoveryFrames;
    const energyRatio = special.energyCost / Math.max(1, ai.specialState.maxEnergy);
    const attackSignal = Math.min(1, state.opponentAttackObservations / 4);
    const blockSignal = Math.min(1, state.opponentBlockObservations / 3);
    const retreatSignal = Math.min(1, state.opponentRetreatSamples / 10);

    let score = rangeFit * 1.8;
    score += (1 - energyRatio) * (profile.riskTaking < 0.5 ? 1.1 : 0.45);
    score += (1 - Math.min(1, timingCommitment / 52)) * 0.65;
    score += (1 - Math.min(1, special.cooldownFrames / 300)) * 0.35;

    for (const tag of special.tags) score += profile.tagWeights[tag] ?? 0;

    if (context === 'defense') {
      if (special.tags.includes('counter')) score += 3.2 * profile.defense;
      if (special.tags.includes('reflect')) score += 2.4 * profile.defense;
      if (special.tags.includes('armor')) score += 1.8 * profile.defense;
      if (special.tags.includes('dash') || special.tags.includes('teleport')) score += 1.1;
    }

    if (context === 'whiff_punish') {
      if (special.tags.includes('dash')) score += 2.2 * profile.whiffPunish;
      if (special.tags.includes('launcher')) score += 2.5 * profile.whiffPunish;
      score += Math.max(0, 16 - special.startupFrames) * 0.08 * profile.whiffPunish;
    }

    if (context === 'pressure') {
      if (special.tags.includes('dash')) score += 1.6 * profile.pressure;
      if (special.tags.includes('field') || special.tags.includes('trap')) score += 0.8;
      if (special.tags.includes('launcher')) score += 1.2 * profile.comboRouting;
    }

    // Lightweight deterministic adaptation to observed opponent habits.
    if (attackSignal > 0) {
      if (special.tags.includes('counter') || special.tags.includes('reflect')) {
        score += attackSignal * 2.2 * profile.defense;
      }
      if (special.tags.includes('armor')) score += attackSignal * 1.2;
    }
    if (blockSignal > 0) {
      if (special.tags.includes('trap') || special.tags.includes('field'))
        score += blockSignal * 1.8;
      if (special.tags.includes('debuff')) score += blockSignal * 1.4;
    }
    if (retreatSignal > 0) {
      if (special.tags.includes('projectile') || special.tags.includes('beam')) {
        score += retreatSignal * 1.7;
      }
      if (special.tags.includes('dash') || special.tags.includes('teleport')) {
        score += retreatSignal * 1.4 * profile.pressure;
      }
    }

    if (state.lastSpecialId === special.id) score -= 0.9;
    score += (nextRandom() - 0.5) * profile.unpredictability * 1.2;
    return score;
  }

  function selectAuthoredSpecial(
    ai: Fighter,
    player: Fighter,
    context: SpecialTacticalContext
  ): SpecialMoveDefinition | null {
    if (!canIssueSpecial(ai)) return null;
    const candidates = getSpecialsForCharacter(ai.character.id).filter((special) =>
      isSpecialReady(ai, special)
    );
    if (candidates.length === 0) return null;

    let selected = candidates[0] ?? null;
    let selectedScore = Number.NEGATIVE_INFINITY;
    for (const special of candidates) {
      const score = specialScore(ai, player, special, context);
      if (score > selectedScore || (score === selectedScore && special.id < (selected?.id ?? ''))) {
        selected = special;
        selectedScore = score;
      }
    }
    return selected;
  }

  function chooseCommandSpecial(
    ai: Fighter,
    player: Fighter,
    currentFrame: number,
    context: SpecialTacticalContext
  ): boolean {
    const special = selectAuthoredSpecial(ai, player, context);
    if (!special) return false;
    state.activeCommandSlot = special.commandSlot;
    state.activeSpecialId = special.id;
    state.lastSpecialId = special.id;
    state.lastCommandSpecialFrame = currentFrame;
    // Keep the tactical label visible long enough for spectators and 10 Hz
    // diagnostics while the actual command input fires only at action ages 0/1.
    setAction('command_special', 10, currentFrame);
    return true;
  }

  function reactToThreat(ai: Fighter, player: Fighter, currentFrame: number): void {
    const profile = getProfile(ai);
    const defenseChance = Math.min(1, config.defenseChance * (0.72 + profile.defense * 0.42));
    if (nextRandom() >= defenseChance) {
      setAction('idle', Math.max(3, Math.floor(config.reactionTime / 3)), currentFrame);
      return;
    }

    const counterChance =
      profile.archetype === 'technical' || profile.archetype === 'defensive'
        ? 0.16 + profile.defense * 0.24
        : 0.06 + profile.riskTaking * 0.08;
    if (nextRandom() < counterChance && chooseCommandSpecial(ai, player, currentFrame, 'defense')) {
      return;
    }

    const blockChance = Math.min(1, config.blockChance * (0.65 + profile.defense * 0.55));
    if (nextRandom() < blockChance) {
      setAction(
        'block',
        5 + DIFFICULTY_DEFENSE_DURATION_BONUS[config.difficulty] + Math.round(nextRandom() * 4),
        currentFrame
      );
      return;
    }

    state.evadeLaneDirection = chooseEvadeLane(ai);
    setAction(
      'evade_lane',
      6 + DIFFICULTY_DEFENSE_DURATION_BONUS[config.difficulty] + Math.round(nextRandom() * 3),
      currentFrame
    );
  }

  function makeDecision(ai: Fighter, player: Fighter, currentFrame: number): void {
    const profile = getProfile(ai);
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    const healthPercent = ai.health / Math.max(1, ai.stats.maxHealth);
    const laneAligned = ai.lane === player.lane;
    const optimalRange = getEffectiveOptimalRange(ai);

    if (distance > optimalRange + 42) {
      const dashBias = profile.pressure + profile.riskTaking * 0.35;
      if (dashBias >= 0.85 || nextRandom() < dashBias * 0.65) {
        setAction('dash_approach', 8 + Math.round(nextRandom() * 4), currentFrame);
      } else {
        setAction('approach', 8 + Math.round(nextRandom() * 4), currentFrame);
      }
      return;
    }

    if (!laneAligned) {
      if (profile.archetype === 'chaotic' && nextRandom() < profile.unpredictability * 0.32) {
        state.evadeLaneDirection = chooseEvadeLane(ai);
        setAction('circle', 8 + Math.round(nextRandom() * 5), currentFrame);
      } else {
        setAction('approach', 7 + Math.round(nextRandom() * 4), currentFrame);
      }
      return;
    }

    if (canWhiffPunish(ai, player) && nextRandom() < profile.whiffPunish) {
      if (
        nextRandom() < config.specialUsage * profile.whiffPunish &&
        chooseCommandSpecial(ai, player, currentFrame, 'whiff_punish')
      ) {
        return;
      }
      setAction('whiff_punish', Math.max(24, Math.round(metrics.averageStartup * 4)), currentFrame);
      return;
    }

    const tooClose = distance < optimalRange * 0.62;
    if (tooClose && profile.defense > profile.pressure && nextRandom() < profile.defense * 0.72) {
      if (profile.archetype === 'defensive' || nextRandom() < 0.6) {
        setAction('retreat', 5 + Math.round(nextRandom() * 5), currentFrame);
      } else {
        state.evadeLaneDirection = chooseEvadeLane(ai);
        setAction('circle', 7 + Math.round(nextRandom() * 4), currentFrame);
      }
      return;
    }

    if (
      healthPercent < config.retreatThreshold &&
      nextRandom() < 0.18 + profile.defense * 0.28 - profile.riskTaking * 0.1
    ) {
      setAction('retreat', 5 + Math.round(nextRandom() * 4), currentFrame);
      return;
    }

    const commandSpecialStarved =
      currentFrame - state.lastCommandSpecialFrame >= COMMAND_SPECIAL_STARVATION_FRAMES;
    const pressureContext = distance <= metrics.maxRange + 24 ? 'pressure' : 'neutral';
    const specialChance = Math.min(
      0.92,
      config.specialUsage * (0.55 + profile.riskTaking * 0.32 + profile.pressure * 0.28)
    );
    if (
      canIssueSpecial(ai) &&
      (commandSpecialStarved || nextRandom() < specialChance) &&
      chooseCommandSpecial(ai, player, currentFrame, pressureContext)
    ) {
      return;
    }

    const comboChance = Math.min(
      0.99,
      config.comboAbility *
        profile.comboRouting *
        DIFFICULTY_COMBO_SCALAR[config.difficulty] *
        (0.72 + profile.pressure * 0.35)
    );
    if (distance <= metrics.maxRange + 14 && nextRandom() < comboChance) {
      const comboDuration = Math.max(
        52,
        Math.round(
          metrics.totalChainFrames * (0.72 + DIFFICULTY_COMBO_SCALAR[config.difficulty] * 0.38)
        )
      );
      setAction('combo', comboDuration, currentFrame);
      return;
    }

    const movementRoll = nextRandom();
    const jumpThreshold = 0.06 + profile.riskTaking * 0.1 + profile.unpredictability * 0.08;
    if (movementRoll < jumpThreshold && ai.isGrounded) {
      setAction('jump_attack', 24 + Math.round(profile.riskTaking * 6), currentFrame);
      return;
    }
    const circleThreshold = jumpThreshold + 0.06 + profile.unpredictability * 0.11;
    if (movementRoll < circleThreshold) {
      state.evadeLaneDirection = chooseEvadeLane(ai);
      setAction('circle', 8 + Math.round(nextRandom() * 4), currentFrame);
      return;
    }

    const attackChance = Math.min(0.96, config.aggressiveness * (0.55 + profile.pressure * 0.55));
    if (distance <= metrics.maxRange + 20 && nextRandom() < attackChance) {
      setAction('attack', 30 + Math.round(metrics.averageStartup), currentFrame);
      return;
    }

    if (distance < optimalRange * 0.82 && profile.defense > 0.7) {
      setAction('retreat', 5 + Math.round(nextRandom() * 4), currentFrame);
      return;
    }

    setAction('approach', 6 + Math.round(nextRandom() * 4), currentFrame);
  }

  function executeAction(input: PlayerInput, ai: Fighter, player: Fighter): void {
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    const optimalRange = getEffectiveOptimalRange(ai);
    const shouldClose = distance > Math.min(optimalRange - 8, metrics.maxRange - 4);

    switch (state.currentAction) {
      case 'dash_approach':
        if (state.actionAge !== 1) moveToward(input, ai, player);
        alignLane(input, ai, player);
        break;

      case 'approach':
        moveToward(input, ai, player);
        alignLane(input, ai, player);
        break;

      case 'retreat':
        moveAway(input, ai, player);
        if (state.actionAge < 3) moveInLaneDirection(input, state.evadeLaneDirection);
        break;

      case 'attack':
        if (shouldClose) {
          moveToward(input, ai, player);
        } else if (!state.actionCommitted && ai.currentAttack === null) {
          input.attack = true;
          input.attackPressed = true;
          state.actionCommitted = true;
        }
        alignLane(input, ai, player);
        break;

      case 'whiff_punish':
        if (distance > metrics.maxRange - 2) moveToward(input, ai, player);
        alignLane(input, ai, player);
        if (ai.currentAttack === null) {
          input.attack = true;
          input.attackPressed = !state.actionCommitted;
          state.actionCommitted = true;
        }
        break;

      case 'combo': {
        if (distance > metrics.maxRange - 2) moveToward(input, ai, player);
        alignLane(input, ai, player);
        input.attack = true;
        const cadence = DIFFICULTY_COMBO_BUFFER_CADENCE[config.difficulty];
        input.attackPressed = ai.currentAttack === null || state.actionAge % cadence === 0;
        break;
      }

      case 'block':
        input.block = true;
        input.blockPressed = state.actionAge === 0;
        if (state.actionAge >= 2) moveAway(input, ai, player);
        break;

      case 'evade_lane':
        moveInLaneDirection(input, state.evadeLaneDirection);
        moveAway(input, ai, player);
        break;

      case 'jump_attack':
        moveToward(input, ai, player);
        if (state.actionAge === 0 && ai.isGrounded) {
          input.jump = true;
          input.jumpPressed = true;
        } else if (!ai.isGrounded && ai.currentAttack === null) {
          input.attack = true;
          input.attackPressed = true;
        }
        break;

      case 'command_special':
        if (state.actionAge === 0) {
          executeCommandInput(input, ai, state.activeCommandSlot);
        } else if (state.actionAge === 1) {
          input.special = true;
          input.specialPressed = true;
        }
        break;

      case 'circle':
        moveInLaneDirection(input, state.evadeLaneDirection);
        if (distance > optimalRange) moveToward(input, ai, player);
        break;

      case 'idle':
        break;
    }
  }

  function update(aiFighter: Fighter, playerFighter: Fighter, currentFrame: number): PlayerInput {
    initialize(aiFighter, playerFighter, currentFrame);
    observeOpponent(aiFighter, playerFighter);
    const input = createEmptyInput();
    const immediateThreat = isImmediateThreat(aiFighter, playerFighter);
    const canInterrupt = currentFrame - state.lastDecisionFrame >= config.reactionTime;
    const commandSpecialStarved =
      currentFrame - state.lastCommandSpecialFrame >= COMMAND_SPECIAL_STARVATION_FRAMES;
    const canAttemptStarvedSpecial =
      commandSpecialStarved && canIssueSpecial(aiFighter) && state.actionTimer <= 0;

    if (
      canAttemptStarvedSpecial &&
      chooseCommandSpecial(aiFighter, playerFighter, currentFrame, 'neutral')
    ) {
      state.threatObservedFrame = null;
    } else if (immediateThreat) {
      state.threatObservedFrame ??= currentFrame;
      const reactionReady = currentFrame - state.threatObservedFrame >= config.reactionTime;
      if (reactionReady && canInterrupt) {
        reactToThreat(aiFighter, playerFighter, currentFrame);
        state.threatObservedFrame = currentFrame;
      }
    } else {
      state.threatObservedFrame = null;
      if (state.actionTimer <= 0) {
        makeDecision(aiFighter, playerFighter, currentFrame);
      }
    }

    executeAction(input, aiFighter, playerFighter);
    state.actionTimer--;
    state.actionAge++;
    return input;
  }

  function reset(): void {
    state = createInitialState();
  }

  return {
    update,
    reset,
    getConfig: () => config,
    getCurrentAction: () => state.currentAction,
    getDiagnostics: () => ({
      currentAction: state.currentAction,
      actionTimer: state.actionTimer,
      activeCommandSlot: state.activeCommandSlot,
      activeSpecialId: state.activeSpecialId,
      lastSpecialId: state.lastSpecialId,
      archetype: state.characterId ? getAICharacterProfile(state.characterId).archetype : null,
      opponentAttackObservations: state.opponentAttackObservations,
      opponentBlockObservations: state.opponentBlockObservations,
      opponentRetreatSamples: state.opponentRetreatSamples,
    }),
  };
}
