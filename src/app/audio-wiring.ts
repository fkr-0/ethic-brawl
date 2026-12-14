import type { AppShellState } from '@/app/app-shell/types';
import type { InputState } from '@/core/input/input-manager';
import type { SceneName } from '@/core/state/scene-manager';
import { DEFAULT_SETTINGS } from '@/app/config';
import { loadSaveData } from '@/core/storage/persistence';
import type { FightState } from '@/game/fight/fight-controller';
import {
  captureFightCues,
  mapFightCues,
  mapMenuCues,
  type FightCueSnapshot,
  type MenuCueSnapshot,
} from '@/audio/cues';
import {
  initAudio,
  resumeAudio,
  updateVolumes,
  playSFX,
  createMusicPlayer,
  startMusic,
  stopMusic,
  setMusicIntensity,
  tickMusic,
  type AudioConfig,
  type AudioEngine,
  type MusicPlayer,
  type MusicTheme,
  type SFXType,
} from '@/audio/audio-engine';

export function readAudioVolumes(): Partial<AudioConfig> {
  const settings = { ...DEFAULT_SETTINGS, ...loadSaveData().settings };
  return {
    masterVolume: settings.masterVolume,
    musicVolume: settings.musicVolume,
    sfxVolume: settings.sfxVolume,
    latencyCalibration: settings.audioLatencyCalibration,
  };
}

export function createAudioWiring(
  options: {
    createEngine?: typeof initAudio;
    readVolumes?: () => Partial<AudioConfig>;
    observe?: (state: string, cue?: SFXType) => void;
  } = {}
) {
  let engine: AudioEngine | null = null;
  let player: MusicPlayer | null = null;
  let previousFight: FightCueSnapshot | null = null;
  let previousMenu: MenuCueSnapshot | null = null;
  let failed = false;
  let resuming = false;
  let lastVolumes = Number.NEGATIVE_INFINITY;

  function fail(): void {
    failed = true;
    try {
      if (player) stopMusic(player);
    } catch {
      /* Audio must never stop gameplay. */
    }
  }

  function refreshVolumes(): void {
    if (!engine) return;
    const settings = (options.readVolumes ?? readAudioVolumes)();
    for (const key of ['masterVolume', 'musicVolume', 'sfxVolume'] as const) {
      const value = settings[key];
      if (typeof value === 'number' && Number.isFinite(value))
        engine.config[key] = Math.max(0, Math.min(1, value));
    }
    updateVolumes(engine);
  }

  function unlock(): void {
    if (failed || resuming) return;
    try {
      if (!engine) {
        engine = (options.createEngine ?? initAudio)();
        refreshVolumes();
        player = createMusicPlayer(engine);
      }
      if (engine.context.state !== 'running') {
        resuming = true;
        void resumeAudio(engine)
          .catch(fail)
          .finally(() => {
            resuming = false;
          });
      }
    } catch {
      fail();
    }
  }

  function emit(cue: SFXType): void {
    if (engine?.context.state !== 'running') return;
    playSFX(engine, cue);
    options.observe?.(engine.context.state, cue);
  }

  function tick(menu: MenuCueSnapshot, fight: FightState | null, theme: MusicTheme): void {
    if (failed) return;
    try {
      const inFight = menu.scene === 'fight';
      // A terminal transition can leave the fight scene in the same tick as a KO.
      const snapshot =
        fight && (inFight || previousMenu?.scene === 'fight') ? captureFightCues(fight) : null;
      const cues = [
        ...mapMenuCues(previousMenu, menu),
        ...(snapshot && (inFight || previousFight) ? mapFightCues(previousFight, snapshot) : []),
      ];
      // Keep fight baseline through pause/settings; discard when returning to the ordinary menu.
      if (inFight) previousFight = snapshot;
      else if (!['pause', 'settings'].includes(menu.scene)) previousFight = null;
      previousMenu = menu;
      if (!engine || !player || engine.context.state !== 'running') return;
      if (engine.context.currentTime - lastVolumes >= 1) {
        refreshVolumes();
        lastVolumes = engine.context.currentTime;
      }
      for (const cue of cues) emit(cue);
      if (menu.scene === 'loading' || menu.scene === 'pause' || menu.scene === 'settings') {
        if (player.isPlaying) stopMusic(player);
        return;
      }
      startMusic(player, inFight && snapshot ? theme : 'menu');
      const intensity =
        fight && snapshot && inFight
          ? 0.2 +
            0.55 *
              (1 -
                Math.min(
                  fight.player1.health / fight.player1.stats.maxHealth,
                  fight.player2.health / fight.player2.stats.maxHealth
                )) +
            Math.min(0.25, Math.max(...fight.combos.map((c) => c.count)) / 20)
          : 0.2;
      setMusicIntensity(player, intensity);
      tickMusic(player);
    } catch {
      fail();
    }
  }

  function update(
    scene: SceneName | null,
    app: AppShellState,
    input: InputState,
    fight: FightState | null
  ): void {
    const stageThemes = ['babylon_market', 'babylon_archive', 'babylon_gate'] as const;
    const theme =
      app.gameMode === 'stage' && app.campaignView?.arenaTheme !== 'neon_arena'
        ? (stageThemes[Math.min(stageThemes.length - 1, Math.max(0, app.stageEncounterIndex))] ??
          'babylon_market')
        : 'neon_arena';
    tick(
      {
        scene: scene ?? 'loading',
        selection: [
          app.startMenuIndex,
          app.storyMenuOpen,
          app.storyMenuIndex,
          app.player1SelectIndex,
          app.player2SelectIndex,
          app.characterSelectPhase,
          app.pauseMenuIndex,
          app.resultsMenuIndex,
          app.settings.menuTab,
          app.settings.selectedIndex,
          app.settings.keybindingPlayer,
          app.stageRewardIndex,
          app.campaignUpgradeIndex,
        ].join(':'),
        confirm: input.player1.confirm || input.player2.confirm,
        cancel: input.player1.cancel || input.player2.cancel,
      },
      fight,
      theme
    );
  }

  function stop(): void {
    try {
      if (player) stopMusic(player);
    } catch {
      fail();
    }
  }

  return { unlock, tick, update, stop };
}
