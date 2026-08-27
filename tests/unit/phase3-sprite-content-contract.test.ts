import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { CHARACTERS, type CharacterId } from '@/content/characters/character-data';
import { PROMPT_CHARACTER_DATA } from '@/content/characters/character-loader';
import { RELEASE_ROSTER_IDS } from '@/content/characters/release-roster';
import {
  CHARACTER_SPRITE_PATHS,
  createCharacterSpriteManifest,
} from '@/render/sprites/sprite-integration';
import { describe, expect, it } from 'vitest';

const CANONICAL_CHARACTER_IDS = [
  'camus',
  'leibniz',
  'machiavelli',
  'diogenes',
  'aristotle',
  'aquinas',
  'anselm',
  'hegel',
  'nietzsche',
  'foucault',
  'deleuze_guattari',
  'marx',
  'bakunin',
  'schmitt',
  'socrates',
  'kant',
  'kierkegaard',
  'stirner',
] as const satisfies readonly CharacterId[];

const sortIds = (ids: readonly string[]): string[] => [...ids].sort();

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('Phase 3 production sprite/content contract', () => {
  it('keeps 18 unique canonical runtime fighters and a distinct 13-fighter release selection', () => {
    expect(Object.keys(CHARACTERS)).toHaveLength(18);
    expect(sortIds(Object.keys(CHARACTERS))).toEqual(sortIds(CANONICAL_CHARACTER_IDS));
    expect(new Set(PROMPT_CHARACTER_DATA.map(({ id }) => id)).size).toBe(18);
    expect(sortIds(PROMPT_CHARACTER_DATA.map(({ id }) => id))).toEqual(
      sortIds(CANONICAL_CHARACTER_IDS)
    );

    expect(RELEASE_ROSTER_IDS).toHaveLength(13);
    expect(new Set(RELEASE_ROSTER_IDS).size).toBe(13);
    expect(RELEASE_ROSTER_IDS.every((id) => CANONICAL_CHARACTER_IDS.includes(id))).toBe(true);
  });

  it('keeps the mirrored roster specs canonical and free of the stale focault duplicate', () => {
    for (const path of [
      'roster/roster.sprite-spec.yml',
      'assets/sprites/roster/roster.sprite-spec.yml',
    ]) {
      const source = readFileSync(path, 'utf8');
      const ids = [...source.matchAll(/^\s*- \{id: ([a-z0-9_]+),/gm)].flatMap((match) =>
        match[1] ? [match[1]] : []
      );
      expect(ids, path).toHaveLength(18);
      expect(new Set(ids).size, path).toBe(18);
      expect(sortIds(ids), path).toEqual(sortIds(CANONICAL_CHARACTER_IDS));
      expect(source, path).not.toContain('id: focault');
    }

    expect(readFileSync('assets/sprites/prompt.yml', 'utf8')).not.toContain('id: focault');
    expect(readFileSync('src/content/characters/character-loader.ts', 'utf8')).not.toContain(
      "id: 'focault'"
    );
    expect(existsSync('assets/sprites/roster/focault')).toBe(false);
    expect(existsSync('roster/characters/focault.md')).toBe(false);
    expect(existsSync('roster/prompts/focault.md')).toBe(false);
  });

  it('has core, extended, prompt, datasheet, and manifest coverage for all 18 canonical packs', () => {
    for (const id of CANONICAL_CHARACTER_IDS) {
      const expected = [
        `assets/sprites/roster/${id}/source/${id}_core_4x4.png`,
        `assets/sprites/roster/${id}/source/${id}_extended_4x4.png`,
        `characters/${id}/prompts.yml`,
        `characters/${id}/datasheet.yml`,
        `characters/${id}/sprite-grid-manifest.json`,
      ];
      for (const path of expected) expect(existsSync(path), `${id}: ${path}`).toBe(true);

      const metadata = JSON.parse(
        readFileSync(`characters/${id}/sprite-grid-manifest.json`, 'utf8')
      ) as { character: string };
      expect(metadata.character, id).toBe(id);
    }
  });

  it('integrates the real Nietzsche extended 4x4 as a 1024px RGBA runtime bank', () => {
    const path = 'assets/sprites/roster/nietzsche/source/nietzsche_extended_4x4.png';
    const png = readFileSync(path);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.toString('ascii', 12, 16)).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(1024);
    expect(png.readUInt32BE(20)).toBe(1024);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6); // PNG color type 6 = true RGBA.
    expect(sha256(path)).toBe('f2a3fd82d6ba0f143c7ab8d1ad7b7a0da4a8aa591ab0c8a62d9a3950521dc15b');

    const sourceManifest = JSON.parse(
      readFileSync('characters/nietzsche/sprite-grid-manifest.json', 'utf8')
    ) as {
      extendedSource: {
        output: string;
        sha256: string;
        geometry: [number, number];
        cellSize: [number, number];
        assembly: string;
        cells: Array<{ cell: number; source: string; sourceCell: number }>;
      };
    };
    expect(sourceManifest.extendedSource).toMatchObject({
      output: path,
      sha256: 'f2a3fd82d6ba0f143c7ab8d1ad7b7a0da4a8aa591ab0c8a62d9a3950521dc15b',
      geometry: [1024, 1024],
      cellSize: [256, 256],
      assembly: 'direct-rgba-cell-copy-from-authored-animation-v2',
    });
    expect(sourceManifest.extendedSource.cells).toHaveLength(16);
    expect(sourceManifest.extendedSource.cells.map(({ cell }) => cell)).toEqual(
      Array.from({ length: 16 }, (_, index) => index)
    );
    for (const cell of sourceManifest.extendedSource.cells) {
      expect(
        existsSync(`assets/sprites/roster/nietzsche/source/animation-v2/${cell.source}`),
        cell.source
      ).toBe(true);
      expect(cell.sourceCell).toBeGreaterThanOrEqual(0);
      expect(cell.sourceCell).toBeLessThan(16);
    }

    const descriptor = CHARACTER_SPRITE_PATHS.nietzsche;
    expect(descriptor.extendedPath).toBe(path);
    const manifest = createCharacterSpriteManifest('nietzsche');
    const clips = new Map(manifest.clips.map((clip) => [clip.id, clip]));
    expect(clips.get('nietzsche_extended_guard_hold')?.frames[0]?.frameIndex).toBe(96);
    expect(clips.get('nietzsche_extended_knockdown')?.frames[0]?.frameIndex).toBe(103);
    expect(clips.get('nietzsche_extended_victory')?.frames[0]?.frameIndex).toBe(110);
    expect(clips.get('nietzsche_extended_defeat')?.frames[0]?.frameIndex).toBe(111);
  });

  it('keeps Canvas2D sprite manifests viable for every canonical fighter', () => {
    for (const id of CANONICAL_CHARACTER_IDS) {
      expect(CHARACTER_SPRITE_PATHS[id], id).toBeDefined();
      const manifest = createCharacterSpriteManifest(id);
      expect(manifest.frames.length, id).toBeGreaterThanOrEqual(32);
      expect(manifest.clips.length, id).toBeGreaterThan(0);
      expect(manifest.fallbackClip, id).toBeTruthy();
    }
  });
});
