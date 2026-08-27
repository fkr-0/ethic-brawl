import { CANVAS_WIDTH } from '@/app/config';
import { type ItemId, getItem } from '@/content/items/item-data';
import { getItemIcon } from '@/content/items/item-icon-data';
import { ETHIC_UI, drawArcadeBackdrop, drawArcadePanel, drawArcadeTextBlock } from '@/ui/arcade-ui';

export interface CampaignTrialOptionView {
  text: string;
  stance: string;
}

export interface CampaignUpgradeChoiceView {
  id: string;
  name: string;
  description: string;
}

const itemAtlasImages = new Map<string, HTMLImageElement>();

function renderItemIcon(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId,
  x: number,
  y: number,
  size: number
): boolean {
  const icon = getItemIcon(itemId);
  if (!icon) return false;
  let atlas = itemAtlasImages.get(icon.atlasPath);
  if (!atlas) {
    atlas = new Image();
    atlas.src = icon.atlasPath;
    itemAtlasImages.set(icon.atlasPath, atlas);
  }
  if (!atlas.complete || atlas.naturalWidth === 0) return false;
  ctx.drawImage(atlas, icon.column * 128, icon.row * 128, 128, 128, x, y, size, size);
  return true;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): void {
  drawArcadeTextBlock(ctx, {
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
  });
}

export function renderCampaignTrial(
  ctx: CanvasRenderingContext2D,
  rewardItemIds: readonly ItemId[],
  selectedIndex: number,
  prompt: string,
  options: readonly CampaignTrialOptionView[]
): void {
  drawArcadeBackdrop(ctx);
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 330,
    y: 58,
    width: 660,
    height: 414,
    accent: ETHIC_UI.warning,
    strong: true,
    label: 'Babylon clear // conviction protocol',
  });
  ctx.textAlign = 'center';
  ctx.font = 'bold 36px "Courier New", monospace';
  ctx.fillStyle = '#FF9F1C';
  ctx.fillText('TRIAL OF CONVICTION', CANVAS_WIDTH / 2, 104);
  ctx.font = '11px "Courier New", monospace';
  ctx.fillStyle = '#D7CDE2';
  drawWrappedText(ctx, prompt, CANVAS_WIDTH / 2, 126, 570, 13, 2);

  rewardItemIds.forEach((itemId, index) => {
    const item = getItem(itemId);
    const trialOption = options[index % Math.max(1, options.length)];
    const active = index === selectedIndex;
    const x = 204 + index * 188;
    const y = 180;
    drawArcadePanel(ctx, {
      x,
      y,
      width: 176,
      height: 220,
      accent: active ? ETHIC_UI.accent : ETHIC_UI.muted,
      strong: active,
    });
    if (!renderItemIcon(ctx, itemId, x + 60, y + 12, 56)) {
      ctx.fillStyle = active ? ETHIC_UI.accent : ETHIC_UI.muted;
      ctx.fillRect(x + 68, y + 20, 40, 40);
    }
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = active ? '#FFFFFF' : '#D7CDE2';
    ctx.fillText(item.name.toUpperCase().slice(0, 22), x + 88, y + 82);
    ctx.font = 'bold 8px "Courier New", monospace';
    ctx.fillStyle = active ? ETHIC_UI.warning : ETHIC_UI.muted;
    ctx.fillText((trialOption?.stance ?? 'choice').toUpperCase(), x + 88, y + 101);
    ctx.font = '8px "Courier New", monospace';
    ctx.fillStyle = '#B8A9C9';
    drawWrappedText(ctx, trialOption?.text ?? item.description, x + 88, y + 119, 148, 10, 5);
    ctx.font = '8px "Courier New", monospace';
    ctx.fillStyle = '#817597';
    drawWrappedText(ctx, item.description, x + 88, y + 175, 148, 9, 3);
  });

  ctx.font = 'bold 12px "Courier New", monospace';
  ctx.fillStyle = '#39FF14';
  ctx.fillText('D-PAD CHOOSE · CONFIRM STANCE + ARTIFACT', CANVAS_WIDTH / 2, 444);
}

export function renderCampaignUpgrade(
  ctx: CanvasRenderingContext2D,
  itemId: ItemId | null,
  choices: readonly CampaignUpgradeChoiceView[],
  selectedIndex: number
): void {
  drawArcadeBackdrop(ctx);
  drawArcadePanel(ctx, {
    x: CANVAS_WIDTH / 2 - 310,
    y: 64,
    width: 620,
    height: 404,
    accent: ETHIC_UI.accent,
    strong: true,
    label: 'Doctrine modified // archive pending',
  });
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillStyle = '#39FF14';
  ctx.fillText('UPGRADE ACQUIRED', CANVAS_WIDTH / 2, 108);

  const item = itemId ? getItem(itemId) : null;
  if (item && itemId) {
    renderItemIcon(ctx, itemId, 172, 132, 64);
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(item.name.toUpperCase(), 250, 154);
    ctx.font = '9px "Courier New", monospace';
    ctx.fillStyle = '#B8A9C9';
    drawWrappedText(ctx, item.description, 250, 172, 500, 11, 2);
  }

  ctx.textAlign = 'center';
  choices.forEach((choice, index) => {
    const active = index === selectedIndex;
    const x = 176 + index * 208;
    const y = 232;
    drawArcadePanel(ctx, {
      x,
      y,
      width: 196,
      height: 138,
      accent: active ? ETHIC_UI.accent : ETHIC_UI.muted,
      strong: active,
    });
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillStyle = active ? '#FFFFFF' : '#D7CDE2';
    ctx.fillText(choice.name.toUpperCase().slice(0, 25), x + 98, y + 30);
    ctx.font = '8px "Courier New", monospace';
    ctx.fillStyle = '#B8A9C9';
    drawWrappedText(ctx, choice.description, x + 98, y + 52, 170, 10, 5);
  });

  if (choices.length === 0) {
    ctx.font = '11px "Courier New", monospace';
    ctx.fillStyle = '#B8A9C9';
    ctx.fillText('No compatible doctrine upgrade remains.', CANVAS_WIDTH / 2, 300);
  }
  ctx.font = 'bold 12px "Courier New", monospace';
  ctx.fillStyle = '#39FF14';
  ctx.fillText(
    'D-PAD CHOOSE · CONFIRM APPLY + ARCHIVE · CANCEL DECLINE UPGRADE',
    CANVAS_WIDTH / 2,
    430
  );
}
