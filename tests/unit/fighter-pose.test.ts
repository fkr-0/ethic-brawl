import { getCharacter } from '@/content/characters/character-data';
import { Fighter } from '@/game/fight/fighter';
import { FRAME_DATA } from '@/game/fight/fighter-state';
import { createFighterAnimationView } from '@/render/fighter-animation-view';
import { buildCharacterAnimationMap } from '@/render/sprites/character-anim-map';
import {
  advanceFighterPose,
  createFighterPosePlayer,
  type FighterPose,
  resolveFighterPoseTransform,
} from '@/render/sprites/fighter-pose';
import { createCharacterSpriteManifest } from '@/render/sprites/sprite-integration';
import { describe, expect, it } from 'vitest';

const animMap = buildCharacterAnimationMap(createCharacterSpriteManifest('hegel'), null);

function createFighter(): Fighter {
  return new Fighter('p1', 'hegel', 1, getCharacter('hegel'), 200);
}

function framesByClip(poses: readonly (FighterPose | null)[]): Record<string, number[]> {
  const shown: Record<string, number[]> = {};
  for (const pose of poses) {
    if (!pose) continue;
    const frames = shown[pose.clip.id] ?? [];
    shown[pose.clip.id] = frames;
    if (!frames.includes(pose.clipFrame)) frames.push(pose.clipFrame);
  }
  return shown;
}

describe('shared fighter pose', () => {
  it('shows every takeoff and air drawing in order across a full jump', () => {
    const fighter = createFighter();
    const player = createFighterPosePlayer();
    const poses: (FighterPose | null)[] = [];
    fighter.isGrounded = false;
    let tick = 0;
    for (
      let velocity = FRAME_DATA.JUMP_VELOCITY as number;
      velocity >= -FRAME_DATA.JUMP_VELOCITY;
      velocity -= FRAME_DATA.GRAVITY
    ) {
      fighter.velocityY = velocity;
      fighter.state = velocity > 0 ? 'jumping' : 'falling';
      poses.push(advanceFighterPose(player, fighter, animMap, tick++));
    }
    expect(framesByClip(poses)).toEqual({
      jump_takeoff_v2: [0, 1, 2, 3],
      jump_air_v2: [0, 1, 2, 3],
    });
  });

  it('gives each turn drawing a near-equal share of the turnaround', () => {
    const fighter = createFighter();
    const player = createFighterPosePlayer();
    const counts = [0, 0, 0, 0];
    for (let left = FRAME_DATA.TURNAROUND_DURATION as number; left > 0; left -= 1) {
      fighter.turnaroundFrames = left;
      const pose = advanceFighterPose(player, fighter, animMap, left);
      expect(pose?.clip.id).toBe('turn_right_v2');
      if (pose) counts[pose.clipFrame] = (counts[pose.clipFrame] ?? 0) + 1;
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it('plays at simulation speed regardless of how often the display refreshes', () => {
    const run = (drawsPerTick: number): number[] => {
      const fighter = createFighter();
      const player = createFighterPosePlayer();
      const frames: number[] = [];
      for (let tick = 0; tick < 90; tick += 1) {
        for (let draw = 0; draw < drawsPerTick; draw += 1) {
          const pose = advanceFighterPose(player, fighter, animMap, tick);
          if (draw === drawsPerTick - 1) frames.push(pose?.clipFrame ?? -1);
        }
      }
      return frames;
    };
    expect(run(2)).toEqual(run(1));
    expect(new Set(run(1)).size).toBe(8);
  });

  it('holds the pose while the simulation is paused and survives a tick reset', () => {
    const fighter = createFighter();
    const player = createFighterPosePlayer();
    for (let tick = 0; tick < 30; tick += 1) advanceFighterPose(player, fighter, animMap, tick);
    const held = advanceFighterPose(player, fighter, animMap, 29);
    expect(advanceFighterPose(player, fighter, animMap, 29)).toEqual(held);
    expect(advanceFighterPose(player, fighter, animMap, 0)?.clipFrame).toBe(held?.clipFrame);
  });

  it('selects backward walk and run start, loop and brake clips', () => {
    const fighter = createFighter();
    const player = createFighterPosePlayer();
    fighter.state = 'walking';
    fighter.moveVelocityX = -2;
    expect(advanceFighterPose(player, fighter, animMap, 0)?.clip.id).toBe('walk_backward_v2');
    fighter.state = 'running';
    fighter.moveVelocityX = 5;
    fighter.stateFrame = 0;
    expect(advanceFighterPose(player, fighter, animMap, 1)?.clip.id).toBe('run_start_v2');
    fighter.stateFrame = 20;
    expect(advanceFighterPose(player, fighter, animMap, 2)?.clip.id).toBe('run_v2');
    fighter.state = 'idle';
    expect(advanceFighterPose(player, fighter, animMap, 3)?.clip.id).toBe('run_stop_v2');
    let last: FighterPose | null = null;
    for (let tick = 4; tick < 40; tick += 1) {
      last = advanceFighterPose(player, fighter, animMap, tick);
    }
    expect(last?.clip.id).toBe('idle_v2');
  });

  it('does not squash or ghost a fighter whose turn is already drawn', () => {
    const fighter = createFighter();
    fighter.turnaroundFrames = Math.floor(FRAME_DATA.TURNAROUND_DURATION / 2);
    const view = createFighterAnimationView(fighter, 0);
    expect(resolveFighterPoseTransform(fighter, view, 'turn_right_v2')).toMatchObject({
      turnScaleX: 1,
      turnGhostAlpha: 0,
    });
    expect(resolveFighterPoseTransform(fighter, view, 'idle').turnScaleX).toBeLessThan(1);
  });
});
