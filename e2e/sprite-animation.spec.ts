import { expect, type Page, test } from '@playwright/test';
import type { E2EProbeSnapshot } from '../src/app/e2e-probe';
import { RELEASE_ROSTER_IDS } from '../src/content/characters/release-roster';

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

async function tapKey(page: Page, key: string, holdMilliseconds = 45): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(holdMilliseconds);
  await page.keyboard.up(key);
  await page.waitForTimeout(45);
}

async function collectSnapshots(
  page: Page,
  durationMilliseconds: number,
  intervalMilliseconds = 24
): Promise<E2EProbeSnapshot[]> {
  const samples: E2EProbeSnapshot[] = [];
  const deadline = Date.now() + durationMilliseconds;
  while (Date.now() < deadline) {
    samples.push(await getSnapshot(page));
    await page.waitForTimeout(intervalMilliseconds);
  }
  return samples;
}

type FighterAnimation = NonNullable<E2EProbeSnapshot['fight']['player1Animation']>;

async function waitForPlayerOneAnimation(
  page: Page,
  description: string,
  predicate: (animation: FighterAnimation, snapshot: E2EProbeSnapshot) => boolean,
  timeoutMilliseconds = 1_200
): Promise<E2EProbeSnapshot> {
  const deadline = Date.now() + timeoutMilliseconds;
  const observed: string[] = [];
  while (Date.now() < deadline) {
    const snapshot = await getSnapshot(page);
    const animation = snapshot.fight.player1Animation;
    if (animation) {
      const signature = `${animation.state}:${animation.clipId}:${animation.attackPhase ?? 'none'}:${animation.frameBlend.toFixed(2)}`;
      if (observed.at(-1) !== signature) observed.push(signature);
      if (predicate(animation, snapshot)) return snapshot;
    }
    await page.waitForTimeout(8);
  }
  throw new Error(
    `Timed out waiting for ${description}. Observed: ${observed.slice(-12).join(' -> ')}`
  );
}

async function pressAndObserveClip(
  page: Page,
  key: string,
  clipId: string,
  timeoutMilliseconds = 1_200
): Promise<E2EProbeSnapshot> {
  await page.keyboard.down(key);
  try {
    return await waitForPlayerOneAnimation(
      page,
      clipId,
      (animation) => animation.clipId === clipId,
      timeoutMilliseconds
    );
  } finally {
    await page.keyboard.up(key);
  }
}

async function startBrowserSnapshotCapture(page: Page): Promise<void> {
  await page.evaluate(() => {
    const captureWindow = window as Window & {
      __ETHIC_BRAWL_ANIMATION_CAPTURE__?: {
        active: boolean;
        samples: E2EProbeSnapshot[];
      };
    };
    const capture = { active: true, samples: [] as E2EProbeSnapshot[] };
    captureWindow.__ETHIC_BRAWL_ANIMATION_CAPTURE__ = capture;
    const recordFrame = () => {
      if (!capture.active) return;
      const snapshot = window.__ETHIC_BRAWL_E2E__?.getSnapshot();
      if (snapshot) capture.samples.push(snapshot);
      requestAnimationFrame(recordFrame);
    };
    requestAnimationFrame(recordFrame);
  });
}

async function stopBrowserSnapshotCapture(page: Page): Promise<E2EProbeSnapshot[]> {
  return page.evaluate(() => {
    const captureWindow = window as Window & {
      __ETHIC_BRAWL_ANIMATION_CAPTURE__?: {
        active: boolean;
        samples: E2EProbeSnapshot[];
      };
    };
    const capture = captureWindow.__ETHIC_BRAWL_ANIMATION_CAPTURE__;
    if (!capture) return [];
    capture.active = false;
    return capture.samples;
  });
}

async function observeAttackClipSequence(
  page: Page,
  key: string,
  prefix: 'attack_light' | 'attack_special'
): Promise<E2EProbeSnapshot[]> {
  await startBrowserSnapshotCapture(page);

  await page.keyboard.down(key);
  await page.waitForTimeout(55);
  await page.keyboard.up(key);
  await page.waitForTimeout(900);

  const samples = await stopBrowserSnapshotCapture(page);
  const animations = playerOneAnimations(samples);
  // Authored Animation v2 sheets use character-specific clip ids while the
  // combat contract remains the stable startup/active/recovery phase sequence.
  const startupIndex = animations.findIndex(({ attackPhase }) => attackPhase === 'startup');
  const activeIndex = animations.findIndex(
    ({ attackPhase, motionBlur }, index) =>
      index > startupIndex && attackPhase === 'active' && motionBlur > 0.25
  );
  const recoveryIndex = animations.findIndex(
    ({ attackPhase }, index) => index > activeIndex && attackPhase === 'recovery'
  );
  const settledIndex = animations.findIndex(
    ({ clipId }, index) => index > recoveryIndex && (clipId === 'idle' || clipId === 'idle_v2')
  );

  const indices = [startupIndex, activeIndex, recoveryIndex, settledIndex];
  if (indices.some((index) => index < 0)) {
    const observed = animations.map(
      ({ state, clipId, attackPhase, motionBlur }) =>
        `${state}:${clipId}:${attackPhase ?? 'none'}:${motionBlur.toFixed(2)}`
    );
    throw new Error(
      `Incomplete ${prefix} browser-frame sequence. Observed: ${[...new Set(observed)].join(' -> ')}`
    );
  }

  return indices.map((index) => samples[index] as E2EProbeSnapshot);
}

function playerOneAnimations(samples: E2EProbeSnapshot[]) {
  return samples.flatMap((sample) =>
    sample.fight.player1Animation ? [sample.fight.player1Animation] : []
  );
}

async function enterFoucaultVersusMatch(page: Page): Promise<void> {
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const currentIndex = (await getSnapshot(page)).app.player1SelectIndex;
    if (currentIndex === 4) break;
    await tapKey(page, currentIndex < 4 ? 'd' : 'a', 10);
  }
  expect((await getSnapshot(page)).app.player1SelectIndex).toBe(4);
  await tapKey(page, 'Enter');
  expect((await getSnapshot(page)).app.characterSelectPhase).toBe(2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  await expect
    .poll(async () => (await getSnapshot(page)).fight.player1Animation?.clipId)
    .toBe('idle_v2');
}

async function enterBakuninVersusMatch(page: Page): Promise<void> {
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const currentIndex = (await getSnapshot(page)).app.player1SelectIndex;
    if (currentIndex === 7) break;
    await tapKey(page, currentIndex < 7 ? 'd' : 'a', 10);
  }
  expect((await getSnapshot(page)).app.player1SelectIndex).toBe(7);
  await tapKey(page, 'Enter');
  expect((await getSnapshot(page)).app.characterSelectPhase).toBe(2);
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  await expect
    .poll(async () => (await getSnapshot(page)).fight.player1Animation?.clipId)
    .toBe('idle_v2');
}

test('plays authored Animation v2 jump impact and recovery clips', async ({ page }) => {
  await page.goto('index.html');
  await waitForScene(page, 'start');
  await enterBakuninVersusMatch(page);

  await startBrowserSnapshotCapture(page);
  await tapKey(page, 'l', 55);
  await page.waitForTimeout(2_200);
  const jumpSamples = await stopBrowserSnapshotCapture(page);
  const animations = playerOneAnimations(jumpSamples);
  const takeoffIndex = animations.findIndex(({ clipId }) => clipId === 'jump_takeoff_v2');
  const airborneIndex = animations.findIndex(
    ({ clipId }, index) => index > takeoffIndex && clipId === 'jump_air_v2'
  );
  const landingIndex = animations.findIndex(
    ({ clipId }, index) => index > airborneIndex && clipId === 'land_v2'
  );
  const recoveryIndex = animations.findIndex(
    ({ clipId }, index) => index > landingIndex && clipId === 'land_recovery_v2'
  );
  const settledIndex = animations.findIndex(
    ({ clipId }, index) => index > recoveryIndex && clipId === 'idle_v2'
  );

  expect(
    [takeoffIndex, airborneIndex, landingIndex, recoveryIndex, settledIndex],
    [...new Set(animations.map(({ clipId }) => clipId))].join(' -> ')
  ).not.toContain(-1);
  expect(animations[takeoffIndex]?.poseProgress).not.toBeNull();
  expect(animations[recoveryIndex]?.poseProgress).not.toBeNull();
});

test('validates every sprite cell and exercises fluid browser animation transitions', async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`);
  });

  await page.goto('index.html');
  await waitForScene(page, 'start');

  await page.evaluate(async () => {
    await window.__ETHIC_BRAWL_E2E__?.loadAllSprites();
  });

  const validation = await page.evaluate(() => window.__ETHIC_BRAWL_E2E__?.getSpriteValidation());
  expect(validation).toBeTruthy();
  if (!validation) throw new Error('Sprite validation report is unavailable');
  const spriteValidationIssues = validation.invalidCharacters
    .map((characterId) => {
      const character = validation.characters[characterId];
      return `${characterId}: ${character?.issues.join('; ') ?? 'missing validation result'}`;
    })
    .join(' | ');
  expect(validation.valid, spriteValidationIssues).toBe(true);
  expect(validation.characterCount).toBe(18);
  expect(validation.totalFrames).toBe(
    Object.values(validation.characters).reduce(
      (total, character) => total + character.frameCount,
      0
    )
  );
  for (const characterId of RELEASE_ROSTER_IDS) {
    const frameCount = validation.characters[characterId].frameCount;
    expect(frameCount, `${characterId} release frame bank`).toBeGreaterThanOrEqual(32);
    expect(frameCount % 16, `${characterId} frame bank alignment`).toBe(0);
  }
  expect(validation.invalidCharacters).toEqual([]);
  expect(validation.blankFrameCount).toBe(0);
  expect(validation.backgroundLeakFrameCount).toBe(0);
  expect(validation.invalidClipReferenceCount).toBe(0);
  for (const character of Object.values(validation.characters)) {
    expect(character.valid, `${character.characterId}: ${character.issues.join('; ')}`).toBe(true);
    expect(character.minimumOpaqueCoverage).toBeGreaterThan(0.01);
    expect(character.maximumOpaqueCoverage).toBeLessThan(0.72);
  }

  await enterFoucaultVersusMatch(page);
  let snapshot = await getSnapshot(page);
  expect(snapshot.fight.player1Character).toBe('foucault');
  expect(snapshot.fight.player2Character).toBe('machiavelli');
  expect(snapshot.fight.player1Animation?.clipFrameCount).toBe(8);
  expect(snapshot.fight.player1Animation?.transitionFromClipId).toBeNull();
  expect(snapshot.fight.player1Animation?.depthScale).toBeGreaterThan(0.5);
  expect(snapshot.renderer.stageEventId).toBe('signal_surge');
  expect(snapshot.renderer.stageEventIntensity).toBeGreaterThanOrEqual(0);
  expect(snapshot.renderer.stageEventIntensity).toBeLessThanOrEqual(1);
  expect(snapshot.renderer.stageCrowdEnergy).toBeGreaterThanOrEqual(0);
  expect(snapshot.renderer.stageCrowdEnergy).toBeLessThanOrEqual(1);

  const idleAnimations = playerOneAnimations(await collectSnapshots(page, 1_250, 55)).filter(
    ({ clipId }) => clipId === 'idle_v2'
  );
  expect(
    new Set(idleAnimations.map(({ atlasFrameIndex }) => atlasFrameIndex)).size
  ).toBeGreaterThan(2);
  const idleBlend = await waitForPlayerOneAnimation(
    page,
    'an idle interpolation blend',
    (animation) => animation.clipId === 'idle_v2' && animation.frameBlend > 0.05
  );
  expect(idleBlend.fight.player1Animation?.frameBlend).toBeLessThanOrEqual(1);
  expect(idleAnimations.every(({ frameBlend }) => frameBlend >= 0 && frameBlend <= 1)).toBe(true);
  expect(idleAnimations.every(({ playbackSpeed }) => playbackSpeed >= 0.8)).toBe(true);
  expect(idleAnimations.every(({ playbackSpeed }) => playbackSpeed <= 0.84)).toBe(true);

  await page.keyboard.down('d');
  const runBlendPromise = waitForPlayerOneAnimation(
    page,
    'a locomotion interpolation blend',
    (animation) =>
      (animation.clipId === 'walk_forward_v2' || animation.clipId === 'run_v2') &&
      animation.frameBlend > 0.05
  );
  const movementSamples = await collectSnapshots(page, 1_150, 48);
  const runBlend = await runBlendPromise;
  await page.keyboard.up('d');
  expect(runBlend.fight.player1Animation?.frameBlend).toBeGreaterThan(0.05);
  const movementAnimations = playerOneAnimations(movementSamples).filter(
    ({ clipId }) => clipId === 'walk_forward_v2' || clipId === 'run_v2'
  );
  const movementPositions = movementSamples.filter((sample) => sample.fight.player1X !== null);
  expect(movementAnimations.length).toBeGreaterThanOrEqual(6);
  expect(
    new Set(movementAnimations.map(({ atlasFrameIndex }) => atlasFrameIndex)).size
  ).toBeGreaterThan(2);
  expect(
    movementAnimations.every(({ playbackSpeed }) => playbackSpeed >= 0.72 && playbackSpeed <= 1.28)
  ).toBe(true);
  for (let index = 1; index < movementPositions.length; index += 1) {
    const previous = movementPositions[index - 1];
    const current = movementPositions[index];
    if (
      !previous ||
      !current ||
      previous.fight.player1X === null ||
      current.fight.player1X === null
    ) {
      continue;
    }
    const delta = current.fight.player1X - previous.fight.player1X;
    const frameDelta = Math.max(1, current.frameCount - previous.frameCount);
    expect(delta).toBeGreaterThanOrEqual(-0.01);
    // Browser sampling may be delayed by rendering or CI scheduling. Normalize
    // by authoritative simulation frames so the assertion detects teleports
    // without conflating a late observation with excessive movement speed.
    expect(delta / frameDelta).toBeLessThan(12);
  }

  const lightAttackSamples = await observeAttackClipSequence(page, 'j', 'attack_light');
  const lightAttackAnimations = playerOneAnimations(lightAttackSamples);
  expect(lightAttackAnimations.map(({ attackPhase }) => attackPhase)).toEqual([
    'startup',
    'active',
    'recovery',
    null,
  ]);
  expect(lightAttackAnimations[0]?.actionOffsetX).toBeLessThan(0);
  expect(lightAttackAnimations[1]?.actionOffsetX).toBeGreaterThan(6);
  expect(lightAttackAnimations[1]?.motionBlur).toBeGreaterThan(0.25);
  expect(
    lightAttackAnimations.some(
      ({ transitionFromClipId, transitionAlpha }) =>
        transitionFromClipId !== null && transitionAlpha > 0
    )
  ).toBe(true);
  const specialSamples = await observeAttackClipSequence(page, 'i', 'attack_special');
  const specialAnimations = playerOneAnimations(specialSamples);
  expect(specialAnimations.map(({ attackPhase }) => attackPhase)).toEqual([
    'startup',
    'active',
    'recovery',
    null,
  ]);
  expect(specialAnimations.some(({ afterImageAlpha }) => afterImageAlpha > 0.1)).toBe(true);

  const jumpSnapshot = await pressAndObserveClip(page, 'l', 'jump_takeoff_v2');
  expect(jumpSnapshot.fight.player1Animation?.poseProgress).not.toBeNull();
  expect(Math.abs(jumpSnapshot.fight.player1Animation?.rotation ?? 0)).toBeGreaterThan(0.005);
  const landingSnapshot = await waitForPlayerOneAnimation(
    page,
    'a synchronized landing settle',
    (animation) => animation.clipId === 'land_v2',
    2_200
  );
  expect(landingSnapshot.fight.player1Animation?.clipFrameCount).toBe(4);
  expect(landingSnapshot.fight.player1Animation?.landingProgress).toBeGreaterThanOrEqual(0);
  expect(landingSnapshot.fight.player1Animation?.poseProgress).not.toBeNull();
  await waitForPlayerOneAnimation(
    page,
    'idle after landing',
    (animation, current) => animation.clipId === 'idle_v2' && current.fight.player1State === 'idle',
    1_200
  );

  const middleDepth = (await getSnapshot(page)).fight.player1Animation?.depthScale ?? 0;
  await tapKey(page, 'w', 70);
  await expect.poll(async () => (await getSnapshot(page)).fight.player1Lane).toBe(2);
  const backDepth = (await getSnapshot(page)).fight.player1Animation?.depthScale ?? 0;
  // Large authored sheets can hit the renderer's minimum normalization clamp in both lanes.
  expect(backDepth).toBeLessThanOrEqual(middleDepth);
  expect(backDepth).toBeGreaterThan(0);
  await tapKey(page, 's', 70);
  await expect.poll(async () => (await getSnapshot(page)).fight.player1Lane).toBe(1);

  const enemyHealthBefore = (await getSnapshot(page)).fight.player2Health;
  expect(enemyHealthBefore).not.toBeNull();
  const contactSamples: E2EProbeSnapshot[] = [];
  let enemyHealthAfter = enemyHealthBefore;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    snapshot = await getSnapshot(page);
    const player1Lane = snapshot.fight.player1Lane;
    const player2Lane = snapshot.fight.player2Lane;
    if (player1Lane !== null && player2Lane !== null && player1Lane !== player2Lane) {
      await tapKey(page, player1Lane < player2Lane ? 'w' : 's', 75);
      await page.waitForTimeout(280);
    }

    snapshot = await getSnapshot(page);
    const player1X = snapshot.fight.player1X;
    const player2X = snapshot.fight.player2X;
    if (player1X === null || player2X === null) continue;
    const pursuitKey = player2X >= player1X ? 'd' : 'a';

    await tapKey(page, pursuitKey, 35);
    await startBrowserSnapshotCapture(page);
    await page.keyboard.down(pursuitKey);
    let reachedContact = false;
    const pursuitDeadline = Date.now() + 1_500;
    while (Date.now() < pursuitDeadline) {
      const pursuitSnapshot = await getSnapshot(page);
      const currentPlayer1X = pursuitSnapshot.fight.player1X;
      const currentPlayer2X = pursuitSnapshot.fight.player2X;
      const currentPlayer1Lane = pursuitSnapshot.fight.player1Lane;
      const currentPlayer2Lane = pursuitSnapshot.fight.player2Lane;
      if (
        currentPlayer1X !== null &&
        currentPlayer2X !== null &&
        currentPlayer1Lane === currentPlayer2Lane &&
        Math.abs(currentPlayer2X - currentPlayer1X) <= 52
      ) {
        reachedContact = true;
        break;
      }
      if (currentPlayer1Lane !== currentPlayer2Lane) break;
      await page.waitForTimeout(20);
    }

    if (reachedContact) {
      await page.keyboard.down('j');
      await page.waitForTimeout(55);
      await page.keyboard.up('j');
      await page.waitForTimeout(420);
    }
    await page.keyboard.up(pursuitKey);
    await page.waitForTimeout(160);
    contactSamples.push(...(await stopBrowserSnapshotCapture(page)));
    enemyHealthAfter = (await getSnapshot(page)).fight.player2Health;
    if (
      enemyHealthAfter !== null &&
      enemyHealthBefore !== null &&
      enemyHealthAfter < enemyHealthBefore
    ) {
      break;
    }
  }

  expect(enemyHealthAfter).not.toBeNull();
  expect(enemyHealthAfter as number).toBeLessThan(enemyHealthBefore as number);
  expect(
    contactSamples.some(
      (sample) =>
        sample.fight.player2State === 'hitstun' &&
        ['hitstun', 'hit_light_v2'].includes(sample.fight.player2Animation?.clipId ?? '')
    )
  ).toBe(true);
  expect(contactSamples.some((sample) => sample.renderer.stageImpactPulse > 0)).toBe(true);

  // Fight cancel now opens the explicit pause flow; leave the match through the
  // pause menu instead of relying on the removed direct fight -> results shortcut.
  await tapKey(page, 'Backspace');
  await waitForScene(page, 'pause');
  await tapKey(page, 's');
  await tapKey(page, 's');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'start');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'character-select');
  await tapKey(page, 'Enter');
  await tapKey(page, 'Enter');
  await waitForScene(page, 'fight');
  await expect
    .poll(async () => (await getSnapshot(page)).fight.player1Animation?.clipId)
    .toBe('idle_v2');
  snapshot = await getSnapshot(page);
  expect(snapshot.fight.player1Animation?.attackPhase).toBeNull();
  expect(snapshot.fight.player1Animation?.transitionFromClipId).toBeNull();
  expect(snapshot.fight.player1Animation?.atlasFrameIndex).toBeGreaterThanOrEqual(0);
  expect(snapshot.fight.player1Animation?.atlasFrameIndex).toBeLessThanOrEqual(7);

  expect(runtimeErrors).toEqual([]);
});
