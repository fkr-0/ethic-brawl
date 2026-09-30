import type { FightState } from '@/game/fight/fight-controller';
import { commandSlotToLabel } from '@/game/fight/command-input';
import { FRAME_DATA } from '@/game/fight/fighter-state';
import { getCharacterMoveKit } from '@/game/specials/roster-moves';
import { TRAINING_STAGE } from '@/game/stages/stage-system';
import { getSpecialsForCharacter } from '@/content/specials/special-data';

export type TrainingDrillId =
  | 'movement'
  | 'lane-jump'
  | 'run'
  | 'roll'
  | 'perfect-block'
  | 'chain-cancel'
  | 'command-move'
  | 'signature-special';

export type TrainingProgress = Record<TrainingDrillId, boolean>;

export interface TrainingDrillView {
  id: TrainingDrillId;
  label: string;
  detail: string;
  complete: boolean;
}

export interface TrainingCommandView {
  id: string;
  input: string;
  name: string;
  energyCost: number;
}

export interface TrainingCoreMoveView {
  role: 'LIGHT' | 'HEAVY' | 'GRAB' | 'SPECIAL' | 'SUPER';
  input: string;
  name: string;
  detail: string;
}

export interface TrainingViewModel {
  stageName: string;
  fighterLabel: string;
  partnerLabel: string;
  completedCount: number;
  totalCount: number;
  nextDrill: TrainingDrillView | null;
  drills: TrainingDrillView[];
  telemetry: string[];
  coreMoves: TrainingCoreMoveView[];
  commandMoves: TrainingCommandView[];
  signatureSpecial: { name: string; description: string };
  gimmick: { name: string; description: string };
}

export const TRAINING_DRILL_IDS: readonly TrainingDrillId[] = [
  'movement',
  'lane-jump',
  'run',
  'roll',
  'perfect-block',
  'chain-cancel',
  'command-move',
  'signature-special',
];

export function createTrainingProgress(): TrainingProgress {
  return {
    movement: false,
    'lane-jump': false,
    run: false,
    roll: false,
    'perfect-block': false,
    'chain-cancel': false,
    'command-move': false,
    'signature-special': false,
  };
}

export function countCompletedTrainingDrills(progress: TrainingProgress): number {
  return TRAINING_DRILL_IDS.filter((id) => progress[id]).length;
}

export function observeTrainingProgress(
  progress: TrainingProgress,
  state: FightState
): TrainingProgress {
  const fighter = state.player1;
  const commandMoveIds = new Set(
    getSpecialsForCharacter(fighter.character.id).map((move) => move.id)
  );
  const attackId = fighter.currentAttack?.id ?? null;
  const horizontalSpeed = Math.abs(fighter.moveVelocityX + fighter.velocityX);

  return {
    movement: progress.movement || horizontalSpeed > 0.25,
    'lane-jump':
      progress['lane-jump'] ||
      fighter.lane !== 1 ||
      fighter.laneChangeTimer > 0 ||
      !fighter.isGrounded,
    run: progress.run || fighter.isRunning,
    roll: progress.roll || fighter.rollFrames > 0,
    'perfect-block':
      progress['perfect-block'] || fighter.riposteFrames > 0 || fighter.riposteAttackActive,
    'chain-cancel': progress['chain-cancel'] || fighter.confirmedRecoveryCancels > 0,
    'command-move': progress['command-move'] || (attackId !== null && commandMoveIds.has(attackId)),
    'signature-special':
      progress['signature-special'] || attackId === `special_${fighter.character.id}`,
  };
}

function buildDrills(progress: TrainingProgress): TrainingDrillView[] {
  return [
    {
      id: 'movement',
      label: 'Move with intent',
      detail: 'Walk left/right and watch spacing change in real combat state.',
      complete: progress.movement,
    },
    {
      id: 'lane-jump',
      label: 'Use depth + air',
      detail: 'Change among 3 lanes, then jump; air control stays live.',
      complete: progress['lane-jump'],
    },
    {
      id: 'run',
      label: 'Double-tap to run',
      detail: `Repeat a direction within ${FRAME_DATA.RUN_DOUBLE_TAP_WINDOW} frames.`,
      complete: progress.run,
    },
    {
      id: 'roll',
      label: 'Commit to an evasive roll',
      detail: `While running, tap Block. Frames 0–${FRAME_DATA.ROLL_INVULN_START - 1} and ${FRAME_DATA.ROLL_INVULN_END}–${FRAME_DATA.ROLL_DURATION - 1} stay vulnerable.`,
      complete: progress.roll,
    },
    {
      id: 'perfect-block',
      label: 'Perfect block → riposte',
      detail: `Start Block within ${FRAME_DATA.PERFECT_BLOCK_WINDOW} frames of impact: ${FRAME_DATA.RIPOSTE_ADVANTAGE}f riposte, next startup −${FRAME_DATA.RIPOSTE_STARTUP_REDUCTION}f (minimum 1).`,
      complete: progress['perfect-block'],
    },
    {
      id: 'chain-cancel',
      label: 'Confirm, buffer, cancel',
      detail: `Attack presses buffer for ${FRAME_DATA.ATTACK_BUFFER_WINDOW}f; a confirmed recovery can cancel into the next normal.`,
      complete: progress['chain-cancel'],
    },
    {
      id: 'command-move',
      label: 'Land a command move',
      detail: 'Hold Block + a relative direction + Attack/Jump; the live kit is listed at right.',
      complete: progress['command-move'],
    },
    {
      id: 'signature-special',
      label: 'Special + super control',
      detail:
        'Tap Special for the signature move; hold Block + Special to spend conviction on the meter super.',
      complete: progress['signature-special'],
    },
  ];
}

export function buildTrainingViewModel(
  state: FightState,
  progress: TrainingProgress
): TrainingViewModel {
  const fighter = state.player1;
  const partner = state.player2;
  const drills = buildDrills(progress);
  const completedCount = countCompletedTrainingDrills(progress);
  const rollElapsed = fighter.rollFrames > 0 ? FRAME_DATA.ROLL_DURATION - fighter.rollFrames : null;
  const rollPhase =
    rollElapsed === null
      ? 'roll ready'
      : rollElapsed >= FRAME_DATA.ROLL_INVULN_START && rollElapsed < FRAME_DATA.ROLL_INVULN_END
        ? `roll ${rollElapsed}f · INVULNERABLE`
        : `roll ${rollElapsed}f · vulnerable commitment`;
  const attackPhase = fighter.attackPhaseState?.phase ?? 'neutral';
  const hitConfirm = fighter.attackPhaseState?.hitConfirmed ? 'confirmed' : 'unconfirmed';
  const moveKit = getCharacterMoveKit(fighter.character);
  const frameDetail = (move: {
    startup: number;
    active: number;
    recovery: number;
    damage: number;
  }) => `${move.damage} dmg · ${move.startup}/${move.active}/${move.recovery}f`;
  const coreMoves: TrainingCoreMoveView[] = [
    {
      role: 'LIGHT',
      input: 'A',
      name: moveKit.light.name,
      detail: frameDetail(moveKit.light),
    },
    {
      role: 'HEAVY',
      input: 'A CHAIN',
      name: moveKit.heavy.name,
      detail: frameDetail(moveKit.heavy),
    },
    ...(moveKit.grab
      ? [
          {
            role: 'GRAB' as const,
            input: 'B + A',
            name: moveKit.grab.name,
            detail: frameDetail(moveKit.grab),
          },
        ]
      : []),
    {
      role: 'SPECIAL',
      input: 'S',
      name: fighter.character.special.name,
      detail: `${fighter.character.special.damage} dmg · ${fighter.character.special.cooldown}f cd`,
    },
    ...(moveKit.superMove
      ? [
          {
            role: 'SUPER' as const,
            input: 'B + S',
            name: moveKit.superMove.displayName,
            detail: `${moveKit.superMove.energyCost} conviction · ${moveKit.superMove.cooldownFrames}f cd`,
          },
        ]
      : []),
  ];

  return {
    stageName: TRAINING_STAGE.name,
    fighterLabel: `${fighter.character.name} · ${fighter.character.subtitle}`,
    partnerLabel: `${partner.character.name} · ${partner.character.subtitle}`,
    completedCount,
    totalCount: drills.length,
    nextDrill: drills.find((drill) => !drill.complete) ?? null,
    drills,
    telemetry: [
      `lane ${fighter.lane + 1}/3 · ${fighter.isGrounded ? 'grounded' : 'airborne'} · ${fighter.isRunning ? 'RUN' : fighter.state}`,
      rollPhase,
      fighter.riposteAttackActive
        ? `RIPOSTE ACTIVE · startup reward −${FRAME_DATA.RIPOSTE_STARTUP_REDUCTION}f`
        : fighter.riposteFrames > 0
          ? `riposte window ${fighter.riposteFrames}f`
          : `guard timing ${FRAME_DATA.PERFECT_BLOCK_WINDOW}f perfect window`,
      `${fighter.currentAttack?.name ?? 'no attack'} · ${attackPhase} · ${hitConfirm} · buffer ${fighter.bufferedAttackFrames}f`,
      `conviction ${fighter.specialState.currentEnergy}/${fighter.specialState.maxEnergy} · cooldown ${fighter.specialCooldown}f`,
    ],
    coreMoves,
    commandMoves: getSpecialsForCharacter(fighter.character.id)
      .slice(0, 4)
      .map((move) => ({
        id: move.id,
        input: commandSlotToLabel(move.commandSlot),
        name: move.displayName,
        energyCost: move.energyCost,
      })),
    signatureSpecial: {
      name: fighter.character.special.name,
      description: fighter.character.special.description,
    },
    gimmick: {
      name: fighter.character.gimmick.name,
      description: fighter.character.gimmick.description,
    },
  };
}
