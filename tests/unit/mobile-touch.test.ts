import { describe, expect, it } from 'vitest';
import {
  buildSwipeDodgeSequence,
  shouldEnableMobileTouch,
} from '../../src/core/input/mobile-touch';

describe('mobile touch input semantics', () => {
  it('maps a swipe to the existing double-tap run then block-to-roll cadence', () => {
    expect(buildSwipeDodgeSequence()).toEqual([
      { directionHeld: true, blockHeld: false },
      { directionHeld: true, blockHeld: false },
      { directionHeld: false, blockHeld: false },
      { directionHeld: false, blockHeld: false },
      { directionHeld: true, blockHeld: false },
      { directionHeld: true, blockHeld: false },
      { directionHeld: true, blockHeld: true },
      { directionHeld: false, blockHeld: false },
    ]);
  });

  it('enables controls only for touch/coarse pointers unless explicitly forced', () => {
    expect(shouldEnableMobileTouch(1, false, '')).toBe(true);
    expect(shouldEnableMobileTouch(0, true, '')).toBe(true);
    expect(shouldEnableMobileTouch(0, false, '?touch=1')).toBe(true);
    expect(shouldEnableMobileTouch(0, false, '')).toBe(false);
  });
});
