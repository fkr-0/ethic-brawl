import { CANVAS_WIDTH } from '@/app/config';
import type { FightState } from '@/game/fight/fight-controller';
import { buildTrainingViewModel, type TrainingProgress } from '@/game/training/training-model';
import { ARCADE_UI_FONT, ETHIC_UI, drawArcadePanel } from '@/ui/arcade-ui';

function fitLine(text: string, max = 46): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function renderTrainingOverlay(
  ctx: CanvasRenderingContext2D,
  state: FightState,
  progress: TrainingProgress,
  resetCount: number
): void {
  const view = buildTrainingViewModel(state, progress);
  const leftX = 12;
  const topY = 104;
  const leftWidth = 356;
  const rightWidth = 310;
  const rightX = CANVAS_WIDTH - rightWidth - 12;

  drawArcadePanel(ctx, {
    x: leftX,
    y: topY,
    width: leftWidth,
    height: 178,
    accent: ETHIC_UI.accent,
    strong: true,
    label: `${view.stageName} // ${view.completedCount}/${view.totalCount}`,
  });

  ctx.textAlign = 'left';
  ctx.font = `800 11px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.text;
  ctx.fillText(fitLine(view.fighterLabel, 42), leftX + 14, topY + 30);
  ctx.font = `10px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(`SPARRING: ${fitLine(view.partnerLabel, 36)}`, leftX + 14, topY + 47);

  const next = view.nextDrill;
  ctx.font = `900 13px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = next ? ETHIC_UI.warning : ETHIC_UI.accent;
  ctx.fillText(
    next ? `NEXT // ${next.label.toUpperCase()}` : 'ALL DRILLS SEEN // FREE PRACTICE',
    leftX + 14,
    topY + 70
  );
  ctx.font = `10px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.text;
  ctx.fillText(
    fitLine(next?.detail ?? 'Keep experimenting with the same combat rules.', 55),
    leftX + 14,
    topY + 88
  );

  view.telemetry.slice(0, 4).forEach((line, index) => {
    ctx.font = `9px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = index === 2 ? ETHIC_UI.accent : ETHIC_UI.muted;
    ctx.fillText(fitLine(line, 57), leftX + 14, topY + 110 + index * 14);
  });

  drawArcadePanel(ctx, {
    x: rightX,
    y: topY,
    width: rightWidth,
    height: 270,
    accent: ETHIC_UI.accentAlt,
    strong: true,
    label: 'Live fighter kit',
  });
  ctx.font = `800 11px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.accentAlt;
  ctx.fillText(view.signatureSpecial.name.toUpperCase(), rightX + 14, topY + 31);
  ctx.font = `9px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(fitLine(view.signatureSpecial.description, 46), rightX + 14, topY + 47);
  ctx.fillStyle = ETHIC_UI.text;
  ctx.fillText(fitLine(view.telemetry[4] ?? '', 46), rightX + 14, topY + 63);

  view.coreMoves.forEach((move, index) => {
    const y = topY + 84 + index * 20;
    ctx.font = `800 9px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = move.role === 'SUPER' ? ETHIC_UI.warning : ETHIC_UI.accentAlt;
    ctx.fillText(`${move.role} ${move.input}`, rightX + 14, y);
    ctx.fillStyle = ETHIC_UI.text;
    ctx.fillText(fitLine(`${move.name} · ${move.detail}`, 31), rightX + 104, y);
  });

  const commandStartY = topY + 194;
  view.commandMoves.slice(0, 2).forEach((move, index) => {
    const y = commandStartY + index * 18;
    ctx.font = `800 8px ${ARCADE_UI_FONT}`;
    ctx.fillStyle = ETHIC_UI.warning;
    ctx.fillText(move.input, rightX + 14, y);
    ctx.fillStyle = ETHIC_UI.muted;
    ctx.fillText(fitLine(`${move.name} · ${move.energyCost}`, 31), rightX + 104, y);
  });

  ctx.font = `800 9px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.accent;
  ctx.fillText(view.gimmick.name.toUpperCase(), rightX + 14, topY + 238);
  ctx.font = `9px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(fitLine(view.gimmick.description, 46), rightX + 14, topY + 253);

  ctx.textAlign = 'center';
  ctx.font = `800 9px ${ARCADE_UI_FONT}`;
  ctx.fillStyle = ETHIC_UI.muted;
  ctx.fillText(
    `PRACTICE CLOCK HELD · KO AUTO-RESET ${resetCount}× · PAUSE FOR SETTINGS / EXIT`,
    CANVAS_WIDTH / 2,
    94
  );
}
