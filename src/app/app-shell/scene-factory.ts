import { AI_SHOWCASE_FIGHT_RULES, type FightRuntime } from '@/app/fight-runtime';
import {
  type CharacterId,
  getCharacter,
  getCharacterIds,
} from '@/content/characters/character-data';
import { getReleaseRosterIds } from '@/content/characters/release-roster';
import type { ItemId } from '@/content/items/item-data';
import {
  STAGE_ONE,
  STAGE_ONE_ENCOUNTERS,
  STAGE_ONE_REWARD_IDS,
  getStageOneEncounter,
} from '@/content/stages/stage-one-vertical-slice';
import { type Scene, type SceneName, createScene } from '@/core';
import { resetBindingForPlayer, updateBindingForAction } from '@/core/input/input-binding';
import type { InputState } from '@/core/input/input-manager';
import type { FightPresentationOptions } from '@/render';
import type { TrialDefinition } from '@/game/campaign';
import {
  createIndexedGridFocus,
  type IndexedGridFocus,
  type RuntimeGridDirection,
} from '@/runtime/grid-focus';
import { createUiNavigationRepeater, resolveGridFocusIndex } from '@arcade/runtime/ui';
import {
  renderCharacterSelect,
  renderLoading,
  renderMainMenu,
  renderResults,
  renderStageIntro,
  renderStageProgress,
} from '@/ui/screens/app-shell-renderers';
import { renderAiShowcaseStatus } from '@/ui/hud/ai-showcase-overlay';
import type { FightOutcomeSummary, GameMode, MatchSelection, SettingsState } from './types';
import { activateSettingsSelection, cycleSettingsTab, getSettingsRowCount } from './settings-model';
import type { CampaignUpgradeChoice, LiveCampaignView } from '../campaign-runtime';

type CampaignRuntimeModule = typeof import('../campaign-runtime');
type CampaignRewardRenderers = typeof import('@/ui/screens/campaign-reward-renderers');
type TransientMenuRenderers = typeof import('@/ui/screens/transient-menu-renderers');
type SettingsScreenRenderers = typeof import('@/ui/screens/settings-screen');

let campaignRuntimePromise: Promise<CampaignRuntimeModule> | null = null;
let campaignRewardRenderers: CampaignRewardRenderers | null = null;
let transientMenuRenderers: TransientMenuRenderers | null = null;
let settingsScreenRenderers: SettingsScreenRenderers | null = null;

function loadCampaignRuntime(): Promise<CampaignRuntimeModule> {
  campaignRuntimePromise ??= import('../campaign-runtime');
  return campaignRuntimePromise;
}

async function loadTransientMenuRenderers(): Promise<TransientMenuRenderers> {
  if (!transientMenuRenderers) {
    transientMenuRenderers = await import('@/ui/screens/transient-menu-renderers');
  }
  return transientMenuRenderers;
}

async function loadSettingsScreenRenderers(): Promise<SettingsScreenRenderers> {
  if (!settingsScreenRenderers) {
    settingsScreenRenderers = await import('@/ui/screens/settings-screen');
  }
  return settingsScreenRenderers;
}

function preloadCampaignRewardRenderers(): void {
  if (campaignRewardRenderers) return;
  void import('@/ui/screens/campaign-reward-renderers').then((module) => {
    campaignRewardRenderers = module;
  });
}

function applyCampaignView(appState: AppShellState, view: LiveCampaignView): void {
  appState.stageNumber = 1;
  appState.stageEncounterIndex = view.encounterIndex;
  appState.stageEncounterWins = view.encounterWins;
  appState.pendingSelection = {
    player1: view.playerCharacter,
    player2: view.opponent,
  };
  appState.latestResult = view.latestResult;
  appState.selectedRewardItemId = view.rewardItemId;
  appState.campaignTrial = view.trial;
  appState.campaignUpgradeChoices = view.upgradeChoices;
  appState.campaignUpgradeIndex = Math.min(
    appState.campaignUpgradeIndex,
    Math.max(0, view.upgradeChoices.length - 1)
  );
}

/**
 * Scene update handlers - extracted for better organization
 */
interface SceneUpdateContext {
  appState: AppShellState;
  input: InputState;
  transitionTo: (target: SceneName, params?: Record<string, unknown>) => Promise<boolean>;
  fightRuntime: FightRuntime;
  onSettingsChanged?: (settings: SettingsState) => void;
  getFightPresentationOverrides?: () => Partial<FightPresentationOptions>;
  navigation: {
    start: ReturnType<typeof createUiNavigationRepeater>;
    startFocus: IndexedGridFocus;
    settingsRows: ReturnType<typeof createUiNavigationRepeater>;
    settingsFocus: IndexedGridFocus;
    settingsTabs: ReturnType<typeof createUiNavigationRepeater>;
    character: ReturnType<typeof createUiNavigationRepeater>;
    characterFocus: IndexedGridFocus;
  };
}

/**
 * Update start menu scene
 */
function updateStartScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  if (appState.storyMenuOpen) {
    const action = transientMenuRenderers?.updateStoryMenu(appState, input.player1);
    if (action === 'cancel') {
      appState.storyMenuOpen = false;
      return;
    }
    if (action) {
      appState.storyMenuOpen = false;
      if (action === 'new-run') {
        void transitionTo('character-select');
        return;
      }
      appState.campaignBusy = true;
      void loadCampaignRuntime()
        .then(async (campaign) => {
          const resumed = campaign.resumeLiveCampaign();
          if (!resumed) {
            await transitionTo('character-select');
            return;
          }
          applyCampaignView(appState, resumed);
          await transitionTo(resumed.scene);
        })
        .finally(() => {
          appState.campaignBusy = false;
        });
    }
    return;
  }

  const directions = ctx.navigation.start.step({
    up: input.player1.moveUp,
    down: input.player1.moveDown,
  });
  ctx.navigation.startFocus.syncIndex(appState.startMenuIndex);
  for (const direction of directions) {
    appState.startMenuIndex = ctx.navigation.startFocus.move(direction as RuntimeGridDirection);
  }

  if (input.player1.confirm || input.player1.attackPressed) {
    if (appState.startMenuIndex === 0) {
      appState.gameMode = 'vs';
      void transitionTo('character-select');
    } else if (appState.startMenuIndex === 1) {
      appState.gameMode = 'ai-vs-ai';
      void transitionTo('character-select');
    } else if (appState.startMenuIndex === 2) {
      appState.gameMode = 'stage';
      appState.campaignBusy = true;
      void loadCampaignRuntime()
        .then(async (campaign) => {
          const resumed = campaign.resumeLiveCampaign();
          if (!resumed) {
            await transitionTo('character-select');
            return;
          }
          await loadTransientMenuRenderers();
          appState.storyMenuIndex = 0;
          appState.storyMenuOpen = true;
          appState.stageRewardNextLatch = false;
        })
        .finally(() => {
          appState.campaignBusy = false;
        });
    } else {
      appState.settingsReturnScene = 'start';
      void transitionTo('settings');
    }
  }
}

/**
 * Update settings scene
 */
function commitSettingsChange(ctx: SceneUpdateContext): void {
  ctx.onSettingsChanged?.(ctx.appState.settings);
}

export function captureKeybindingEdit(
  settings: SettingsState,
  keyCode: string,
  options: { replace?: boolean; removeConflicts?: boolean } = {
    replace: true,
    removeConflicts: true,
  }
): boolean {
  if (!settings.keybindingEdit) return false;
  const { playerId, action } = settings.keybindingEdit;
  const source = playerId === 1 ? settings.bindings.player1 : settings.bindings.player2;
  const updated = updateBindingForAction(source, action, keyCode, options);
  settings.bindings = {
    ...settings.bindings,
    [playerId === 1 ? 'player1' : 'player2']: updated,
  };
  settings.keybindingEdit = null;
  return true;
}

/**
 * Update settings scene
 */
function updateSettingsScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  const rowCount = getSettingsRowCount(appState.settings);

  if (appState.settings.keybindingEdit) {
    if (input.player1.cancel || input.player1.pause) {
      appState.settings.keybindingEdit = null;
      commitSettingsChange(ctx);
    }
    return;
  }

  const rowDirections = ctx.navigation.settingsRows.step({
    up: input.player1.moveUp,
    down: input.player1.moveDown,
  });
  ctx.navigation.settingsFocus.replaceItems(
    Array.from({ length: rowCount }, (_, index) => ({
      id: `${appState.settings.menuTab}:${index}`,
    })),
    1
  );
  ctx.navigation.settingsFocus.syncIndex(appState.settings.selectedIndex);
  for (const direction of rowDirections) {
    appState.settings.selectedIndex = ctx.navigation.settingsFocus.move(
      direction as RuntimeGridDirection
    );
  }

  const tabDirections = ctx.navigation.settingsTabs.step({
    left: input.player1.moveLeft,
    right: input.player1.moveRight,
  });
  for (const direction of tabDirections) {
    if (direction !== 'left' && direction !== 'right') continue;
    appState.settings = cycleSettingsTab(appState.settings, direction);
    commitSettingsChange(ctx);
  }

  if (input.player1.confirm || input.player1.attackPressed) {
    appState.settings = activateSettingsSelection(appState.settings);
    commitSettingsChange(ctx);
    return;
  }

  if (input.player1.cancel || input.player1.pause) {
    appState.settings.keybindingEdit = null;
    commitSettingsChange(ctx);
    void transitionTo(appState.settingsReturnScene);
  }
}

/**
 * Update character select scene
 */
function updateCharacterSelectScene(ctx: SceneUpdateContext, characterIds: CharacterId[]): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;
  const activeIndexKey =
    appState.characterSelectPhase === 1 ? 'player1SelectIndex' : 'player2SelectIndex';

  const directions = ctx.navigation.character.step({
    left: input.player1.moveLeft,
    right: input.player1.moveRight,
    up: input.player1.moveUp,
    down: input.player1.moveDown,
  });
  ctx.navigation.characterFocus.replaceItems(
    characterIds.map((id) => ({ id })),
    CHARACTER_SELECT_COLUMNS
  );
  ctx.navigation.characterFocus.syncIndex(appState[activeIndexKey]);
  for (const direction of directions) {
    appState[activeIndexKey] = ctx.navigation.characterFocus.move(
      direction as RuntimeGridDirection
    );
  }

  if (input.player1.cancel) {
    if (appState.characterSelectPhase === 2) {
      appState.characterSelectPhase = 1;
      ctx.navigation.character.reset();
    } else {
      void transitionTo('start');
    }
    // Cancel owns this frame. Do not let a simultaneous confirm schedule a
    // second selection/transition after backing out of the current phase.
    return;
  }

  if (input.player1.confirm) {
    if (appState.characterSelectPhase === 1) {
      if (appState.gameMode === 'stage') {
        const selectedP1 = selectCharacterByIndex(
          characterIds,
          appState.player1SelectIndex,
          'camus'
        );
        appState.stageNumber = 1;
        appState.stageEncounterIndex = 0;
        appState.stageEncounterWins = 0;
        appState.stageRewardIndex = 0;
        appState.selectedRewardItemId = null;
        appState.campaignUpgradeIndex = 0;
        appState.campaignBusy = true;
        void loadCampaignRuntime()
          .then(async (campaign) => {
            const view = campaign.startNewLiveCampaign(selectedP1);
            applyCampaignView(appState, view);
            if (appState.settings.skipStageIntro) {
              campaign.saveFightBoundary();
              await transitionTo('fight');
            } else {
              await transitionTo('stage-intro');
            }
          })
          .finally(() => {
            appState.campaignBusy = false;
          });
        return;
      }
      appState.characterSelectPhase = 2;
      ctx.navigation.character.reset();
      return;
    }

    const selectedP1 = selectCharacterByIndex(characterIds, appState.player1SelectIndex, 'camus');
    let selectedP2 = selectCharacterByIndex(
      characterIds,
      appState.player2SelectIndex,
      'machiavelli'
    );
    if (selectedP2 === selectedP1) {
      selectedP2 =
        characterIds.find((id) => id !== selectedP1) ??
        (selectedP1 === 'camus' ? 'machiavelli' : 'camus');
    }

    appState.pendingSelection = { player1: selectedP1, player2: selectedP2 };
    appState.stageNumber = 1;
    void transitionTo('fight');
  }
}

/**
 * Update stage intro scene
 */
function updateStageIntroScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  appState.stageIntroTimerFrames = Math.max(0, appState.stageIntroTimerFrames - 1);
  if (input.player1.confirm || appState.stageIntroTimerFrames === 0) {
    if (appState.gameMode !== 'stage') {
      void transitionTo('fight');
      return;
    }
    appState.campaignBusy = true;
    void loadCampaignRuntime()
      .then(async (campaign) => {
        if (!campaign.saveFightBoundary()) {
          throw new Error('Failed to persist Babylon fight boundary');
        }
        await transitionTo('fight');
      })
      .finally(() => {
        appState.campaignBusy = false;
      });
    return;
  }
}

/**
 * Update fight scene
 */
function updateFightScene(ctx: SceneUpdateContext, deltaTime: number): void {
  const { appState, input, transitionTo, fightRuntime } = ctx;

  if (input.player1.pause || input.player1.cancel) {
    void transitionTo('pause');
    return;
  }

  const aiShowcase = appState.gameMode === 'ai-vs-ai';
  fightRuntime.update(
    deltaTime,
    input.player1,
    input.player2,
    appState.gameMode === 'stage' || aiShowcase,
    aiShowcase
  );

  const result = fightRuntime.getResult();
  if (result && !appState.fightResolvedThisMatch) {
    appState.latestResult = {
      winner: result.winner,
      rounds: result.rounds,
      totalTime: result.totalTime,
      maxCombo: result.maxCombo,
      score: result.score,
      perfect: result.perfect,
    };
    appState.fightResolvedThisMatch = true;

    if (appState.gameMode === 'stage') {
      const summary = appState.latestResult;
      if (!summary) return;
      appState.campaignBusy = true;
      void loadCampaignRuntime()
        .then(async (campaign) => {
          const advance =
            result.winner === 1
              ? campaign.recordLiveCampaignVictory(summary)
              : campaign.recordLiveCampaignDefeat(summary);
          const nextLatestResult = advance.scene === 'stage-intro' ? null : summary;
          const view = campaign.getLiveCampaignView(advance.scene, nextLatestResult);
          applyCampaignView(appState, view);
          await transitionTo(advance.scene);
        })
        .finally(() => {
          appState.campaignBusy = false;
        });
    } else {
      void transitionTo('results');
    }
    return;
  }

  if (fightRuntime.hasRoundWinner() && !result) {
    appState.roundEndTimerFrames++;
    if (appState.roundEndTimerFrames > 90) {
      fightRuntime.startNextRound();
      appState.roundEndTimerFrames = 0;
    }
  } else {
    appState.roundEndTimerFrames = 0;
  }
}

/**
 * Update trial scene
 */
function updateTrialScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  if ((input.player1.moveLeft || input.player1.moveUp) && !appState.stageRewardPreviousLatch) {
    appState.stageRewardIndex =
      (appState.stageRewardIndex - 1 + STAGE_ONE_REWARD_IDS.length) % STAGE_ONE_REWARD_IDS.length;
    appState.stageRewardPreviousLatch = true;
  }
  if (!input.player1.moveLeft && !input.player1.moveUp) {
    appState.stageRewardPreviousLatch = false;
  }

  if ((input.player1.moveRight || input.player1.moveDown) && !appState.stageRewardNextLatch) {
    appState.stageRewardIndex = (appState.stageRewardIndex + 1) % STAGE_ONE_REWARD_IDS.length;
    appState.stageRewardNextLatch = true;
  }
  if (!input.player1.moveRight && !input.player1.moveDown) {
    appState.stageRewardNextLatch = false;
  }

  if (input.player1.confirm) {
    const reward = STAGE_ONE_REWARD_IDS[appState.stageRewardIndex];
    if (!reward) return;
    appState.campaignBusy = true;
    void loadCampaignRuntime()
      .then(async (campaign) => {
        const view = campaign.chooseLiveCampaignReward(reward, appState.latestResult);
        applyCampaignView(appState, view);
        await transitionTo('upgrade');
      })
      .finally(() => {
        appState.campaignBusy = false;
      });
    return;
  }
}

/**
 * Update upgrade scene
 */
function updateUpgradeScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  const choiceCount = appState.campaignUpgradeChoices.length;
  if ((input.player1.moveLeft || input.player1.moveUp) && !appState.stageRewardPreviousLatch) {
    if (choiceCount > 0) {
      appState.campaignUpgradeIndex =
        (appState.campaignUpgradeIndex - 1 + choiceCount) % choiceCount;
    }
    appState.stageRewardPreviousLatch = true;
  }
  if (!input.player1.moveLeft && !input.player1.moveUp) {
    appState.stageRewardPreviousLatch = false;
  }
  if ((input.player1.moveRight || input.player1.moveDown) && !appState.stageRewardNextLatch) {
    if (choiceCount > 0) {
      appState.campaignUpgradeIndex = (appState.campaignUpgradeIndex + 1) % choiceCount;
    }
    appState.stageRewardNextLatch = true;
  }
  if (!input.player1.moveRight && !input.player1.moveDown) {
    appState.stageRewardNextLatch = false;
  }

  if (input.player1.confirm) {
    const upgradeId = appState.campaignUpgradeChoices[appState.campaignUpgradeIndex]?.id ?? null;
    appState.campaignBusy = true;
    void loadCampaignRuntime()
      .then(async (campaign) => {
        campaign.completeLiveCampaign(upgradeId);
        appState.stageNumber++;
        await transitionTo('results');
      })
      .finally(() => {
        appState.campaignBusy = false;
      });
    return;
  }

  if (input.player1.cancel) {
    appState.campaignBusy = true;
    void loadCampaignRuntime()
      .then(async (campaign) => {
        campaign.completeLiveCampaign(null);
        appState.stageNumber++;
        await transitionTo('results');
      })
      .finally(() => {
        appState.campaignBusy = false;
      });
  }
}

/**
 * Update pause scene
 */
function updatePauseScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  if (input.player1.pause || input.player1.cancel) {
    void transitionTo('fight', { resume: true });
    return;
  }

  const action = transientMenuRenderers?.updatePauseMenu(appState, input.player1);
  if (action === 'resume') {
    void transitionTo('fight', { resume: true });
    return;
  }
  if (action === 'settings') {
    appState.settingsReturnScene = 'pause';
    void transitionTo('settings');
    return;
  }
  if (action === 'menu' && appState.gameMode === 'stage') {
    appState.campaignBusy = true;
    void loadCampaignRuntime()
      .then(async (campaign) => {
        if (!campaign.abandonLiveCampaignRun()) {
          throw new Error('Failed to abandon Babylon campaign');
        }
        await transitionTo('start');
      })
      .finally(() => {
        appState.campaignBusy = false;
      });
    return;
  }
  if (action === 'menu') void transitionTo('start');
}

/**
 * Update results scene
 */
function updateResultsScene(ctx: SceneUpdateContext): void {
  const { appState, input, transitionTo } = ctx;
  if (appState.campaignBusy) return;

  if (input.player1.confirm) {
    if (appState.gameMode === 'stage' && appState.latestResult?.winner === 2) {
      appState.campaignBusy = true;
      void loadCampaignRuntime()
        .then(async (campaign) => {
          const advance = campaign.retryLiveCampaignEncounter();
          const view = campaign.getLiveCampaignView(advance.scene);
          applyCampaignView(appState, view);
          await transitionTo('stage-intro');
        })
        .finally(() => {
          appState.campaignBusy = false;
        });
      return;
    }
    if (appState.gameMode === 'ai-vs-ai') {
      appState.latestResult = null;
      void transitionTo('fight');
      return;
    }
    void transitionTo('start');
  }

  if (
    input.player1.cancel &&
    ((appState.gameMode === 'stage' && appState.latestResult?.winner === 2) ||
      appState.gameMode === 'ai-vs-ai')
  ) {
    if (appState.gameMode === 'stage') {
      appState.campaignBusy = true;
      void loadCampaignRuntime()
        .then(async (campaign) => {
          if (!campaign.abandonLiveCampaignRun()) {
            throw new Error('Failed to abandon Babylon campaign');
          }
          await transitionTo('start');
        })
        .finally(() => {
          appState.campaignBusy = false;
        });
    } else {
      void transitionTo('start');
    }
  }
}

interface BuildScenesDeps {
  fightRuntime: FightRuntime;
  getLatestInput: () => InputState;
  transitionTo: (target: SceneName, params?: Record<string, unknown>) => Promise<boolean>;
  getCharacterIdsList?: () => CharacterId[];
  onSettingsChanged?: (settings: SettingsState) => void;
  getFightPresentationOverrides?: () => Partial<FightPresentationOptions>;
}

export interface AppShellState {
  player1SelectIndex: number;
  player2SelectIndex: number;
  characterSelectPhase: 1 | 2;
  stageNumber: number;
  stageEncounterIndex: number;
  stageEncounterWins: number;
  stageRewardIndex: number;
  selectedRewardItemId: ItemId | null;
  campaignTrial: TrialDefinition | null;
  campaignUpgradeChoices: CampaignUpgradeChoice[];
  campaignUpgradeIndex: number;
  campaignBusy: boolean;
  stageRewardPreviousLatch: boolean;
  stageRewardNextLatch: boolean;
  stageIntroTimerFrames: number;
  roundEndTimerFrames: number;
  latestResult: FightOutcomeSummary | null;
  fightResolvedThisMatch: boolean;
  pendingSelection: MatchSelection;
  gameMode: GameMode;
  startMenuIndex: number;
  storyMenuOpen: boolean;
  storyMenuIndex: number;
  pauseMenuIndex: number;
  settingsReturnScene: 'start' | 'pause';
  settings: SettingsState;
}

function selectCharacterByIndex(
  characterIds: readonly CharacterId[],
  index: number,
  fallback: MatchSelection['player1']
) {
  return characterIds[index] ?? fallback;
}

export const CHARACTER_SELECT_COLUMNS = 6;

export function moveCharacterSelectGridIndex(
  index: number,
  direction: 'up' | 'down',
  itemCount: number,
  columns = CHARACTER_SELECT_COLUMNS
): number {
  return resolveGridFocusIndex(index, direction, itemCount, {
    columns,
    wrapY: true,
  });
}

export function createInitialAppShellState(): AppShellState {
  const characterIds = getReleaseRosterIds();
  return {
    player1SelectIndex: 0,
    player2SelectIndex: Math.min(1, characterIds.length - 1),
    characterSelectPhase: 1,
    stageNumber: 1,
    stageEncounterIndex: 0,
    stageEncounterWins: 0,
    stageRewardIndex: 0,
    selectedRewardItemId: null,
    campaignTrial: null,
    campaignUpgradeChoices: [],
    campaignUpgradeIndex: 0,
    campaignBusy: false,
    stageRewardPreviousLatch: false,
    stageRewardNextLatch: false,
    stageIntroTimerFrames: 0,
    roundEndTimerFrames: 0,
    latestResult: null,
    fightResolvedThisMatch: false,
    pendingSelection: {
      player1: characterIds[0] ?? 'camus',
      player2: characterIds[Math.min(1, characterIds.length - 1)] ?? 'machiavelli',
    },
    gameMode: 'vs',
    startMenuIndex: 0,
    storyMenuOpen: false,
    storyMenuIndex: 0,
    pauseMenuIndex: 0,
    settingsReturnScene: 'start',
    settings: {
      skipStageIntro: false,
      impactMotion: 'full',
      combatFlashes: 'full',
      spectatorDetail: 'tactical',
      menuTab: 'gameplay',
      selectedIndex: 0,
      keybindingPlayer: 1,
      keybindingEdit: null,
      bindings: {
        player1: resetBindingForPlayer(1),
        player2: resetBindingForPlayer(2),
      },
    },
  };
}

export function buildAppScenes(deps: BuildScenesDeps, appState: AppShellState): Scene[] {
  const releaseCharacterIds = (deps.getCharacterIdsList ?? getReleaseRosterIds)();
  const showcaseCharacterIds = (deps.getCharacterIdsList ?? getCharacterIds)();
  const getActiveCharacterIds = (): CharacterId[] =>
    appState.gameMode === 'ai-vs-ai' ? showcaseCharacterIds : releaseCharacterIds;
  const navigation = {
    start: createUiNavigationRepeater({
      directions: ['up', 'down'],
      initialDelay: 18,
      repeatInterval: 5,
      mode: 'dominant',
    }),
    startFocus: createIndexedGridFocus({
      items: ['versus', 'showcase', 'stage', 'settings'].map((id) => ({ id })),
      columns: 1,
      initialIndex: appState.startMenuIndex,
      wrapY: true,
    }),
    settingsRows: createUiNavigationRepeater({
      directions: ['up', 'down'],
      initialDelay: 18,
      repeatInterval: 5,
      mode: 'dominant',
    }),
    settingsFocus: createIndexedGridFocus({
      items: Array.from({ length: getSettingsRowCount(appState.settings) }, (_, index) => ({
        id: `${appState.settings.menuTab}:${index}`,
      })),
      columns: 1,
      initialIndex: appState.settings.selectedIndex,
      wrapY: true,
    }),
    settingsTabs: createUiNavigationRepeater({
      directions: ['left', 'right'],
      initialDelay: 0,
      repeatInterval: 0,
      mode: 'dominant',
    }),
    character: createUiNavigationRepeater({
      directions: ['left', 'right', 'up', 'down'],
      initialDelay: 14,
      repeatInterval: 4,
      mode: 'dominant',
    }),
    characterFocus: createIndexedGridFocus({
      items: getActiveCharacterIds().map((id) => ({ id })),
      columns: CHARACTER_SELECT_COLUMNS,
      initialIndex: appState.player1SelectIndex,
      horizontalMode: 'sequence',
      wrapX: true,
      wrapY: true,
    }),
  };

  // Create shared update context
  const createUpdateContext = (): SceneUpdateContext => ({
    appState,
    input: deps.getLatestInput(),
    transitionTo: deps.transitionTo,
    fightRuntime: deps.fightRuntime,
    navigation,
    ...(deps.onSettingsChanged && { onSettingsChanged: deps.onSettingsChanged }),
  });

  return [
    createScene('loading', {
      render: (ctx) => {
        renderLoading(ctx);
      },
    }),
    createScene('start', {
      enter: () => {
        appState.latestResult = null;
        appState.storyMenuOpen = false;
        navigation.start.reset();
        appState.stageRewardNextLatch = false;
      },
      update: () => {
        updateStartScene(createUpdateContext());
      },
      render: (ctx) => {
        renderMainMenu(ctx, appState.startMenuIndex);
        if (appState.storyMenuOpen) {
          transientMenuRenderers?.renderStoryResumeMenu(ctx, appState.storyMenuIndex);
        }
      },
    }),
    createScene('settings', {
      enter: async () => {
        navigation.settingsRows.reset();
        navigation.settingsTabs.reset();
        await loadSettingsScreenRenderers();
      },
      update: () => {
        updateSettingsScene(createUpdateContext());
      },
      render: (ctx) => {
        settingsScreenRenderers?.renderSettings(ctx, appState.settings);
      },
    }),
    createScene('character-select', {
      enter: () => {
        appState.characterSelectPhase = 1;
        const activeCharacterIds = getActiveCharacterIds();
        const lastIndex = Math.max(0, activeCharacterIds.length - 1);
        appState.player1SelectIndex = Math.min(appState.player1SelectIndex, lastIndex);
        appState.player2SelectIndex = Math.min(appState.player2SelectIndex, lastIndex);
        navigation.character.reset();
      },
      update: () => {
        updateCharacterSelectScene(createUpdateContext(), getActiveCharacterIds());
      },
      render: (ctx) => {
        const characterIds = getActiveCharacterIds();
        renderCharacterSelect(
          ctx,
          characterIds,
          appState.player1SelectIndex,
          appState.player2SelectIndex,
          appState.characterSelectPhase,
          appState.gameMode
        );
      },
    }),
    createScene('stage-intro', {
      enter: () => {
        appState.stageIntroTimerFrames = appState.settings.skipStageIntro ? 0 : 75;
      },
      update: () => {
        updateStageIntroScene(createUpdateContext());
      },
      render: (ctx) => {
        const encounter = getStageOneEncounter(appState.stageEncounterIndex);
        renderStageIntro(ctx, {
          stageNumber: appState.stageNumber,
          stageName: STAGE_ONE.name,
          tagline: STAGE_ONE.tagline,
          wave: encounter.wave,
          waveCount: STAGE_ONE_ENCOUNTERS.length,
          encounterTitle: encounter.title,
          playerCharacterId: appState.pendingSelection.player1,
          playerName: getCharacter(appState.pendingSelection.player1).name,
          enemyCharacterId: encounter.enemyCharacterId,
          enemyName: getCharacter(encounter.enemyCharacterId).name,
          enemyArchetypes: encounter.enemyArchetypes,
          note: encounter.note,
          aiDifficulty: encounter.aiDifficulty,
          modeLabel: encounter.mode.label,
          modeDescription: encounter.mode.description,
          ruleSummary: encounter.mode.ruleSummary,
        });
      },
    }),
    createScene('fight', {
      enter: async (params) => {
        if (params?.resume === true) {
          deps.fightRuntime.resume();
          return;
        }
        appState.fightResolvedThisMatch = false;
        appState.roundEndTimerFrames = 0;
        const encounter = getStageOneEncounter(appState.stageEncounterIndex);
        const campaignStats =
          appState.gameMode === 'stage'
            ? (await loadCampaignRuntime()).getLiveCampaignFighterStats()
            : null;
        deps.fightRuntime.reset(appState.pendingSelection, {
          ...(appState.gameMode === 'ai-vs-ai' ? { player1AIDifficulty: 'medium' as const } : {}),
          player2AIDifficulty: appState.gameMode === 'stage' ? encounter.aiDifficulty : 'medium',
          ...(campaignStats ? { player1Stats: campaignStats } : {}),
          ...(appState.gameMode === 'stage'
            ? { fightRules: encounter.mode.fightRules }
            : appState.gameMode === 'ai-vs-ai'
              ? { fightRules: AI_SHOWCASE_FIGHT_RULES }
              : {}),
        });
      },
      update: (deltaTime) => {
        updateFightScene(createUpdateContext(), deltaTime);
      },
      render: (ctx) => {
        deps.fightRuntime.render(ctx, {
          theme: appState.gameMode === 'stage' ? 'babylon' : 'neon_arena',
          encounterIndex: appState.stageEncounterIndex,
          ...deps.getFightPresentationOverrides?.(),
        });
        if (appState.gameMode === 'stage') {
          const encounter = getStageOneEncounter(appState.stageEncounterIndex);
          renderStageProgress(ctx, {
            stageNumber: appState.stageNumber,
            stageName: STAGE_ONE.name,
            wave: encounter.wave,
            waveCount: STAGE_ONE_ENCOUNTERS.length,
            modeLabel: encounter.mode.label,
          });
        } else if (appState.gameMode === 'ai-vs-ai') {
          const state = deps.fightRuntime.getState();
          renderAiShowcaseStatus(ctx, {
            player1Name: getCharacter(appState.pendingSelection.player1).name,
            player2Name: getCharacter(appState.pendingSelection.player2).name,
            detail: appState.settings.spectatorDetail,
            player1Action: deps.fightRuntime.getPlayer1AIAction(),
            player2Action: deps.fightRuntime.getPlayer2AIAction(),
            player1AttackId: state?.player1.currentAttack?.id ?? null,
            player2AttackId: state?.player2.currentAttack?.id ?? null,
            player1ChainIndex: state?.player1.attackChainIndex ?? 0,
            player2ChainIndex: state?.player2.attackChainIndex ?? 0,
            player1Energy: state?.player1.specialState.currentEnergy ?? 0,
            player2Energy: state?.player2.specialState.currentEnergy ?? 0,
          });
        }
      },
    }),
    createScene('trial', {
      enter: () => {
        appState.stageRewardPreviousLatch = false;
        appState.stageRewardNextLatch = false;
        preloadCampaignRewardRenderers();
      },
      update: () => {
        updateTrialScene(createUpdateContext());
      },
      render: (ctx) => {
        const renderers = campaignRewardRenderers;
        const trial = appState.campaignTrial;
        if (!renderers || !trial) {
          renderLoading(ctx);
          return;
        }
        renderers.renderCampaignTrial(
          ctx,
          STAGE_ONE_REWARD_IDS,
          appState.stageRewardIndex,
          trial.prompt,
          trial.options.map(({ text, stance }) => ({ text, stance }))
        );
      },
    }),
    createScene('upgrade', {
      enter: () => {
        appState.stageRewardPreviousLatch = false;
        appState.stageRewardNextLatch = false;
        preloadCampaignRewardRenderers();
      },
      update: () => {
        updateUpgradeScene(createUpdateContext());
      },
      render: (ctx) => {
        const renderers = campaignRewardRenderers;
        if (!renderers) {
          renderLoading(ctx);
          return;
        }
        renderers.renderCampaignUpgrade(
          ctx,
          appState.selectedRewardItemId,
          appState.campaignUpgradeChoices,
          appState.campaignUpgradeIndex
        );
      },
    }),
    createScene('pause', {
      enter: async () => {
        deps.fightRuntime.pause();
        appState.pauseMenuIndex = 0;
        appState.stageRewardPreviousLatch = false;
        appState.stageRewardNextLatch = false;
        await loadTransientMenuRenderers();
      },
      update: () => {
        updatePauseScene(createUpdateContext());
      },
      render: (ctx) => {
        transientMenuRenderers?.renderPauseMenu(ctx, appState.pauseMenuIndex, appState.gameMode);
      },
    }),
    createScene('results', {
      update: () => {
        updateResultsScene(createUpdateContext());
      },
      render: (ctx) => {
        const player1 = getCharacter(appState.pendingSelection.player1);
        const player2 = getCharacter(appState.pendingSelection.player2);
        renderResults(ctx, appState.latestResult, {
          gameMode: appState.gameMode,
          player1Name: player1.name,
          player2Name: player2.name,
          stageNumber: appState.stageNumber,
          stageEncounterIndex: appState.stageEncounterIndex,
          stageEncounterWins: appState.stageEncounterWins,
          stageEncounterCount: STAGE_ONE_ENCOUNTERS.length,
        });
      },
    }),
  ];
}
