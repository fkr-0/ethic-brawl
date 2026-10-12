/**
 * Test setup for Vitest.
 */

import { beforeEach, vi } from 'vitest';

// Node >= 22 ships an experimental `localStorage` / `sessionStorage` getter on
// globalThis that resolves to `undefined` unless --localstorage-file is given.
// That getter shadows the jsdom implementation vitest installs, so every test
// touching web storage sees `undefined.getItem`. Replace it with a plain
// in-memory Storage when the host getter yields nothing.
class MemoryStorage implements Storage {
  private readonly entries = new Map<string, string>();
  get length(): number {
    return this.entries.size;
  }
  clear(): void {
    this.entries.clear();
  }
  getItem(key: string): string | null {
    return this.entries.has(key) ? (this.entries.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.entries.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.entries.delete(key);
  }
  setItem(key: string, value: string): void {
    this.entries.set(key, String(value));
  }
}

for (const storageName of ['localStorage', 'sessionStorage'] as const) {
  let current: unknown;
  try {
    current = (globalThis as Record<string, unknown>)[storageName];
  } catch {
    current = undefined;
  }
  if (current === undefined) {
    Object.defineProperty(globalThis, storageName, {
      configurable: true,
      writable: true,
      value: new MemoryStorage(),
    });
  }
}

HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
  fillRect: vi.fn(),
  fillText: vi.fn(),
  strokeRect: vi.fn(),
  beginPath: vi.fn(),
  closePath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  arc: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  drawImage: vi.fn(),
  clearRect: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  measureText: vi.fn(() => ({ width: 100 })),
})) as unknown as typeof HTMLCanvasElement.prototype.getContext;

Object.defineProperty(globalThis, 'Image', {
  writable: true,
  value: class TestImage {
    src = '';
    width = 0;
    height = 0;
  },
});

globalThis.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) =>
  window.setTimeout(() => callback(performance.now()), 16)
) as unknown as typeof requestAnimationFrame;

globalThis.cancelAnimationFrame = vi.fn((handle: number) => {
  window.clearTimeout(handle);
}) as unknown as typeof cancelAnimationFrame;

beforeEach(() => {
  vi.clearAllMocks();
});
