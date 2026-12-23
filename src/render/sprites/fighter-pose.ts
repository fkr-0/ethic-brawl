/**
 * Single authority for turning fighter simulation state into a sprite pose.
 *
 * Canvas and Pixi both consume this module, so clip selection, timing and body
 * transforms cannot drift apart. It never draws and never mutates a fighter.
 */

import type { Fighter } from '@/game/fight/fighter';
import { FRAME_DATA } from '@/game/fight/fighter-state';
import type { FighterAnimationView } from '../fighter-animation-view';
import {
  resolveAnimationPlaybackTarget,
  resolveRemainingStateProgress,
  shouldRestartAnimationClip,
  smoothAnimationPlaybackSpeed,
} from './animation-cadence';
import {
  createAnimationPlayerState,
  playClip,
  seekToProgress,
  setPlaybackSpeed,
  updateAnimationPlayer,
} from './animation-player';
import {
  getAttackPhaseClip,
  getStateClip,
  resolveAttackPhase,
  resolveAttackPhaseProgress,
} from './character-anim-map';
import type {
  AnimationClip,
  AnimationPlayerState,
  AttackPhase,
  CharacterAnimationMap,
} from './types';

/** Share of the ascent spent on the takeoff row before the air arc begins. */
export const JUMP_TAKEOFF_SHARE = 0.35;
const RUN_START_TICKS = 12;
/** A background tab can skip far ahead; never fast-forward more than this. */
const MAX_CATCH_UP_TICKS = 12;

export interface FighterPose {
  clip: AnimationClip;
  /** Position inside `clip.frames`, not an atlas index. */
  clipFrame: number;
  atlasFrameIndex: number;
  state: string;
  /** Set when simulation progress drives the pose; null for clock playback. */
  poseProgress: number | null;
  attackPhase: AttackPhase | null;
  attackPhaseProgress: number;
  playbackSpeed: number;
}

export interface FighterPosePlayer {
  playback: AnimationPlayerState;
  lastTick: number | null;
}

interface PoseSelection {
  clip: AnimationClip | null;
  state: string;
  poseProgress: number | null;
  attackPhase: AttackPhase | null;
  attackPhaseProgress: number;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

function namedClip(animMap: CharacterAnimationMap, clipId: string): AnimationClip | null {
  return animMap.manifest.clips.find((clip) => clip.id === clipId) ?? null;
}

export function createFighterPosePlayer(): FighterPosePlayer {
  return { playback: createAnimationPlayerState(), lastTick: null };
}

/**
 * Map vertical velocity to a jump pose. The takeoff row covers the first part
 * of the ascent, and the air row covers the rest of the arc so that its apex
 * drawings meet the real apex. Older banks share one clip for rise and fall.
 */
function selectJumpPose(
  fighter: Fighter,
  animMap: CharacterAnimationMap
): Pick<PoseSelection, 'clip' | 'poseProgress'> {
  const takeoff = namedClip(animMap, 'jump_takeoff_v2');
  const air = namedClip(animMap, 'jump_air_v2');
  const descending = fighter.state === 'falling' || fighter.velocityY < 0;
  const rise = clamp01(1 - fighter.velocityY / FRAME_DATA.JUMP_VELOCITY);
  const fall = clamp01(-fighter.velocityY / FRAME_DATA.JUMP_VELOCITY);

  if (takeoff && air) {
    if (descending) return { clip: air, poseProgress: 0.5 + fall * 0.5 };
    if (rise < JUMP_TAKEOFF_SHARE) {
      return { clip: takeoff, poseProgress: rise / JUMP_TAKEOFF_SHARE };
    }
    const airborneRise = (rise - JUMP_TAKEOFF_SHARE) / (1 - JUMP_TAKEOFF_SHARE);
    // Stay below the midpoint: the second half belongs to the descent.
    return { clip: air, poseProgress: Math.min(0.499, airborneRise * 0.5) };
  }

  return {
    clip: getStateClip(animMap, fighter.state),
    poseProgress: descending ? 0.5 + fall * 0.5 : Math.min(0.499, rise * 0.5),
  };
}

function selectLocomotionClip(
  fighter: Fighter,
  animMap: CharacterAnimationMap,
  playback: AnimationPlayerState
): AnimationClip | null {
  if (fighter.state === 'walking') {
    const signedVelocity = fighter.moveVelocityX + fighter.velocityX;
    const facingDirection = fighter.facing === 'right' ? 1 : -1;
    const isBackingAway = signedVelocity !== 0 && Math.sign(signedVelocity) !== facingDirection;
    return namedClip(animMap, isBackingAway ? 'walk_backward_v2' : 'walk_forward_v2');
  }
  if (fighter.state === 'running') {
    return namedClip(animMap, fighter.stateFrame < RUN_START_TICKS ? 'run_start_v2' : 'run_v2');
  }
  if (fighter.state === 'idle') {
    const current = playback.currentClip;
    if (current?.id === 'run_stop_v2') return playback.isPlaying ? current : null;
    if (current?.id === 'run_start_v2' || current?.id === 'run_v2') {
      return namedClip(animMap, 'run_stop_v2');
    }
  }
  return null;
}

function selectPose(
  fighter: Fighter,
  animMap: CharacterAnimationMap,
  playback: AnimationPlayerState
): PoseSelection {
  const selection: PoseSelection = {
    clip: null,
    state: fighter.state,
    poseProgress: null,
    attackPhase: null,
    attackPhaseProgress: 0,
  };

  const attack = fighter.currentAttack;
  if ((fighter.state === 'attacking' || fighter.state === 'special') && attack) {
    const { startup, active, recovery } = attack;
    const phase = resolveAttackPhase(fighter.attackFrame, startup, active, recovery);
    const progress = resolveAttackPhaseProgress(fighter.attackFrame, startup, active, recovery);
    selection.attackPhase = phase;
    selection.attackPhaseProgress = progress;
    const airAttack = fighter.isGrounded ? null : namedClip(animMap, 'air_attack_v2');
    if (airAttack) {
      selection.clip = airAttack;
      selection.poseProgress = clamp01(
        fighter.attackFrame / Math.max(1, startup + active + recovery - 1)
      );
    } else {
      selection.clip = getAttackPhaseClip(animMap, attack.id, phase, attack.type);
      selection.poseProgress = progress;
    }
    return selection;
  }

  if (fighter.landingFrames > 0 && fighter.isGrounded && !attack) {
    selection.state = 'landing';
    const progress = 1 - clamp01(fighter.landingFrames / FRAME_DATA.LANDING_IMPACT_DURATION);
    const impact = namedClip(animMap, 'land_v2');
    const recovery = namedClip(animMap, 'land_recovery_v2');
    if (impact && recovery) {
      const recovering = progress >= 0.5;
      selection.clip = recovering ? recovery : impact;
      selection.poseProgress = recovering ? (progress - 0.5) * 2 : progress * 2;
    } else {
      selection.clip = getStateClip(animMap, 'landing');
      selection.poseProgress = progress;
    }
    return selection;
  }

  if (fighter.turnaroundFrames > 0) {
    const turn = namedClip(animMap, fighter.facing === 'right' ? 'turn_right_v2' : 'turn_left_v2');
    if (turn) {
      selection.state = 'idle';
      selection.clip = turn;
      selection.poseProgress =
        1 - clamp01(fighter.turnaroundFrames / FRAME_DATA.TURNAROUND_DURATION);
      return selection;
    }
  }

  if (fighter.laneChangeTimer > 0 && fighter.laneChangeStartLane !== fighter.targetLane) {
    const lane = namedClip(
      animMap,
      fighter.targetLane > fighter.laneChangeStartLane ? 'lane_away_v2' : 'lane_toward_v2'
    );
    if (lane) {
      selection.state = 'walking';
      selection.clip = lane;
      selection.poseProgress =
        1 - clamp01(fighter.laneChangeTimer / FRAME_DATA.LANE_CHANGE_DURATION);
      return selection;
    }
  }

  if (fighter.state === 'jumping' || fighter.state === 'falling') {
    return { ...selection, ...selectJumpPose(fighter, animMap) };
  }

  selection.clip =
    selectLocomotionClip(fighter, animMap, playback) ?? getStateClip(animMap, fighter.state);
  if (fighter.state === 'gettingUp') {
    selection.poseProgress = clamp01(
      fighter.stateFrame / Math.max(1, FRAME_DATA.GET_UP_DURATION - 1)
    );
  } else if (fighter.state === 'hitstun' && fighter.hitstunFrames > 0) {
    selection.poseProgress = resolveRemainingStateProgress(
      fighter.stateFrame,
      fighter.hitstunFrames
    );
  } else if (fighter.state === 'knockdown') {
    selection.poseProgress = clamp01(
      fighter.stateFrame / Math.max(1, Math.floor(FRAME_DATA.KNOCKDOWN_DURATION * 0.35))
    );
  }
  return selection;
}

/**
 * Advance one fighter to simulation tick `tick` and return the pose to draw.
 *
 * Clock-driven clips advance by elapsed simulation ticks, never by draw calls:
 * renderers run once per display refresh, which is not the simulation rate.
 */
export function advanceFighterPose(
  player: FighterPosePlayer,
  fighter: Fighter,
  animMap: CharacterAnimationMap,
  tick: number
): FighterPose | null {
  const elapsed =
    player.lastTick === null
      ? 0
      : Math.max(0, Math.min(MAX_CATCH_UP_TICKS, tick - player.lastTick));
  player.lastTick = tick;

  const selection = selectPose(fighter, animMap, player.playback);
  const clip = selection.clip;
  if (!clip) return null;

  const speed = resolveAnimationPlaybackTarget(
    selection.state,
    Math.abs(fighter.moveVelocityX) + Math.abs(fighter.velocityX) * 0.35
  );
  const restarted = shouldRestartAnimationClip(player.playback.currentClip?.id ?? null, clip.id);
  let playback = player.playback;
  if (restarted) {
    playback = playClip(playback, clip, speed);
  } else {
    for (let step = 0; step < elapsed; step += 1) {
      playback = setPlaybackSpeed(
        playback,
        smoothAnimationPlaybackSpeed(playback.playbackSpeed, speed)
      );
    }
  }

  if (selection.poseProgress !== null) {
    playback = { ...seekToProgress(playback, selection.poseProgress), isPlaying: true };
  } else if (!restarted && elapsed > 0) {
    playback = updateAnimationPlayer(playback, elapsed);
  }
  player.playback = playback;

  const frame = clip.frames[playback.currentFrame];
  if (!frame) return null;
  return {
    clip,
    clipFrame: playback.currentFrame,
    atlasFrameIndex: frame.frameIndex,
    state: selection.state,
    poseProgress: selection.poseProgress,
    attackPhase: selection.attackPhase,
    attackPhaseProgress: selection.attackPhaseProgress,
    playbackSpeed: playback.playbackSpeed,
  };
}

export interface FighterPoseTransform {
  stretchX: number;
  stretchY: number;
  rotation: number;
  turnScaleX: number;
  turnGhostAlpha: number;
}

/** Restrained body motion layered over authored drawings, shared by renderers. */
export function resolveFighterPoseTransform(
  fighter: Fighter,
  animation: FighterAnimationView,
  clipId: string
): FighterPoseTransform {
  const airborneTilt = fighter.isGrounded
    ? 0
    : Math.max(-0.09, Math.min(0.09, -fighter.velocityY * 0.008));
  // Authored turn drawings already show the rotation; squashing them to a
  // sliver and ghosting the mirrored pose on top hid those drawings.
  const proceduralTurn = animation.turnaroundAmount > 0 && !clipId.startsWith('turn_');
  const turnPhase = 1 - animation.turnaroundAmount;
  return {
    stretchX: Math.max(0.86, Math.min(1.16, 1 + (animation.bodyWidthScale - 1) * 0.28)),
    stretchY: Math.max(0.86, Math.min(1.16, 1 + (animation.bodyHeightScale - 1) * 0.24)),
    rotation: Math.max(
      -0.18,
      Math.min(0.18, animation.bodyLean * 0.18 + animation.bodyTwist * 0.1 + airborneTilt)
    ),
    turnScaleX: proceduralTurn ? 0.26 + Math.abs(Math.cos(turnPhase * Math.PI)) * 0.74 : 1,
    turnGhostAlpha: proceduralTurn ? Math.sin(turnPhase * Math.PI) * 0.34 : 0,
  };
}
