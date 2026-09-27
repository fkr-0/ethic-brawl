# Ethic Brawl mobile hardening — 2026-09-27

Canonical task: `ETHIC-BRAWL-MOBILE-HARDENING-20260926`

## Readiness audit

Baseline findings:

- **Critical — no touch gameplay path:** the vendored Runtime 1.12 action adapter only exposed keyboard/gamepad bindings, and Ethic Brawl created no pointer, gesture, or virtual-control source.
- **High — portrait controls unreachable:** the 16:9 game surface correctly preserved the whole stage in portrait viewports, but there were no controls outside the canvas.
- **High — mobile navigation blocked:** title, character-select, stage-intro, pause, and fight actions all depended on keyboard/gamepad semantic input.
- **Medium — browser chrome/safe areas:** the viewport metadata did not opt into `viewport-fit=cover`, and there was no safe-area placement policy for controls.
- **Medium — touch target sizing:** no phone-sized 44×44 CSS-pixel interaction targets existed.
- **Medium — portrait HUD microcopy:** the fixed 960×540 logical canvas scales to roughly 0.38–0.41× at the requested portrait widths. Primary bars and large headings remain visible, but the smallest authored canvas labels are still physically small. This is the main remaining mobile UX limitation because the existing HUD renderer is concurrently modified outside this task.

## Implementation

- Vendored the local `@arcade/runtime` 1.13 snapshot and its type surface so Ethic Brawl can consume:
  - `createPointerDevice`
  - `createTouchGestureDevice`
  - `createVirtualTouchControls`
  - touch/gesture bindings in `createActionInput`
- Added a mobile adapter that is enabled only for touch/coarse-pointer environments (or `?touch=1` for explicit local QA).
- Virtual joystick maps to the existing P1 movement actions.
- 58px Attack / Block / Special / Jump buttons map back through the existing P1 keyboard/action boundary. Attack also emits the existing Confirm key so the same control advances menus without a separate mobile menu implementation.
- 48px Back and Pause buttons cover cancel/pause navigation.
- Horizontal canvas swipes use Runtime gesture recognition and reproduce the authored evade rule: direction tap, release, second direction tap, then block edge. No combat mechanic or story state was added.
- Controls use safe-area insets and occupy the portrait space below the full 16:9 stage rather than covering fighters/HUD.
- Desktop keeps the existing keyboard/gamepad path; the mobile overlay is not installed when the browser reports neither touch points nor a coarse pointer.

## Requested viewport certification

| Viewport | Rendered stage | DPR | Overflow | Gameplay controls | Stage/control overlap |
| --- | --- | ---: | --- | --- | --- |
| iPhone SE 375×667 | 375×210.94, full 16:9 | 2 | none | ≥44×44 | none |
| iPhone 14 390×844 | 390×219.38, full 16:9 | 2 | none | ≥44×44 | none |
| Android 360×800 | 360×202.50, full 16:9 | 2 | none | ≥44×44 | none |

The E2E suite captures a start-screen screenshot for each viewport plus iPhone 14 fight and post-win Story-progression screenshots as Playwright report attachments.

## Mobile gameplay verification

The touch-only Story test performs:

1. title screen: joystick down twice to select Story;
2. Attack/Confirm to enter character select;
3. Attack/Confirm to choose the character and enter stage intro;
4. Attack/Confirm to start the fight;
5. Attack touch action and observed fighter attack state;
6. horizontal swipe and observed `player1RollFrames > 0`;
7. deterministic E2E match resolution;
8. observed transition back to stage intro with `stageEncounterIndex === 1`.

Playwright's synthetic `dispatchEvent` joystick movement reports a browser-only `setPointerCapture` error because an injected pointer is not registered as an OS-active pointer. The test filters only that exact harness artifact; real product console/page errors remain fatal.

## Remaining issues

- **Medium:** smallest canvas-rendered HUD/detail labels are still undersized in portrait because preserving the whole 16:9 960×540 stage constrains physical scale. A future HUD pass should render critical text in a responsive DOM/Pixi overlay or introduce a dedicated portrait HUD layout. This task deliberately did not absorb the already-concurrent HUD/render working-tree edits.
- **Low:** no physical iOS/Android device was attached, so vibration strength, browser fullscreen chrome, and manufacturer-specific safe-area behavior are verified only through Chromium mobile emulation.
- **Low:** swipe certification covers horizontal evade/roll. Up/down gestures remain reserved so they do not conflict with lane/joystick movement.

## Verification

- TypeScript: `pnpm typecheck` — pass.
- Focused Runtime/mobile unit tests: 4/4 pass.
- Full unit suite: 79 files, 277/277 tests pass.
- Mobile Chromium E2E: 4 tests covering all requested phone sizes plus Story touch flow.
- Desktop Chromium regression: release UX tests and UI shell test pass.
- Production build: `pnpm build` — pass.
- Scoped Biome check: pass.
