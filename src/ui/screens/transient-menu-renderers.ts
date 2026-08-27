import type { GameMode } from '@/app/app-shell/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/app/config';
import type { PlayerInput } from '@/core';
import {
  ARCADE_UI_FONT,
  ETHIC_UI,
  drawArcadeCommandBar,
  drawArcadeMenuRow,
  drawArcadePanel,
} from '@/ui/arcade-ui';
import type { ArcadeCommandAction } from '@/ui/arcade-ui';

function command(id: string, label: string, keyboard: string, priority = 0): ArcadeCommandAction {
  return { id, label, inputs: { keyboard }, priority };
}

interface TransientMenuState {
  storyMenuIndex: number;
  pauseMenuIndex: number;
  stageRewardPreviousLatch: boolean;
  stageRewardNextLatch: boolean;
}

export function updateStoryMenu(
  state: TransientMenuState,
  input: PlayerInput
): 'cancel' | 'resume' | 'new-run' | null {
  if ((input.moveUp || input.moveDown) && !state.stageRewardNextLatch) {
    state.storyMenuIndex = state.storyMenuIndex === 0 ? 1 : 0;
    state.stageRewardNextLatch = true;
  }
  if (!input.moveUp && !input.moveDown) state.stageRewardNextLatch = false;
  if (input.cancel || input.pause) return 'cancel';
  if (!input.confirm && !input.attackPressed) return null;
  return state.storyMenuIndex === 1 ? 'new-run' : 'resume';
}

export function updatePauseMenu(
  state: TransientMenuState,
  input: PlayerInput
): 'resume' | 'settings' | 'menu' | null {
  if (input.moveUp && !state.stageRewardPreviousLatch) {
    state.pauseMenuIndex = (state.pauseMenuIndex + 2) % 3;
    state.stageRewardPreviousLatch = true;
  }
  if (!input.moveUp) state.stageRewardPreviousLatch = false;
  if (input.moveDown && !state.stageRewardNextLatch) {
    state.pauseMenuIndex = (state.pauseMenuIndex + 1) % 3;
    state.stageRewardNextLatch = true;
  }
  if (!input.moveDown) state.stageRewardNextLatch = false;
  if (!input.confirm) return null;
  return state.pauseMenuIndex === 0 ? 'resume' : state.pauseMenuIndex === 1 ? 'settings' : 'menu';
}

export function renderStoryResumeMenu(ctx: CanvasRenderingContext2D, selectedIndex: number): void {
  const panelX = CANVAS_WIDTH / 2 - 230;
  const panelY = 130;
  ctx.fillStyle = 'rgba(8, 5, 16, 0.94)';
  ctx.fillRect(panelX - 24, panelY + 26, 508, 252);
  drawArcadePanel(ctx, {
    x: panelX - 6,
    y: panelY + 42,
    width: 472,
    height: 220,
    accent: ETHIC_UI.warning,
    strong: true,
    label: 'Resumable Babylon run detected',
  });
  ctx.font = `800 13px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.textAlign = 'center';
  ctx.fillText(
    'Choose deliberately. Opening New Run does not overwrite the save yet.',
    CANVAS_WIDTH / 2,
    panelY + 82
  );
  drawArcadeMenuRow(ctx, 'RESUME SAVED RUN', panelX + 18, panelY + 112, 424, selectedIndex === 0);
  drawArcadeMenuRow(ctx, 'START NEW RUN', panelX + 18, panelY + 166, 424, selectedIndex === 1);
  ctx.font = `11px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(
    'A new checkpoint is written only after you confirm a fighter.',
    CANVAS_WIDTH / 2,
    panelY + 238
  );
  drawArcadeCommandBar(ctx, [
    command('navigate', 'choose', 'W / S', 10),
    command('confirm', 'confirm', 'Enter', 9),
    command('cancel', 'back', 'Cancel'),
  ]);
}

export function renderPauseMenu(
  ctx: CanvasRenderingContext2D,
  selectedIndex: number,
  gameMode: GameMode
): void {
  ctx.fillStyle = 'rgba(26, 10, 46, 0.8)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 230,
    y: CANVAS_HEIGHT / 2 - 150,
    width: 460,
    height: 300,
    accent: ETHIC_UI.accentAlt,
    strong: true,
    label: 'Simulation held',
  });

  ctx.font = 'bold 48px "Courier New", monospace';
  ctx.fillStyle = '#FF00FF';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 92);

  const rows = [
    'RESUME FIGHT',
    'SETTINGS // CONTROLS',
    gameMode === 'stage' ? 'ABANDON STORY RUN' : 'RETURN TO MAIN MENU',
  ];
  rows.forEach((label, index) => {
    drawArcadeMenuRow(
      ctx,
      label,
      CANVAS_WIDTH / 2 - 190,
      CANVAS_HEIGHT / 2 - 48 + index * 54,
      380,
      selectedIndex === index
    );
  });
  drawArcadeCommandBar(ctx, [
    command('navigate', 'navigate', 'W / S', 10),
    command('confirm', 'select', 'Confirm', 9),
    command('resume', 'resume', 'Esc / Cancel'),
    command('help', 'controls', 'Shift + /'),
  ]);
}
