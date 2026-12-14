import type { AudioEngine } from './audio-engine';

export type MusicTheme =
  | 'menu'
  | 'neon_arena'
  | 'babylon_market'
  | 'babylon_archive'
  | 'babylon_gate';
interface Theme {
  bpm: number;
  root: number;
  bass: readonly number[];
  melody: readonly number[];
}

const themes: Record<MusicTheme, Theme> = {
  menu: { bpm: 86, root: 48, bass: [0, 0, 5, 3], melody: [7, 12, 14, 10, 7, 5, 3, 10] },
  neon_arena: { bpm: 128, root: 38, bass: [0, 0, 3, 5], melody: [12, 15, 19, 17, 15, 10, 12, 22] },
  babylon_market: { bpm: 112, root: 43, bass: [0, 5, 2, 0], melody: [1, 7, 8, 12, 8, 7, 5, 1] },
  babylon_archive: {
    bpm: 96,
    root: 45,
    bass: [0, 3, 8, 5],
    melody: [12, 19, 15, 22, 20, 15, 10, 17],
  },
  babylon_gate: {
    bpm: 136,
    root: 36,
    bass: [0, 1, 6, 3],
    melody: [12, 13, 18, 15, 24, 18, 13, 10],
  },
};

export interface MusicPlayer {
  engine: AudioEngine;
  isPlaying: boolean;
  intensity: number;
  theme: MusicTheme;
  step: number;
  nextTime: number;
  voices: Set<OscillatorNode>;
  bus: GainNode | null;
}

export function createMusicPlayer(engine: AudioEngine): MusicPlayer {
  return {
    engine,
    isPlaying: false,
    intensity: 0.5,
    theme: 'menu',
    step: 0,
    nextTime: 0,
    voices: new Set(),
    bus: null,
  };
}

export function startMusic(player: MusicPlayer, theme: MusicTheme = 'menu'): void {
  if (player.isPlaying && player.theme === theme) return;
  stopMusic(player);
  player.theme = theme;
  player.step = 0;
  player.nextTime = player.engine.context.currentTime + 0.025;
  player.bus = player.engine.context.createGain();
  player.bus.connect(player.engine.musicGain);
  player.isPlaying = true;
}

export function stopMusic(player: MusicPlayer): void {
  player.isPlaying = false;
  player.bus?.disconnect();
  player.bus = null;
  for (const voice of player.voices) voice.stop();
  player.voices.clear();
}

export function setMusicIntensity(player: MusicPlayer, intensity: number): void {
  player.intensity = Math.max(0, Math.min(1, intensity));
}

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function note(
  player: MusicPlayer,
  time: number,
  duration: number,
  frequency: number,
  amplitude: number,
  type: OscillatorType,
  end = frequency
): void {
  if (!player.bus) return;
  const context = player.engine.context;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, time);
  osc.frequency.linearRampToValueAtTime(end, time + duration);
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(amplitude, time + 0.008);
  gain.gain.linearRampToValueAtTime(0, time + duration);
  osc.connect(gain);
  gain.connect(player.bus);
  player.voices.add(osc);
  osc.onended = () => {
    player.voices.delete(osc);
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(time);
  osc.stop(time + duration);
}

/** Called on game ticks; schedules a bounded window against the audio clock.
 * After tab suspension skip the backlog rather than emit a burst of old notes. */
export function tickMusic(player: MusicPlayer): void {
  const context = player.engine.context;
  if (!player.isPlaying || context.state !== 'running') return;
  const theme = themes[player.theme];
  const interval = 60 / theme.bpm / 4;
  if (player.nextTime < context.currentTime) {
    const skipped = Math.ceil((context.currentTime - player.nextTime) / interval);
    player.step += skipped;
    player.nextTime += skipped * interval;
  }
  while (player.nextTime < context.currentTime + 0.12) {
    const step = player.step % 16;
    const bar = Math.floor(player.step / 16);
    const root = theme.root + (theme.bass[bar % theme.bass.length] ?? 0);
    const time = player.nextTime;
    const intensity = player.intensity;
    if (step % 4 === 0 || (intensity > 0.65 && step % 4 === 2)) {
      note(player, time, interval * 1.6, hz(root), 0.12, 'triangle');
    }
    if (step % 4 === 0 || (intensity > 0.45 && step === 14)) {
      note(player, time, 0.11, 130, 0.13, 'sine', 43);
    }
    if (step % 4 === 2 && intensity > 0.3) {
      note(player, time, 0.045, 1600, 0.018 + intensity * 0.018, 'square', 680);
    }
    if (step % 2 === 0 && (intensity > 0.55 || step % 4 === 0)) {
      const pitch = theme.melody[Math.floor(player.step / 2) % theme.melody.length] ?? 0;
      note(player, time, interval * 1.75, hz(root + pitch + 12), 0.035 + intensity * 0.04, 'sine');
    }
    player.step++;
    player.nextTime += interval;
  }
}
