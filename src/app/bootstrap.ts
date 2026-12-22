/**
 * Game initialization and bootstrap
 */

import { installMobileTouchControls } from '@/core/input/mobile-touch';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config';
import { loadSaveData } from '@/core/storage/persistence';
import { loadGameSettings, saveGameSettings } from './settings-persistence';
import type { GameSettings } from './config';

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
 * Load settings from localStorage
 */
export function loadSettings(): GameSettings {
  return loadGameSettings({ ...loadSaveData().settings, showHitboxes: false });
}

/** Save compatibility settings through the same envelope as the live app. */
export function saveSettings(settings: GameSettings): void {
  saveGameSettings(settings);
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
  settings: GameSettings;
}> {
  // Initialize canvas
  const canvas = initCanvas();
  const gameContainer = document.getElementById('game-container');
  if (!gameContainer) {
    throw new Error('Game container not found');
  }
  installMobileTouchControls(canvas, gameContainer);

  // Load settings
  const settings = loadSettings();

  // Wait for fonts (if we had custom fonts)
  await document.fonts.ready;

  // Small delay to ensure everything is ready
  await new Promise((resolve) => setTimeout(resolve, 100));

  return { canvas, settings };
}
