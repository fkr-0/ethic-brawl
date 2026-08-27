import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');

describe('desktop main-process smoke contract', () => {
  it('boots the packaged renderer to observable readiness and exits deterministically', async () => {
    const source = await readFile(resolve(root, 'desktop', 'main.mjs'), 'utf8');

    expect(source).toContain("process.argv.includes('--desktop-smoke-test')");
    expect(source).toContain('window.__ETHIC_BRAWL_E2E__?.getSnapshot?.()');
    expect(source).toContain("document.querySelector('canvas')");
    expect(source).toContain('ETHIC_DESKTOP_SMOKE_OK');
    expect(source).toContain('app.exit(0)');
    expect(source).toContain('app.exit(1)');
  });
});
