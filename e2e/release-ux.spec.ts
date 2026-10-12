import { type Page, expect, test } from '@playwright/test';
import type { E2EProbeSnapshot } from '../src/app/e2e-probe';

async function getSnapshot(page: Page): Promise<E2EProbeSnapshot> {
  const snapshot = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot() ?? null);
  if (!snapshot) throw new Error('Ethic Brawl E2E probe is not installed');
  return snapshot;
}

async function waitForReportedScene(
  page: Page,
  scene: E2EProbeSnapshot['currentScene']
): Promise<void> {
  await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', scene ?? 'none', {
    timeout: 20_000,
  });
}

async function waitForScene(page: Page, scene: E2EProbeSnapshot['currentScene']): Promise<void> {
  await waitForReportedScene(page, scene);
  await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene-transitioning', 'false', {
    timeout: 20_000,
  });
}

async function tapKey(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(75);
  await page.keyboard.up(key);
  await page.waitForTimeout(55);
}

async function resolveCurrentMatch(page: Page, winner: 1 | 2): Promise<void> {
  await page.evaluate((matchWinner) => {
    window.__ETHIC_BRAWL_E2E__?.resolveCurrentMatch(matchWinner);
  }, winner);
}

async function exercisePauseSettingsRoundTrip(page: Page): Promise<void> {
  await page.waitForTimeout(650);
  const beforePause = await getSnapshot(page);
  await tapKey(page, 'Escape');
  await waitForScene(page, 'pause');
  expect((await getSnapshot(page)).app.pauseMenuIndex).toBe(0);

  await tapKey(page, 's');
  expect((await getSnapshot(page)).app.pauseMenuIndex).toBe(1);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'settings');
  expect((await getSnapshot(page)).app.settingsReturnScene).toBe('pause');

  // Always take at least one tab step so the keybinding row focus is reset.
  for (let attempt = 0; attempt < 3; attempt++) {
    await tapKey(page, 'd');
    if ((await getSnapshot(page)).app.settingsTab === 'keybindings') break;
  }
  expect((await getSnapshot(page)).app.settingsTab).toBe('keybindings');
  await tapKey(page, 'Enter'); // switch the active edit target
  await tapKey(page, 's');
  await tapKey(page, 'Enter'); // edit Move Left for the selected player
  expect((await getSnapshot(page)).app.editingKeybinding?.action).toBe('moveLeft');
  await tapKey(page, 'Backspace');
  expect((await getSnapshot(page)).app.editingKeybinding).toBeNull();

  await tapKey(page, 'Backspace');
  await waitForScene(page, 'pause');
  await tapKey(page, 'Escape');
  await waitForScene(page, 'fight');
  const afterResume = await getSnapshot(page);
  expect(afterResume.fight.round).toBe(beforePause.fight.round);
  expect(afterResume.fight.roundTimeRemaining).toBeLessThanOrEqual(
    (beforePause.fight.roundTimeRemaining ?? 0) + 0.25
  );
}

async function leaveFightViaPauseMenu(page: Page): Promise<void> {
  await tapKey(page, 'Escape');
  await waitForScene(page, 'pause');
  await tapKey(page, 's');
  await tapKey(page, 's');
  expect((await getSnapshot(page)).app.pauseMenuIndex).toBe(2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'start');
}

test('pause navigation owns input while its lazy renderer is still loading', async ({ page }) => {
  let releaseRendererRequest: (() => void) | null = null;
  let observeRendererRequest: (() => void) | null = null;
  let finishRendererRequest: (() => void) | null = null;
  const rendererGate = new Promise<void>((resolve) => {
    releaseRendererRequest = resolve;
  });
  const rendererRequested = new Promise<void>((resolve) => {
    observeRendererRequest = resolve;
  });
  const rendererRequestFinished = new Promise<void>((resolve) => {
    finishRendererRequest = resolve;
  });
  const transientRendererChunk = /\/assets\/transient-menu-renderers-[^/]+\.js(?:\?.*)?$/;

  await page.route(transientRendererChunk, async (route) => {
    observeRendererRequest?.();
    try {
      const response = await route.fetch();
      await rendererGate;
      await route.fulfill({ response });
    } finally {
      finishRendererRequest?.();
    }
  });

  try {
    await page.goto('index.html');
    await waitForScene(page, 'start');
    await tapKey(page, 'Enter');
    await waitForScene(page, 'character-select');
    await tapKey(page, 'Enter');
    await tapKey(page, 'Enter');
    await waitForScene(page, 'fight');

    await page.keyboard.press('Escape');
    await waitForReportedScene(page, 'pause');
    await rendererRequested;

    // The pause scene must own updates before the lazy Canvas renderer resolves.
    // The old awaited-import path reports `pause` here while still suppressing
    // scene updates, deterministically losing this single navigation edge.
    expect((await getSnapshot(page)).sceneTransitioning).toBe(false);
    await page.keyboard.press('s');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-pause-menu-index', '1');
  } finally {
    releaseRendererRequest?.();
    await rendererRequestFinished;
    await page.unroute(transientRendererChunk);
  }
});

test('release roster boundaries and pause/settings navigation stay isolated across all modes', async ({
  page,
}) => {
  await page.goto('index.html');
  await waitForScene(page, 'start');

  // Main-menu settings owns a direct back edge to the menu, independently of
  // the pause-owned settings round-trip exercised for every fight mode below.
  // Training is appended after Settings, so navigate to Settings explicitly
  // instead of relying on the old four-item wrap from Versus.
  await tapKey(page, 's');
  await tapKey(page, 's');
  await tapKey(page, 's');
  expect((await getSnapshot(page)).app.startMenuIndex).toBe(3);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'settings');
  expect((await getSnapshot(page)).app.settingsReturnScene).toBe('start');
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'start');
  await tapKey(page, 'w');
  await tapKey(page, 'w');
  await tapKey(page, 'w');
  expect((await getSnapshot(page)).app.startMenuIndex).toBe(0);

  // Versus uses the polished release roster and owns no campaign state.
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  expect((await getSnapshot(page)).app.gameMode).toBe('vs');
  await tapKey(page, 'Enter');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  await exercisePauseSettingsRoundTrip(page);
  await leaveFightViaPauseMenu(page);

  // AI showcase is an explicit 18-fighter runtime laboratory. Moving left from
  // index zero proves the development roster reaches its eighteenth entry.
  await tapKey(page, 's');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  expect((await getSnapshot(page)).app.gameMode).toBe('ai-vs-ai');
  await tapKey(page, 'a');
  expect((await getSnapshot(page)).app.player1SelectIndex).toBe(17);
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'start');

  // Moving directly from the runtime lab into Story clamps the stale index to
  // the thirteenth polished fighter instead of leaking an unreleased fighter.
  await tapKey(page, 's');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  let snapshot = await getSnapshot(page);
  expect(snapshot.app.gameMode).toBe('stage');
  expect(snapshot.app.player1SelectIndex).toBe(12);
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'start');

  // Re-enter AI showcase and verify pause/settings/menu state does not leak.
  await tapKey(page, 'w');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  snapshot = await getSnapshot(page);
  expect(snapshot.app.gameMode).toBe('ai-vs-ai');
  await exercisePauseSettingsRoundTrip(page);

  // Showcase results explicitly rerun the same laboratory matchup as a fresh fight.
  const showcaseSelection = (await getSnapshot(page)).app.pendingSelection;
  await resolveCurrentMatch(page, 1);
  await waitForScene(page, 'results');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  snapshot = await getSnapshot(page);
  expect(snapshot.app.pendingSelection).toEqual(showcaseSelection);
  expect(snapshot.fight.hasResult).toBe(false);
  await leaveFightViaPauseMenu(page);

  // Story pause exposes an explicit abandon action. It clears the resumable run
  // before returning to the menu; selecting Story again therefore starts fresh.
  await tapKey(page, 's');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'stage-intro');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  expect((await getSnapshot(page)).app.gameMode).toBe('stage');
  await exercisePauseSettingsRoundTrip(page);
  await leaveFightViaPauseMenu(page);

  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  snapshot = await getSnapshot(page);
  expect(snapshot.app.gameMode).toBe('stage');
  expect(snapshot.app.storyMenuOpen).toBe(false);
});
