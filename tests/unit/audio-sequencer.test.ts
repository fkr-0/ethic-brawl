import { createAudioWiring } from '@/app/audio-wiring';
import {
  createMusicPlayer,
  playSFX,
  setMusicIntensity,
  startMusic,
  stopMusic,
  tickMusic,
  updateVolumes,
  type AudioEngine,
} from '@/audio/audio-engine';
import { describe, expect, it, vi } from 'vitest';

function fakeAudio() {
  const param = () => ({ value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
  const gain = () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() });
  const voices: ReturnType<typeof oscillator>[] = [];
  function oscillator() {
    return {
      type: 'sine',
      frequency: param(),
      detune: param(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
  }
  const context = {
    currentTime: 0,
    state: 'running',
    createGain: vi.fn(gain),
    createOscillator: vi.fn(() => {
      const voice = oscillator();
      voices.push(voice);
      return voice;
    }),
    resume: vi.fn(async () => {}),
  };
  const engine = {
    context,
    masterGain: gain(),
    musicGain: gain(),
    sfxGain: gain(),
    config: { masterVolume: 0.8, musicVolume: 0.6, sfxVolume: 0.8, latencyCalibration: 0 },
    isInitialized: true,
  } as unknown as AudioEngine;
  return { context, engine, voices };
}

describe('procedural audio', () => {
  it('schedules distinct themes, bounds catch-up, and disconnects the old music bus', () => {
    const { context, engine, voices } = fakeAudio();
    const player = createMusicPlayer(engine);
    startMusic(player, 'menu');
    const oldBus = player.bus;
    tickMusic(player);
    expect(voices.length).toBeGreaterThan(0);
    const menuFrequency = voices[0]?.frequency.setValueAtTime.mock.calls[0];
    const count = voices.length;
    tickMusic(player);
    expect(voices).toHaveLength(count);
    startMusic(player, 'babylon_gate');
    expect(oldBus?.disconnect).toHaveBeenCalled();
    setMusicIntensity(player, 1);
    tickMusic(player);
    expect(voices[count]?.frequency.setValueAtTime.mock.calls[0]).not.toEqual(menuFrequency);
    const before = voices.length;
    context.currentTime = 500;
    tickMusic(player);
    expect(voices.length - before).toBeLessThan(12);
    stopMusic(player);
    const stopped = voices.length;
    tickMusic(player);
    expect(voices).toHaveLength(stopped);
    expect(player.voices.size).toBe(0);
  });

  it('adds rhythm and melody density with intensity', () => {
    const count = (intensity: number) => {
      const { context, engine, voices } = fakeAudio();
      const player = createMusicPlayer(engine);
      startMusic(player, 'neon_arena');
      setMusicIntensity(player, intensity);
      for (let frame = 0; frame < 180; frame++) {
        context.currentTime = frame / 60;
        tickMusic(player);
      }
      return voices.length;
    };
    expect(count(1)).toBeGreaterThan(count(0));
  });

  it('sets zero gain on all buses, and synthesizes each contact and transition cue', () => {
    const { engine, voices } = fakeAudio();
    Object.assign(engine.config, { masterVolume: 0, musicVolume: 0, sfxVolume: 0 });
    updateVolumes(engine);
    expect([
      engine.masterGain.gain.value,
      engine.musicGain.gain.value,
      engine.sfxGain.gain.value,
    ]).toEqual([0, 0, 0]);
    const cues = [
      'hit_light',
      'hit_medium',
      'hit_heavy',
      'block',
      'perfect_block',
      'throw',
      'special',
      'super',
      'knockdown',
      'ko',
      'round_start',
      'round_end',
      'select',
      'confirm',
    ] as const;
    for (const cue of cues) playSFX(engine, cue);
    expect(voices).toHaveLength(cues.length);
    expect(voices.every((voice) => voice.start.mock.calls.length === 1)).toBe(true);
  });

  it('contains a throwing AudioContext constructor and continues accepting ticks', () => {
    const audioConstructor = vi.fn(function AudioContext() {
      throw new Error('Audio unavailable');
    });
    vi.stubGlobal('AudioContext', audioConstructor);
    try {
      const wiring = createAudioWiring();
      const menu = { scene: 'start', selection: '0', confirm: false, cancel: false };
      expect(() => wiring.unlock()).not.toThrow();
      expect(() => wiring.tick(menu, null, 'neon_arena')).not.toThrow();
      expect(() => wiring.unlock()).not.toThrow();
      expect(audioConstructor).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('honors configured zero volumes through the wiring', () => {
    const { engine } = fakeAudio();
    const wiring = createAudioWiring({
      createEngine: () => engine,
      readVolumes: () => ({ masterVolume: 0, musicVolume: 0, sfxVolume: 0 }),
    });
    wiring.unlock();
    wiring.tick(
      { scene: 'start', selection: '0', confirm: false, cancel: false },
      null,
      'neon_arena'
    );
    expect(engine.masterGain.gain.value).toBe(0);
    expect(engine.musicGain.gain.value).toBe(0);
    expect(engine.sfxGain.gain.value).toBe(0);
  });
});
