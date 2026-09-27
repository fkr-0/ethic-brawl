import {
  createActionInput,
  createPointerDevice,
  createTouchGestureDevice,
  createVirtualTouchControls,
  type ActionBinding,
} from '@arcade/runtime/core';

const MOBILE_ACTIONS = [
  'moveLeft',
  'moveRight',
  'moveUp',
  'moveDown',
  'jump',
  'attack',
  'block',
  'special',
  'cancel',
  'pause',
  'dashLeft',
  'dashRight',
] as const;

type MobileAction = (typeof MOBILE_ACTIONS)[number];

const MOBILE_BINDINGS: Record<MobileAction, ActionBinding[]> = {
  moveLeft: [{ type: 'touch', control: 'moveLeft' }],
  moveRight: [{ type: 'touch', control: 'moveRight' }],
  moveUp: [{ type: 'touch', control: 'moveUp' }],
  moveDown: [{ type: 'touch', control: 'moveDown' }],
  jump: [{ type: 'touch', control: 'jump' }],
  attack: [{ type: 'touch', control: 'attack' }],
  block: [{ type: 'touch', control: 'block' }],
  special: [{ type: 'touch', control: 'special' }],
  cancel: [{ type: 'touch', control: 'cancel' }],
  pause: [{ type: 'touch', control: 'pause' }],
  dashLeft: [{ type: 'gesture', gesture: 'swipe-left' }],
  dashRight: [{ type: 'gesture', gesture: 'swipe-right' }],
};

const ACTION_KEYS: Partial<Record<MobileAction, readonly string[]>> = {
  moveLeft: ['KeyA'],
  moveRight: ['KeyD'],
  moveUp: ['KeyW'],
  moveDown: ['KeyS'],
  jump: ['KeyL'],
  attack: ['KeyJ', 'Enter'],
  block: ['KeyK'],
  special: ['KeyI'],
  cancel: ['Backspace'],
  pause: ['Escape'],
};

export type SwipeDodgeDirection = 'left' | 'right';

export interface SwipeDodgeFrame {
  directionHeld: boolean;
  blockHeld: boolean;
}

/**
 * Existing fight rules define evade as double-tap to run followed by a block
 * edge. Each transition is held across two animation frames where useful so
 * the fixed-step fight loop observes both taps even when browser rAF and game
 * ticks are not phase-aligned.
 */
export function buildSwipeDodgeSequence(): readonly SwipeDodgeFrame[] {
  return [
    { directionHeld: true, blockHeld: false },
    { directionHeld: true, blockHeld: false },
    { directionHeld: false, blockHeld: false },
    { directionHeld: false, blockHeld: false },
    { directionHeld: true, blockHeld: false },
    { directionHeld: true, blockHeld: false },
    { directionHeld: true, blockHeld: true },
    { directionHeld: false, blockHeld: false },
  ];
}

export function shouldEnableMobileTouch(
  maxTouchPoints = globalThis.navigator?.maxTouchPoints ?? 0,
  coarsePointer = globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false,
  search = globalThis.location?.search ?? ''
): boolean {
  return maxTouchPoints > 0 || coarsePointer || new URLSearchParams(search).get('touch') === '1';
}

interface SwipeMacroState {
  direction: SwipeDodgeDirection;
  frame: number;
}

export interface MobileTouchController {
  enabled: boolean;
  destroy(): void;
}

function asPointerTarget(
  element: HTMLElement
): Pick<Window, 'addEventListener' | 'removeEventListener'> {
  return element as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export function installMobileTouchControls(
  canvas: HTMLCanvasElement,
  root: HTMLElement
): MobileTouchController {
  if (!shouldEnableMobileTouch()) {
    root.dataset.mobileTouch = 'disabled';
    return { enabled: false, destroy() {} };
  }

  root.dataset.mobileTouch = 'enabled';
  const pointerTarget = asPointerTarget(canvas);
  const pointer = createPointerDevice({ target: pointerTarget, preventDefault: true });
  const gestures = createTouchGestureDevice({
    target: pointerTarget,
    preventDefault: true,
    swipeDistance: 38,
    moveTolerance: 12,
  });
  const controls = createVirtualTouchControls({
    root,
    enabled: true,
    autoHideDesktop: false,
    className: 'ethic-mobile-controls',
    haptics: true,
    hapticDuration: 8,
    scheme: {
      joystick: {
        size: 124,
        deadzone: 0.22,
        actions: {
          left: 'moveLeft',
          right: 'moveRight',
          up: 'moveUp',
          down: 'moveDown',
        },
      },
      buttons: [
        { action: 'attack', label: 'Attack', text: 'A', size: 58 },
        { action: 'block', label: 'Block', text: 'B', size: 58 },
        { action: 'special', label: 'Special', text: 'S', size: 58 },
        { action: 'jump', label: 'Jump', text: 'J', size: 58 },
        { action: 'cancel', label: 'Back', text: '↩', size: 48 },
        { action: 'pause', label: 'Pause', text: 'Ⅱ', size: 48 },
      ],
    },
  });

  const actionInput = createActionInput({
    actions: MOBILE_ACTIONS,
    bindings: MOBILE_BINDINGS,
    pointer,
    touchSources: [controls, gestures],
  });

  const activeKeys = new Set<string>();
  let macro: SwipeMacroState | null = null;
  let animationFrame = 0;
  let destroyed = false;

  const dispatchKey = (code: string, held: boolean): void => {
    if (held === activeKeys.has(code)) return;
    if (held) activeKeys.add(code);
    else activeKeys.delete(code);
    const key = code === 'Enter' ? 'Enter' : code === 'Escape' ? 'Escape' : code;
    globalThis.window.dispatchEvent(
      new KeyboardEvent(held ? 'keydown' : 'keyup', {
        bubbles: true,
        cancelable: true,
        code,
        key,
      })
    );
  };

  const frame = (): void => {
    if (destroyed) return;
    const state = actionInput.advance();
    const desiredKeys = new Set<string>();

    for (const action of MOBILE_ACTIONS) {
      const keys = ACTION_KEYS[action];
      if (!keys || (!state[action].held && !state[action].pressed)) continue;
      for (const code of keys) desiredKeys.add(code);
    }

    if (state.dashLeft.pressed) {
      macro = { direction: 'left', frame: 0 };
      root.dataset.mobileLastGesture = 'swipe-left';
    } else if (state.dashRight.pressed) {
      macro = { direction: 'right', frame: 0 };
      root.dataset.mobileLastGesture = 'swipe-right';
    }

    if (macro) {
      const sequence = buildSwipeDodgeSequence();
      const phase = sequence[macro.frame];
      if (phase?.directionHeld) desiredKeys.add(macro.direction === 'left' ? 'KeyA' : 'KeyD');
      if (phase?.blockHeld) desiredKeys.add('KeyK');
      macro.frame += 1;
      if (macro.frame >= sequence.length) macro = null;
    }

    for (const code of activeKeys) {
      if (!desiredKeys.has(code)) dispatchKey(code, false);
    }
    for (const code of desiredKeys) dispatchKey(code, true);

    root.dataset.mobilePointers = String(pointer.snapshot().pointers.length);
    animationFrame = globalThis.requestAnimationFrame(frame);
  };

  animationFrame = globalThis.requestAnimationFrame(frame);

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    globalThis.cancelAnimationFrame(animationFrame);
    for (const code of [...activeKeys]) dispatchKey(code, false);
    actionInput.destroy();
    pointer.destroy();
    gestures.destroy();
    controls.destroy();
    root.dataset.mobileTouch = 'disabled';
  };

  globalThis.window.addEventListener('pagehide', destroy, { once: true });
  return { enabled: true, destroy };
}
