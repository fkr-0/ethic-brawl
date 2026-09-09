import { type Page, expect, test } from '@playwright/test';
import type { E2EProbeSnapshot } from '../src/app/e2e-probe';

interface RouteExpectation {
  order: number;
  opponents: readonly [string, string, string];
  rules: readonly [string, string, string];
}

const ROUTES: readonly RouteExpectation[] = [
  {
    order: 1,
    opponents: ['socrates', 'schmitt', 'machiavelli'],
    rules: ['market_procession', 'archive_lockdown', 'gate_judgment'],
  },
  {
    order: 2,
    opponents: ['diogenes', 'bakunin', 'camus'],
    rules: ['ruin_scarcity', 'mutual_aid_breakout', 'storm_limit'],
  },
  {
    order: 3,
    opponents: ['stirner', 'marx', 'foucault'],
    rules: ['market_ownness', 'alienation_shift', 'panopticon_rain'],
  },
  {
    order: 4,
    opponents: ['kant', 'schmitt', 'machiavelli'],
    rules: ['universal_exception', 'state_of_exception', 'elevator_virtue'],
  },
  {
    order: 5,
    opponents: ['leibniz', 'kierkegaard', 'deleuze_guattari'],
    rules: ['sufficient_reason', 'anxiety_protocol', 'rhizome_escape'],
  },
  {
    order: 6,
    opponents: ['machiavelli', 'marx', 'schmitt'],
    rules: ['means_and_ends', 'ownership_verdict', 'sovereign_finale'],
  },
];

async function snapshot(page: Page): Promise<E2EProbeSnapshot> {
  const value = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot() ?? null);
  if (!value) throw new Error('Ethic Brawl E2E probe is not installed');
  return value;
}

async function waitForScene(page: Page, scene: E2EProbeSnapshot['currentScene']): Promise<void> {
  await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', scene ?? 'none', {
    timeout: 20_000,
  });
}

async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(80);
  await page.keyboard.up(key);
  await page.waitForTimeout(40);
}

async function resolveWin(page: Page): Promise<void> {
  await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.resolveCurrentMatch(1));
}

async function enterStoryFromStart(page: Page, firstRun: boolean): Promise<void> {
  if (firstRun) {
    await tap(page, 's');
    await tap(page, 's');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-start-menu-index', '2');
  }
  await tap(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tap(page, 'Enter');
  await waitForScene(page, 'stage-intro');
}

async function clearCurrentRoute(page: Page, route: RouteExpectation): Promise<void> {
  for (let wave = 0; wave < 3; wave++) {
    let current = await snapshot(page);
    expect(current.app.stageNumber).toBe(route.order);
    expect(current.app.stageEncounterIndex).toBe(wave);
    expect(current.app.pendingSelection.player2).toBe(route.opponents[wave]);

    await tap(page, 'Enter');
    await waitForScene(page, 'fight');
    current = await snapshot(page);
    expect(current.fight.player2Character).toBe(route.opponents[wave]);
    expect(current.fight.rulesId).toBe(route.rules[wave]);

    await resolveWin(page);
    await waitForScene(page, wave === 2 ? 'trial' : 'stage-intro');
  }

  // Choosing the first authored route reward is durable unlock evidence for
  // the route named by unlocksAfterClear. Upgrade remains optional as before.
  await tap(page, 'Enter');
  await waitForScene(page, 'upgrade');
  await tap(page, 'Backspace');
  await waitForScene(page, 'results');
  await tap(page, 'Enter');
  await waitForScene(page, 'start');
}

test('reward unlock chain makes every authored Story route playable through the browser shell', async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`);
  });

  await page.goto('index.html');
  await waitForScene(page, 'start');

  for (const [index, route] of ROUTES.entries()) {
    await enterStoryFromStart(page, index === 0);
    await clearCurrentRoute(page, route);
  }

  expect(runtimeErrors).toEqual([]);
});
