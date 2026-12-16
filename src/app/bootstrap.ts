/**
 * Game initialization and bootstrap
 */

import { installMobileTouchControls } from '@/core/input/mobile-touch';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config';

/**
 * Initialize the canvas element
 */
export function initCanvas(): HTMLCanvasElement {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Canvas element not found');
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  // Get 2D context
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get 2D context');
  }

  // Enable image smoothing for crisp pixels
  ctx.imageSmoothingEnabled = false;

  return canvas;
}

/**
 * Hide the loading screen
 */
export function hideLoading(): void {
  const loading = document.getElementById('loading');
  if (loading) {
    loading.classList.add('hidden');
  }
}

/**
 * Show the loading screen
 */
export function showLoading(message?: string): void {
  const loading = document.getElementById('loading');
  if (loading) {
    loading.classList.remove('hidden');
    if (message) {
      loading.textContent = message;
    }
  }
}

/**
 * Bootstrap the game
 */
export async function bootstrap(): Promise<{
  canvas: HTMLCanvasElement;
}> {
  // Initialize canvas
  const canvas = initCanvas();
  const gameContainer = document.getElementById('game-container');
  if (!gameContainer) {
    throw new Error('Game container not found');
  }
  installMobileTouchControls(canvas, gameContainer);

  // Wait for fonts (if we had custom fonts)
  await document.fonts.ready;

  // Small delay to ensure everything is ready
  await new Promise((resolve) => setTimeout(resolve, 100));

  return { canvas };
}
