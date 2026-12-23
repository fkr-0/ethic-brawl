/**
 * Sprite lab: watch a clip exactly as the game's animation clock plays it, move
 * a frame with the arrow keys, save. The server stores the edit in curation,
 * rebuilds the fighter and re-runs the registration gate.
 */
import {
  createAnimationPlayerState,
  pauseClip,
  playClip,
  resumeClip,
  seekToFrame,
  updateAnimationPlayer,
} from '@/render/sprites/animation-player';
import type { AnimationClip, ClipPlaybackMode } from '@/render/sprites/types';

declare const __PROJECT_ROOT__: string;

interface SheetClip {
  duration: number;
  frames: number[];
  mode: ClipPlaybackMode;
}
interface Sheet {
  output: string;
  output_sha256: string;
  sheet_index: number;
  frame_offsets: [number, number][];
  frame_scales?: number[];
  clips: Record<string, SheetClip>;
}
interface Finding {
  character: string;
  sheet: string;
  clip: string;
  frame: number;
  kind: string;
  pixels: number;
}
interface Fighter {
  manifest: { sheets: Sheet[] };
  locked: Record<string, number[]>;
}

const CELL = 256;
const GROUND = 247;
const TICK_MS = 1000 / 60;
const FINDING_TEXT: Record<string, string> = {
  ground: 'off the ground line',
  'row-ground': 'row off the ground line',
  sideways: 'jumps sideways',
  cut: 'cut off at the cell edge',
  blank: 'empty',
};

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}
const stage = element<HTMLCanvasElement>('stage');
const strip = element('strip');
const status = element('status');
const fighterSelect = element<HTMLSelectElement>('fighter');
const scaleInput = element<HTMLInputElement>('scale');
const speedInput = element<HTMLInputElement>('speed');
const onion = element<HTMLInputElement>('onion');
const idle = element<HTMLInputElement>('idle');

let findings: Finding[] = [];
let fighter: Fighter = { manifest: { sheets: [] }, locked: {} };
let images = new Map<Sheet, HTMLImageElement>();
let sheet: Sheet | null = null;
let clipName = '';
let player = createAnimationPlayerState();
let nudges: Record<number, [number, number]> = {};
let busy = false;

const character = () => fighterSelect.value;
const suffix = (target: Sheet) =>
  (target.output.split('/').at(-1) ?? '').slice(character().length + 1);
const cells = () => (sheet?.clips[clipName]?.frames ?? []).map((frame) => frame % 16);
const cell = () => cells()[player.currentFrame] ?? 0;
const dirty = () => Object.keys(nudges).length > 0 || scaleInput.value !== '1';
const flagsFor = (clip: string) =>
  findings.filter((entry) => entry.character === character() && entry.clip === clip);

function say(text: string, error = false): void {
  status.textContent = text;
  status.classList.toggle('error', error);
}

async function api<T>(path: string, payload?: unknown): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    payload === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
  );
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? response.statusText);
  return value as T;
}

async function loadImages(): Promise<void> {
  const loaded = await Promise.all(
    fighter.manifest.sheets.map(async (entry) => {
      const image = new Image();
      image.src = `/@fs${__PROJECT_ROOT__}/${entry.output}?v=${entry.output_sha256}`;
      await image.decode();
      return [entry, image] as const;
    })
  );
  images = new Map(loaded);
}

function selectClip(name: string, frame = 0): void {
  const owner = fighter.manifest.sheets.find((entry) => entry.clips[name]);
  const source = owner?.clips[name];
  if (!owner || !source) return;
  if (owner !== sheet) discard();
  sheet = owner;
  clipName = name;
  const clip: AnimationClip = {
    id: name,
    name,
    // One-shot clips repeat here so they can be judged without pressing play.
    mode: source.mode === 'once' ? 'loop' : source.mode,
    frames: source.frames.map((index) => ({ frameIndex: index, duration: source.duration })),
  };
  player = seekToFrame(playClip(createAnimationPlayerState(), clip), frame);
  renderLists();
}

function discard(): void {
  nudges = {};
  scaleInput.value = '1';
}

function confirmLeave(): boolean {
  return !dirty() || window.confirm('Discard the unsaved changes?');
}

function drawCell(
  context: CanvasRenderingContext2D,
  source: Sheet,
  index: number,
  edited: boolean
): void {
  const image = images.get(source);
  if (!image) return;
  const [dx, dy] = (edited && nudges[index]) || [0, 0];
  const scale = edited ? Number(scaleInput.value) : 1;
  context.save();
  // Saving re-registers a resized sheet, so preview it scaled around the feet.
  context.translate(CELL / 2 + dx, GROUND + dy);
  context.scale(scale, scale);
  context.drawImage(
    image,
    (index % 4) * CELL,
    Math.floor(index / 4) * CELL,
    CELL,
    CELL,
    -CELL / 2,
    -GROUND,
    CELL,
    CELL
  );
  context.restore();
}

function drawStage(): void {
  const ratio = window.devicePixelRatio;
  const width = Math.round(stage.clientWidth * ratio);
  const height = Math.round(stage.clientHeight * ratio);
  if (stage.width !== width) stage.width = width;
  if (stage.height !== height) stage.height = height;
  const context = stage.getContext('2d');
  if (!context || !sheet) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#5b3f68';
  context.fillRect(0, 0, width, height);
  const zoom = Math.max(1, Math.floor((Math.min(width, height) / CELL) * 2) / 2);
  context.translate(Math.round((width - CELL * zoom) / 2), Math.round((height - CELL * zoom) / 2));
  context.scale(zoom, zoom);
  context.imageSmoothingEnabled = false;
  const order = cells();
  if (idle.checked) {
    const owner = fighter.manifest.sheets.find((entry) => entry.clips.idle_v2);
    context.globalAlpha = 0.35;
    if (owner)
      drawCell(context, owner, (owner.clips.idle_v2?.frames[0] ?? 0) % 16, owner === sheet);
  }
  if (onion.checked && order.length > 1) {
    context.globalAlpha = 0.3;
    const previous = order.at(player.currentFrame - 1) ?? 0;
    drawCell(context, sheet, previous, true);
  }
  context.globalAlpha = 1;
  drawCell(context, sheet, cell(), true);
  context.lineWidth = 1 / zoom;
  context.strokeStyle = '#ffcf5a';
  context.strokeRect(-1000, GROUND + 1, 3000, 0);
  context.strokeStyle = 'rgba(255,255,255,.25)';
  context.strokeRect(CELL / 2, -1000, 0, 3000);
  context.strokeRect(0, 0, CELL, CELL);
}

function renderFrameInfo(): void {
  if (!sheet) return;
  const index = cell();
  const [dx, dy] = nudges[index] ?? [0, 0];
  const locked = fighter.locked[suffix(sheet)]?.includes(index);
  const flags = flagsFor(clipName)
    .filter((entry) => entry.frame === index)
    .map((entry) => `${FINDING_TEXT[entry.kind] ?? entry.kind} (${entry.pixels} px)`);
  element('frame-info').textContent = [
    `Frame ${player.currentFrame + 1} of ${cells().length}, moved ${dx}, ${dy}.`,
    locked ? 'Tuned by hand.' : 'Placed automatically.',
    ...flags,
  ].join(' ');
  element('scale-value').textContent = `${Math.round(Number(scaleInput.value) * 100)}%`;
  element<HTMLButtonElement>('save').disabled = busy || !dirty();
  element<HTMLButtonElement>('revert').disabled = busy || !dirty();
  element<HTMLButtonElement>('auto').disabled = busy || dirty() || !locked;
  element('play').textContent = player.isPaused ? 'Play' : 'Pause';
  [...strip.children].forEach((child, position) => {
    child.setAttribute('aria-current', String(position === player.currentFrame));
  });
}

function renderLists(): void {
  element('clips').replaceChildren(
    ...fighter.manifest.sheets.flatMap((entry) =>
      Object.keys(entry.clips).map((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.append(name.replace(/_v2$/, '').replaceAll('_', ' '));
        const count = flagsFor(name).length;
        if (count > 0) {
          const badge = document.createElement('b');
          badge.textContent = String(count);
          button.append(badge);
        }
        button.setAttribute('aria-current', String(name === clipName));
        button.addEventListener('click', () => {
          const other = !entry.clips[clipName];
          if (!other || confirmLeave()) selectClip(name);
        });
        return button;
      })
    )
  );
  const source = sheet;
  if (!source) return;
  strip.replaceChildren(
    ...cells().map((index, position) => {
      const button = document.createElement('button');
      button.type = 'button';
      const thumb = document.createElement('canvas');
      thumb.width = CELL;
      thumb.height = CELL;
      const context = thumb.getContext('2d');
      if (context) drawCell(context, source, index, true);
      const caption = document.createElement('span');
      const flagged = flagsFor(clipName).some((entry) => entry.frame === index);
      caption.className = nudges[index] ? 'edit' : flagged ? 'flag' : '';
      caption.textContent = `${position + 1}${nudges[index] ? ' moved' : flagged ? ' flagged' : ''}`;
      button.append(thumb, caption);
      button.addEventListener('click', () => step(position - player.currentFrame));
      return button;
    })
  );
  renderFrameInfo();
}

function step(delta: number): void {
  const count = cells().length;
  if (count === 0) return;
  player = seekToFrame(pauseClip(player), (player.currentFrame + delta + count) % count);
  renderFrameInfo();
}

function nudge(dx: number, dy: number): void {
  if (busy) return;
  player = pauseClip(player);
  const [x, y] = nudges[cell()] ?? [0, 0];
  nudges[cell()] = [x + dx, y + dy];
  if (x + dx === 0 && y + dy === 0) delete nudges[cell()];
  renderLists();
}

async function submit(edit: Record<string, unknown>, done: string): Promise<void> {
  if (!sheet || busy) return;
  busy = true;
  const position = player.currentFrame;
  const name = character();
  say('Saving, rebuilding and checking…');
  renderFrameInfo();
  try {
    const result = await api<Fighter & { findings: Finding[] }>(`save/${name}`, {
      sheet: suffix(sheet),
      ...edit,
    });
    fighter = result;
    findings = [...findings.filter((entry) => entry.character !== name), ...result.findings];
    await loadImages();
    discard();
    sheet = null;
    selectClip(clipName, position);
    player = pauseClip(player);
    say(`${done} ${result.findings.length} open finding(s) for ${name}.`);
  } catch (error) {
    say(`Nothing was changed: ${(error as Error).message}`, true);
  } finally {
    busy = false;
    renderFrameInfo();
  }
}

const save = () => {
  if (dirty()) void submit({ nudges, scale: Number(scaleInput.value) }, 'Saved.');
};

async function openFighter(clip = 'idle_v2'): Promise<void> {
  fighter = await api<Fighter>(`fighter/${character()}`);
  await loadImages();
  sheet = null;
  selectClip(clip);
}

async function nextFlagged(): Promise<void> {
  const keys = [...new Set(findings.map((entry) => `${entry.character}/${entry.clip}`))];
  if (keys.length === 0) return say('No open findings in any fighter.');
  if (!confirmLeave()) return;
  discard();
  const next = keys[(keys.indexOf(`${character()}/${clipName}`) + 1) % keys.length] ?? '';
  const [name = '', clip = ''] = next.split('/');
  if (name !== character()) {
    fighterSelect.value = name;
    await openFighter(clip);
  } else selectClip(clip);
}

const togglePlay = () => {
  player = player.isPaused ? resumeClip(player) : pauseClip(player);
  renderFrameInfo();
};

element('play').addEventListener('click', togglePlay);
element('prev').addEventListener('click', () => step(-1));
element('step').addEventListener('click', () => step(1));
element('next').addEventListener('click', () => void nextFlagged());
element('save').addEventListener('click', save);
element('revert').addEventListener('click', () => {
  discard();
  renderLists();
});
element('auto').addEventListener('click', () => void submit({ unlock: [cell()] }, 'Reset.'));
scaleInput.addEventListener('input', renderLists);
let shownFighter = '';
fighterSelect.addEventListener('change', () => {
  if (!confirmLeave()) {
    fighterSelect.value = shownFighter;
    return;
  }
  discard();
  shownFighter = character();
  void openFighter();
});

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const distance = event.shiftKey ? 5 : 1;
  const actions: Record<string, () => void> = {
    ArrowLeft: () => nudge(-distance, 0),
    ArrowRight: () => nudge(distance, 0),
    ArrowUp: () => nudge(0, -distance),
    ArrowDown: () => nudge(0, distance),
    ' ': togglePlay,
    ',': () => step(-1),
    '.': () => step(1),
    s: save,
    n: () => void nextFlagged(),
  };
  const action = actions[event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

let last = performance.now();
let shownFrame = -1;
function frame(now: number): void {
  // The game advances clips in 60 Hz ticks, so durations mean the same here.
  const ticks = Math.min(12, (now - last) / TICK_MS);
  last = now;
  player = updateAnimationPlayer(player, ticks * Number(speedInput.value));
  if (player.currentFrame !== shownFrame) {
    shownFrame = player.currentFrame;
    renderFrameInfo();
  }
  drawStage();
  requestAnimationFrame(frame);
}

async function start(): Promise<void> {
  const data = await api<{ roster: string[]; findings: Finding[] }>('roster');
  findings = data.findings;
  fighterSelect.replaceChildren(...data.roster.map((name) => new Option(name, name)));
  shownFighter = character();
  await openFighter();
  say(`${findings.length} open finding(s) across ${data.roster.length} fighters.`);
  requestAnimationFrame(frame);
}

start().catch((error: Error) => say(error.message, true));
