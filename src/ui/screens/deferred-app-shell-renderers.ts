import type { FightOutcomeSummary, GameMode } from '@/app/app-shell/types';
import { CANVAS_WIDTH } from '@/app/config';
import {
  type CharacterId,
  getCharacter,
  getCharacterNormalChain,
} from '@/content/characters/character-data';
import { getSpecialsForCharacter } from '@/content/specials/special-data';
import type { LocalVersusRecordUpdate } from '@/core/storage/persistence';
import { commandSlotToLabel } from '@/game/fight/command-input';
import { getCharacterMoveKit } from '@/game/specials/roster-moves';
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
  drawArcadeChip,
  drawArcadeCommandBar,
  drawArcadeMeter,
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

export function renderCharacterSelect(
  ctx: CanvasRenderingContext2D,
  characterIds: CharacterId[],
  player1SelectIndex: number,
  player2SelectIndex: number,
  phase: 1 | 2,
  gameMode: GameMode = 'vs'
): void {
  drawArcadeBackdrop(ctx);

  const title =
    gameMode === 'stage'
      ? 'SELECT YOUR PHILOSOPHER — BABYLON'
      : gameMode === 'training'
        ? 'SELECT PRACTICE FIGHTER'
        : gameMode === 'ai-vs-ai'
          ? phase === 1
            ? 'SELECT AI FIGHTER 1'
            : 'SELECT AI FIGHTER 2'
          : phase === 1
            ? 'SELECT PLAYER 1'
            : 'SELECT PLAYER 2';
  const subtitle =
    gameMode === 'stage'
      ? `${characterIds.length} release fighters · 3 encounters · checkpoints`
      : gameMode === 'training'
        ? `${characterIds.length} release fighters · Training Box · live command kits`
        : gameMode === 'ai-vs-ai'
          ? `${characterIds.length} runtime fighters · autonomous laboratory`
          : phase === 1
            ? 'Lock the first doctrine profile'
            : 'Lock the opposing doctrine profile';
  drawArcadeScreenTitle(ctx, {
    eyebrow:
      gameMode === 'stage'
        ? 'Campaign uplink // route selection'
        : gameMode === 'training'
          ? 'Practice routing // learn from live combat truth'
          : gameMode === 'ai-vs-ai'
            ? 'Autonomous review // developer runtime roster lab'
            : 'Local versus // fighter routing',
    title,
    subtitle,
    y: 8,
    titleSize: 27,
    accent:
      gameMode === 'stage'
        ? ETHIC_UI.warning
        : gameMode === 'training'
          ? ETHIC_UI.accent
          : ETHIC_UI.accentAlt,
  });

  const columns = 6;
  const cardWidth = 96;
  const cardHeight = 104;
  const gapX = 8;
  const gapY = 10;
  const startX = 22;
  const startY = 86;
  const activeIndex = phase === 1 ? player1SelectIndex : player2SelectIndex;

  for (let i = 0; i < characterIds.length; i++) {
    const x = startX + (i % columns) * (cardWidth + gapX);
    const y = startY + Math.floor(i / columns) * (cardHeight + gapY);
    const characterId = characterIds[i];
    if (!characterId) continue;
    const character = getCharacter(characterId);
    const isActive = i === activeIndex;
    const isP1 = i === player1SelectIndex;
    const isP2 = i === player2SelectIndex;

    drawArcadePanel(ctx, {
      x,
      y,
      width: cardWidth,
      height: cardHeight,
      accent: isActive ? ETHIC_UI.text : character.colors.primary,
      strong: isActive,
    });

    if (isActive) {
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = character.colors.primary;
      ctx.fillRect(x + 5, y + 5, cardWidth - 10, cardHeight - 10);
      ctx.restore();
    }

    const accentColor = character.colors.primary;
    ctx.strokeStyle = isActive ? '#FFFFFF' : accentColor;
    ctx.lineWidth = isActive ? 4 : 2;
    ctx.strokeRect(x, y, cardWidth, cardHeight);

    const spriteRendered = renderCharacterSpritePreview(
      ctx,
      characterId,
      x + cardWidth / 2,
      y + 78,
      72,
      70,
      isActive ? 1 : 0.82
    );
    if (!spriteRendered) {
      ctx.fillStyle = accentColor;
      ctx.fillRect(x + 32, y + 20, 32, 56);
    }

    ctx.font = `800 10px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'center';
    ctx.fillText(character.name.toUpperCase().slice(0, 14), x + cardWidth / 2, y + cardHeight - 9);

    if (isP1) {
      drawArcadeChip(ctx, {
        x: x + 6,
        y: y + 6,
        width: 32,
        text: 'P1',
        accent: ETHIC_UI.accent,
        active: phase === 1,
      });
    }
    if (isP2 && gameMode === 'vs') {
      drawArcadeChip(ctx, {
        x: x + cardWidth - 6,
        y: y + 6,
        width: 32,
        text: 'P2',
        accent: ETHIC_UI.warning,
        active: phase === 2,
        align: 'right',
      });
    }
  }

  const selectedId = characterIds[activeIndex];
  if (selectedId) {
    const selected = getCharacter(selectedId);
    const panelX = 662;
    const panelY = 86;
    const panelWidth = 276;
    const panelHeight = 410;
    drawArcadePanel(ctx, {
      x: panelX,
      y: panelY,
      width: panelWidth,
      height: panelHeight,
      accent: selected.colors.primary,
      strong: true,
      label: 'Doctrine profile',
    });

    renderCharacterSpritePreview(ctx, selectedId, panelX + 58, panelY + 128, 102, 120);
    ctx.textAlign = 'left';
    ctx.font = `900 13px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = ETHIC_UI.text;
    ctx.fillText(selected.name.toUpperCase(), panelX + 112, panelY + 34);
    ctx.font = `750 10px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = selected.colors.accent;
    ctx.fillText(selected.subtitle.toUpperCase(), panelX + 112, panelY + 56);

    const stats = [
      ['POW', selected.baseStats.strength],
      ['DEF', selected.baseStats.defense],
      ['INT', selected.baseStats.intelligence],
      ['AGI', selected.baseStats.agility],
    ] as const;
    stats.forEach(([label, value], index) => {
      const y = panelY + 84 + index * 24;
      drawArcadeMeter(ctx, {
        x: panelX + 112,
        y,
        width: 140,
        height: 9,
        value,
        max: 10,
        accent: selected.colors.primary,
        label,
        valueLabel: `${value}/10`,
      });
    });

    const normalChain = getCharacterNormalChain(selected);
    ctx.font = `800 11px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = selected.colors.primary;
    ctx.fillText('NORMAL CHAIN', panelX + 18, panelY + 174);
    ctx.font = `10px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = '#D7CDE2';
    ctx.fillText(
      normalChain
        .map((attack) => attack.name)
        .join('  ›  ')
        .slice(0, 42),
      panelX + 18,
      panelY + 191
    );

    ctx.font = `800 11px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = selected.colors.primary;
    ctx.fillText('COMMAND MOVESET', panelX + 18, panelY + 216);
    const specials = getSpecialsForCharacter(selectedId).slice(0, 4);
    specials.forEach((move, index) => {
      const y = panelY + 236 + index * 20;
      ctx.font = `800 10px ${ARCADE_UI_FONT}`;
      ctx.fillStyle = selected.colors.accent;
      ctx.fillText(commandSlotToLabel(move.commandSlot), panelX + 18, y);
      ctx.font = `10px ${ARCADE_UI_FONT}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(move.displayName.toUpperCase().slice(0, 25), panelX + 92, y);
    });

    const moveKit = getCharacterMoveKit(selected);
    ctx.font = `900 9px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = '#39FF14';
    ctx.fillText(
      moveKit.grab ? `GRAB B+A · ${moveKit.grab.name.toUpperCase()}` : 'GRAB · NOT AUTHORED',
      panelX + 18,
      panelY + 312
    );
    ctx.fillStyle = '#FFD700';
    ctx.fillText(
      moveKit.superMove
        ? `SUPER B+S · ${moveKit.superMove.displayName.toUpperCase()} · ${moveKit.superMove.energyCost}`
        : 'SUPER · NOT AUTHORED',
      panelX + 18,
      panelY + 328
    );

    ctx.font = `900 12px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = selected.colors.accent;
    ctx.fillText(selected.gimmick.name.toUpperCase(), panelX + 18, panelY + 348);
    ctx.font = `10px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = '#B8A9C9';
    drawWrappedText(
      ctx,
      selected.gimmick.description,
      panelX + 18,
      panelY + 366,
      panelWidth - 36,
      14,
      2
    );
  }

  drawArcadeCommandBar(ctx, [
    command('choose', 'choose doctrine', 'D-Pad', 10),
    command(
      'confirm',
      gameMode === 'stage'
        ? 'enter Babylon'
        : gameMode === 'training'
          ? 'enter practice'
          : 'lock fighter',
      'Confirm',
      9
    ),
    command('cancel', 'back', 'Cancel'),
    command('help', 'controls', 'Shift + /'),
  ]);
}

export interface ResultsViewModel {
  gameMode: GameMode;
  player1Name: string;
  player2Name: string;
  stageNumber: number;
  stageEncounterIndex: number;
  stageEncounterWins: number;
  stageEncounterCount: number;
  resultsMenuIndex: number;
  versusRecord: LocalVersusRecordUpdate | null;
}

export function renderResults(
  ctx: CanvasRenderingContext2D,
  result: FightOutcomeSummary | null,
  view: ResultsViewModel
): void {
  drawArcadeBackdrop(ctx);
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 280,
    y: 88,
    width: 560,
    height: 370,
    accent: result?.winner === 1 ? ETHIC_UI.accent : ETHIC_UI.danger,
    strong: true,
    label: 'Verdict ledger',
  });

  const stageDefeat = view.gameMode === 'stage' && result?.winner === 2;
  const aborted = result === null;
  const stageCleared =
    view.gameMode === 'stage' &&
    !aborted &&
    !stageDefeat &&
    view.stageEncounterWins >= view.stageEncounterCount;
  const winnerName = result?.winner === 2 ? view.player2Name : view.player1Name;
  const aiShowcase = view.gameMode === 'ai-vs-ai';
  const localVersus = view.gameMode === 'vs';

  ctx.font = 'bold 48px "Courier New", monospace';
  ctx.fillStyle = aborted
    ? '#B8A9C9'
    : stageDefeat
      ? '#FF073A'
      : stageCleared
        ? '#39FF14'
        : '#FF00FF';
  ctx.textAlign = 'center';
  ctx.fillText(
    aborted
      ? 'MATCH ABORTED'
      : stageDefeat
        ? 'DEFEAT'
        : stageCleared
          ? 'BABYLON CLEARED'
          : aiShowcase
            ? 'AI REVIEW COMPLETE'
            : 'VICTORY',
    CANVAS_WIDTH / 2,
    140
  );

  ctx.font = '24px "Courier New", monospace';
  ctx.fillStyle = '#00F5FF';
  ctx.fillText(
    aborted ? 'NO VERDICT REACHED' : `${winnerName.toUpperCase()} PREVAILS`,
    CANVAS_WIDTH / 2,
    205
  );

  if (view.gameMode === 'stage') {
    ctx.font = '16px "Courier New", monospace';
    ctx.fillStyle = '#FF9F1C';
    ctx.fillText(
      `STAGE ${Math.max(1, view.stageNumber - (stageCleared ? 1 : 0))} · WAVE ${view.stageEncounterIndex + 1}/${view.stageEncounterCount} · ${view.stageEncounterWins} CLEARED`,
      CANVAS_WIDTH / 2,
      240
    );
    if (stageCleared) {
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillStyle = '#B8A9C9';
      ctx.fillText('RUN ARCHIVED · RETURN TO THE MAIN MENU WHEN READY', CANVAS_WIDTH / 2, 264);
    }
  }

  ctx.font = '18px "Courier New", monospace';
  ctx.fillStyle = '#FFFFFF';
  const time = result
    ? `${Math.floor(result.totalTime / 60)}:${Math.floor(result.totalTime % 60)
        .toString()
        .padStart(2, '0')}`
    : '0:00';
  ctx.fillText(`Time: ${time}`, CANVAS_WIDTH / 2, 292);
  ctx.fillText(`Max Combo: ${result?.maxCombo ?? 0}`, CANVAS_WIDTH / 2, 322);
  ctx.fillText(`Score: ${result?.score ?? 0}`, CANVAS_WIDTH / 2, 352);
  if (result?.perfect) {
    ctx.fillStyle = '#FFD700';
    ctx.fillText('PERFECT!', CANVAS_WIDTH / 2, 382);
  }

  ctx.font = '20px "Courier New", monospace';
  if (localVersus) {
    const record = view.versusRecord?.record;
    const bestWinnerName =
      record?.bestScoreWinner === 2
        ? view.player2Name.toUpperCase()
        : view.player1Name.toUpperCase();
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.fillStyle = view.versusRecord?.isNewBest ? '#FFD700' : '#00F5FF';
    ctx.fillText(
      record
        ? `${view.versusRecord?.isNewBest ? 'NEW MATCHUP BEST' : 'MATCHUP BEST'} ${record.bestScore} · ${bestWinnerName} · SERIES ${record.player1Wins}-${record.player2Wins}`
        : 'LOCAL MATCHUP RECORD UNAVAILABLE',
      CANVAS_WIDTH / 2,
      402
    );
    ctx.fillStyle = '#B8A9C9';
    ctx.fillText(
      record && result
        ? result.score < record.bestScore
          ? `NEXT GOAL · +${record.bestScore - result.score + 1} SCORE OR COMBO > ${record.maxCombo}`
          : result.perfect
            ? `NEXT GOAL · DEFEND THE BEST · COMBO > ${record.maxCombo}`
            : `NEXT GOAL · PERFECT WIN OR COMBO > ${record.maxCombo}`
        : 'NEXT GOAL · FINISH A MATCH TO ESTABLISH TRUTHFUL LOCAL HISTORY',
      CANVAS_WIDTH / 2,
      420
    );

    const actions = ['REMATCH SAME MATCHUP', 'CHANGE FIGHTERS', 'RETURN TO MAIN'];
    actions.forEach((label, index) => {
      ctx.font = `${index === view.resultsMenuIndex ? 'bold ' : ''}15px "Courier New", monospace`;
      ctx.fillStyle = index === view.resultsMenuIndex ? '#39FF14' : '#D7CDE2';
      ctx.fillText(
        `${index === view.resultsMenuIndex ? '▶ ' : '  '}${label}`,
        CANVAS_WIDTH / 2,
        446 + index * 22
      );
    });
  } else if (stageDefeat) {
    ctx.fillStyle = '#39FF14';
    ctx.fillText('CONFIRM: Retry this wave', CANVAS_WIDTH / 2, 442);
    ctx.fillStyle = '#B8A9C9';
    ctx.fillText('CANCEL: Abandon Story run', CANVAS_WIDTH / 2, 478);
  } else if (aiShowcase) {
    ctx.fillStyle = '#39FF14';
    ctx.fillText('CONFIRM: Run another review', CANVAS_WIDTH / 2, 442);
    ctx.fillStyle = '#B8A9C9';
    ctx.fillText('CANCEL: Return to menu', CANVAS_WIDTH / 2, 478);
  } else {
    ctx.fillStyle = '#39FF14';
    ctx.fillText('Press CONFIRM to continue', CANVAS_WIDTH / 2, 458);
  }
  drawArcadeCommandBar(
    ctx,
    localVersus
      ? [
          command('navigate', 'choose next', 'W / S', 10),
          command('confirm', 'select', 'Confirm', 9),
          command('cancel', 'return to main', 'Cancel'),
        ]
      : stageDefeat || aiShowcase
        ? [
            command('confirm', stageDefeat ? 'retry' : 'run again', 'Confirm', 10),
            command('cancel', stageDefeat ? 'abandon run' : 'return', 'Cancel'),
          ]
        : [command('confirm', 'continue', 'Confirm', 10)]
  );
}
