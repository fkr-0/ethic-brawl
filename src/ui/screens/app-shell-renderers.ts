import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/app/config';
import type { CharacterId } from '@/content/characters/character-data';
import type { StoryStageId } from '@/content/stages/story-stage-data';
import { getStoryStageThumbnailUrl } from '@/content/stages/story-stage-assets';
import { getCharacter } from '@/content/characters/character-data';
import { getEnemyVisual } from '@/content/enemies/enemy-visual-data';

import { PLAYER1_BINDINGS, PLAYER2_BINDINGS, type InputBinding, type PlayerInput } from '@/core';
import {
  getAtlasFrame,
  getCharacterAnimationMap,
  getStateClip,
  renderSpriteFrame,
} from '@/render/sprites/runtime';
import {
  ARCADE_UI_FONT,
  ETHIC_UI,
  drawArcadeBackdrop,
  drawArcadeCommandBar,
  drawArcadeMenuRow,
  drawArcadePanel,
  drawArcadeScreenTitle,
  drawArcadeTextBlock,
} from '@/ui/arcade-ui';
import type { ArcadeCommandAction } from '@/ui/arcade-ui';

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  return drawArcadeTextBlock(ctx, {
    x,
    y,
    width: maxWidth,
    text,
    lineHeight,
    maxLines,
    font: ctx.font,
    align: ctx.textAlign,
    baseline: ctx.textBaseline,
    color: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : ETHIC_UI.text,
  }).height;
}

function command(id: string, label: string, keyboard: string, priority = 0): ArcadeCommandAction {
  return { id, label, inputs: { keyboard }, priority };
}

function renderCharacterSpritePreview(
  ctx: CanvasRenderingContext2D,
  characterId: CharacterId,
  centerX: number,
  baselineY: number,
  maxWidth: number,
  maxHeight: number,
  opacity = 1,
  flipX = false
): boolean {
  const animMap = getCharacterAnimationMap(characterId);
  if (!animMap?.atlas) return false;
  const idleClip = getStateClip(animMap, 'idle');
  const clipFrame = idleClip?.frames[0];
  if (!clipFrame) return false;
  const atlasFrame = getAtlasFrame(animMap, clipFrame);
  if (!atlasFrame) return false;
  const scale = Math.min(maxWidth / atlasFrame.frameWidth, maxHeight / atlasFrame.frameHeight);
  return renderSpriteFrame(ctx, animMap.atlas, atlasFrame, centerX, baselineY, {
    flipX,
    opacity,
    scale,
  });
}

export function renderLoading(ctx: CanvasRenderingContext2D): void {
  drawArcadeBackdrop(ctx);
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 180,
    y: CANVAS_HEIGHT / 2 - 54,
    width: 360,
    height: 108,
    strong: true,
    label: 'System boot',
  });
  ctx.font = `800 22px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.accent;
  ctx.textAlign = 'center';
  ctx.fillText('INITIALIZING...', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 10);
}

export function renderMainMenu(ctx: CanvasRenderingContext2D, selectedIndex: number): void {
  const options = [
    'VERSUS // LOCAL',
    'AI VS AI // SHOWCASE',
    'STORY // BABYLON',
    'SETTINGS',
    'TRAINING // PRACTICE',
  ];
  const descriptions = [
    'Two players · 13 release fighters · authored command kits',
    '18 runtime fighters · autonomous animation lab',
    '13 release fighters · 3 encounters · stable checkpoints',
    'Gameplay, accessibility, and remappable controls',
    '13 release fighters · Training Box · live drills and sparring AI',
  ];
  drawArcadeBackdrop(ctx);
  drawArcadeScreenTitle(ctx, {
    eyebrow: 'Session routing // choose deployment mode',
    title: 'Ethic Brawl',
    subtitle: 'Select dispute protocol',
    y: 18,
    titleSize: 42,
  });

  const panelX = CANVAS_WIDTH / 2 - 230;
  const panelY = 130;
  drawArcadePanel(ctx, {
    x: panelX,
    y: panelY,
    width: 460,
    height: 344,
    strong: true,
    label: 'Mode routing',
  });
  for (let i = 0; i < options.length; i++) {
    const active = i === selectedIndex;
    const label = options[i] ?? '';
    drawArcadeMenuRow(ctx, label, panelX + 18, panelY + 36 + i * 48, 424, active);
  }
  ctx.font = `12px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(descriptions[selectedIndex] ?? '', CANVAS_WIDTH / 2, panelY + 322);

  drawArcadeCommandBar(ctx, [
    command('navigate', 'navigate', 'W / S', 10),
    command('confirm', 'confirm', 'Enter', 9),
    command('help', 'controls', 'Shift + /'),
  ]);
}

export interface StageIntroViewModel {
  stageId: StoryStageId;
  stageNumber: number;
  stageName: string;
  tagline: string;
  wave: number;
  waveCount: number;
  encounterTitle: string;
  playerCharacterId: CharacterId;
  playerName: string;
  enemyCharacterId: CharacterId;
  enemyName: string;
  enemyArchetypes: readonly string[];
  note: string;
  aiDifficulty: 'easy' | 'medium' | 'hard';
  modeLabel: string;
  modeDescription: string;
  ruleSummary: string;
}

const stageThumbnailImageCache = new Map<string, HTMLImageElement>();

function getStageThumbnailImage(stageId: StoryStageId): HTMLImageElement | null {
  const url = getStoryStageThumbnailUrl(stageId);
  if (!url || typeof Image === 'undefined') return null;
  let image = stageThumbnailImageCache.get(url);
  if (!image) {
    image = new Image();
    image.decoding = 'async';
    image.src = url;
    stageThumbnailImageCache.set(url, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

export function renderStageIntro(ctx: CanvasRenderingContext2D, stage: StageIntroViewModel): void {
  const enemy = getCharacter(stage.enemyCharacterId);
  const player = getCharacter(stage.playerCharacterId);
  const background = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  background.addColorStop(0, '#080511');
  background.addColorStop(0.58, '#18102B');
  background.addColorStop(1, '#2B1822');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const thumbnail = getStageThumbnailImage(stage.stageId);
  if (thumbnail) {
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.drawImage(thumbnail, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.fillStyle = 'rgba(8, 5, 17, 0.48)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = player.colors.primary;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(430, 0);
  ctx.lineTo(290, CANVAS_HEIGHT);
  ctx.lineTo(0, CANVAS_HEIGHT);
  ctx.fill();
  ctx.fillStyle = enemy.colors.primary;
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH - 430, 0);
  ctx.lineTo(CANVAS_WIDTH, 0);
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.lineTo(CANVAS_WIDTH - 290, CANVAS_HEIGHT);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.font = 'bold 19px "Courier New", monospace';
  ctx.fillStyle = '#FF9F1C';
  ctx.fillText(
    `STAGE ${stage.stageNumber} · WAVE ${stage.wave}/${stage.waveCount}`,
    CANVAS_WIDTH / 2,
    42
  );
  ctx.font = 'bold 42px "Courier New", monospace';
  ctx.fillStyle = '#00F5FF';
  ctx.fillText(stage.stageName.toUpperCase(), CANVAS_WIDTH / 2, 88);
  ctx.font = '17px "Courier New", monospace';
  ctx.fillStyle = '#B8A9C9';
  ctx.fillText(stage.tagline, CANVAS_WIDTH / 2, 116);
  ctx.font = '10px "Courier New", monospace';
  ctx.fillStyle = '#817597';
  drawWrappedText(ctx, stage.modeDescription, CANVAS_WIDTH / 2, 133, 410, 12, 2);

  renderCharacterSpritePreview(ctx, stage.playerCharacterId, 210, 406, 210, 250, 1, false);
  renderCharacterSpritePreview(ctx, stage.enemyCharacterId, 750, 406, 210, 250, 1, true);

  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillStyle = player.colors.primary;
  ctx.fillText(stage.playerName.toUpperCase(), 210, 446);
  ctx.font = '11px "Courier New", monospace';
  ctx.fillStyle = player.colors.accent;
  ctx.fillText(player.subtitle.toUpperCase(), 210, 464);

  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillStyle = enemy.colors.primary;
  ctx.fillText(stage.enemyName.toUpperCase(), 750, 446);
  ctx.font = '11px "Courier New", monospace';
  ctx.fillStyle = enemy.colors.accent;
  ctx.fillText(enemy.subtitle.toUpperCase(), 750, 464);

  drawArcadePanel(ctx, {
    x: 340,
    y: 152,
    width: 280,
    height: 280,
    accent: ETHIC_UI.warning,
    strong: true,
    label: 'Encounter terms',
  });

  ctx.font = 'bold 25px "Courier New", monospace';
  ctx.fillStyle = '#FF00FF';
  drawWrappedText(ctx, stage.encounterTitle.toUpperCase(), CANVAS_WIDTH / 2, 196, 240, 30, 2);
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('VS', CANVAS_WIDTH / 2, 270);
  const archetypeVisuals = stage.enemyArchetypes
    .map((id) => getEnemyVisual(id))
    .filter((visual) => visual !== null);
  archetypeVisuals.forEach((visual, index) => {
    const badgeWidth = 72;
    const gap = 6;
    const rowWidth = archetypeVisuals.length * badgeWidth + (archetypeVisuals.length - 1) * gap;
    const x = CANVAS_WIDTH / 2 - rowWidth / 2 + index * (badgeWidth + gap);
    ctx.fillStyle = '#120C20';
    ctx.fillRect(x, 296, badgeWidth, 34);
    ctx.strokeStyle = visual.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 296, badgeWidth, 34);
    ctx.font = 'bold 8px "Courier New", monospace';
    ctx.fillStyle = visual.accent;
    ctx.textAlign = 'center';
    drawWrappedText(
      ctx,
      visual.label.toUpperCase(),
      x + badgeWidth / 2,
      309,
      badgeWidth - 8,
      10,
      2
    );
  });
  ctx.fillStyle =
    stage.aiDifficulty === 'hard'
      ? '#FF073A'
      : stage.aiDifficulty === 'medium'
        ? '#FF9F1C'
        : '#39FF14';
  ctx.fillText(`THREAT: ${stage.aiDifficulty.toUpperCase()}`, CANVAS_WIDTH / 2, 358);
  ctx.fillStyle = '#B8A9C9';
  drawWrappedText(ctx, stage.note, CANVAS_WIDTH / 2, 382, 240, 16, 2);

  ctx.font = 'bold 12px "Courier New", monospace';
  ctx.fillStyle = '#00F5FF';
  ctx.fillText(stage.modeLabel.toUpperCase(), CANVAS_WIDTH / 2, 414);
  ctx.font = '10px "Courier New", monospace';
  ctx.fillStyle = '#FF9F1C';
  ctx.fillText(stage.ruleSummary.toUpperCase(), CANVAS_WIDTH / 2, 430);

  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('CONFIRM TO FIGHT', CANVAS_WIDTH / 2, 474);
  ctx.font = '11px "Courier New", monospace';
  ctx.fillStyle = '#817597';
  ctx.fillText(
    'The placard is propaganda. The fists are unfortunately real.',
    CANVAS_WIDTH / 2,
    506
  );
}

export function renderStageProgress(
  ctx: CanvasRenderingContext2D,
  stage: Pick<StageIntroViewModel, 'stageNumber' | 'stageName' | 'wave' | 'waveCount' | 'modeLabel'>
): void {
  ctx.save();
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 190,
    y: CANVAS_HEIGHT - 56,
    width: 380,
    height: 40,
    accent: ETHIC_UI.warning,
    strong: true,
  });
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px "Courier New", monospace';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(
    `STAGE ${stage.stageNumber}: ${stage.stageName.toUpperCase()} · ${stage.modeLabel.toUpperCase()} · WAVE ${stage.wave}/${stage.waveCount}`,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT - 25
  );
  ctx.restore();
}

function formatBindingKeys(keys: string[]): string {
  return keys
    .map((key) =>
      key
        .replace(/^Key/, '')
        .replace(/^Arrow/, '')
        .replace(/^Numpad/, 'Num')
        .replace('Backspace', 'Bksp')
        .replace('Escape', 'Esc')
    )
    .join(' / ');
}

export function renderHelpOverlay(
  ctx: CanvasRenderingContext2D,
  bindings: { player1: InputBinding; player2: InputBinding } = {
    player1: PLAYER1_BINDINGS,
    player2: PLAYER2_BINDINGS,
  }
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 5, 16, 0.88)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawArcadePanel(ctx, {
    x: 72,
    y: 38,
    width: CANVAS_WIDTH - 144,
    height: CANVAS_HEIGHT - 88,
    accent: ETHIC_UI.accent,
    strong: true,
    label: 'Input reference',
  });

  ctx.fillStyle = ETHIC_UI.text;
  ctx.textAlign = 'center';
  ctx.font = `900 32px ${ARCADE_UI_FONT}`;
  ctx.fillText('KEYBINDINGS', CANVAS_WIDTH / 2, 72);
  ctx.font = `12px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText('LIVE PROFILE // THIS PANEL REFLECTS YOUR CURRENT REMAPS', CANVAS_WIDTH / 2, 102);

  const rows: Array<{ label: string; p1: string; p2: string }> = [
    {
      label: 'Move Left',
      p1: formatBindingKeys(bindings.player1.keys.get('moveLeft') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('moveLeft') ?? []),
    },
    {
      label: 'Move Right',
      p1: formatBindingKeys(bindings.player1.keys.get('moveRight') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('moveRight') ?? []),
    },
    {
      label: 'Move Up/Down',
      p1: `${formatBindingKeys(bindings.player1.keys.get('moveUp') ?? [])} / ${formatBindingKeys(bindings.player1.keys.get('moveDown') ?? [])}`,
      p2: `${formatBindingKeys(bindings.player2.keys.get('moveUp') ?? [])} / ${formatBindingKeys(bindings.player2.keys.get('moveDown') ?? [])}`,
    },
    {
      label: 'Jump',
      p1: formatBindingKeys(bindings.player1.keys.get('jump') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('jump') ?? []),
    },
    {
      label: 'Attack',
      p1: formatBindingKeys(bindings.player1.keys.get('attack') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('attack') ?? []),
    },
    {
      label: 'Block',
      p1: formatBindingKeys(bindings.player1.keys.get('block') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('block') ?? []),
    },
    {
      label: 'Special',
      p1: formatBindingKeys(bindings.player1.keys.get('special') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('special') ?? []),
    },
    {
      label: 'Confirm / Cancel',
      p1: `${formatBindingKeys(bindings.player1.keys.get('confirm') ?? [])} / ${formatBindingKeys(bindings.player1.keys.get('cancel') ?? [])}`,
      p2: `${formatBindingKeys(bindings.player2.keys.get('confirm') ?? [])} / ${formatBindingKeys(bindings.player2.keys.get('cancel') ?? [])}`,
    },
    {
      label: 'Pause',
      p1: formatBindingKeys(bindings.player1.keys.get('pause') ?? []),
      p2: formatBindingKeys(bindings.player2.keys.get('pause') ?? []),
    },
  ];

  const leftX = 130;
  const topY = 150;
  const rowHeight = 34;
  ctx.textAlign = 'left';
  ctx.font = `800 16px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = '#00F5FF';
  ctx.fillText('ACTION', leftX, topY);
  ctx.fillStyle = '#39FF14';
  ctx.fillText('PLAYER 1', leftX + 260, topY);
  ctx.fillStyle = '#FF9F1C';
  ctx.fillText('PLAYER 2', leftX + 490, topY);

  ctx.font = `15px ${ARCADE_UI_FONT}`;
  rows.forEach((row, index) => {
    const y = topY + 28 + index * rowHeight;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(row.label, leftX, y);
    ctx.fillStyle = '#39FF14';
    ctx.fillText(row.p1, leftX + 260, y);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillText(row.p2, leftX + 490, y);
  });

  drawArcadeCommandBar(ctx, [command('close', 'close controls', 'Shift + /', 10)], 'keyboard', {
    y: CANVAS_HEIGHT - 50,
  });

  ctx.restore();
}

export function renderInputPanels(
  ctx: CanvasRenderingContext2D,
  player1: PlayerInput,
  player2: PlayerInput
): void {
  const actions: Array<{ key: keyof PlayerInput; label: string }> = [
    { key: 'moveLeft', label: 'L' },
    { key: 'moveRight', label: 'R' },
    { key: 'moveUp', label: 'U' },
    { key: 'moveDown', label: 'D' },
    { key: 'jump', label: 'JMP' },
    { key: 'attack', label: 'ATK' },
    { key: 'block', label: 'BLK' },
    { key: 'special', label: 'SPC' },
  ];

  const drawPanel = (
    x: number,
    y: number,
    title: string,
    color: string,
    input: PlayerInput
  ): void => {
    ctx.fillStyle = 'rgba(10, 8, 22, 0.78)';
    ctx.fillRect(x, y, 212, 86);
    ctx.strokeStyle = `${color}AA`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 212, 86);

    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.fillText(title, x + 8, y + 16);

    for (let i = 0; i < actions.length; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const cellX = x + 8 + col * 50;
      const cellY = y + 24 + row * 28;
      const action = actions[i];
      if (!action) continue;
      const lit = Boolean(input[action.key]);
      ctx.fillStyle = lit ? color : '#2B2740';
      ctx.fillRect(cellX, cellY, 44, 22);
      ctx.strokeStyle = lit ? '#FFFFFF' : '#5A5470';
      ctx.lineWidth = 1;
      ctx.strokeRect(cellX, cellY, 44, 22);
      ctx.fillStyle = lit ? '#080714' : '#C8C2DA';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(action.label, cellX + 22, cellY + 14);
    }
  };

  drawPanel(20, CANVAS_HEIGHT - 110, 'P1 INPUT', '#39FF14', player1);
  drawPanel(CANVAS_WIDTH - 232, CANVAS_HEIGHT - 110, 'P2 INPUT', '#FF9F1C', player2);
}

export function renderDebugInfo(
  ctx: CanvasRenderingContext2D,
  fps: number,
  frameCount: number
): void {
  ctx.font = '12px "Courier New", monospace';
  ctx.fillStyle = '#39FF14';
  ctx.textAlign = 'right';
  ctx.fillText(`FPS: ${fps} | Frame: ${frameCount}`, CANVAS_WIDTH - 10, 20);
}
