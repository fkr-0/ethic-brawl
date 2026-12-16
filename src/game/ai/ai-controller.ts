/**
 * Deterministic tactical AI controller for computer-controlled fighters.
 *
 * AI decisions stay on the normal PlayerInput boundary: the controller chooses
 * spacing, defense, normal-chain pressure, and authored command specials, while
 * FightController/Fighter remain the sole combat authority.
 */

import { type CharacterId, getCharacterNormalChain } from '../../content/characters/character-data';
import {
  type SpecialMoveDefinition,
  type SpecialTag,
  getSpecialsForCharacter,
} from '../../content/specials/special-data';
import type { CommandSlot } from '../fight/command-input';
import type { PlayerInput } from '../fight/fight-controller';
import type { Fighter } from '../fight/fighter';
import { FRAME_DATA } from '../fight/fighter-state';
import type { FieldState } from '../specials/field-system';
import type { ProjectileState } from '../specials/projectile-system';
import { createCharacterGrab, getCharacterSuperMove } from '../specials/roster-moves';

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

/**
 * Advanced-technique tuning per difficulty. Kept separate from AIConfig so
 * existing callers/tests that build AIConfig literals stay valid. Every value is
 * a probability rolled once per opportunity (deterministic RNG), except
 * habitDecayFrames.
 */
export interface AIAdvancedTuning {
  /** React to incoming projectiles / standing in hostile fields. */
  projectileAwareness: number;
  /** Throw (Block+Attack) blockers at close range / after a blocked string. */
  throwUsage: number;
  /** Spend meter on the Block+Special super when it is a punish or finisher. */
  superUsage: number;
  /** Roll through a committed attack while running (aggressive/chaotic only). */
  rollUsage: number;
  /** Attack immediately while a perfect-block riposte window is open. */
  riposteUsage: number;
  /** Answer an airborne approach with an anti-air tool / block / back off. */
  antiAirUsage: number;
  /** Punish an opponent recovering from an attack the AI just blocked. */
  punishUsage: number;
  /** Stop mashing a combo whose first hit was blocked and mix up instead. */
  hitConfirm: number;
  /** Every N frames the opponent-habit counters decay by one step. */
  habitDecayFrames: number;
  /**
   * Chance to pick block over a lane evade that cannot finish (15f lane change)
   * before the incoming attack becomes active.
   */
  defenseIQ: number;
}

export const AI_ADVANCED_TUNING: Record<AIDifficulty, AIAdvancedTuning> = {
  easy: {
    projectileAwareness: 0.22,
    throwUsage: 0.06,
    superUsage: 0.12,
    rollUsage: 0,
    riposteUsage: 0.3,
    antiAirUsage: 0.12,
    punishUsage: 0.12,
    hitConfirm: 0,
    habitDecayFrames: 150,
    defenseIQ: 0,
  },
  medium: {
    projectileAwareness: 0.58,
    throwUsage: 0.32,
    superUsage: 0.5,
    rollUsage: 0.3,
    riposteUsage: 0.75,
    antiAirUsage: 0.5,
    punishUsage: 0.5,
    hitConfirm: 0.35,
    habitDecayFrames: 120,
    defenseIQ: 0.5,
  },
  hard: {
    projectileAwareness: 0.9,
    throwUsage: 0.7,
    superUsage: 0.9,
    rollUsage: 0.65,
    riposteUsage: 1,
    antiAirUsage: 0.85,
    punishUsage: 0.9,
    hitConfirm: 0.95,
    habitDecayFrames: 90,
    defenseIQ: 1,
  },
};

/**
 * Optional read-only snapshot of the fight world. Callers that only pass the
 * two fighters keep working; the AI then simply has no projectile/field
 * awareness and falls back to the default arena bounds.
 */
export interface AIWorldSnapshot {
  projectiles?: readonly ProjectileState[];
  fields?: readonly FieldState[];
  arenaMinX?: number;
  arenaMaxX?: number;
}

/** Mirrors the fighter-motor clamp (MIN_X/MAX_X) used for every fighter. */
export const AI_DEFAULT_ARENA_MIN_X = 50;
export const AI_DEFAULT_ARENA_MAX_X = 910;
const CORNER_MARGIN = 46;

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
  | 'circle'
  | 'throw'
  | 'super'
  | 'roll'
  | 'riposte'
  | 'punish'
  | 'anti_air';

export interface AITacticCounts {
  throws: number;
  supers: number;
  rolls: number;
  ripostes: number;
  punishes: number;
  antiAir: number;
  projectileReactions: number;
  fieldEscapes: number;
  hitConfirmBreaks: number;
  cornerEscapes: number;
}

function createTacticCounts(): AITacticCounts {
  return {
    throws: 0,
    supers: 0,
    rolls: 0,
    ripostes: 0,
    punishes: 0,
    antiAir: 0,
    projectileReactions: 0,
    fieldEscapes: 0,
    hitConfirmBreaks: 0,
    cornerEscapes: 0,
  };
}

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
  lastHabitDecayFrame: number;
  /** Last frame the AI was in blockstun (for punish-after-block). */
  lastBlockstunFrame: number;
  /** Opponent attack instance already evaluated for a post-block punish. */
  punishEvaluatedFor: string | null;
  /** Projectile id already evaluated (one reaction roll per projectile). */
  projectileEvaluatedId: string | null;
  projectileObservedFrame: number | null;
  /** Field id already evaluated for an escape roll. */
  fieldEvaluatedId: string | null;
  /** True once the current opponent jump has been evaluated for anti-air. */
  antiAirEvaluated: boolean;
  airborneObservedFrame: number | null;
  /** True once the running combo has been hit-confirm checked. */
  comboConfirmChecked: boolean;
  /** Riposte grant already evaluated (riposteFrames value when seen). */
  riposteEvaluated: boolean;
  superEvaluatedFrame: number;
  tactics: AITacticCounts;
  world: AIWorldSnapshot | null;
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
    lastHabitDecayFrame: 0,
    lastBlockstunFrame: Number.NEGATIVE_INFINITY,
    punishEvaluatedFor: null,
    projectileEvaluatedId: null,
    projectileObservedFrame: null,
    fieldEvaluatedId: null,
    antiAirEvaluated: false,
    airborneObservedFrame: null,
    comboConfirmChecked: false,
    riposteEvaluated: false,
    superEvaluatedFrame: Number.NEGATIVE_INFINITY,
    tactics: createTacticCounts(),
    world: null,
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

/**
 * Lane alignment that reads the opponent's lane change in progress. Aiming at
 * the opponent's *current* lane while they move toward ours makes both
 * fighters swap lanes forever; aiming at their destination (and simply waiting
 * when they are already coming to us) breaks that deadlock.
 */
function alignLane(input: PlayerInput, ai: Fighter, player: Fighter): void {
  if (ai.laneChangeTimer > 0) return;
  const destination = player.laneChangeTimer > 0 ? player.targetLane : player.lane;
  if (destination > ai.lane) pressVertical(input, ai, 1);
  else if (destination < ai.lane) pressVertical(input, ai, -1);
}

/**
 * Lane changes trigger on a vertical *press* edge. A direction held through a
 * blocked frame (attacking, stunned) would never fire, so release for one frame
 * whenever the previous frame already held a vertical direction and no lane
 * change is running.
 */
function pressVertical(input: PlayerInput, ai: Fighter, direction: -1 | 1): void {
  if (ai.laneChangeTimer === 0 && ai.previousVerticalInput !== 0) return;
  if (direction > 0) input.moveUp = true;
  else input.moveDown = true;
}

function moveInLaneDirection(input: PlayerInput, ai: Fighter, direction: -1 | 1): void {
  pressVertical(input, ai, direction);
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
  // Command resolution only needs the held Block. A Block *press* while running
  // is the roll chord, which would swallow the command special after a dash.
  input.blockPressed = !ai.isRunning;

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

/** Frames until the opponent's current attack becomes active (0 when active/recovering). */
function framesUntilActive(player: Fighter): number {
  const attack = player.currentAttack;
  if (!attack) return 0;
  return Math.max(0, attack.startup - player.attackFrame);
}

/** Grounded, not attacking and not stunned: may issue a chord (throw/super). */
function canIssueChord(ai: Fighter): boolean {
  return (
    ai.isGrounded &&
    ai.currentAttack === null &&
    ai.hitstunFrames === 0 &&
    ai.blockstunFrames === 0 &&
    ai.rollFrames === 0 &&
    ai.state !== 'special'
  );
}

/** Horizontal reach of the authored grab measured centre-to-centre. */
function getGrabReach(ai: Fighter): number | null {
  const grab = createCharacterGrab(ai.character);
  if (!grab) return null;
  const hitboxReach = grab.hitbox ? grab.hitbox.offsetX + grab.hitbox.width : grab.range;
  // The defender hurtbox is ~50px wide and centred on its x.
  return Math.max(grab.range, hitboxReach) + 18;
}

function getReadySuper(ai: Fighter): SpecialMoveDefinition | null {
  const superMove = getCharacterSuperMove(ai.character.id, ai.specialState.maxEnergy);
  if (!superMove) return null;
  return isSpecialReady(ai, superMove) ? superMove : null;
}

function healthRatio(fighter: Fighter): number {
  return fighter.health / Math.max(1, fighter.stats.maxHealth);
}

interface ProjectileThreat {
  key: string;
  frames: number;
  laneEvadable: boolean;
}

const MULTI_FRAME_COMMAND_ACTIONS = new Set<AIAction>(['command_special', 'super', 'anti_air']);

export interface AIControllerOptions {
  /** Per-instance overrides of the difficulty's advanced tuning (tests, tooling). */
  tuning?: Partial<AIAdvancedTuning>;
}

export function createAIController(config: AIConfig, options: AIControllerOptions = {}) {
  let state = createInitialState();
  const tuning: AIAdvancedTuning = options.tuning
    ? { ...AI_ADVANCED_TUNING[config.difficulty], ...options.tuning }
    : AI_ADVANCED_TUNING[config.difficulty];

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

  /** Meter spending follows the configured special appetite (0 disables supers). */
  function superChance(): number {
    const base = AI_DIFFICULTY_CONFIG[config.difficulty].specialUsage;
    return tuning.superUsage * Math.min(1, Math.max(0, config.specialUsage / Math.max(0.01, base)));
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
    state.lastHabitDecayFrame = currentFrame;
    state.initialized = true;
  }

  function setAction(action: AIAction, duration: number, currentFrame: number): void {
    state.currentAction = action;
    state.actionTimer = Math.max(1, duration);
    state.actionAge = 0;
    state.actionCommitted = false;
    state.lastDecisionFrame = currentFrame;
    if (action === 'combo') state.comboConfirmChecked = false;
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

  /** Habit counters fade so adaptation follows the opponent's recent behaviour. */
  function decayHabits(currentFrame: number): void {
    if (currentFrame - state.lastHabitDecayFrame < tuning.habitDecayFrames) return;
    state.lastHabitDecayFrame = currentFrame;
    state.opponentAttackObservations = Math.max(0, state.opponentAttackObservations - 1);
    state.opponentBlockObservations = Math.max(0, state.opponentBlockObservations - 1);
    state.opponentRetreatSamples = Math.max(0, state.opponentRetreatSamples - 2);
  }

  function getEffectiveOptimalRange(ai: Fighter): number {
    const metrics = getNormalMetrics(ai);
    const profile = getProfile(ai);
    const authoredBase = Math.max(config.optimalRange, metrics.maxRange * 0.92);
    return Math.round(authoredBase * profile.spacingScale);
  }

  // ---------------------------------------------------------------------------
  // Arena awareness
  // ---------------------------------------------------------------------------

  function retreatBlocked(ai: Fighter, player: Fighter): boolean {
    const minX = state.world?.arenaMinX ?? AI_DEFAULT_ARENA_MIN_X;
    const maxX = state.world?.arenaMaxX ?? AI_DEFAULT_ARENA_MAX_X;
    const awayIsRight = ai.x > player.x || (ai.x === player.x && ai.facing === 'left');
    return awayIsRight ? ai.x >= maxX - CORNER_MARGIN : ai.x <= minX + CORNER_MARGIN;
  }

  function moveAwaySafely(input: PlayerInput, ai: Fighter, player: Fighter): void {
    if (!retreatBlocked(ai, player)) moveAway(input, ai, player);
  }

  /** Retreat, or slip out along the lanes when the wall is behind the AI. */
  function chooseRetreat(ai: Fighter, player: Fighter, duration: number, frame: number): void {
    if (retreatBlocked(ai, player)) {
      state.tactics.cornerEscapes++;
      state.evadeLaneDirection = chooseEvadeLane(ai);
      setAction('circle', Math.max(8, duration + 3), frame);
      return;
    }
    setAction('retreat', duration, frame);
  }

  // ---------------------------------------------------------------------------
  // Threat assessment
  // ---------------------------------------------------------------------------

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

  function findProjectileThreat(ai: Fighter): ProjectileThreat | null {
    const projectiles = state.world?.projectiles;
    if (!projectiles || projectiles.length === 0) return null;
    let best: ProjectileThreat | null = null;
    for (const projectile of projectiles) {
      if (projectile.ownerId === ai.id) continue;
      const definition = projectile.definition;
      const laneDiff = Math.abs(projectile.lane - ai.lane);
      const laneLocked = definition.collision === 'ray' || definition.laneBehavior === 'same_lane';
      if (laneLocked && laneDiff !== 0) continue;
      if (definition.laneBehavior === 'adjacent_arc' && laneDiff > 1) continue;
      const direction = projectile.facing === 'right' ? 1 : -1;
      const ahead = (ai.x - projectile.x) * direction;
      if (ahead < -30) continue;
      const speed = Math.max(
        0.5,
        Math.abs(definition.speedX) + Math.abs(definition.accelerationX) * projectile.ageFrames
      );
      const frames = definition.collision === 'ray' ? 0 : Math.max(0, ahead - 25) / speed;
      if (frames > 40 || frames > definition.lifetimeFrames - projectile.ageFrames) continue;
      if (!best || frames < best.frames) {
        best = {
          key: `${projectile.id}@${projectile.ownerId}:${projectile.x - projectile.ageFrames}`,
          frames,
          laneEvadable: laneLocked,
        };
      }
    }
    return best;
  }

  function findHostileField(ai: Fighter): FieldState | null {
    const fields = state.world?.fields;
    if (!fields) return null;
    for (const field of fields) {
      if (field.ownerId === ai.id || field.lane !== ai.lane) continue;
      if (Math.abs(field.x - ai.x) <= field.definition.radius + 30) return field;
    }
    return null;
  }

  function canWhiffPunish(ai: Fighter, player: Fighter): boolean {
    if (ai.lane !== player.lane || !opponentAttackInRecovery(player)) return false;
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    return distance <= metrics.maxRange + 38;
  }

  // ---------------------------------------------------------------------------
  // Special selection
  // ---------------------------------------------------------------------------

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

  /**
   * Projectile/field entity ids are derived from definition + owner (+ move),
   * so re-casting while the previous instance is alive would collide in the
   * fight entity buffer (and stacking the same field is pointless anyway).
   */
  function spawnStillActive(ai: Fighter, special: SpecialMoveDefinition): boolean {
    const world = state.world;
    if (!world) return false;
    if (special.field) {
      const fieldId = `${special.field.id}_${ai.id}_${special.id}`;
      if (world.fields?.some((field) => field.id === fieldId)) return true;
    }
    if (special.projectile) {
      const projectileId = `${special.projectile.id}_${ai.id}`;
      if (world.projectiles?.some((projectile) => projectile.id === projectileId)) return true;
    }
    return false;
  }

  function selectAuthoredSpecial(
    ai: Fighter,
    player: Fighter,
    context: SpecialTacticalContext,
    filter?: (special: SpecialMoveDefinition) => boolean
  ): SpecialMoveDefinition | null {
    if (!canIssueSpecial(ai)) return null;
    const candidates = getSpecialsForCharacter(ai.character.id).filter(
      (special) =>
        isSpecialReady(ai, special) &&
        !spawnStillActive(ai, special) &&
        (!filter || filter(special))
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
    context: SpecialTacticalContext,
    filter?: (special: SpecialMoveDefinition) => boolean,
    label: 'command_special' | 'anti_air' = 'command_special'
  ): boolean {
    const special = selectAuthoredSpecial(ai, player, context, filter);
    if (!special) return false;
    state.activeCommandSlot = special.commandSlot;
    state.activeSpecialId = special.id;
    state.lastSpecialId = special.id;
    state.lastCommandSpecialFrame = currentFrame;
    // Keep the tactical label visible long enough for spectators and 10 Hz
    // diagnostics while the actual command input fires only at action ages 0/1.
    setAction(label, 10, currentFrame);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Advanced techniques
  // ---------------------------------------------------------------------------

  /** Block+Special super when the meter allows it and the target is in range. */
  function trySuper(ai: Fighter, player: Fighter, currentFrame: number, chance: number): boolean {
    if (!canIssueChord(ai) || ai.lane !== player.lane) return false;
    const superMove = getReadySuper(ai);
    if (!superMove || spawnStillActive(ai, superMove)) return false;
    const reach = estimateSpecialRange(superMove, getNormalMetrics(ai).maxRange) + 24;
    if (Math.abs(ai.x - player.x) > reach) return false;
    if (nextRandom() >= chance) return false;
    state.activeSpecialId = superMove.id;
    state.lastSpecialId = superMove.id;
    state.lastCommandSpecialFrame = currentFrame;
    state.tactics.supers++;
    setAction('super', 10, currentFrame);
    return true;
  }

  /** Walk into grab range and issue the neutral Block+Attack throw chord. */
  function tryThrow(ai: Fighter, player: Fighter, currentFrame: number, duration = 18): boolean {
    const reach = getGrabReach(ai);
    if (reach === null || ai.lane !== player.lane || !player.isGrounded || !ai.isGrounded) {
      return false;
    }
    if (Math.abs(ai.x - player.x) > reach + 24) return false;
    state.tactics.throws++;
    setAction('throw', duration, currentFrame);
    return true;
  }

  function reactToProjectile(
    ai: Fighter,
    player: Fighter,
    threat: ProjectileThreat,
    currentFrame: number
  ): boolean {
    if (!ai.isGrounded || ai.hitstunFrames > 0 || ai.rollFrames > 0) return false;
    const profile = getProfile(ai);
    state.tactics.projectileReactions++;

    if (
      nextRandom() < 0.25 + profile.defense * 0.45 &&
      chooseCommandSpecial(
        ai,
        player,
        currentFrame,
        'defense',
        (special) => special.tags.includes('reflect') && special.startupFrames <= threat.frames
      )
    ) {
      return true;
    }

    if (
      (profile.archetype === 'aggressive' || profile.archetype === 'chaotic') &&
      ai.isRunning &&
      ai.rollCooldownFrames === 0 &&
      threat.frames >= FRAME_DATA.ROLL_INVULN_START - 2 &&
      threat.frames <= FRAME_DATA.ROLL_INVULN_END - 4 &&
      nextRandom() < tuning.rollUsage
    ) {
      state.tactics.rolls++;
      setAction('roll', FRAME_DATA.ROLL_DURATION + 2, currentFrame);
      return true;
    }

    if (threat.laneEvadable && threat.frames >= FRAME_DATA.LANE_CHANGE_DURATION - 1) {
      state.evadeLaneDirection = chooseEvadeLane(ai);
      setAction('evade_lane', FRAME_DATA.LANE_CHANGE_DURATION + 2, currentFrame);
      return true;
    }

    if (ai.currentAttack !== null || ai.blockstunFrames > 0) return false;
    setAction('block', Math.max(8, Math.round(threat.frames) + 8), currentFrame);
    return true;
  }

  function reactToAirborne(ai: Fighter, player: Fighter, currentFrame: number): boolean {
    state.antiAirEvaluated = true;
    if (nextRandom() >= tuning.antiAirUsage) return false;
    state.tactics.antiAir++;
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    if (
      chooseCommandSpecial(
        ai,
        player,
        currentFrame,
        'whiff_punish',
        (special) => special.tags.includes('anti_air'),
        'anti_air'
      )
    ) {
      return true;
    }
    if (distance <= metrics.maxRange + 40 || retreatBlocked(ai, player)) {
      setAction('block', 16, currentFrame);
    } else {
      setAction('retreat', 10, currentFrame);
    }
    return true;
  }

  function startPunish(ai: Fighter, player: Fighter, currentFrame: number): void {
    state.tactics.punishes++;
    if (trySuper(ai, player, currentFrame, superChance() * 0.6)) return;
    const reach = getGrabReach(ai);
    if (
      reach !== null &&
      Math.abs(ai.x - player.x) <= reach &&
      nextRandom() < 0.5 &&
      tryThrow(ai, player, currentFrame, 12)
    ) {
      return;
    }
    const metrics = getNormalMetrics(ai);
    setAction('punish', Math.max(24, Math.round(metrics.averageStartup * 4)), currentFrame);
  }

  function isCommitted(ai: Fighter): boolean {
    if (MULTI_FRAME_COMMAND_ACTIONS.has(state.currentAction) && state.actionAge < 2) return true;
    if (state.currentAction === 'roll' && (state.actionAge < 2 || ai.rollFrames > 0)) return true;
    if (state.currentAction === 'throw' && state.actionCommitted && ai.currentAttack) return true;
    return false;
  }

  /**
   * Opportunistic overrides layered above the base decision loop. Each
   * opportunity is rolled once (deterministically) so difficulty scales how
   * often it is taken, never how often it is re-rolled.
   */
  function tryAdvancedTactics(ai: Fighter, player: Fighter, currentFrame: number): boolean {
    const profile = getProfile(ai);
    const metrics = getNormalMetrics(ai);
    const distance = Math.abs(ai.x - player.x);
    const laneAligned = ai.lane === player.lane;

    // 5. Riposte: a perfect block opened a faster-startup window.
    if (ai.riposteFrames > 0 && !state.riposteEvaluated) {
      state.riposteEvaluated = true;
      if (laneAligned && distance <= metrics.maxRange + 30 && nextRandom() < tuning.riposteUsage) {
        state.tactics.ripostes++;
        setAction('riposte', Math.max(20, ai.riposteFrames), currentFrame);
        return true;
      }
    }

    // 7. Punish a recovering opponent right after blocking their attack.
    const attack = player.currentAttack;
    if (
      attack &&
      state.currentAction !== 'punish' &&
      ai.blockstunFrames === 0 &&
      ai.hitstunFrames === 0 &&
      currentFrame - state.lastBlockstunFrame <= 14 &&
      opponentAttackInRecovery(player) &&
      player.attackFrame - (attack.startup + attack.active) >= Math.floor(config.reactionTime / 2)
    ) {
      const attackKey = `${attack.id}:${currentFrame - player.attackFrame}`;
      if (attackKey !== state.punishEvaluatedFor) {
        state.punishEvaluatedFor = attackKey;
        if (
          laneAligned &&
          distance <= metrics.maxRange + 30 &&
          nextRandom() < tuning.punishUsage * (0.6 + profile.whiffPunish * 0.45)
        ) {
          startPunish(ai, player, currentFrame);
          return true;
        }
      }
    }

    // 3. Super as a punish on an opponent left in hitstun.
    if (
      player.hitstunFrames > 6 &&
      currentFrame - state.superEvaluatedFrame > 30 &&
      canIssueChord(ai) &&
      getReadySuper(ai) !== null
    ) {
      state.superEvaluatedFrame = currentFrame;
      if (trySuper(ai, player, currentFrame, superChance())) return true;
    }

    // 10. Hit-confirm: first hit of the string was blocked -> stop mashing.
    if (
      state.currentAction === 'combo' &&
      !state.comboConfirmChecked &&
      state.actionAge >= 2 &&
      player.blockstunFrames > 0
    ) {
      state.comboConfirmChecked = true;
      if (nextRandom() < tuning.hitConfirm) {
        state.tactics.hitConfirmBreaks++;
        if (tryThrow(ai, player, currentFrame, 34)) return true;
        chooseRetreat(ai, player, 8, currentFrame);
        return true;
      }
    }

    // 1. Projectiles and hostile fields.
    const projectileThreat = findProjectileThreat(ai);
    if (projectileThreat && projectileThreat.key !== state.projectileEvaluatedId) {
      state.projectileObservedFrame ??= currentFrame;
      const ready =
        currentFrame - state.projectileObservedFrame >= config.reactionTime ||
        projectileThreat.frames <= 2;
      if (ready) {
        state.projectileEvaluatedId = projectileThreat.key;
        state.projectileObservedFrame = null;
        const awareness = Math.min(1, tuning.projectileAwareness * (0.75 + profile.defense * 0.3));
        if (
          nextRandom() < awareness &&
          reactToProjectile(ai, player, projectileThreat, currentFrame)
        ) {
          return true;
        }
      }
    } else if (!projectileThreat) {
      state.projectileObservedFrame = null;
    }

    const field = findHostileField(ai);
    if (field) {
      const fieldKey = `${field.id}:${currentFrame - field.ageFrames}`;
      if (fieldKey !== state.fieldEvaluatedId && ai.laneChangeTimer === 0) {
        state.fieldEvaluatedId = fieldKey;
        if (nextRandom() < tuning.projectileAwareness) {
          state.tactics.fieldEscapes++;
          state.evadeLaneDirection = chooseEvadeLane(ai);
          setAction('evade_lane', FRAME_DATA.LANE_CHANGE_DURATION + 2, currentFrame);
          return true;
        }
      }
    }

    // 6. Anti-air against an airborne, closing opponent.
    if (!player.isGrounded && !state.antiAirEvaluated && ai.isGrounded && laneAligned) {
      const closing =
        player.velocityX === 0 ? false : Math.sign(player.velocityX) === Math.sign(ai.x - player.x);
      if (closing && distance <= metrics.maxRange + 110) {
        state.airborneObservedFrame ??= currentFrame;
        if (currentFrame - state.airborneObservedFrame >= config.reactionTime) {
          state.airborneObservedFrame = null;
          if (reactToAirborne(ai, player, currentFrame)) return true;
        }
      }
    }

    return false;
  }

  function reactToThreat(ai: Fighter, player: Fighter, currentFrame: number): void {
    const profile = getProfile(ai);
    const defenseChance = Math.min(1, config.defenseChance * (0.72 + profile.defense * 0.42));
    if (nextRandom() >= defenseChance) {
      setAction('idle', Math.max(3, Math.floor(config.reactionTime / 3)), currentFrame);
      return;
    }

    // 4. Running rushdown characters roll through a committed attack, timed so
    // the attack's active frames land inside the roll's invulnerability.
    const incoming = player.currentAttack;
    const untilActive = framesUntilActive(player);
    const rollBeatsTiming =
      incoming !== null &&
      untilActive >= FRAME_DATA.ROLL_INVULN_START &&
      untilActive + incoming.active <= FRAME_DATA.ROLL_INVULN_END;
    if (
      (profile.archetype === 'aggressive' || profile.archetype === 'chaotic') &&
      rollBeatsTiming &&
      ai.isRunning &&
      ai.isGrounded &&
      ai.rollCooldownFrames === 0 &&
      ai.rollFrames === 0 &&
      ai.currentAttack === null &&
      nextRandom() < tuning.rollUsage * (0.5 + profile.riskTaking * 0.5)
    ) {
      state.tactics.rolls++;
      setAction('roll', FRAME_DATA.ROLL_DURATION + 2, currentFrame);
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
    const evadeTooSlow =
      ai.laneChangeTimer === 0 &&
      framesUntilActive(player) < FRAME_DATA.LANE_CHANGE_DURATION - 3 &&
      ai.currentAttack === null;
    const forceBlock = evadeTooSlow && config.blockChance > 0 && nextRandom() < tuning.defenseIQ;
    if (forceBlock || nextRandom() < blockChance) {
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

    // 3. Super as a finisher.
    if (healthRatio(player) <= 0.22 && trySuper(ai, player, currentFrame, superChance())) {
      return;
    }

    if (canWhiffPunish(ai, player) && nextRandom() < profile.whiffPunish) {
      if (trySuper(ai, player, currentFrame, superChance() * 0.5)) return;
      if (
        nextRandom() < config.specialUsage * profile.whiffPunish &&
        chooseCommandSpecial(ai, player, currentFrame, 'whiff_punish')
      ) {
        return;
      }
      setAction('whiff_punish', Math.max(24, Math.round(metrics.averageStartup * 4)), currentFrame);
      return;
    }

    // 2. Throw a close opponent who is blocking (or who has been blocking a lot).
    const grabReach = getGrabReach(ai);
    if (grabReach !== null && distance <= grabReach + 16 && player.isGrounded) {
      const blockingNow = player.isBlocking || player.blockstunFrames > 0;
      const blockSignal = Math.min(1, state.opponentBlockObservations / 3);
      const throwChance = tuning.throwUsage * (blockingNow ? 1 : blockSignal * 0.6);
      if (throwChance > 0 && nextRandom() < throwChance && tryThrow(ai, player, currentFrame)) {
        return;
      }
    }

    const tooClose = distance < optimalRange * 0.62;
    if (tooClose && profile.defense > profile.pressure && nextRandom() < profile.defense * 0.72) {
      if (profile.archetype === 'defensive' || nextRandom() < 0.6) {
        chooseRetreat(ai, player, 5 + Math.round(nextRandom() * 5), currentFrame);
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
      chooseRetreat(ai, player, 5 + Math.round(nextRandom() * 4), currentFrame);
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
      chooseRetreat(ai, player, 5 + Math.round(nextRandom() * 4), currentFrame);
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
        if (retreatBlocked(ai, player)) {
          moveInLaneDirection(input, ai, state.evadeLaneDirection);
        } else {
          moveAway(input, ai, player);
          if (state.actionAge < 3) moveInLaneDirection(input, ai, state.evadeLaneDirection);
        }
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

      case 'combo':
      case 'punish':
      case 'riposte': {
        if (distance > metrics.maxRange - 2) moveToward(input, ai, player);
        alignLane(input, ai, player);
        input.attack = true;
        const cadence = DIFFICULTY_COMBO_BUFFER_CADENCE[config.difficulty];
        input.attackPressed = ai.currentAttack === null || state.actionAge % cadence === 0;
        break;
      }

      case 'block':
        input.block = true;
        input.blockPressed = !ai.isBlocking && !ai.isRunning;
        if (state.actionAge >= 2) moveAwaySafely(input, ai, player);
        break;

      case 'evade_lane':
        moveInLaneDirection(input, ai, state.evadeLaneDirection);
        moveAwaySafely(input, ai, player);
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
      case 'anti_air':
        if (state.actionAge === 0) {
          executeCommandInput(input, ai, state.activeCommandSlot);
        } else if (state.actionAge === 1) {
          input.special = true;
          input.specialPressed = true;
        }
        break;

      case 'super':
        // Block+Special chord; no Block *press* so a running AI does not roll.
        if (state.actionAge <= 1 && ai.currentAttack === null) {
          input.block = true;
          input.special = true;
          input.specialPressed = true;
        }
        break;

      case 'throw': {
        if (state.actionCommitted) break;
        const reach = getGrabReach(ai) ?? metrics.maxRange;
        if (distance > reach - 6) {
          moveToward(input, ai, player);
          alignLane(input, ai, player);
        } else if (canIssueChord(ai)) {
          // Neutral Block+Attack (no direction held) is the throw chord.
          input.block = true;
          input.attack = true;
          input.attackPressed = true;
          state.actionCommitted = true;
        }
        break;
      }

      case 'roll':
        if (state.actionAge === 0) {
          input.block = true;
          input.blockPressed = true;
          moveToward(input, ai, player);
        }
        break;

      case 'circle':
        moveInLaneDirection(input, ai, state.evadeLaneDirection);
        if (distance > optimalRange) moveToward(input, ai, player);
        break;

      case 'idle':
        break;
    }
  }

  function update(
    aiFighter: Fighter,
    playerFighter: Fighter,
    currentFrame: number,
    world?: AIWorldSnapshot
  ): PlayerInput {
    initialize(aiFighter, playerFighter, currentFrame);
    state.world = world ?? null;
    observeOpponent(aiFighter, playerFighter);
    decayHabits(currentFrame);
    if (aiFighter.blockstunFrames > 0) state.lastBlockstunFrame = currentFrame;
    if (playerFighter.isGrounded) {
      state.antiAirEvaluated = false;
      state.airborneObservedFrame = null;
    }
    if (aiFighter.riposteFrames === 0) state.riposteEvaluated = false;

    const input = createEmptyInput();
    const handled =
      !isCommitted(aiFighter) && tryAdvancedTactics(aiFighter, playerFighter, currentFrame);

    if (!handled) {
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
        if (reactionReady && canInterrupt && !isCommitted(aiFighter)) {
          reactToThreat(aiFighter, playerFighter, currentFrame);
          state.threatObservedFrame = currentFrame;
        }
      } else {
        state.threatObservedFrame = null;
        if (state.actionTimer <= 0) {
          makeDecision(aiFighter, playerFighter, currentFrame);
        }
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
    getTuning: () => tuning,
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
      tactics: { ...state.tactics },
    }),
  };
}
