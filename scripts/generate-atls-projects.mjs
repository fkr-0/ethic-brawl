#!/usr/bin/env node
import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const CHARACTERS_DIR = path.join(ROOT, 'characters');
const CHECK = process.argv.includes('--check');
const DEFAULT_AUTHORING_FPS = 12;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function pngGeometry(file) {
  const bytes = await readFile(file);
  assert(bytes.length >= 24, `PNG too short: ${path.relative(ROOT, file)}`);
  assert(
    bytes.subarray(1, 4).toString('ascii') === 'PNG',
    `Not a PNG: ${path.relative(ROOT, file)}`
  );
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function runtimePath(characterDir, output) {
  return path.relative(characterDir, path.resolve(ROOT, output)).split(path.sep).join('/');
}

async function fileExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function gridShape(grid) {
  const cells = Object.values(grid.clips ?? {}).flat();
  assert(cells.length > 0, `Grid ${grid.id} has no clip cells`);
  for (const cell of cells)
    assert(Number.isInteger(cell) && cell >= 1, `Grid ${grid.id} has invalid cell ${cell}`);
  const maxCell = Math.max(...cells);
  const columns = Math.ceil(Math.sqrt(maxCell));
  const rows = Math.ceil(maxCell / columns);
  assert(columns * rows >= maxCell, `Could not infer grid shape for ${grid.id}`);
  return { columns, rows, maxCell };
}

async function createProject(characterDir, sourceFile, source) {
  const sheets = [];
  const instructions = [];
  const plannedGrids = [];
  const missingOutputs = [];

  for (const grid of source.grids ?? []) {
    assert(typeof grid.id === 'string' && grid.id, `${source.character}: grid id is required`);
    assert(
      typeof grid.output === 'string' && grid.output,
      `${source.character}: ${grid.id} output is required`
    );
    const { columns, rows, maxCell } = gridShape(grid);
    const outputAbsolute = path.resolve(ROOT, grid.output);
    const animations = {};
    for (const [clipName, oneBasedCells] of Object.entries(grid.clips)) {
      const order = oneBasedCells.map((cell) => cell - 1);
      assert(
        order.every((cell) => cell >= 0 && cell < columns * rows),
        `${source.character}: ${grid.id}/${clipName} addresses outside grid`
      );
      animations[clipName] = {
        frames: order.length,
        fps: DEFAULT_AUTHORING_FPS,
        order,
        loop: !/(?:ko|win|throw|special|attack|jump|hurt|defeat|victory|intro|taunt)/i.test(
          clipName
        ),
        tags: ['ethic-brawl', `source-grid:${grid.id}`],
      };
    }
    plannedGrids.push({ id: grid.id, output: grid.output, columns, rows, clips: grid.clips });

    if (!(await fileExists(outputAbsolute))) {
      missingOutputs.push(grid.output);
      continue;
    }

    const [width, height] = await pngGeometry(outputAbsolute);
    assert(
      width % columns === 0 && height % rows === 0,
      `${source.character}: ${grid.id} ${width}x${height} is not divisible by ${columns}x${rows}`
    );
    sheets.push({
      id: grid.id,
      file: runtimePath(characterDir, grid.output),
      frameSize: [width / columns, height / rows],
      grid: { columns, rows },
      animations,
      source: {
        adapter: 'ethic-brawl-grid-authoring',
        sourceManifest: 'sprite-grid-manifest.json',
        sourceGridId: grid.id,
        sourceMaxCell: maxCell,
        timingAuthority: 'ethic-brawl-local-sprite-manifest',
      },
    });
  }

  if (sheets.length === 0) {
    let sourcePng = null;
    for (const candidate of source.sourceReferences ?? []) {
      if (typeof candidate !== 'string' || !candidate.toLowerCase().endsWith('.png')) continue;
      if (await fileExists(path.resolve(ROOT, candidate))) {
        sourcePng = candidate;
        break;
      }
    }
    if (sourcePng) {
      const sourceAbsolute = path.resolve(ROOT, sourcePng);
      const [width, height] = await pngGeometry(sourceAbsolute);
      const exactGrid = width % 4 === 0 && height % 4 === 0;
      const sourceSheetId = `${source.character}-authoring-source`;
      sheets.push({
        id: sourceSheetId,
        file: runtimePath(characterDir, sourcePng),
        frameSize: exactGrid ? [width / 4, height / 4] : [width, height],
        ...(exactGrid ? { grid: { columns: 4, rows: 4 } } : {}),
        animations: {
          source_grid: exactGrid
            ? {
                frames: 16,
                fps: DEFAULT_AUTHORING_FPS,
                order: Array.from({ length: 16 }, (_, index) => index),
                loop: false,
                tags: ['ethic-brawl', 'authoring-source'],
              }
            : {
                frames: 1,
                fps: 1,
                order: [0],
                loop: false,
                tags: ['ethic-brawl', 'authoring-reference', 'non-uniform-source-layout'],
              },
        },
        source: {
          adapter: 'ethic-brawl-source-authoring',
          sourceManifest: 'sprite-grid-manifest.json',
          expectedSourceLabel: '4x4',
          exactGridGeometry: exactGrid,
          timingAuthority: 'ethic-brawl-local-sprite-manifest',
        },
      });
    }
  }

  for (const sheet of sheets) {
    instructions.push(
      {
        id: `${sheet.id}-sheet-role`,
        namespace: 'core',
        kind: 'sheet-role',
        mode: 'required',
        target: { sheet: sheet.id },
        data: { role: 'fighter' },
      },
      {
        id: `${sheet.id}-ground-anchor`,
        namespace: 'core',
        kind: 'anchor-point',
        mode: 'default',
        target: { sheet: sheet.id, animation: '*' },
        data: { role: 'ground-contact', policy: 'feet-center' },
      }
    );
  }

  const instructionTargetSheet = sheets[0]?.id ?? plannedGrids[0]?.id;
  assert(instructionTargetSheet, `${source.character}: no planned or materialized sprite sheet`);

  return {
    schema: 'arcade-atlas-project/v1',
    version: 1,
    id: `ethic-brawl-${source.character}`,
    runtime: {
      manifestFile: 'sprites.runtime.json',
      ...(sheets.length > 0 ? { manifest: { version: '1.0.0', sheets } } : {}),
    },
    instructions: [
      ...instructions,
      {
        id: 'facing-policy',
        namespace: 'app.ethic-brawl',
        kind: 'fighter-facing-policy',
        mode: 'required',
        target: { sheet: instructionTargetSheet },
        data: { default: source.orientationDefault ?? 'right', mirroringOwnedByGame: true },
      },
    ],
    extensions: {
      'app.ethic-brawl': {
        character: source.character,
        orientationDefault: source.orientationDefault ?? 'right',
        promptPack: source.promptPack ?? null,
        datasheet: source.datasheet ?? null,
        authoringProjection: '4x4-grid-addressing',
        authoringPreviewFps: DEFAULT_AUTHORING_FPS,
        timingAuthority: 'ethic-brawl-local-sprite-manifest',
        sourceStatus: source.sourceStatus ?? null,
        runtimeResolvable: sheets.length > 0,
        plannedGrids,
        missingOutputs,
      },
    },
    provenance: {
      producer: 'scripts/generate-atls-projects.mjs',
      source: path.basename(sourceFile),
      sourceReferences: source.sourceReferences ?? [],
    },
  };
}

async function main() {
  const entries = (await readdir(CHARACTERS_DIR, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  let count = 0;
  const mismatches = [];

  for (const character of entries) {
    const characterDir = path.join(CHARACTERS_DIR, character);
    const sourceFile = path.join(characterDir, 'sprite-grid-manifest.json');
    let source;
    try {
      source = await readJson(sourceFile);
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
    assert(source.character === character, `${character}: source character mismatch`);
    const project = await createProject(characterDir, sourceFile, source);
    const outputFile = path.join(characterDir, 'sprites.atls');
    const text = `${JSON.stringify(project, null, 2)}\n`;
    if (CHECK) {
      let existing = '';
      try {
        existing = await readFile(outputFile, 'utf8');
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      if (existing !== text) mismatches.push(path.relative(ROOT, outputFile));
    } else {
      await writeFile(outputFile, text);
    }
    count += 1;
  }

  assert(count === 18, `Expected 18 fighter sprite-grid manifests, found ${count}`);
  if (mismatches.length > 0) {
    throw new Error(`Stale .atls projects: ${mismatches.join(', ')}`);
  }
  process.stdout.write(
    `${CHECK ? 'verified' : 'generated'} ${count} deterministic fighter .atls projects\n`
  );
}

await main();
