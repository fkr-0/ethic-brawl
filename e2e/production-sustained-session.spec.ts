import { type Page, expect, test } from '@playwright/test';
import { STORAGE_KEYS } from '../src/app/config';
import type { E2EProbeSnapshot } from '../src/app/e2e-probe';

const OPTIONAL_RENDERER_ASSET =
  /\/(?:ethic-pixi-bridge|browserAll|webworkerAll|WebGLRenderer|WebGPURenderer|CanvasRenderer|RenderTargetSystem|BitmapFont|BufferResource)-/;
const requestedSustainedFightSeconds = Number(process.env.ARCADE_SUSTAINED_FIGHT_SECONDS ?? 20);
const SUSTAINED_FIGHT_SECONDS = Number.isFinite(requestedSustainedFightSeconds)
  ? Math.max(15, requestedSustainedFightSeconds)
  : 20;

async function getSnapshot(page: Page): Promise<E2EProbeSnapshot> {
  const snapshot = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot() ?? null);
  if (!snapshot) throw new Error('Ethic Brawl E2E probe is not installed');
  return snapshot;
}

async function waitForScene(page: Page, scene: E2EProbeSnapshot['currentScene']): Promise<void> {
  await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', scene ?? 'none', {
    timeout: 20_000,
  });
}

async function tapKey(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(65);
  await page.keyboard.up(key);
  await page.waitForTimeout(45);
}

async function selectStartItem(page: Page, targetIndex: number): Promise<void> {
  await waitForScene(page, 'start');
  for (let attempt = 0; attempt < 4; attempt++) {
    if ((await getSnapshot(page)).app.startMenuIndex === targetIndex) return;
    await tapKey(page, 's');
  }
  throw new Error(`Could not select start-menu index ${targetIndex}`);
}

async function enterNonStoryFight(page: Page, targetIndex: 0 | 1): Promise<void> {
  await selectStartItem(page, targetIndex);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
}

async function enterFreshStory(page: Page): Promise<void> {
  await selectStartItem(page, 2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
}

async function enterStoryFight(page: Page): Promise<void> {
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
}

async function resolveCurrentMatch(page: Page, winner: 1 | 2): Promise<void> {
  await page.evaluate(
    (matchWinner) => window.__ETHIC_BRAWL_E2E__?.resolveCurrentMatch(matchWinner),
    winner
  );
}

async function exercisePauseSettingsRoundTrip(page: Page): Promise<void> {
  const before = await getSnapshot(page);
  await tapKey(page, 'Escape');
  await waitForScene(page, 'pause');
  await tapKey(page, 's');
  expect((await getSnapshot(page)).app.pauseMenuIndex).toBe(1);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'settings');
  expect((await getSnapshot(page)).app.settingsReturnScene).toBe('pause');
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'pause');
  await tapKey(page, 'Escape');
  await waitForScene(page, 'fight');
  const after = await getSnapshot(page);
  expect(after.fight.round).toBe(before.fight.round);
  expect(after.fight.frameCount).toBeGreaterThanOrEqual(before.fight.frameCount);
}

async function abandonFightToMenu(page: Page): Promise<void> {
  await tapKey(page, 'Escape');
  await waitForScene(page, 'pause');
  await tapKey(page, 's');
  await tapKey(page, 's');
  expect((await getSnapshot(page)).app.pauseMenuIndex).toBe(2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'start');
}

async function readRuntimeMetrics(page: Page) {
  return page.evaluate(() => {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return {
      heap: memory?.usedJSHeapSize ?? null,
      resources: resources.length,
      transferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
      decodedBytes: resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
    };
  });
}

function matchResetSignature(snapshot: E2EProbeSnapshot) {
  // Compare only configuration that is stable across the first rendered fight ticks. Mutable
  // health, lane, energy, action, and position state is compared below at matching authoritative
  // FightController frame numbers, avoiding a browser-scheduling race between two fresh fights.
  return {
    selection: snapshot.app.pendingSelection,
    player1: snapshot.fight.player1Character,
    player2: snapshot.fight.player2Character,
    rulesId: snapshot.fight.rulesId,
    player1Difficulty: snapshot.fight.player1AIDifficulty,
    player2Difficulty: snapshot.fight.player2AIDifficulty,
  };
}

async function captureAiCombatTrace(page: Page, maxFrame = 240) {
  return page.evaluate(
    (targetFrame) =>
      new Promise<
        Array<{
          frame: number;
          player1Action: string;
          player2Action: string;
          player1State: string | null;
          player2State: string | null;
          player1Health: number | null;
          player2Health: number | null;
          player1X: number | null;
          player2X: number | null;
          player1Lane: number | null;
          player2Lane: number | null;
          player1Energy: number | null;
          player2Energy: number | null;
          player1AttackId: string | null;
          player2AttackId: string | null;
        }>
      >((resolve, reject) => {
        const deadline = performance.now() + 15_000;
        const sampleState = () => {
          const snapshot = window.__ETHIC_BRAWL_E2E__?.getSnapshot();
          if (!snapshot) throw new Error('Ethic Brawl E2E probe disappeared during AI trace');
          return {
            frame: snapshot.fight.frameCount,
            player1Action: snapshot.fight.player1AIAction,
            player2Action: snapshot.fight.player2AIAction,
            player1State: snapshot.fight.player1State,
            player2State: snapshot.fight.player2State,
            player1Health: snapshot.fight.player1Health,
            player2Health: snapshot.fight.player2Health,
            player1X: snapshot.fight.player1X,
            player2X: snapshot.fight.player2X,
            player1Lane: snapshot.fight.player1Lane,
            player2Lane: snapshot.fight.player2Lane,
            player1Energy: snapshot.fight.player1Energy,
            player2Energy: snapshot.fight.player2Energy,
            player1AttackId: snapshot.fight.player1AttackId,
            player2AttackId: snapshot.fight.player2AttackId,
          };
        };
        const samples = new Map<number, ReturnType<typeof sampleState>>();
        const capture = () => {
          try {
            const sample = sampleState();
            if (sample.frame > 0 && !samples.has(sample.frame)) samples.set(sample.frame, sample);
            if (sample.frame >= targetFrame) {
              resolve([...samples.values()]);
              return;
            }
            if (performance.now() >= deadline) {
              reject(new Error(`AI trace did not reach fight frame ${targetFrame}`));
              return;
            }
            requestAnimationFrame(capture);
          } catch (error) {
            reject(error);
          }
        };
        capture();
      }),
    maxFrame
  );
}

function expectDeterministicReplay(
  first: Awaited<ReturnType<typeof captureAiCombatTrace>>,
  replayed: Awaited<ReturnType<typeof captureAiCombatTrace>>
): number {
  const replayedByFrame = new Map(replayed.map((sample) => [sample.frame, sample]));
  const common = first.filter((sample) => replayedByFrame.has(sample.frame));
  // The game may advance multiple fixed simulation frames between browser rAF samples. Require a
  // substantial shared frame set, then keep exact equality for every authoritative frame sampled
  // by both runs instead of mistaking browser callback density for simulation nondeterminism.
  expect(common.length).toBeGreaterThanOrEqual(96);
  for (const sample of common) {
    expect(
      replayedByFrame.get(sample.frame),
      `AI/combat replay drift at frame ${sample.frame}`
    ).toEqual(sample);
  }
  return common.length;
}

test('sustains repeated Versus, AI Showcase, and full Story lifecycle without progressive resource failure', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const runtimeErrors: string[] = [];
  const optionalRendererRequests: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) runtimeErrors.push(`${response.status()} ${response.url()}`);
  });
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname;
    if (OPTIONAL_RENDERER_ASSET.test(pathname)) optionalRendererRequests.push(pathname);
  });

  await page.goto('index.html');
  await waitForScene(page, 'start');
  const baselineMetrics = await readRuntimeMetrics(page);

  // Repeated Versus sessions must teardown cleanly and return through the routed results edge.
  for (let iteration = 0; iteration < 2; iteration++) {
    await enterNonStoryFight(page, 0);
    await exercisePauseSettingsRoundTrip(page);
    await resolveCurrentMatch(page, 1);
    await waitForScene(page, 'results');
    await tapKey(page, 'Enter');
    await waitForScene(page, 'start');
  }

  // AI Showcase rematch must rebuild the same deterministic combat seed/setup rather than
  // inheriting controller state. Compare the live production-mounted AI/combat trace at matching
  // FightController frame numbers; this exercises the hashed AI seed, action routing, movement,
  // combat state, energy, and attack selection without introducing a second simulation seam.
  await enterNonStoryFight(page, 1);
  await exercisePauseSettingsRoundTrip(page);
  const firstAiSignature = matchResetSignature(await getSnapshot(page));
  const firstAiTrace = await captureAiCombatTrace(page);
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'results');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  const replayedAiSignature = matchResetSignature(await getSnapshot(page));
  expect(replayedAiSignature).toEqual(firstAiSignature);
  const replayedAiTrace = await captureAiCombatTrace(page);
  const deterministicAiFrames = expectDeterministicReplay(firstAiTrace, replayedAiTrace);
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'results');
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'start');

  // Story: defeat/retry, pause/settings, stable reload/resume, three wins, reward/upgrade,
  // terminal archive. Outcome forcing stays behind FightRuntime -> FightController.
  await enterFreshStory(page);
  await enterStoryFight(page);
  await exercisePauseSettingsRoundTrip(page);
  await resolveCurrentMatch(page, 2);
  await waitForScene(page, 'results');
  expect((await getSnapshot(page)).app.stageEncounterWins).toBe(0);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
  await enterStoryFight(page);
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'stage-intro');
  expect((await getSnapshot(page)).app.stageEncounterIndex).toBe(1);

  await page.reload();
  await waitForScene(page, 'start');
  await selectStartItem(page, 2);
  await tapKey(page, 'Enter');
  await expect(page.locator('#e2e-status')).toHaveAttribute('data-story-menu-open', 'true');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
  expect((await getSnapshot(page)).app.stageEncounterIndex).toBe(1);

  await enterStoryFight(page);
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'stage-intro');
  expect((await getSnapshot(page)).app.stageEncounterIndex).toBe(2);
  await enterStoryFight(page);
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'trial');
  expect((await getSnapshot(page)).app.stageEncounterWins).toBe(3);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'upgrade');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'results');
  expect((await getSnapshot(page)).app.stageNumber).toBe(2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'start');

  const archived = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}'),
    STORAGE_KEYS.PROGRESS
  );
  expect(archived.campaignProgress).toBeNull();

  // Re-enter already-loaded content and hold a real Canvas fight long enough to expose
  // progressive resource, frame-time, or asset-loading regressions. No new resource fetch
  // should be needed once the matchup is resident.
  await enterNonStoryFight(page, 0);
  const steadyBefore = await readRuntimeMetrics(page);
  const fightFrameBefore = (await getSnapshot(page)).fight.frameCount;
  await page.waitForTimeout(SUSTAINED_FIGHT_SECONDS * 1_000);
  const steadyAfter = await readRuntimeMetrics(page);
  const finalSnapshot = await getSnapshot(page);
  const fightFrameDelta = finalSnapshot.fight.frameCount - fightFrameBefore;
  expect(fightFrameDelta).toBeGreaterThan(SUSTAINED_FIGHT_SECONDS * 45);
  expect(steadyAfter.resources).toBe(steadyBefore.resources);
  expect(finalSnapshot.renderer.backend).toBe('canvas2d');
  expect(finalSnapshot.renderer.renderPerformance.count).toBeGreaterThanOrEqual(120);
  expect(finalSnapshot.renderer.renderPerformance.p95Ms).toBeLessThan(80);
  expect(finalSnapshot.sprites.failedCharacters).toEqual([]);

  const finalMetrics = await readRuntimeMetrics(page);
  if (baselineMetrics.heap !== null && finalMetrics.heap !== null) {
    expect(finalMetrics.heap - baselineMetrics.heap).toBeLessThan(96 * 1024 * 1024);
  }
  expect(runtimeErrors).toEqual([]);
  expect(optionalRendererRequests).toEqual([]);
  console.info('Ethic sustained production session', {
    sustainedFightSeconds: SUSTAINED_FIGHT_SECONDS,
    baselineMetrics,
    steadyBefore,
    steadyAfter,
    finalMetrics,
    fightFrameDelta,
    deterministicAiFrames,
    renderPerformance: finalSnapshot.renderer.renderPerformance,
  });
});

test('recovers malformed Story storage while preserving unrelated save data and supports abandon/new-run', async ({
  page,
}) => {
  test.setTimeout(75_000);
  await page.goto('index.html');
  await waitForScene(page, 'start');
  await enterFreshStory(page);

  const sentinelScore = {
    character: 'kant',
    score: 424242,
    stage: 3,
    date: '2026-08-21T00:00:00.000Z',
  };
  await page.evaluate(
    ({ key, sentinel }) => {
      const raw = localStorage.getItem(key);
      if (!raw) throw new Error('Expected current Story save before corruption test');
      const data = JSON.parse(raw);
      data.settings.masterVolume = 0.23;
      data.bestScores = [sentinel];
      data.unlockedItems = ['phase6-sentinel'];
      if (!data.campaignProgress?.flow) throw new Error('Expected current-format Story flow');
      // A trial boundary is contradictory while encounter zero is still uncleared. Current
      // format recovery must discard only campaignProgress, not the rest of the aggregate save.
      data.campaignProgress.flow.resumeScene = 'trial';
      data.campaignProgress.flow.latestResult = null;
      localStorage.setItem(key, JSON.stringify(data));
      localStorage.setItem('ethic_phase6_unrelated', 'preserve-me');
    },
    { key: STORAGE_KEYS.PROGRESS, sentinel: sentinelScore }
  );

  await page.reload();
  await waitForScene(page, 'start');
  await selectStartItem(page, 2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  const recovered = await page.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      campaignProgress: data.campaignProgress,
      settings: data.settings,
      bestScores: data.bestScores,
      unlockedItems: data.unlockedItems,
      unrelated: localStorage.getItem('ethic_phase6_unrelated'),
    };
  }, STORAGE_KEYS.PROGRESS);
  expect(recovered.campaignProgress).toBeNull();
  expect(recovered.settings.masterVolume).toBe(0.23);
  expect(recovered.bestScores).toEqual([sentinelScore]);
  expect(recovered.unlockedItems).toEqual(['phase6-sentinel']);
  expect(recovered.unrelated).toBe('preserve-me');

  // Confirm a replacement run, then abandon it through the real Story pause action.
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
  await enterStoryFight(page);
  await abandonFightToMenu(page);
  await selectStartItem(page, 2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  expect((await getSnapshot(page)).app.storyMenuOpen).toBe(false);

  // Raw malformed JSON is unrecoverable as aggregate data, but it must fail closed instead of
  // crashing. Confirming a new fighter then replaces it with a valid current-format save while
  // unrelated localStorage remains untouched.
  await page.evaluate((key) => localStorage.setItem(key, '{malformed'), STORAGE_KEYS.PROGRESS);
  await page.reload();
  await waitForScene(page, 'start');
  await selectStartItem(page, 2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
  const repaired = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return {
      data: raw ? JSON.parse(raw) : null,
      unrelated: localStorage.getItem('ethic_phase6_unrelated'),
    };
  }, STORAGE_KEYS.PROGRESS);
  expect(repaired.data?.version).toBe(2);
  expect(repaired.data?.campaignProgress?.flow?.formatVersion).toBe(2);
  expect(repaired.unrelated).toBe('preserve-me');
});
