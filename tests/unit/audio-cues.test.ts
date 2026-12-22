import {
  mapFightCues,
  mapMenuCues,
  type FightCueSnapshot,
  type MenuCueSnapshot,
} from '@/audio/cues';
import { describe, expect, it } from 'vitest';

const idle = {
  health: 100,
  state: 'idle',
  attack: null,
  attackFrame: 0,
  grab: false,
  special: false,
  super: false,
};
const initial: FightCueSnapshot = {
  frame: 1,
  round: 1,
  active: true,
  fighters: [idle, idle],
  impacts: [],
};

describe('audio cue edges', () => {
  it('does not repeat a hit during hitstun or identical snapshots', () => {
    const hit: FightCueSnapshot = {
      ...initial,
      frame: 2,
      fighters: [idle, { ...idle, health: 90, state: 'hitstun' }],
      impacts: [{ id: 'hit_2_p2', cue: 'hit_light' }],
    };
    expect(mapFightCues(initial, hit)).toEqual(['hit_light']);
    expect(mapFightCues(hit, hit)).toEqual([]);
    expect(mapFightCues(hit, { ...hit, frame: 3 })).toEqual([]);
    expect(
      mapFightCues(hit, {
        ...hit,
        frame: 4,
        impacts: [...hit.impacts, { id: 'hit_4_p2', cue: 'hit_light' }],
      })
    ).toEqual(['hit_light']);
  });

  it('distinguishes guard, perfect guard, grab, special, super and round edges', () => {
    for (const cue of ['block', 'perfect_block'] as const) {
      expect(mapFightCues(initial, { ...initial, impacts: [{ id: cue, cue }] })).toEqual([cue]);
    }
    for (const [cue, flags] of [
      ['throw', { grab: true }],
      ['special', { special: true }],
      ['super', { special: true, super: true }],
    ] as const) {
      const next: FightCueSnapshot = {
        ...initial,
        fighters: [{ ...idle, ...flags, attack: cue }, idle],
      };
      expect(mapFightCues(initial, next)).toEqual([cue]);
      expect(mapFightCues(next, next)).toEqual([]);
    }
    expect(mapFightCues(null, initial)).toEqual(['round_start']);
    expect(
      mapFightCues(initial, {
        ...initial,
        active: false,
        fighters: [idle, { ...idle, health: 0, state: 'knockdown' }],
      })
    ).toEqual(['knockdown', 'ko', 'round_end']);
    expect(mapFightCues({ ...initial, active: false }, { ...initial, round: 2 })).toEqual([
      'round_start',
    ]);
  });

  it('uses selection changes and confirm edges rather than held keys', () => {
    const menu: MenuCueSnapshot = { scene: 'start', selection: '0', confirm: false, cancel: false };
    expect(mapMenuCues(menu, menu)).toEqual([]);
    expect(mapMenuCues(menu, { ...menu, selection: '1' })).toEqual(['select']);
    const confirm = { ...menu, confirm: true };
    expect(mapMenuCues(menu, confirm)).toEqual(['confirm']);
    expect(mapMenuCues(confirm, confirm)).toEqual([]);
  });
});
