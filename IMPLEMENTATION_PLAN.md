# ETHIC BRAWL — IMPLEMENTATION PLAN
## Feature-Complete Release Roadmap

The original M0–M6 milestone plan remains below as historical architecture context. The active release work is now tracked by the current-state phases in this section; those phases reflect the code and release gates that actually exist in the repository as of 2026-08-21.

---

## CURRENT RELEASE ROADMAP — 2026-08-21

### Release invariants

- Vendored `@arcade/runtime` stays on the verified `1.12.0` bytes unless a later phase explicitly performs and validates a runtime upgrade.
- The canonical runtime/content roster is **18** unique `CharacterId`s. The polished release-selection roster is the deliberate **13-character** subset in `src/content/characters/release-roster.ts`; neither historical 16-character expectations nor the old 10-entry sprite subset are release authority.
- Canvas2D remains the authoritative gameplay renderer. Pixi stays an optional compatibility/presentation capability and must not leak into the default eager bundle graph.
- Release work must preserve unrelated dirty edits, deterministic combat/AI authority, save compatibility, and the strict asset gate.
- The default initial Vite import graph remains budgeted at **400 KiB / 409,600 bytes**; fix accidental eager loading before considering any budget change.

### Active phase ledger

| Phase | Status | Scope | Exit evidence / target |
|---|---|---|---|
| P1 | DONE | Release baseline, runtime consumption, asset inventory, release gating | Baseline project gates established; sprite audit had 0 hard errors |
| P2 | DONE | Strong deterministic enemy AI | 18 explicit fighter profiles, authored special selection, deterministic traces, full suite green |
| P3 | DONE | Production sprite/content completion | 18 canonical packs complete; Nietzsche production extended sheet integrated; 299 declared assets, 0 hard errors; full suite 68 files / 221 tests |
| P4 | DONE | Deterministic campaign/progression completion + eager release-graph repair | Three-encounter Babylon loop + deterministic resume/retry/reward/upgrade flow; initial graph 403,446 B; 69 files / 236 tests; full release check green |
| P5 | DONE | Release UX and gameplay integration audit | Release routes, roster boundaries, pause/settings/keybindings, Story resume/new-run/abandon, AI rematch, and terminal semantics verified; 70 files / 243 unit tests green |
| P6 | DONE | Production validation and sustained-session QA | 60s Canvas + opt-in Pixi certification, production-mounted deterministic replay, storage recovery, exact AppImage smoke, full release gate green |
| P7 | RC_READY | Final release closure | Package/lock/train reconciled to 1.9.2; canonical gates green; exact AppImage/source binding verified separately; no tag/publish/deploy |

### Phase 4 — deterministic campaign/progression + release graph

Phase 4 owns the old milestone M5 contract but must finish the *current* live architecture rather than recreating the old design sketch.

**Required implementation outcomes:**

1. A deterministic, reachable Story loop from release-roster character selection through the three authored Babylon encounters, with intermediate victory advancing to the next encounter and the final clear entering trial/reward/upgrade before terminal results; defeat/retry and abandon/new-run are explicit paths.
2. One authoritative campaign state machine. Scene/UI code may present and route state, but it must not duplicate campaign progression or combat authority.
3. Save schema/versioning that round-trips the authoritative campaign snapshot plus stable resume-scene data, migrates compatible older saves, rejects unsupported future versions, and clears only invalid resumable campaign state rather than unrelated settings/scores.
4. Idempotent victory/trial/reward/upgrade handling: re-entry or replay of a scene boundary must never duplicate XP, rewards, upgrades, stage advancement, or completion archival.
5. Explicit defeat semantics: retry reconstructs the same current encounter deterministically; abandon/new-run clears resumable campaign state without leaking rewards from the old run.
6. Release-roster boundaries at every polished selection/opponent generation edge. All 18 runtime fighters remain valid for developer/direct scenarios and compatible old state.
7. Campaign-only UI/session modules are lazy where practical so Story functionality does not bloat the default Canvas startup graph. The inherited Phase-3 measurement was 415,598 B; removing only Phase-3 runtime diffs still measured 414,630 B, proving the budget blocker predates sprite completion.
8. XP, level bonuses, supported trial effects, and applied stat upgrades must feed the real `Fighter` initialization for subsequent playable encounters through one explicit campaign-to-fight stat input; campaign progression must not exist only in metadata/UI.

**Phase-4 verification matrix:**

- focused campaign start → fight → trial → upgrade → next-stage → final-results path;
- deterministic trial generation/scoring and deterministic upgrade choices;
- defeat → retry and defeat → abandon/new-run paths;
- persistence round-trip after every stable scene boundary;
- malformed/legacy/future save handling;
- reward/unlock/upgrade idempotence under repeated callbacks/re-entry;
- campaign-derived fighter stats are applied to a real subsequent fight without mutating canonical character definitions;
- release-roster subset assertions and runtime-roster compatibility;
- scene-transition reachability with no duplicate owner transitions;
- measured Vite initial import closure before/after code splitting;
- `pnpm assets:check`, focused tests, `pnpm test:run`, `pnpm typecheck`, `pnpm build`, `pnpm lint`, `pnpm bundle:check`, and `pnpm release:check`.

**Completion evidence (2026-08-20):** the focused campaign matrix passes 5 files / 30 tests, the full unit suite passes 69 files / 236 tests, and the canonical release check passes packaging, desktop smoke, 28 browser E2E checks with 2 intentional Firefox visual-capture skips, asset validation, and release-train verification. The initial static Vite closure is 403,446 bytes (fighter content 211,863 B + arcade runtime 98,462 B + entry 90,582 B + stage content 2,539 B), below the unchanged 409,600-byte budget. Campaign/session/reward code remains dynamically loaded and therefore outside that default closure.

### Phase 5 — release UX integration

Phase 5 audited the player-facing routes as one product rather than isolated screens. Scene-manager transition edges now match the live ownership model: campaign progression remains in the campaign runtime/controller, combat remains in `FightController`, trial cannot bypass required reward resolution, upgrade/decline converges on terminal results, and AI Showcase has an explicit legal fresh-fight rematch edge.

Pause now pauses the existing FightController and resumes that same state through an explicit transition parameter, including the pause → settings → pause round-trip; resuming no longer reconstructs the fight or reloads matchup sprites. Settings activation is edge-triggered, keybinding editing exposes an explicit Player 1 / Player 2 target, and pre-edit navigation/confirm presses are drained before capture so a stale key cannot overwrite the selected action. Character-select cancel now owns a conflicting confirm frame, preventing one input frame from both backing out and selecting; the unreachable legacy start splash renderer was removed so the main menu is the single player-facing start route.

The polished release boundary remains 13 fighters for Versus and Story. AI Showcase intentionally exposes all 18 runtime fighters as a labeled developer/runtime laboratory, and moving from that path into a polished selector clamps stale indices to the release roster without deleting runtime compatibility. Story resume/new-run remains deliberate: a resumable checkpoint opens a choice, entering New Run does not overwrite it until fighter confirmation, reload returns to the same stable boundary, defeat has retry/abandon semantics, and final clear requires trial/reward before upgrade-or-decline and terminal archival.

**Completion evidence (2026-08-21):** focused unit coverage passes 5 files / 35 tests and focused Chromium release UX + complete Story E2E passes 2/2. The full unit suite passes 70 files / 243 tests. The canonical release gate passes 30 browser E2E checks with 2 intentional Firefox visual-capture skips plus packaged Linux desktop smoke. Asset validation remains 299 declared / 264 fighter / 0 hard errors / 266 warning-bearing assets. The final default Vite closure is 403,941 bytes (entry 91,082 B) against the unchanged 409,600-byte initial and 92,160-byte entry budgets; the optional Pixi closure is 642,906 B / 655,360 B. Campaign/session/reward and settings rendering remain lazy, Canvas2D remains authoritative, and vendored `@arcade/runtime` remains 1.12.0.

### Phase 6 — production validation

Phase 6 exercised the actual release shapes without changing renderer or gameplay authority: default Canvas browser, opt-in Pixi, packaged Linux desktop, and a real AppImage. The production-mounted sustained test repeatedly crosses Versus, AI Showcase, complete Story progression, pause/settings, reload/resume, defeat/retry, abandon/new-run, reward/upgrade, and terminal return while requiring flat steady-state resource/transfer counts, no sprite-load failures, no unexpected Pixi fetches on Canvas, and deterministic AI/combat replay at matching `FightController` frames. Malformed current-format Story checkpoints recover by clearing only the resumable campaign state while unrelated settings, scores, unlocks, and other storage remain intact; persistence remains restricted to stable campaign boundaries rather than transient combat frames.

**Completion evidence (2026-08-21):** explicit long-session certification passes a 60-second Chromium Canvas fight window with 3,601 sustained fight frames, 56 → 56 steady resource entries, flat 29,359,868 transfer bytes / 29,343,068 decoded bytes, and 0.8 ms render p95 after the production-mounted replay check. The real AI Showcase rematch produced 136 matching sampled `FightController` frames with identical observed AI action, fighter state, health, position/lane, energy, and active attack. Opt-in Pixi lifecycle certification passes 60 seconds in Chromium and Firefox including resize, pause/resume, synthetic context loss/restore, teardown, zero steady upload bytes, and no missing roster assets; Chromium exposed a flat 103 MB heap and 0.8 ms bridge p95, while Firefox does not expose the heap metric and reported 2 ms bridge p95. Canvas2D therefore remains authoritative.

The actual `release/Ethic Brawl-1.9.1-x86_64.AppImage` was built with the pinned packaging path, measured at **326,905,282 bytes**, SHA-256 **624d9e61ad3d43ffd3ffcfc0741faa0875ebcf186ac8890fb8683790856b005f**, extracted, and booted through the exact-artifact desktop smoke contract (`ready=true`, `scene=start`, 960×540, `canvas2d`). The embedded icon hash exactly matched the tracked icon. Final bundle closure remains below unchanged budgets at **91,110 / 92,160 B entry**, **403,969 / 409,600 B initial**, and **642,906 / 655,360 B optional Pixi**, with Pixi absent from the initial graph. Assets remain **299 declared / 264 fighter / 0 hard errors / 266 warning-bearing**, including 30 `missing_optional`, with no player-facing runtime dependency proven. The canonical `pnpm release:check` passes **70 files / 243 unit tests**, packaged Linux desktop smoke, **34 browser passes / 2 intentional Firefox visual-capture skips (36 total)**, release-train verification for 1.9.2 patch / 1.10.0 minor, and vendored Runtime 1.12.0 provenance remains exact.

### Phase 7 — release closure

Phase 7 reconciles the release package itself rather than changing gameplay or renderer authority. The package and lockfile are now 1.9.2, `release-train.json` treats 1.9.2 as current with 1.9.3 as the next correctness-only patch and 1.10.0 as the next minor, and the changelog keeps the next patch explicitly Unreleased. The AppImage workflow continues to require an exact annotated tag whose version matches `package.json`, validates Runtime provenance, builds with `--publish never`, extracts the exact artifact, verifies its embedded identity/icon, and boots that extracted payload through the desktop smoke contract before any release upload step.

**Phase-7 release-candidate evidence (2026-08-21):** the canonical 1.9.2 `pnpm release:check` is green with 70 files / 243 unit tests, packaged Linux desktop smoke, 34 browser passes / 2 intentional Firefox visual-capture skips, unchanged bundle budgets, zero hard asset errors, and Runtime 1.12.0 provenance. The final 1.9.2 AppImage checksum/size and exact dirty-source binding are recorded in the Phase-7 closure evidence after the final source freeze. Canvas2D remains authoritative; the 266 warning-bearing assets including 30 `missing_optional` remain visible non-blockers because no player-facing runtime dependency is present. Physical-device renderer evidence remains future architecture work. No Phase-7 commit, tag, push, publication, or deployment is part of this closure.

---

## 1. HISTORICAL MILESTONE OVERVIEW

The implementation is divided into **7 milestones**, each building on the previous:

| Milestone | Name | Duration | Focus |
|-----------|------|----------|-------|
| M0 | Project Scaffolding | 1 session | Build system, structure, empty game |
| M1 | Core Engine | 1 session | Loop, input, state machine, canvas |
| M2 | Combat Foundation | 2 sessions | Fighter, combat logic, basic rendering |
| M3 | Visual & Audio Layer | 1 session | Procedural graphics, synth audio |
| M4 | AI & Versus Mode | 1 session | AI controller, 2-player input |
| M5 | Campaign & Progression | 2 sessions | Campaign flow, trials, upgrades |
| M6 | Polish & Testing | 1 session | UI screens, effects, tests, cleanup |

**Total Estimated Sessions:** 9 major implementation phases

---

## 2. MILESTONE DETAILS

### M0: PROJECT SCAFFOLDING

**Goal:** Create a working Vite + TypeScript project that displays a canvas.

**Deliverables:**
- Working `pnpm install` and `pnpm dev`
- Canvas element rendering a test color
- TypeScript strict mode compiling without errors
- Biome linting passing

**Files to Create:**
```
ethic-brawl/
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── biome.json
├── README.md
└── src/
    ├── main.ts
    ├── app/
    │   ├── index.ts
    │   ├── config.ts
    │   └── bootstrap.ts
    └── utils/
        ├── index.ts
        └── assertions.ts
```

**Verification:**
- `pnpm dev` opens browser with colored canvas
- `pnpm typecheck` passes
- `pnpm lint` passes

---

### M1: CORE ENGINE

**Goal:** Establish game loop, input system, and scene management.

**Deliverables:**
- 60fps game loop with delta time
- Keyboard input tracking (pressed, justPressed, justReleased)
- State machine with scene transitions
- Basic event bus

**Files to Create:**
```
src/
├── app/
│   └── game-loop.ts
├── core/
│   ├── index.ts
│   ├── input/
│   │   ├── index.ts
│   │   ├── input-manager.ts
│   │   ├── keyboard.ts
│   │   └── input-binding.ts
│   ├── state/
│   │   ├── index.ts
│   │   ├── state-machine.ts
│   │   └── scene-manager.ts
│   ├── events/
│   │   ├── index.ts
│   │   └── event-bus.ts
│   └── storage/
│       ├── index.ts
│       └── persistence.ts
└── utils/
    ├── math.ts
    └── timing.ts
```

**Key Implementation Details:**

1. **Game Loop:**
```typescript
// Fixed timestep with accumulator
const FIXED_TIMESTEP = 1000 / 60; // 16.67ms
let accumulator = 0;

function loop(timestamp: number) {
  const deltaTime = timestamp - lastTime;
  accumulator += deltaTime;
  
  while (accumulator >= FIXED_TIMESTEP) {
    update(FIXED_TIMESTEP);
    accumulator -= FIXED_TIMESTEP;
  }
  
  render(accumulator / FIXED_TIMESTEP);
  requestAnimationFrame(loop);
}
```

2. **Input Binding:**
```typescript
const PLAYER1_BINDINGS: InputBinding = {
  playerId: 1,
  keys: new Map([
    ['moveLeft', ['KeyA']],
    ['moveRight', ['KeyD']],
    ['moveUp', ['KeyW']],
    ['moveDown', ['KeyS']],
    ['jump', ['KeyL']],
    ['attack', ['KeyJ']],
    ['block', ['KeyK']],
    ['special', ['KeyI']],
  ]),
};
```

**Verification:**
- Console logs input state changes
- Scene transitions work programmatically
- Event bus emits and receives correctly

---

### M2: COMBAT FOUNDATION

**Goal:** Implement fighter entities and core combat mechanics.

**Deliverables:**
- Fighter entity with position, velocity, state
- Movement (walk, run, lane change, jump)
- Basic attack combo (3 hits)
- Block with damage reduction
- Hit reactions (hitstun, knockback)
- Combo counter
- Collision detection
- Round-based fight loop

**Files to Create:**
```
src/
├── game/
│   ├── index.ts
│   ├── fight/
│   │   ├── index.ts
│   │   ├── fight-controller.ts
│   │   ├── fighter.ts
│   │   ├── fighter-state.ts
│   │   ├── combat.ts
│   │   ├── combo.ts
│   │   └── hitbox.ts
│   └── physics/
│       ├── index.ts
│       ├── movement.ts
│       ├── collision.ts
│       └── lanes.ts
├── render/
│   ├── index.ts
│   ├── renderer.ts
│   └── camera.ts
└── content/
    ├── index.ts
    └── characters/
        ├── index.ts
        ├── character-data.ts
        ├── camus.ts
        ├── leibniz.ts
        ├── machiavelli.ts
        └── diogenes.ts
```

**Key Implementation Details:**

1. **Fighter State Machine:**
```typescript
type FighterStateName =
  | 'idle' | 'walking' | 'running' | 'jumping' | 'falling'
  | 'attacking' | 'blocking' | 'hitstun' | 'knockdown'
  | 'gettingUp' | 'victory' | 'defeat' | 'special';

const FIGHTER_STATE_TRANSITIONS: StateTransitions<FighterStateName> = {
  idle: ['walking', 'jumping', 'attacking', 'blocking', 'hitstun'],
  walking: ['idle', 'running', 'jumping', 'attacking', 'blocking'],
  // ... etc
};
```

2. **Combat Resolution:**
```typescript
function resolveHit(attacker: Fighter, defender: Fighter): HitResult {
  const isBlocking = defender.state === 'blocking';
  const perfectBlockWindow = defender.perfectBlockWindow;
  const isPerfectBlock = isBlocking && perfectBlockWindow > 0;
  
  if (isPerfectBlock) {
    return { type: 'perfect_block', damage: 0, riposteWindow: 30 };
  }
  
  const baseDamage = attacker.currentAttack.damage;
  const defense = defender.stats.defense;
  const damageReduction = isBlocking ? 0.6 : 0;
  const finalDamage = Math.max(1, baseDamage * (1 - defense * 0.025) * (1 - damageReduction));
  
  return { type: 'hit', damage: finalDamage, knockback: /* ... */ };
}
```

**Verification:**
- Two fighters can move and attack each other
- Damage numbers appear (debug)
- Health decreases correctly
- Combo counter increments
- Rounds end when health depletes

---

### M3: VISUAL & AUDIO LAYER

**Goal:** Add procedural graphics and synthesized audio.

**Deliverables:**
- Procedural character sprites
- Animated hit sparks and effects
- Parallax backgrounds
- HUD (health bars, combo display, timer)
- Synthesized combat SFX
- Procedural background music

**Files to Create:**
```
src/
├── render/
│   ├── sprites/
│   │   ├── index.ts
│   │   ├── sprite-renderer.ts
│   │   └── procedural-sprites.ts
│   ├── effects/
│   │   ├── index.ts
│   │   ├── particles.ts
│   │   ├── hit-sparks.ts
│   │   └── screen-effects.ts
│   ├── backgrounds/
│   │   ├── index.ts
│   │   ├── parallax-bg.ts
│   │   └── stage-backgrounds.ts
│   └── hud/
│       ├── index.ts
│       ├── hud-renderer.ts
│       ├── health-bar.ts
│       ├── combo-display.ts
│       └── score-display.ts
├── audio/
│   ├── index.ts
│   ├── audio-engine.ts
│   ├── synthesizer/
│   │   ├── index.ts
│   │   ├── oscillator-pool.ts
│   │   ├── envelope.ts
│   │   └── filters.ts
│   ├── music/
│   │   ├── index.ts
│   │   ├── sequencer.ts
│   │   ├── music-generator.ts
│   │   └── patterns.ts
│   └── sfx/
│       ├── index.ts
│       ├── sound-effects.ts
│       └── sfx-player.ts
└── utils/
    ├── random.ts
    └── color.ts
```

**Key Implementation Details:**

1. **Procedural Character Sprite:**
```typescript
function drawFighter(ctx: CanvasRenderingContext2D, fighter: Fighter): void {
  const { x, y, facing, state } = fighter;
  const colors = fighter.character.colors;
  
  ctx.save();
  ctx.translate(x, y);
  if (facing === 'left') ctx.scale(-1, 1);
  
  // Body
  ctx.fillStyle = colors.primary;
  ctx.fillRect(-20, -60, 40, 60);
  
  // Head
  ctx.fillStyle = colors.secondary;
  ctx.beginPath();
  ctx.arc(0, -75, 15, 0, Math.PI * 2);
  ctx.fill();
  
  // Animation based on state
  if (state === 'attacking') {
    // Arm extended
    ctx.fillRect(20, -50, 30, 8);
  }
  
  ctx.restore();
}
```

2. **Synth SFX:**
```typescript
function playHitSound(engine: AudioEngine): void {
  const osc = engine.context.createOscillator();
  const gain = engine.context.createGain();
  
  osc.type = 'square';
  osc.frequency.setValueAtTime(200, engine.context.currentTime);
  osc.frequency.exponentialRampToValueAtTime(50, engine.context.currentTime + 0.1);
  
  gain.gain.setValueAtTime(0.3, engine.context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, engine.context.currentTime + 0.1);
  
  osc.connect(gain);
  gain.connect(engine.sfxGain);
  
  osc.start();
  osc.stop(engine.context.currentTime + 0.1);
}
```

**Verification:**
- Characters have distinct visual appearances
- Hit effects play on impact
- Music plays during fight
- HUD shows health, combo, timer correctly
- Parallax background scrolls with camera

---

### M4: AI & VERSUS MODE

**Goal:** Implement AI opponents and 2-player local play.

**Deliverables:**
- AI controller with difficulty levels
- AI behavior patterns (approach, attack, retreat, punish)
- Player 2 input bindings
- Versus mode scene flow
- Character selection screen

**Files to Create:**
```
src/
├── game/
│   ├── ai/
│   │   ├── index.ts
│   │   ├── ai-controller.ts
│   │   └── ai-behaviors.ts
│   └── versus/
│       ├── index.ts
│       └── versus-controller.ts
└── ui/
    ├── index.ts
    ├── screens/
    │   ├── index.ts
    │   └── character-select.ts
    └── components/
        ├── index.ts
        ├── button.ts
        ├── text-display.ts
        └── menu.ts
```

**Key Implementation Details:**

1. **AI Decision Making:**
```typescript
function updateAI(fighter: Fighter, opponent: Fighter, config: AIConfig): AIDecision {
  const distance = Math.abs(fighter.position.x - opponent.position.x);
  
  // Add reaction delay based on difficulty
  if (reactionDelayActive(config)) {
    return { action: 'idle' };
  }
  
  // Approach if too far
  if (distance > 100) {
    return { action: 'approach' };
  }
  
  // In range - decide to attack or block
  if (opponent.state === 'attacking' && Math.random() < config.blockChance) {
    return { action: 'block' };
  }
  
  if (Math.random() < config.aggressiveness) {
    return { action: 'attack' };
  }
  
  // Retreat occasionally
  if (Math.random() < 0.2) {
    return { action: 'retreat' };
  }
  
  return { action: 'idle' };
}
```

2. **Player 2 Input:**
```typescript
const PLAYER2_BINDINGS: InputBinding = {
  playerId: 2,
  keys: new Map([
    ['moveLeft', ['ArrowLeft']],
    ['moveRight', ['ArrowRight']],
    ['moveUp', ['ArrowUp']],
    ['moveDown', ['ArrowDown']],
    ['jump', ['Numpad2', 'KeyO']],
    ['attack', ['Numpad1', 'KeyU']],
    ['block', ['Numpad3', 'KeyI']],
    ['special', ['Numpad4', 'KeyP']],
  ]),
};
```

**Verification:**
- AI provides reasonable challenge at all difficulties
- Player 2 can control fighter in versus mode
- Character select works for both players
- Versus mode completes with results screen

---

### M5: CAMPAIGN & PROGRESSION

**Goal:** Implement full campaign flow with trials and upgrades.

**Deliverables:**
- Campaign controller (stage progression)
- Stage generator (opponent, clues, background)
- Clue generator (headlines, propaganda, signs)
- Trial controller (dilemmas, logic, accusations)
- Trial scoring (keyword matching, stance detection)
- XP and leveling system
- Upgrade selection and application
- Persistence (localStorage)

**Files to Create:**
```
src/
├── game/
│   ├── campaign/
│   │   ├── index.ts
│   │   ├── campaign-controller.ts
│   │   ├── stage-generator.ts
│   │   ├── clue-generator.ts
│   │   └── trial-controller.ts
│   └── progression/
│       ├── index.ts
│       ├── experience.ts
│       └── upgrades.ts
├── content/
│   ├── stages/
│   │   ├── index.ts
│   │   └── stage-data.ts
│   ├── trials/
│   │   ├── index.ts
│   │   ├── trial-data.ts
│   │   ├── moral-dilemmas.ts
│   │   ├── logic-puzzles.ts
│   │   └── accusations.ts
│   ├── clues/
│   │   ├── index.ts
│   │   ├── headlines.ts
│   │   ├── propaganda.ts
│   │   └── signs.ts
│   ├── upgrades/
│   │   ├── index.ts
│   │   └── upgrade-data.ts
│   └── quotes/
│       ├── index.ts
│       └── character-quotes.ts
└── ui/
    └── screens/
        ├── trial-screen.ts
        ├── upgrade-screen.ts
        └── results-screen.ts
```

**Key Implementation Details:**

1. **Trial Scoring:**
```typescript
function scoreTypedResponse(response: string, trial: Trial): number {
  let score = 0;
  
  // Keyword matching
  const responseLower = response.toLowerCase();
  for (const keyword of trial.keywords ?? []) {
    if (responseLower.includes(keyword.toLowerCase())) {
      score += 5;
    }
  }
  
  // Rhetorical flair (questions, exclamations, quotes)
  if (response.includes('?')) score += 1;
  if (response.includes('!')) score += 1;
  if (response.includes('"') || response.includes("'")) score += 2;
  
  // Length bonus
  score += Math.min(10, Math.floor(response.length / 10));
  
  return Math.min(100, Math.max(0, score));
}
```

2. **Upgrade Application:**
```typescript
function applyUpgrade(fighter: Fighter, upgrade: Upgrade): Fighter {
  const modified = { ...fighter };
  
  for (const [stat, value] of Object.entries(upgrade.effect.statModifiers)) {
    modified.stats[stat] += value;
  }
  
  modified.upgrades.push({
    upgradeId: upgrade.id,
    statModifiers: upgrade.effect.statModifiers,
  });
  
  return modified;
}
```

**Verification:**
- Campaign progresses through 4 stages
- Clues appear in stages
- Trials present after victory
- Trial scoring works correctly
- Upgrades affect stats visibly
- Progress persists across sessions

---

### M6: POLISH & TESTING

**Goal:** Complete UI, add visual polish, write tests, finalize.

**Deliverables:**
- Start screen with menu
- Pause screen
- Full UI styling (cyberpunk theme)
- Screen shake and effects
- Glitch visual effects
- Unit tests for core systems
- Integration tests for game flow
- README documentation

**Files to Create/Update:**
```
src/
├── ui/
│   └── screens/
│       ├── start-screen.ts
│       └── pause-screen.ts
└── tests/ (moved to tests/ at root)
    ├── unit/
    │   ├── combat.test.ts
    │   ├── combo.test.ts
    │   ├── upgrades.test.ts
    │   ├── trial-scoring.test.ts
    │   └── ai-decision.test.ts
    └── integration/
        └── fight-flow.test.ts
```

**Test Coverage Goals:**
| Module | Target Coverage |
|--------|-----------------|
| combat.ts | 85% |
| combo.ts | 90% |
| upgrades.ts | 80% |
| trial-controller.ts | 75% |
| ai-controller.ts | 70% |

**Verification:**
- All unit tests pass
- Game feels polished
- All UI screens work
- Documentation is complete

---

## 3. DEPENDENCY GRAPH

```
M0: Scaffolding
 │
 └──▶ M1: Core Engine
       │
       └──▶ M2: Combat Foundation
             │
             ├───────┬───────┐
             │       │       │
             ▼       ▼       ▼
           M3:     M4:     (parallel)
         Visual   AI &     
         Audio   Versus    
             │       │
             └───┬───┘
                 │
                 ▼
             M5: Campaign & Progression
                 │
                 ▼
             M6: Polish & Testing
```

**Critical Path:** M0 → M1 → M2 → M5 → M6

**Parallel Work Possible:**
- M3 (Visual/Audio) can start after M2
- M4 (AI/Versus) can start after M2
- M3 and M4 can run in parallel

---

## 4. FILE TOUCH LIST BY MILESTONE

### M0: Project Scaffolding (11 files)
- `package.json`
- `tsconfig.json`
- `tsconfig.node.json`
- `vite.config.ts`
- `biome.json`
- `index.html`
- `README.md`
- `src/main.ts`
- `src/app/index.ts`
- `src/app/config.ts`
- `src/app/bootstrap.ts`
- `src/utils/index.ts`
- `src/utils/assertions.ts`

### M1: Core Engine (14 files)
- `src/app/game-loop.ts`
- `src/core/index.ts`
- `src/core/input/index.ts`
- `src/core/input/input-manager.ts`
- `src/core/input/keyboard.ts`
- `src/core/input/input-binding.ts`
- `src/core/state/index.ts`
- `src/core/state/state-machine.ts`
- `src/core/state/scene-manager.ts`
- `src/core/events/index.ts`
- `src/core/events/event-bus.ts`
- `src/core/storage/index.ts`
- `src/core/storage/persistence.ts`
- `src/utils/math.ts`
- `src/utils/timing.ts`

### M2: Combat Foundation (23 files)
- `src/game/index.ts`
- `src/game/fight/index.ts`
- `src/game/fight/fight-controller.ts`
- `src/game/fight/fighter.ts`
- `src/game/fight/fighter-state.ts`
- `src/game/fight/combat.ts`
- `src/game/fight/combo.ts`
- `src/game/fight/hitbox.ts`
- `src/game/physics/index.ts`
- `src/game/physics/movement.ts`
- `src/game/physics/collision.ts`
- `src/game/physics/lanes.ts`
- `src/render/index.ts`
- `src/render/renderer.ts`
- `src/render/camera.ts`
- `src/content/index.ts`
- `src/content/characters/index.ts`
- `src/content/characters/character-data.ts`
- `src/content/characters/camus.ts`
- `src/content/characters/leibniz.ts`
- `src/content/characters/machiavelli.ts`
- `src/content/characters/diogenes.ts`

### M3: Visual & Audio Layer (26 files)
- `src/render/sprites/index.ts`
- `src/render/sprites/sprite-renderer.ts`
- `src/render/sprites/procedural-sprites.ts`
- `src/render/effects/index.ts`
- `src/render/effects/particles.ts`
- `src/render/effects/hit-sparks.ts`
- `src/render/effects/screen-effects.ts`
- `src/render/backgrounds/index.ts`
- `src/render/backgrounds/parallax-bg.ts`
- `src/render/backgrounds/stage-backgrounds.ts`
- `src/render/hud/index.ts`
- `src/render/hud/hud-renderer.ts`
- `src/render/hud/health-bar.ts`
- `src/render/hud/combo-display.ts`
- `src/render/hud/score-display.ts`
- `src/audio/index.ts`
- `src/audio/audio-engine.ts`
- `src/audio/synthesizer/index.ts`
- `src/audio/synthesizer/oscillator-pool.ts`
- `src/audio/synthesizer/envelope.ts`
- `src/audio/synthesizer/filters.ts`
- `src/audio/music/index.ts`
- `src/audio/music/sequencer.ts`
- `src/audio/music/music-generator.ts`
- `src/audio/music/patterns.ts`
- `src/audio/sfx/index.ts`
- `src/audio/sfx/sound-effects.ts`
- `src/audio/sfx/sfx-player.ts`
- `src/utils/random.ts`
- `src/utils/color.ts`

### M4: AI & Versus Mode (13 files)
- `src/game/ai/index.ts`
- `src/game/ai/ai-controller.ts`
- `src/game/ai/ai-behaviors.ts`
- `src/game/versus/index.ts`
- `src/game/versus/versus-controller.ts`
- `src/ui/index.ts`
- `src/ui/screens/index.ts`
- `src/ui/screens/character-select.ts`
- `src/ui/components/index.ts`
- `src/ui/components/button.ts`
- `src/ui/components/text-display.ts`
- `src/ui/components/menu.ts`

### M5: Campaign & Progression (27 files)
- `src/game/campaign/index.ts`
- `src/game/campaign/campaign-controller.ts`
- `src/game/campaign/stage-generator.ts`
- `src/game/campaign/clue-generator.ts`
- `src/game/campaign/trial-controller.ts`
- `src/game/progression/index.ts`
- `src/game/progression/experience.ts`
- `src/game/progression/upgrades.ts`
- `src/content/stages/index.ts`
- `src/content/stages/stage-data.ts`
- `src/content/trials/index.ts`
- `src/content/trials/trial-data.ts`
- `src/content/trials/moral-dilemmas.ts`
- `src/content/trials/logic-puzzles.ts`
- `src/content/trials/accusations.ts`
- `src/content/clues/index.ts`
- `src/content/clues/headlines.ts`
- `src/content/clues/propaganda.ts`
- `src/content/clues/signs.ts`
- `src/content/upgrades/index.ts`
- `src/content/upgrades/upgrade-data.ts`
- `src/content/quotes/index.ts`
- `src/content/quotes/character-quotes.ts`
- `src/ui/screens/trial-screen.ts`
- `src/ui/screens/upgrade-screen.ts`
- `src/ui/screens/results-screen.ts`

### M6: Polish & Testing (12 files)
- `src/ui/screens/start-screen.ts`
- `src/ui/screens/pause-screen.ts`
- `tests/unit/combat.test.ts`
- `tests/unit/combo.test.ts`
- `tests/unit/upgrades.test.ts`
- `tests/unit/trial-scoring.test.ts`
- `tests/unit/ai-decision.test.ts`
- `tests/integration/fight-flow.test.ts`
- `tests/test-utils.ts`
- `public/favicon.svg`

---

## 5. MVP-FIRST REASONING

### Why This Order?

1. **M0-M1 First:** Without a working loop and input, nothing else can be tested. These are foundational.

2. **M2 Before M3-M4:** Combat logic must exist before visuals or AI can interact with it. Core gameplay is the MVP's heart.

3. **M3-M4 Parallel:** Visual polish and AI can be developed simultaneously once combat exists. They're independent concerns.

4. **M5 Late:** Campaign and progression depend on combat being solid. Adding them earlier would mean iterating on unstable foundations.

5. **M6 Last:** Polish and testing only make sense after features are stable. Testing early would mean constant test updates.

### What Gets Cut If Time Runs Short?

| Priority | Keep | Cut If Needed |
|----------|------|---------------|
| Critical | Combat, 4 chars, campaign flow | Perfect block, roll |
| High | AI, HUD, basic audio | Procedural music complexity |
| Medium | Visual effects, trial typing | Glitch effects, screen shake |
| Low | Extensive tests | Coverage targets |

### Minimum Viable Product

If we had to ship after M4, we'd have:
- Core combat working
- 4 playable characters
- AI opponents
- 2-player versus mode
- Basic visuals and audio

This is **playable** but lacks campaign depth. The M5 additions make it a **complete experience**.

---

## 6. RISK MITIGATION IN PLAN

| Risk | Mitigation in Plan |
|------|-------------------|
| Combat feels bad | M2 focuses entirely on combat; M3 adds visual feedback |
| AI is too easy/hard | M4 includes configurable difficulty; separate from core combat |
| Audio latency | M3 includes calibration parameter; Web Audio API is low-latency |
| Progression feels weak | M5 dedicates full milestone; multiple upgrade types |
| Tests are hard to write | Pure logic separated from rendering; test utilities created |
| Scope creep | Each milestone has explicit file list; cut priorities defined |

---

*Historical M0–M6 plan retained for architecture context.*
*Active execution status is maintained in the Current Release Roadmap at the top of this file.*
