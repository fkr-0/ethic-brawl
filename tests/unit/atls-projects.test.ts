import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CHARACTER_ROOT = path.join(ROOT, 'characters');

function fighterProjects() {
  return readdirSync(CHARACTER_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((character) => {
      try {
        readFileSync(path.join(CHARACTER_ROOT, character, 'sprite-grid-manifest.json'));
        return true;
      } catch {
        return false;
      }
    })
    .sort();
}

describe('Ethic Brawl .atls authoring feed', () => {
  it('contains exactly one deterministic project for every fighter grid authority', () => {
    const characters = fighterProjects();
    expect(characters).toHaveLength(18);
    for (const character of characters) {
      const project = JSON.parse(
        readFileSync(path.join(CHARACTER_ROOT, character, 'sprites.atls'), 'utf8')
      );
      expect(project.schema).toBe('arcade-atlas-project/v1');
      expect(project.id).toBe(`ethic-brawl-${character}`);
      expect(project.extensions['app.ethic-brawl'].character).toBe(character);
      expect(project.extensions['app.ethic-brawl'].plannedGrids).toHaveLength(4);
      expect(project.instructions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'facing-policy',
            namespace: 'app.ethic-brawl',
            kind: 'fighter-facing-policy',
          }),
        ])
      );
    }
  });

  it('never claims runtime resolution without a real embedded runtime sheet', () => {
    for (const character of fighterProjects()) {
      const project = JSON.parse(
        readFileSync(path.join(CHARACTER_ROOT, character, 'sprites.atls'), 'utf8')
      );
      const runtimeResolvable = project.extensions['app.ethic-brawl'].runtimeResolvable;
      expect(runtimeResolvable).toBe(Boolean(project.runtime.manifest?.sheets?.length));
      if (!runtimeResolvable) expect(project.runtime.manifest).toBeUndefined();
    }
  });
});
