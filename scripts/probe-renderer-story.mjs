// Service-free production browser qualification. No server, network origin, or
// persistent browser profile. Mobile progression requires a VITE_E2E=true build.
// Usage: node scripts/probe-renderer-story.mjs <dist-dir> <fixed|inherited> [mobile]
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(process.argv[2] ?? 'dist');
const expectation = process.argv[3] ?? 'fixed';
assert.ok(['fixed', 'inherited'].includes(expectation));
const base = 'https://ethic-brawl.invalid/ethic-brawl/';
const prefix = '/ethic-brawl/';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};
const bridge = /\/ethic-pixi-bridge-[^/]+\.js$/;
const tile = /\/babylon_ziggurat_step-[^/]+\.png$/;
const optional =
  /\/(?:ethic-pixi-bridge|browserAll|webworkerAll|WebGLRenderer|WebGPURenderer|CanvasRenderer|RenderTargetSystem|BitmapFont|BufferResource|Filter)-/;
const browser = await chromium.launch({ headless: true, timeout: 15_000 });
const results = [];
const modes =
  process.argv[4] === 'mobile'
    ? ['mobile']
    : expectation === 'inherited'
      ? ['canvas', 'bridge']
      : ['canvas', 'bridge', 'blocked-chunk', 'blocked-texture'];

try {
  for (const mode of modes) {
    const mobile = mode === 'mobile';
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
      serviceWorkers: 'block',
    });
    const result = {
      mode,
      expectation,
      requests: [],
      blocked: [],
      errors: [],
      workers: [],
      observations: [],
    };
    results.push(result);
    try {
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin || !url.pathname.startsWith(prefix)) {
          await route.abort();
          return;
        }
        result.requests.push(url.pathname);
        if (
          (mode === 'blocked-chunk' && bridge.test(url.pathname)) ||
          (mode === 'blocked-texture' && tile.test(url.pathname))
        ) {
          result.blocked.push(url.pathname);
          await route.abort('failed');
          return;
        }
        const file = resolve(
          root,
          decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html'
        );
        if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
          await route.fulfill({ status: 404, body: 'Not found' });
          return;
        }
        await route.fulfill({
          path: file,
          status: 200,
          contentType: mime[extname(file)] ?? 'application/octet-stream',
          headers: { 'cache-control': 'no-store' },
        });
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => result.errors.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type()))
          result.errors.push(`${message.type()}: ${message.text()}`);
      });
      page.on('worker', (worker) => result.workers.push(worker.url()));
      const snap = () => page.evaluate(() => window.__ETHIC_BRAWL_E2E__.getSnapshot());
      const wait = (fn, arg = null, timeout = 15_000) => page.waitForFunction(fn, arg, { timeout });
      const scene = (name) =>
        wait((name) => window.__ETHIC_BRAWL_E2E__?.getSnapshot().currentScene === name, name);
      await page.goto(
        base +
          (['bridge', 'blocked-chunk', 'blocked-texture'].includes(mode) ? '?renderer=bridge' : '')
      );
      if (mode === 'bridge' && expectation === 'inherited') {
        // The negative must independently reproduce both the missing readiness
        // and the CSP denial; an arbitrary startup failure is not sufficient.
        let timedOut = false;
        try {
          await wait(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot().ready === true, null, 12_000);
        } catch (error) {
          if (error.name !== 'TimeoutError') throw error;
          timedOut = true;
        }
        assert.ok(timedOut, 'inherited bridge unexpectedly ready');
        assert.ok(
          result.errors.some((x) => /worker.*blob:.*Content Security Policy/i.test(x)),
          result.errors.join('\n')
        );
        result.status = 'reproduced-inherited-failure';
        continue;
      }
      await wait(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot().ready === true);
      const start = await snap();
      result.renderer = start.renderer;
      const csp = await page
        .locator('meta[http-equiv="Content-Security-Policy"]')
        .getAttribute('content');
      assert.ok(csp.includes("script-src 'self';"));
      assert.ok(!/worker-src[^;]*blob:|unsafe-eval/.test(csp));
      result.csp = csp;
      if (!mobile) {
        const expected =
          mode === 'bridge' ? 'ready' : mode.startsWith('blocked-') ? 'failed' : 'disabled';
        assert.equal(start.renderer.bridgeLoadStatus, expected, start.renderer.bridgeLoadError);
        assert.equal(start.renderer.bridgeEnabled, mode === 'bridge');
        assert.equal(start.renderer.backend, mode === 'bridge' ? 'pixi-canvas-bridge' : 'canvas2d');
        assert.equal(await page.locator('#ethic-pixi-bridge').count(), mode === 'bridge' ? 1 : 0);
        if (mode === 'canvas') assert.ok(!result.requests.some((x) => optional.test(x)));
        else assert.ok(result.requests.some((x) => bridge.test(x)));
        if (mode.startsWith('blocked-')) {
          assert.ok(start.renderer.bridgeLoadError);
          assert.ok(result.blocked.length > 0, 'fault injection did not execute');
        }
        assert.equal(
          await page.evaluate(() => window.__ETHIC_BRAWL_E2E__.transitionTo('fight')),
          true
        );
        await scene('fight');
        await wait(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot().fight.frameCount > 5);
        result.fight = (await snap()).fight;
        if (mode === 'bridge') {
          await wait(
            () => document.querySelector('#ethic-pixi-bridge')?.dataset.nativeActors === 'true'
          );
          assert.ok(!result.errors.some((x) => /worker.*blob:.*Content Security Policy/i.test(x)));
          assert.equal(result.workers.length, 0);
        }
      } else {
        // Record each rendered simulation frame before injecting input. This
        // retains transient attack/roll evidence even if later polls miss it.
        await page.evaluate(() => {
          window.__fixtureFrames = [];
          let last = '';
          const record = () => {
            const s = window.__ETHIC_BRAWL_E2E__.getSnapshot();
            const key = `${s.currentScene}:${s.frameCount}:${s.fight.frameCount}`;
            if (key !== last) {
              window.__fixtureFrames.push({
                scene: s.currentScene,
                frame: s.frameCount,
                fightFrame: s.fight.frameCount,
                state: s.fight.player1State,
                attack: s.fight.player1AttackId,
                roll: s.fight.player1RollFrames,
                menu: s.app.startMenuIndex,
                encounter: s.app.stageEncounterIndex,
              });
              last = key;
            }
            requestAnimationFrame(record);
          };
          requestAnimationFrame(record);
        });
        const cdp = await context.newCDPSession(page);
        const touch = (type, x, y) =>
          cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
          });
        const bounds = async (locator) => {
          const box = await locator.boundingBox();
          assert.ok(box);
          return box;
        };
        const frame = async () => (await snap()).frameCount;
        const advance = async (n) =>
          wait(
            (target) => window.__ETHIC_BRAWL_E2E__.getSnapshot().frameCount >= target,
            (await frame()) + n
          );
        const attack = async () => {
          const b = await bounds(page.getByRole('button', { name: 'Attack' }));
          await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2);
          await advance(3);
          await touch('touchEnd');
        };
        const down = async (index) => {
          const b = await bounds(page.locator('.arcade-touch-joystick'));
          const x = b.x + b.width / 2,
            y = b.y + b.height / 2;
          await touch('touchStart', x, y);
          await touch('touchMove', x, y + b.height * 0.4);
          await wait(
            (i) => window.__ETHIC_BRAWL_E2E__.getSnapshot().app.startMenuIndex === i,
            index
          );
          await touch('touchEnd');
          await advance(3);
        };
        await down(1);
        await down(2);
        for (const name of ['character-select', 'stage-intro', 'fight']) {
          await attack();
          await scene(name);
          await advance(3);
          result.observations.push({ scene: name, frame: await frame() });
        }
        // Select an actionable state instead of sleeping through AI hitstun.
        // No changes to the AI, timers, damage, or combat state.
        const idle = () =>
          wait(() => window.__ETHIC_BRAWL_E2E__.getSnapshot().fight.player1State === 'idle');
        await idle();
        let marker = await frame();
        await attack();
        await wait(
          (f) => window.__fixtureFrames.some((s) => s.frame >= f && s.attack !== null),
          marker
        );
        result.observations.push({
          attack: await page.evaluate(
            (f) => window.__fixtureFrames.find((s) => s.frame >= f && s.attack !== null),
            marker
          ),
        });
        await idle();
        marker = await frame();
        const b = await bounds(page.locator('#game-canvas'));
        const y = b.y + b.height * 0.7;
        await touch('touchStart', b.x + b.width * 0.25, y);
        await touch('touchMove', b.x + b.width * 0.72, y);
        await touch('touchEnd');
        await wait(
          () =>
            document.querySelector('#game-container')?.dataset.mobileLastGesture === 'swipe-right'
        );
        await wait((f) => window.__fixtureFrames.some((s) => s.frame >= f && s.roll > 0), marker);
        result.observations.push({
          roll: await page.evaluate(
            (f) => window.__fixtureFrames.find((s) => s.frame >= f && s.roll > 0),
            marker
          ),
        });
        await page.evaluate(() => window.__ETHIC_BRAWL_E2E__.resolveCurrentMatch(1));
        await scene('stage-intro');
        assert.equal((await snap()).app.stageEncounterIndex, 1);
        result.observations.push({ progressed: (await snap()).app.stageEncounterIndex });
      }
      assert.ok(!result.errors.some((x) => x.startsWith('pageerror:')), result.errors.join('\n'));
      result.status = 'pass';
    } catch (error) {
      result.status = 'fail';
      result.failure = String(error);
      if (mobile) {
        try {
          const page = context.pages()[0];
          result.frames = await page.evaluate(() => window.__fixtureFrames?.slice(-100) ?? []);
          result.last = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSnapshot());
        } catch {
          /* preserve original failure */
        }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (results.some((r) => r.status === 'fail')) process.exitCode = 1;
