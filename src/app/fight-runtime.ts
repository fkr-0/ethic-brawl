import { ROUNDS_TO_WIN } from '@/app/config';
import { type CharacterId, getCharacter } from '@/content/characters/character-data';
import type { PlayerInput as CorePlayerInput } from '@/core/input/input-binding';
import { TRAINING_STAGE } from '@/game/stages/stage-system';
import {
  type FightRuleSet,
  type FightState,
  Fighter,
  type FighterStats,
  type PlayerInput,
  createFightController,
} from '@/game';
import {
  type AIDifficulty,
  AI_DIFFICULTY_CONFIG,
  createAIController,
} from '@/game/ai/ai-controller';
import type { FightPresentationOptions } from '@/render/fight-presentation';
import { clearFighterAnimationCache, renderFightScene } from '@/render/renderer';
import {
  applyFightCameraEffects,
  cameraFollowTargets,
  createCamera,
  updateCamera,
} from '@/render/camera';
import {
  DEFAULT_FIGHT_PRESENTATION_POLICY,
  presentationPolicyToRenderOptions,
  type FightPresentationPolicy,
} from './presentation-policy';

function toFightInput(input: CorePlayerInput): PlayerInput {
  return {
    moveLeft: input.moveLeft,
    moveRight: input.moveRight,
    moveUp: input.moveUp,
    moveDown: input.moveDown,
    jump: input.jump,
    jumpPressed: input.jumpPressed,
    attack: input.attack,
    attackPressed: input.attackPressed,
    block: input.block,
    blockPressed: input.blockPressed,
    special: input.special,
    specialPressed: input.specialPressed,
  };
}

export interface FightRuntimeOptions {
  player1AIDifficulty?: AIDifficulty;
  player2AIDifficulty?: AIDifficulty;
  fightRules?: FightRuleSet;
  /** Authoritative progression-adjusted stats for the next initialized fighter. */
  player1Stats?: FighterStats;
  player2Stats?: FighterStats;
}

export interface FightCharacterSelection {
  player1: CharacterId;
  player2: CharacterId;
}

export interface FightRuntimeStatus {
  hasRoundWinner: boolean;
  hasFightResult: boolean;
}

export interface FightDeterministicTraceSample {
  frame: number;
  player1Action: string;
  player2Action: string;
  player1State: string;
  player2State: string;
  player1Health: number;
  player2Health: number;
  player1X: number;
  player2X: number;
  player1Lane: number;
  player2Lane: number;
  player1Energy: number;
  player2Energy: number;
  player1AttackId: string | null;
  player2AttackId: string | null;
}

/**
 * AI showcase rounds are intentionally compact: enough health for authored
 * chains, defense, and specials to appear, but short enough for rapid roster
 * review and deterministic browser certification.
 */
export const AI_SHOWCASE_FIGHT_RULES: FightRuleSet = {
  id: 'ai_showcase_sprint',
  label: 'AI Showcase Sprint',
  roundTimeSeconds: 15,
  player1StartEnergyRatio: 1,
  player2StartEnergyRatio: 1,
  player1StartSpecialCooldownRatio: 0,
  player2StartSpecialCooldownRatio: 0,
  player1HealthMultiplier: 3,
  player2HealthMultiplier: 3,
};

/**
 * Practice stays on the authoritative fight controller while using the
 * already-authored Training Box identity. The app shell recycles the same
 * FightRuntime after a KO, so there is no second combat simulation.
 */
export const TRAINING_FIGHT_RULES: FightRuleSet = {
  id: TRAINING_STAGE.id,
  label: `${TRAINING_STAGE.name} Practice`,
  roundTimeSeconds: 99,
  clockRuns: false,
  player1StartEnergyRatio: 1,
  player2StartEnergyRatio: 1,
  player1StartSpecialCooldownRatio: 0,
  player2StartSpecialCooldownRatio: 0,
  player1HealthMultiplier: 1,
  player2HealthMultiplier: 1,
};

const DEFAULT_SELECTION: FightCharacterSelection = {
  player1: 'camus',
  player2: 'machiavelli',
};

const DETERMINISTIC_TRACE_ENABLED = import.meta.env.VITE_E2E === 'true';
const DETERMINISTIC_TRACE_CAPACITY = 512;

const EMPTY_FIGHT_INPUT: PlayerInput = {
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

function createInitialFighters(
  selection: FightCharacterSelection,
  options: Pick<FightRuntimeOptions, 'player1Stats' | 'player2Stats'> = {}
) {
  const player1Character = getCharacter(selection.player1);
  const player2Character = getCharacter(selection.player2);
  const player1 = new Fighter(
    'p1',
    selection.player1,
    1,
    options.player1Stats
      ? { ...player1Character, baseStats: { ...options.player1Stats } }
      : player1Character,
    240,
    1
  );
  const player2 = new Fighter(
    'p2',
    selection.player2,
    2,
    options.player2Stats
      ? { ...player2Character, baseStats: { ...options.player2Stats } }
      : player2Character,
    720,
    1
  );
  return { player1, player2 };
}

export function createFightRuntime() {
  const controller = createFightController();
  const camera = createCamera();
  let player1AIDifficulty: AIDifficulty = 'medium';
  let player2AIDifficulty: AIDifficulty = 'medium';
  let player1AI = createAIController(AI_DIFFICULTY_CONFIG[player1AIDifficulty]);
  let player2AI = createAIController(AI_DIFFICULTY_CONFIG[player2AIDifficulty]);
  let presentationPolicy = DEFAULT_FIGHT_PRESENTATION_POLICY;
  let deterministicTrace: FightDeterministicTraceSample[] = [];

  const initialize = (
    selection: FightCharacterSelection = DEFAULT_SELECTION,
    options: FightRuntimeOptions = {}
  ): FightState => {
    const requestedPlayer1Difficulty = options.player1AIDifficulty ?? player1AIDifficulty;
    if (requestedPlayer1Difficulty !== player1AIDifficulty) {
      player1AIDifficulty = requestedPlayer1Difficulty;
      player1AI = createAIController(AI_DIFFICULTY_CONFIG[player1AIDifficulty]);
    }
    const requestedDifficulty = options.player2AIDifficulty ?? player2AIDifficulty;
    if (requestedDifficulty !== player2AIDifficulty) {
      player2AIDifficulty = requestedDifficulty;
      player2AI = createAIController(AI_DIFFICULTY_CONFIG[player2AIDifficulty]);
    }
    const { player1, player2 } = createInitialFighters(selection, options);
    clearFighterAnimationCache();
    player1AI.reset();
    player2AI.reset();
    deterministicTrace = [];
    controller.init(player1, player2, options.fightRules);
    const state = controller.getState();
    if (!state) {
      throw new Error('fight controller failed to initialize');
    }
    return state;
  };

  initialize(DEFAULT_SELECTION);

  function update(
    deltaTime: number,
    input1: CorePlayerInput,
    input2: CorePlayerInput,
    computerControlledPlayer2 = false,
    computerControlledPlayer1 = false
  ): void {
    const beforeUpdate = controller.getState();
    // Read-only world view so the AI can see projectiles/fields (optional arg).
    const aiWorld = beforeUpdate
      ? { projectiles: beforeUpdate.projectiles, fields: beforeUpdate.fields }
      : undefined;
    const player1Input =
      computerControlledPlayer1 && beforeUpdate
        ? player1AI.update(
            beforeUpdate.player1,
            beforeUpdate.player2,
            beforeUpdate.frameCount + 1,
            aiWorld
          )
        : toFightInput(input1);
    const player2Input =
      computerControlledPlayer2 && beforeUpdate
        ? player2AI.update(
            beforeUpdate.player2,
            beforeUpdate.player1,
            beforeUpdate.frameCount + 1,
            aiWorld
          )
        : toFightInput(input2);
    controller.update(deltaTime, player1Input, player2Input);
    const state = controller.getState();
    if (!state) {
      return;
    }

    if (DETERMINISTIC_TRACE_ENABLED && computerControlledPlayer1 && computerControlledPlayer2) {
      deterministicTrace.push({
        frame: state.frameCount,
        player1Action: player1AI.getCurrentAction(),
        player2Action: player2AI.getCurrentAction(),
        player1State: state.player1.state,
        player2State: state.player2.state,
        player1Health: state.player1.health,
        player2Health: state.player2.health,
        player1X: state.player1.x,
        player2X: state.player2.x,
        player1Lane: state.player1.lane,
        player2Lane: state.player2.lane,
        player1Energy: state.player1.specialState.currentEnergy,
        player2Energy: state.player2.specialState.currentEnergy,
        player1AttackId: state.player1.currentAttack?.id ?? null,
        player2AttackId: state.player2.currentAttack?.id ?? null,
      });
      if (deterministicTrace.length > DETERMINISTIC_TRACE_CAPACITY) deterministicTrace.shift();
    }

    cameraFollowTargets(camera, [
      { x: state.player1.x, y: state.player1.getWorldY() - 80 },
      { x: state.player2.x, y: state.player2.getWorldY() - 80 },
    ]);
    updateCamera(camera, {
      minX: 320,
      maxX: 640,
      followSpeed: 0.08,
    });
    applyFightCameraEffects(camera, state.cameraEffects, presentationPolicy.cameraEffectScale);
  }

  function getPlayer1AIDifficulty(): AIDifficulty {
    return player1AIDifficulty;
  }

  function getPlayer2AIDifficulty(): AIDifficulty {
    return player2AIDifficulty;
  }

  function getPlayer1AIAction(): string {
    return player1AI.getCurrentAction();
  }

  function getPlayer2AIAction(): string {
    return player2AI.getCurrentAction();
  }

  function setPresentationPolicy(policy: FightPresentationPolicy): void {
    presentationPolicy = { ...policy };
  }

  function getPresentationOptions() {
    return presentationPolicyToRenderOptions(presentationPolicy);
  }

  function getDeterministicTrace(): FightDeterministicTraceSample[] {
    return DETERMINISTIC_TRACE_ENABLED ? deterministicTrace.map((sample) => ({ ...sample })) : [];
  }

  function render(
    ctx: CanvasRenderingContext2D,
    presentation: FightPresentationOptions = {}
  ): void {
    const state = controller.getState();
    if (!state) {
      return;
    }

    renderFightScene(ctx, state, camera, {
      ...getPresentationOptions(),
      ...presentation,
    });
  }

  function reset(selection?: FightCharacterSelection, options: FightRuntimeOptions = {}): void {
    initialize(selection ?? DEFAULT_SELECTION, options);
  }

  function getResult() {
    return controller.getState()?.result ?? null;
  }

  function hasRoundWinner(): boolean {
    return Boolean(controller.getState()?.round.winner);
  }

  function startNextRound(): void {
    controller.startNextRound();
  }

  function getState(): FightState | null {
    return controller.getState();
  }

  function getCamera() {
    return camera;
  }

  /** Deterministic browser-test seam; normal gameplay never calls this. */
  function resolveMatchForTesting(winner: 1 | 2): void {
    const state = controller.getState();
    if (!state || state.result) return;
    state.scores[winner - 1] = ROUNDS_TO_WIN - 1;
    const winningFighter = winner === 1 ? state.player1 : state.player2;
    const losingFighter = winner === 1 ? state.player2 : state.player1;
    winningFighter.health = Math.max(1, winningFighter.health);
    losingFighter.health = 0;
    controller.update(0, EMPTY_FIGHT_INPUT, EMPTY_FIGHT_INPUT);
  }

  return {
    update,
    render,
    reset,
    pause: controller.pause,
    resume: controller.resume,
    startNextRound,
    hasRoundWinner,
    getResult,
    getState,
    getCamera,
    getPlayer1AIDifficulty,
    getPlayer2AIDifficulty,
    getPlayer1AIAction,
    getPlayer2AIAction,
    setPresentationPolicy,
    getPresentationOptions,
    ...(DETERMINISTIC_TRACE_ENABLED ? { getDeterministicTrace } : {}),
    resolveMatchForTesting,
  };
}

export type FightRuntime = ReturnType<typeof createFightRuntime>;
