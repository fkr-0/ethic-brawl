import { type SceneName, createScene, createSceneManager } from '@/core/state/scene-manager';
import { describe, expect, it } from 'vitest';

const STORY_SCENES: SceneName[] = [
  'start',
  'character-select',
  'stage-intro',
  'fight',
  'trial',
  'upgrade',
  'results',
  'pause',
  'settings',
  'loading',
];

function createStoryManager(initialScene: SceneName) {
  return createSceneManager({
    scenes: STORY_SCENES.map((name) => createScene(name, {})),
    initialScene,
  });
}

describe('campaign scene transitions', () => {
  it.each(['stage-intro', 'fight', 'trial', 'upgrade', 'results'] as const)(
    'allows validated Story resume from the menu directly to %s',
    async (resumeScene) => {
      const manager = createStoryManager('start');
      await manager.start();

      expect(manager.canTransitionTo(resumeScene)).toBe(true);
      await expect(manager.transitionTo(resumeScene)).resolves.toBe(true);
      expect(manager.getCurrentScene()).toBe(resumeScene);
    }
  );

  it('keeps the entire Babylon victory route reachable under scene-manager authority', async () => {
    const manager = createStoryManager('character-select');
    await manager.start();

    for (const target of [
      'stage-intro',
      'fight',
      'stage-intro',
      'fight',
      'stage-intro',
      'fight',
      'trial',
      'upgrade',
      'results',
      'start',
    ] as const) {
      expect(manager.canTransitionTo(target)).toBe(true);
      await expect(manager.transitionTo(target)).resolves.toBe(true);
    }
    expect(manager.getCurrentScene()).toBe('start');
  });

  it('keeps defeat retry reachable without allowing trial to bypass fight authority', async () => {
    const manager = createStoryManager('fight');
    await manager.start();

    await expect(manager.transitionTo('results')).resolves.toBe(true);
    await expect(manager.transitionTo('stage-intro')).resolves.toBe(true);
    await expect(manager.transitionTo('fight')).resolves.toBe(true);
    await expect(manager.transitionTo('trial')).resolves.toBe(true);

    expect(manager.canTransitionTo('fight')).toBe(false);
    await expect(manager.transitionTo('fight')).resolves.toBe(false);
    expect(manager.getCurrentScene()).toBe('trial');
  });

  it('keeps pause-owned settings reversible without creating a second fight transition owner', async () => {
    const manager = createStoryManager('fight');
    await manager.start();

    await expect(manager.transitionTo('pause')).resolves.toBe(true);
    await expect(manager.transitionTo('settings')).resolves.toBe(true);
    await expect(manager.transitionTo('pause')).resolves.toBe(true);
    await expect(manager.transitionTo('fight')).resolves.toBe(true);
    expect(manager.getCurrentScene()).toBe('fight');
  });

  it('allows AI showcase results to rerun the fight under scene-manager authority', async () => {
    const manager = createStoryManager('results');
    await manager.start();

    expect(manager.canTransitionTo('fight')).toBe(true);
    await expect(manager.transitionTo('fight')).resolves.toBe(true);
    expect(manager.getCurrentScene()).toBe('fight');
  });

  it('rejects stale shortcuts around the required Story reward and terminal sequence', async () => {
    const trial = createStoryManager('trial');
    await trial.start();
    expect(trial.canTransitionTo('results')).toBe(false);

    const upgrade = createStoryManager('upgrade');
    await upgrade.start();
    expect(upgrade.canTransitionTo('start')).toBe(false);
    expect(upgrade.canTransitionTo('stage-intro')).toBe(false);

    const results = createStoryManager('results');
    await results.start();
    expect(results.canTransitionTo('character-select')).toBe(false);
  });
});
