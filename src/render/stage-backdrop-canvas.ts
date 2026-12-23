import { CANVAS_WIDTH } from '@/app/config';
import {
  BACKDROP_FLOOR_TOP,
  layoutStageBackdrop,
  type StageBackdrop,
} from '@/content/stages/stage-backdrops';

/** `unavailable` falls back to the procedural scene; `loading` holds a plain sky. */
export type PaintedBackdropStatus = 'loading' | 'ready' | 'unavailable';

const imageCache = new Map<string, HTMLImageElement>();

function requestImage(url: string): HTMLImageElement {
  let image = imageCache.get(url);
  if (!image) {
    image = new Image();
    image.decoding = 'async';
    image.src = url;
    imageCache.set(url, image);
  }
  return image;
}

/** A loaded image, or null while it is loading or when it cannot be shown. */
export function getStageImage(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const image = requestImage(url);
  return image.complete && image.naturalWidth > 0 ? image : null;
}

export function getPaintedBackdropStatus(backdrop: StageBackdrop): PaintedBackdropStatus {
  if (typeof Image === 'undefined') return 'unavailable';
  const images = [backdrop.farUrl, backdrop.nearUrl, backdrop.floorUrl].map(requestImage);
  if (images.some((image) => image.complete && image.naturalWidth === 0)) return 'unavailable';
  return images.every((image) => image.complete) ? 'ready' : 'loading';
}

export function drawPaintedBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: StageBackdrop,
  cameraX: number,
  parallaxScale = 1
): void {
  const far = getStageImage(backdrop.farUrl);
  const near = getStageImage(backdrop.nearUrl);
  const floor = getStageImage(backdrop.floorUrl);
  if (!far || !near || !floor) return;

  const layout = layoutStageBackdrop(cameraX, CANVAS_WIDTH, parallaxScale);
  ctx.drawImage(far, layout.farX, 0);
  ctx.save();
  ctx.transform(1, 0, layout.floorShear, 1, layout.floorX, BACKDROP_FLOOR_TOP);
  ctx.drawImage(floor, 0, 0);
  ctx.restore();
  ctx.drawImage(near, layout.nearX, 0);
}
