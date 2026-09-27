import { type Browser, type BrowserContext, type Page, expect, test } from '@playwright/test';
import type { E2EProbeSnapshot } from '../src/app/e2e-probe';

const PHONES = [
  { name: 'iphone-se', width: 375, height: 667 },
  { name: 'iphone-14', width: 390, height: 844 },
  { name: 'android-360', width: 360, height: 800 },
] as const;

async function openMobile(
  browser: Browser,
  baseURL: string,
  viewport: { width: number; height: number }
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    baseURL,
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto('index.html');
  await page.waitForFunction(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot().ready === true, null, {
    timeout: 40_000,
  });
  return { context, page };
}

async function snapshot(page: Page): Promise<E2EProbeSnapshot> {
  const result = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot() ?? null);
  if (!result) throw new Error('Ethic Brawl E2E probe is unavailable');
  return result;
}

async function touchButton(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: label }).tap();
  await page.waitForTimeout(140);
}

async function moveJoystick(page: Page, direction: 'down' | 'left' | 'right'): Promise<void> {
  const joystick = page.locator('.arcade-touch-joystick');
  const box = await joystick.boundingBox();
  if (!box) throw new Error('Touch joystick is unavailable');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const distance = box.height * 0.4;
  const dx = direction === 'left' ? -distance : direction === 'right' ? distance : 0;
  const dy = direction === 'down' ? distance : 0;

  await joystick.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    pointerId: 41,
    isPrimary: true,
    button: 0,
    buttons: 1,
    clientX: x,
    clientY: y,
  });
  await joystick.dispatchEvent('pointermove', {
    pointerType: 'touch',
    pointerId: 41,
    isPrimary: true,
    button: 0,
    buttons: 1,
    clientX: x + dx,
    clientY: y + dy,
  });
  await page.waitForTimeout(80);
  await joystick.dispatchEvent('pointerup', {
    pointerType: 'touch',
    pointerId: 41,
    isPrimary: true,
    button: 0,
    buttons: 0,
    clientX: x + dx,
    clientY: y + dy,
  });
  await page.waitForTimeout(120);
}

async function swipeCanvas(page: Page, direction: 'left' | 'right'): Promise<void> {
  const canvas = page.locator('#game-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Game canvas is unavailable');
  const y = box.y + box.height * 0.7;
  const startX = box.x + box.width * (direction === 'right' ? 0.25 : 0.75);
  const endX = box.x + box.width * (direction === 'right' ? 0.72 : 0.28);

  await canvas.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    pointerId: 77,
    isPrimary: true,
    button: 0,
    buttons: 1,
    clientX: startX,
    clientY: y,
  });
  await canvas.dispatchEvent('pointermove', {
    pointerType: 'touch',
    pointerId: 77,
    isPrimary: true,
    button: 0,
    buttons: 1,
    clientX: endX,
    clientY: y,
  });
  await canvas.dispatchEvent('pointerup', {
    pointerType: 'touch',
    pointerId: 77,
    isPrimary: true,
    button: 0,
    buttons: 0,
    clientX: endX,
    clientY: y,
  });
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

for (const phone of PHONES) {
  test(`mobile layout ${phone.name} keeps stage and controls reachable`, async ({
    browser,
    browserName,
  }, testInfo) => {
    test.skip(browserName !== 'chromium', 'mobile certification uses Chromium touch emulation');
    const { context, page } = await openMobile(
      browser,
      String(testInfo.project.use.baseURL),
      phone
    );
    try {
      await expect(page.locator('#game-container')).toHaveAttribute('data-mobile-touch', 'enabled');
      const documentMetrics = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        pixelRatio: devicePixelRatio,
      }));
      expect(documentMetrics.scrollWidth).toBeLessThanOrEqual(documentMetrics.width);
      expect(documentMetrics.scrollHeight).toBeLessThanOrEqual(documentMetrics.height);
      expect(documentMetrics.pixelRatio).toBe(2);

      const canvas = await page.locator('#game-canvas').boundingBox();
      expect(canvas).not.toBeNull();
      if (!canvas) throw new Error('Canvas bounds are unavailable');
      expect(canvas.y).toBeGreaterThanOrEqual(60);
      expect(canvas.x + canvas.width).toBeLessThanOrEqual(phone.width + 0.5);
      expect(canvas.y + canvas.height).toBeLessThanOrEqual(phone.height + 0.5);
      expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 2);

      for (const control of [
        page.locator('.arcade-touch-joystick'),
        page.getByRole('button', { name: 'Attack' }),
        page.getByRole('button', { name: 'Block' }),
        page.getByRole('button', { name: 'Special' }),
        page.getByRole('button', { name: 'Jump' }),
      ]) {
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        if (!box) throw new Error('Control bounds are unavailable');
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(overlaps(canvas, box)).toBe(false);
      }

      await testInfo.attach(`mobile-${phone.name}-start.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    } finally {
      await context.close();
    }
  });
}

test('touch-only Story flow reaches combat, attacks, swipes to evade, and advances', async ({
  browser,
  browserName,
}, testInfo) => {
  test.skip(browserName !== 'chromium', 'mobile certification uses Chromium touch emulation');
  test.setTimeout(120_000);
  const { context, page } = await openMobile(
    browser,
    String(testInfo.project.use.baseURL),
    PHONES[1]
  );
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`);
  });

  try {
    await moveJoystick(page, 'down');
    await moveJoystick(page, 'down');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-start-menu-index', '2');

    await touchButton(page, 'Attack');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', 'character-select');
    await touchButton(page, 'Attack');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', 'stage-intro');
    await touchButton(page, 'Attack');
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', 'fight');
    await page.waitForTimeout(900);

    await testInfo.attach('mobile-iphone-14-fight.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await touchButton(page, 'Attack');
    await expect
      .poll(async () => (await snapshot(page)).fight.player1AttackId, { timeout: 4_000 })
      .not.toBeNull();
    await page.waitForTimeout(750);

    await swipeCanvas(page, 'right');
    await expect(page.locator('#game-container')).toHaveAttribute(
      'data-mobile-last-gesture',
      'swipe-right'
    );
    await expect
      .poll(async () => (await snapshot(page)).fight.player1RollFrames, { timeout: 4_000 })
      .toBeGreaterThan(0);

    await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.resolveCurrentMatch(1));
    await expect(page.locator('#e2e-status')).toHaveAttribute('data-scene', 'stage-intro', {
      timeout: 20_000,
    });
    expect((await snapshot(page)).app.stageEncounterIndex).toBe(1);

    await testInfo.attach('mobile-iphone-14-story-progressed.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    const productErrors = runtimeErrors.filter(
      (message) =>
        !message.includes("Failed to execute 'setPointerCapture'") &&
        !message.includes('No active pointer with the given id')
    );
    expect(productErrors).toEqual([]);
  } finally {
    await context.close();
  }
});
