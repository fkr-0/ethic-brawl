import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { type Plugin, defineConfig } from 'vite';

const ROOT = resolve(__dirname, '../..');
const ROSTER = join(ROOT, 'assets/sprites/roster');
const REGISTER = 'scripts/register-sprite-ground.py';
const BUILDER = 'scripts/build-character-animation-v2.py';
const run = promisify(execFile);

const python = (args: string[]) =>
  run('python3', args, { cwd: ROOT, maxBuffer: 16 * 1024 * 1024, timeout: 120_000 });

async function fighters(): Promise<string[]> {
  const entries = await readdir(join(ROOT, 'characters'), { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const curated = await Promise.all(
    names.map((name) =>
      readFile(join(ROOT, 'characters', name, 'animation-v2.actions.json')).then(
        () => name,
        () => null
      )
    )
  );
  return curated.filter((name): name is string => name !== null).sort();
}

async function findings(character = 'all'): Promise<unknown> {
  const directory = await mkdtemp(join(tmpdir(), 'sprite-lab-'));
  const output = join(directory, 'findings.json');
  try {
    // Exit code 1 means "problems found"; the JSON file is the result.
    await python([REGISTER, '--character', character, '--check', '--json', output]).catch(
      (error: { code?: unknown }) => {
        if (error.code !== 1) throw error;
      }
    );
    return JSON.parse(await readFile(output, 'utf8'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function snapshot(character: string): Promise<{
  manifest: unknown;
  locked: Record<string, number[]>;
}> {
  const manifest = JSON.parse(
    await readFile(join(ROSTER, character, 'source/animation-v2/manifest.json'), 'utf8')
  );
  const locked: Record<string, number[]> = {};
  for (const name of ['atlas', 'actions']) {
    const curation = JSON.parse(
      await readFile(join(ROOT, `characters/${character}/animation-v2.${name}.json`), 'utf8')
    );
    for (const sheet of curation.sheets) {
      locked[sheet.output_suffix ?? `${sheet.kind}_4x4.png`] = sheet.registration_locked ?? [];
    }
  }
  return { manifest, locked };
}

async function save(character: string, edit: unknown): Promise<unknown> {
  const paths = ['atlas', 'actions'].map((name) =>
    join(ROOT, `characters/${character}/animation-v2.${name}.json`)
  );
  const before = await Promise.all(paths.map((path) => readFile(path)));
  const directory = await mkdtemp(join(tmpdir(), 'sprite-lab-'));
  try {
    const file = join(directory, 'edit.json');
    await writeFile(file, JSON.stringify(edit));
    await python([REGISTER, '--character', character, '--apply', file]);
    await python([BUILDER, '--character', character]);
  } catch (error) {
    // Leave curation and sheets exactly as they were when the build says no.
    await Promise.all(paths.map((path, index) => writeFile(path, before[index] ?? '')));
    await python([BUILDER, '--character', character]);
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  return { ...(await snapshot(character)), findings: await findings(character) };
}

async function body(request: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of request) text += chunk;
  return JSON.parse(text);
}

function labApi(): Plugin {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    name: 'sprite-lab-api',
    configureServer(server) {
      server.middlewares.use('/api', async (request: IncomingMessage, response: ServerResponse) => {
        const [, action, character = ''] = (request.url ?? '').split('?')[0]?.split('/') ?? [];
        const reply = (status: number, value: unknown) => {
          response.statusCode = status;
          response.setHeader('Content-Type', 'application/json');
          response.setHeader('Cache-Control', 'no-store');
          response.end(JSON.stringify(value));
        };
        try {
          const roster = await fighters();
          if (action === 'roster') return reply(200, { roster, findings: await findings() });
          if (!roster.includes(character)) return reply(404, { error: 'Unknown fighter' });
          if (action === 'fighter') return reply(200, await snapshot(character));
          if (action === 'save' && request.method === 'POST') {
            // Other websites must not be able to edit the project.
            if (request.headers.origin !== `http://${request.headers.host}`) {
              return reply(403, { error: 'Foreign origin' });
            }
            const edit = await body(request);
            const job = queue.then(() => save(character, edit));
            queue = job.catch(() => undefined);
            return reply(200, await job);
          }
          return reply(404, { error: 'Unknown action' });
        } catch (error) {
          const { stderr, message } = error as { stderr?: string; message: string };
          return reply(500, { error: stderr?.trim().split('\n').at(-1) || message });
        }
      });
    },
  };
}

export default defineConfig({
  root: __dirname,
  publicDir: false,
  define: { __PROJECT_ROOT__: JSON.stringify(ROOT) },
  cacheDir: join(ROOT, 'node_modules/.vite-sprite-lab'),
  plugins: [labApi()],
  resolve: {
    alias: [
      { find: /^@arcade\/runtime(\/.*)?$/, replacement: join(ROOT, 'vendor/arcade-runtime.mjs') },
      { find: '@', replacement: join(ROOT, 'src') },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.SPRITE_LAB_PORT ?? 3010),
    cors: false,
    open: process.env.SPRITE_LAB_OPEN !== '0',
    fs: { allow: [ROOT] },
    // Rebuilt sheets are reloaded by the page itself; a full refresh would lose the selection.
    watch: { ignored: ['**/assets/**', '**/characters/**', '**/public/**'] },
  },
});
