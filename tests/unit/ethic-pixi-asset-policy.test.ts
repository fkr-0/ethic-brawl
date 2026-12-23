import { createArcadePixiRuntime } from '@arcade/runtime/pixi';
import { Assets } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { createEthicPixiBridge } from '@/render/ethic-pixi-bridge';
import type { EthicPixiBridgeOptions } from '@/render/ethic-pixi-contract';

vi.mock('@arcade/runtime/pixi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@arcade/runtime/pixi')>()),
  createArcadePixiRuntime: vi.fn(),
}));

describe('Ethic Pixi asset policy', () => {
  it('selects main-thread decoding before renderer initialization under strict CSP', async () => {
    const preferences = vi.spyOn(Assets, 'setPreferences');
    const initialize = vi.mocked(createArcadePixiRuntime);
    const stop = new Error('test stops before allocating a renderer');
    initialize.mockRejectedValueOnce(stop);
    try {
      await expect(createEthicPixiBridge({} as EthicPixiBridgeOptions)).rejects.toBe(stop);
      expect(preferences).toHaveBeenCalledWith({
        preferWorkers: false,
        preferCreateImageBitmap: false,
      });
      const preferenceCall = preferences.mock.invocationCallOrder[0];
      const initializeCall = initialize.mock.invocationCallOrder[0];
      if (preferenceCall === undefined || initializeCall === undefined) {
        throw new Error('expected both asset preference and renderer initialization calls');
      }
      expect(preferenceCall).toBeLessThan(initializeCall);
    } finally {
      preferences.mockRestore();
      Assets.setPreferences({ preferWorkers: true, preferCreateImageBitmap: true });
    }
  });
});
