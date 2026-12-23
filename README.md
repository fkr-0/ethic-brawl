# ETHIC BRAWL

A 2.5D cyberpunk philosophical arena-brawler with absurdist humor. Battle as neon-cyberpunk versions of historical philosophers in a futuristic dystopia where ideas are fought with fists.

**Current package: 1.9.3; next prepared patch: 1.9.4; next prepared minor: 1.10.0.** Local Versus and the complete three-encounter Babylon Story route are playable. Five later story routes are authored previews and remain locked.

## Quick Start

```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev

# Build for production
pnpm build

# Run type checking
pnpm typecheck

# Run tests
pnpm test:run

# Run all production-mounted browser tests
pnpm test:e2e

# Run the focused sprite/animation browser gate
pnpm test:e2e:sprites

# Run the complete release gate
pnpm release:check
```

## Controls

### Player 1 (Left Side)
| Key | Action |
|-----|--------|
| A / D | Move Left / Right |
| W / S | Lane Up / Down |
| J | Attack |
| K | Block |
| L | Jump |
| I | Special Attack |
| Enter / Space | Confirm |
| Backspace | Cancel / Back |
| ESC | Pause |

### Player 2 (Right Side)
| Key | Action |
|-----|--------|
| Arrow Keys | Move |
| Numpad 1 / Period | Attack |
| Numpad 3 / Slash | Block |
| Numpad 2 / Comma | Jump |
| Numpad 4 / Semicolon | Special Attack |
| Numpad Enter | Confirm |
| Numpad 0 | Cancel / Back |
| ESC | Pause |

The Configuration Lab can remap either player's actions. The active edit target is explicit, and navigation/confirm keys are discarded before capture so entering the editor cannot silently become the new binding.

## Characters

The 1.1.0 release roster contains 13 fighters: Camus, Machiavelli, Diogenes, Leibniz, Foucault, Deleuze & Guattari, Marx, Bakunin, Schmitt, Socrates, Kant, Kierkegaard, and Stirner. Every release fighter has a three-hit normal chain, four command specials, a unique gimmick, and a 32-frame core-plus-extended animation set. Versus and Story intentionally expose only these 13 polished fighters; AI Showcase is labeled as a developer/runtime laboratory and intentionally exposes all 18 coded runtime fighters without deleting compatibility support for them.

### Albert Camus - "The Absurdist"
- **Style:** Balanced fighter with resilience under pressure
- **Special:** Absurd Revolt - AOE burst damage
- **Gimmick:** Rebel's Resilience - Gains damage bonus when low on health

### Gottfried Leibniz - "The Optimist"
- **Style:** Technical fighter with projectile special
- **Special:** Monadic Strike - Homing projectile
- **Gimmick:** Best of All Worlds - Chance for critical hits

### Niccolò Machiavelli - "The Strategist"
- **Style:** Aggressive fighter with counter mechanics
- **Special:** Ends Justify - Counter stance with high damage
- **Gimmick:** Political Maneuver - Perfect blocks restore health

### Diogenes - "The Cynic"
- **Style:** Defensive tank with disruption
- **Special:** Lantern Flash - Blinding AOE stagger
- **Gimmick:** Cynic's Disregard - Chance to ignore light hitstun

## Combat Mechanics

### Movement
- **Walk:** Hold left/right
- **Run:** Double-tap left/right
- **Lane Change:** Press up/down to change lanes (3 lanes total)
- **Jump:** Press jump button (can air control)

### Combat
- **Attack Chain:** Press attack repeatedly for 3-hit combo
- **Block:** Hold block to reduce damage by 60%
- **Perfect Block:** Block within 8 frames of impact for 100% reduction + riposte advantage
- **Roll:** Reserved input combination; full evasive-roll behavior remains planned
- **Special:** Character-unique attack with cooldown

### Combo System
- Consecutive hits within 30 frames extend combo
- Damage scaling increases with combo count
- Combo breaks after 30 frames without hit or when opponent touches ground

## Stage 1 Vertical Slice: Babylon

Stage Mode now ships a complete first campaign slice using the existing focused two-fighter combat engine:

1. Select one philosopher from the curated 13-character release roster.
2. Use the release grid with live sprite previews, core stats, the full normal chain, all four command inputs, special names, and character gimmicks.
3. Fight three AI-driven Babylon encounters representing the stage's market, archive-security, and ziggurat-gate waves; threat ramps from easy to medium to hard and each wave uses a distinct combat mode.
4. Preserve the selected protagonist across encounters and retry the current wave after a defeat.
5. Clear the final encounter to resolve the required trial, choose one of three illustrated Babylon rewards, then apply one offered upgrade or deliberately decline it before the terminal results screen archives the run and returns to the menu.

Combat presentation now includes conviction energy, special-cooldown readiness, corrected victory/defeat/aborted verdicts, and a stage-progress strip that no longer obscures the health HUD.

The three Stage 1 modes now change actual fight rules as well as presentation: Market Procession gives a longer public opening and delays the examiner's special, Archive Lockdown shortens the clock and fortifies the enforcer, and Gate Judgment becomes a 72-second final verdict against a reinforced opponent with immediate special access. The active mode and its rule summary appear on the encounter placard and fight HUD.

The Babylon fights now use three encounter-specific graphics profiles with independently tuned parallax speeds, moving dust, cuneiform-style propaganda signs, attack wind-up telegraphs, and low-health/impact screen feedback. Stage introductions use the actual selected and opposing sprites in a theatrical placard layout. Every fight is set in a painted parallax scene split from the stage art ([details](docs/stage-backdrops.md)). Near-camera layers distinguish the waves with market stalls and awnings, archive columns and scanning light, or gate braziers and crowd silhouettes; atmospheric layers add market streamers, falling archive data, and gate embers.

Sprite attacks are synchronized directly to combat startup, active, and recovery frames. Light, medium, heavy, and special attacks use multi-frame pose sequences on both legacy and extended sprite sheets, while eight choreography families add distinct straight punches, sweeps, heel attacks, orbiting motions, launchers, flurries, invocations, and ripostes. Movement speed drives locomotion playback, and sprites now receive lane depth, squash/stretch, recoil, hit flashes, shadows, and restrained afterimages.

Sprite extraction now uses an adaptive edge-connected background key rather than assuming every source sheet has a white backdrop. The browser validates all 448 atlas cells across the 18-character roster after keying, rejecting blank cells, out-of-bounds references, and likely retained background panels. Short crossfades between adjacent frames and clips smooth locomotion and combat phase changes without decoupling animation from the deterministic fight timeline.

Fighter sprites are normalized from the visible height of their idle poses instead of sharing one raw source-pixel multiplier. Regular 128-pixel sheets, taller roster sheets, and smaller legacy sheets therefore render at a consistent arena height while preserving front/middle/back lane depth.

Jumping, falling, landing, knockdown, get-up, and turnaround presentation is synchronized to simulation state. Landings move through an airborne pose, impact crouch, and neutral settle; turns collapse and crossfade through the facing swap; airborne tilt follows vertical velocity rather than replaying a detached loop.

Each arena profile also runs a deterministic signature event. The market receives a moving bronze caravan, the archive performs an index scanner sweep, the final gate emits a brazier heat verdict, and the versus arena surges with a neon signal wave. These events affect backdrop motion, foreground light, crowd rhythm, and stage-specific floor geometry without changing combat determinism.

Stage presentation also reacts to the fight itself. Combos, hit-freeze, blockstun, low health, and active environmental events raise crowd motion, lighting, awning flutter, archive brightness, and brazier height. A restrained event-phase strip reports incoming, active, and release windows while keeping the combat area readable.

Normal and special attacks now use facing-relative anticipation, active-frame displacement, recovery overshoot, deterministic impact jitter, and additive directional trails. The visible movement remains presentation-only: hitboxes, timing, and authoritative fighter positions stay deterministic.

The 1.1.0 content gate additionally verifies the 13 active fighters' extended animation banks, all 12 story-enemy atlas rows, and all 31 item-icon assignments. Legacy fighters remain loadable for old saves and development checks but do not appear in the release selection grid.

Combat sparks and landing dust use one fixed-capacity object pool instead of allocating a new particle-system object for every impact. The pool exposes runtime statistics through the E2E probe and safely recycles particles only when its capacity is exhausted.

The browser E2E test mounts a production build at `/ethic-brawl/`, covering deployed bundle and sprite URLs, the 13-vs-18 roster boundary, two-dimensional roster navigation, direct main-menu settings/back navigation, real keyboard combat, pause/settings/keybinding round-trips without resetting combat, AI Showcase rematches, defeat/retry/abandon behavior, persisted Story resume/reload and deliberate new-run semantics, escalating AI, all three encounters, required trial/reward handling, optional upgrade decline, and terminal return. Character selection gives cancel/back exclusive precedence over a simultaneous confirm input so one frame cannot both back out and schedule a selection.

Fine-grained replacement prompt jobs are maintained outside the release checkout. Production sprite atlases and Animation v2 mappings remain verified locally with `pnpm assets:check`, while character identity bibles stay under `characters/<id>/prompts.yml`.

The project uses Biome 2.5.4. `pnpm lint` and `pnpm lint:fix` run the normal release checks; `pnpm imports:fix` deliberately invokes Biome Assist for a separate import/export organization pass so routine formatting does not produce unrelated barrel-file churn.

### Sprite production and review

Each `characters/<id>/sprite-grid-manifest.json` now deterministically feeds a first-class `characters/<id>/sprites.atls` authoring project (`pnpm assets:atls` / `pnpm assets:atls:check`). The `.atls` envelope records portable fighter/ground-anchor intent plus `app.ethic-brawl` orientation, planned-grid, source and timing-authority metadata without replacing the production runtime manifest. If an intended grid PNG has not been materialized, the feed uses a real source image when one exists; if neither exists, the project remains explicitly runtime-unresolved instead of inventing sprite geometry.

`assets/sprites` is the only authored sprite source. Production builds project only runtime-declared files and emit `assets/sprites/runtime-manifest.json` with hashes; the ignored `public/` tree is not a parallel sprite library. Normal and stage fights load only their two selected fighters rather than eagerly requesting the whole roster.

`pnpm assets:audit` generates `generated/sprite-audit/report.json`, `report.md`, `contact-sheet.png`, and the searchable `index.html` **Sprite Signal Deck**. Hard structural errors fail `pnpm assets:check`; visual warnings remain visible for expert contact-sheet and in-engine review. Deterministic fighter and item jobs live below `docs/prompts/`. A prompt never counts as a rendered or approved sprite. See `docs/adr/0003-canonical-sprite-source-and-review-corpus.md`.

### Configuration and sensory accessibility

The in-game **Configuration Lab** uses a declarative settings model rather than separate navigation and rendering lists. Impact motion and combat flashes can be left at full strength, reduced, or disabled without changing combat timing. Keybinding rows explicitly switch between Player 1 and Player 2 before capture, and held Attack input cannot repeatedly activate a setting. AI-vs-AI mode offers minimal, tactical, and laboratory spectator feeds. Opening settings from a paused fight returns to that same paused FightController state rather than reconstructing the match. Settings are persisted through a versioned, runtime-validated localStorage schema; see `docs/adr/0001-declarative-settings-and-presentation-policy.md` for the architectural contract.

## Graphics Architecture and PixiJS

Canvas2D remains the authoritative production backend. The shared Arcade Runtime 1.12.0 module is vendored with declarations and checksum metadata, and Ethic Brawl's ordered pass contract is executable rather than documentary.

`src/render/arcade-runtime-contract.ts` defines the exact backdrop, stage-depth, arena, fighter, projectile, VFX, foreground, HUD, and scene-UI pass order. Existing Canvas stage drawing is bridge-ready; fighters, projectiles, and combat VFX remain the first native-Pixi conversion targets. The renderer-neutral fight-presentation contract in `src/render/fight-presentation.ts` continues to carry stage themes and encounter profiles independently from either backend.

`src/render/arcade-runtime-adapter.ts` can install explicitly supplied logical passes or composite the stage into one `stage-canvas` texture. The vendored module and declaration files are both hash-verified in the unit suite, preventing accidental drift between runtime code and metadata.

PixiJS 8.19 is an explicit optional capability, not an entry-point dependency. `src/render/ethic-pixi-loader.ts` imports the bridge only after `?renderer=bridge` or `?pixiBridge=1` is requested. Normal Canvas sessions fetch no bridge, Pixi, WebGL, WebGPU, or Pixi text-renderer chunks. Failed bridge initialization reports a diagnostic state and continues with Canvas2D.

The opt-in bridge owns native scenery, arena geometry, fighters, projectiles, combat screen feedback, and the fight HUD while the deterministic simulation remains renderer-neutral. It is used for migration validation, performance measurement, and native-pass development; it is not silently promoted to the default backend.

`pnpm bundle:check` enforces three production budgets from Vite's generated manifest: a 90 KiB entry chunk, a 400 KiB initial import graph, and a 640 KiB optional-renderer graph. It also fails if any optional-renderer asset leaks into `index.html` or the initial dependency closure. Browser tests independently verify the network contract in Chromium and Firefox.

See `docs/arcade-runtime-review.md` for the suitability review and migration criteria, and `docs/adr/0002-lazy-native-renderer-capability.md` for the loading boundary.

## Project Structure

```
ethic-brawl/
├── src/
│   ├── main.ts              # Entry point
│   ├── app/                 # Application bootstrap
│   │   ├── config.ts        # Global configuration
│   │   ├── bootstrap.ts     # Initialization
│   │   └── game-loop.ts     # Main loop
│   ├── core/                # Engine systems
│   │   ├── input/           # Input handling
│   │   ├── state/           # State machine, scenes
│   │   ├── events/          # Event bus
│   │   └── storage/         # Persistence
│   ├── game/                # Game logic
│   │   ├── fight/           # Combat system
│   │   ├── physics/         # Movement, collision
│   │   └── ai/              # AI controller
│   ├── render/              # Canvas rendering
│   ├── audio/               # Web Audio API
│   ├── content/             # Game content definitions
│   │   └── characters/      # Character data
│   └── utils/               # Utility functions
├── tests/                   # Test files
├── index.html               # HTML entry
├── package.json
├── tsconfig.json
├── vite.config.ts
└── biome.json
```

## Technology Stack

- **Vite** - Fast build tool with HMR
- **TypeScript** - Type-safe development
- **HTML5 Canvas** - Hardware-accelerated 2D rendering
- **Web Audio API** - Procedural audio synthesis
- **Biome** - Fast linting and formatting

## Runtime sprite contract and desktop export

Ethic Brawl keeps its mixed-resolution authored fighter atlas as a renderer-owned compatibility layer, but every `CharacterAnimationMap` also carries a canonical `ArcadeSpriteManifest` / `ArcadeSpriteSheet` projection validated by `@arcade/runtime/sprites`. Runtime frame addressing is tested roster-wide against every local clip frame, so game logic can migrate toward the shared contract without pretending the legacy 512/1024px source banks are one uniform texture grid.

The repository also contains an experimental hardened Electron shell around the normal Vite build:

```bash
pnpm desktop:dev       # Vite + Electron
pnpm desktop:dir       # unpacked Linux package
pnpm desktop:appimage  # standalone AppImage
```

Production assets are served through the restricted `arcade://` protocol with Node integration disabled, context isolation and Chromium sandboxing enabled, renderer permission requests denied, and navigation/window creation constrained. When the optional Pixi bridge is requested, PixiJS's bundled strict-CSP fallback module is loaded before the bridge, so `script-src 'self'` remains intact without `'unsafe-eval'`. Desktop build tooling requires Node 22.12+; AppImage packaging uses electron-builder's static toolset `1.0.3` rather than the legacy FUSE2 runtime, and the produced AppImage does not require a separately installed Node.js runtime. The browser deployment remains the same relative-base `dist/` bundle.

Phase 6 production validation certifies the real release shapes rather than a test-only substitute. A 60-second Chromium Canvas session remained resource/transfer-flat after warm-up and finished with 0.8 ms render p95; a real AI Showcase rematch reproduced 136 sampled `FightController` frames with identical observed AI/combat state. Separate 60-second opt-in Pixi lifecycle runs pass in Chromium and Firefox through resize, pause/resume, synthetic context loss/restore, and teardown with zero settled upload bytes and no missing roster assets. Firefox does not expose the heap metric used by Chromium, so no Firefox heap claim is made. Canvas2D remains the production default.

Phase 6 recorded the pre-bump `release/Ethic Brawl-1.9.1-x86_64.AppImage` baseline at 326,905,282 bytes with SHA-256 `624d9e61ad3d43ffd3ffcfc0741faa0875ebcf186ac8890fb8683790856b005f`; extraction preserved the tracked desktop identity/icon and the exact payload booted to `ready=true`, `scene=start`, 960×540 Canvas2D. Phase 7 advances only the release metadata to the 1.9.2 candidate after package/train/workflow validation; its final AppImage checksum, size, and exact dirty-source binding are recorded in the Phase-7 closure evidence rather than treated as the earlier 1.9.1 artifact. The canonical 1.9.2 release gate passes 70 files / 243 unit tests, packaged Linux desktop smoke, and 34 browser passes / 2 intentional Firefox visual-capture skips (36 total). Final measured bundles remain below unchanged budgets at 91,110 / 92,160 B entry, 403,969 / 409,600 B initial, and 642,906 / 655,360 B optional Pixi, with Pixi absent from the initial graph.

## Development

### Architecture Principles

1. **Pure Logic Separation** - Game logic is independent of rendering
2. **Fixed Timestep** - Consistent physics at 60fps
3. **State Machine** - Clean scene and fighter state management
4. **Event-Driven** - Loose coupling via event bus
5. **Testable Core** - Pure functions for unit testing

### Adding a New Character

1. Create `src/content/characters/new-character.ts`
2. Define stats, special, gimmick, quotes, and colors
3. Add to `CHARACTERS` map in `character-data.ts`
4. Update `CharacterId` type

### Adding a New Scene

1. Create scene in `src/ui/screens/`
2. Use `createScene()` helper
3. Add to scene manager in `main.ts`
4. Define valid transitions

## Current Limitations

- No online multiplayer (local only)
- Story progress is persisted at stable campaign scene boundaries; a fight interrupted mid-frame restarts deterministically from its saved encounter boundary rather than serializing transient combat frames
- Stage campaign currently contains the Babylon vertical slice; later stages remain data-authored but are not yet connected to multi-enemy runtime encounters
- Heuristic AI now has encounter-specific difficulty profiles, but does not yet learn or adapt across matches
- Canvas2D remains the default production backend; sustained-session browser evidence is now green, while the retained PixiJS/WebGL renderer remains an explicit opt-in certification/migration capability pending physical-device evidence and a deliberate later architecture decision

## Future Extensions

1. **Network Multiplayer** - WebSocket-based online play
2. **Expanded Roster** - More philosophers and thinkers
3. **Ability DSL** - Custom ability creation system
4. **Environmental Hazards** - Interactive stage elements
5. **Expanded Story Mode** - Connect later authored stages and true multi-enemy waves
6. **Spectator Mode** - Replay and watch matches

## License

MIT

---

*"I rebel, therefore we exist."* - Albert Camus (in this game)
