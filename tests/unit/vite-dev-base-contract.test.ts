import { resolveViteBase } from '../../scripts/vite-base';
import { describe, expect, it } from 'vitest';

describe('Vite application mount contract', () => {
  it('uses the product subpath in dev while keeping production artifacts relocatable', () => {
    expect(resolveViteBase('serve')).toBe('/ethic-brawl/');
    expect(resolveViteBase('build')).toBe('./');
  });
});
