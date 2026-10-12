# Ethic Brawl stage asset integration convergence — 2026-09-15

Canonical OCP task: `ETHIC-BRAWL-ASSET-INTEGRATION-20260915`

This audit reconciles canonical stage tile/thumbnail generation identities against the current Story route, local installed files, Chronicle file provenance already recorded in the typed runtime mapping, and current OCP lifecycle state. It does **not** mutate stale generation-task lifecycle records and does **not** create replacement generation identities.

## Outcome

| Classification | Count | Meaning |
| --- | ---: | --- |
| landed+integrated | 9 | Chronicle-backed file is installed under `public/assets/stages` and mapped by `story-stage-assets.ts`. |
| generated-awaiting-integration | 0 | No additional accepted stage image was found outside the installed set. |
| genuinely-missing/retriable | 15 | Current Story route still requires the canonical generation task; no accepted local image was found. |
| superseded | 9 | Legacy Agora/Panopticon/Fallen City tile identity is not referenced by the current six-stage `StoryStageId` route or current stage depth definitions. |

The current Story route is exactly Babylon, Babylon Postapocalypse, Sprawl, Arcology Entrance, Arcology Labs, and Arcology Penthouse. Their 18 authored encounter tile identities are defined in `src/content/stages/story-stage-depth.ts`. Legacy tile material IDs 19–27 have no match in `src/content/stages` and are therefore retained as historical OCP identities rather than retried or mass-cleared.

## Per-task matrix

| Canonical task | Current OCP state | Classification | Evidence / action |
| --- | --- | --- | --- |
| `ETHIC-BRAWL-TILE-01-BABYLON_WET_PROCESSIONAL_STONE-20260914` | running | genuinely-missing/retriable | Current Babylon encounter 0; no accepted installed file. Keep existing task identity. |
| `ETHIC-BRAWL-TILE-02-BABYLON_ARCHIVE_BRONZE-20260914` | running | genuinely-missing/retriable | Current Babylon encounter 1; no accepted installed file. Keep existing task identity. |
| `ETHIC-BRAWL-TILE-03-BABYLON_ZIGGURAT_STEP-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG, mapped to Babylon encounter 2; Chronicle `file_00000000bf1482108d4ef625f31ff0d7`. Preserve despite stale terminal classification. |
| `ETHIC-BRAWL-TILE-04-RUIN_SANDSTONE_CIRCUIT-20260914` | running | landed+integrated | Installed 32×32 PNG, mapped to Babylon Postapocalypse encounter 0; Chronicle `file_00000000bf3081f48930f3d2967691a0`. Do not rerender. |
| `ETHIC-BRAWL-TILE-05-OVERGROWN_SERVER_MOSAIC-20260914` | running | genuinely-missing/retriable | Current Babylon Postapocalypse encounter 1; no accepted installed file. Keep existing task identity. |
| `ETHIC-BRAWL-TILE-06-DUST_BURIED_PROCESSIONAL-20260914` | running | genuinely-missing/retriable | Current Babylon Postapocalypse encounter 2; no accepted installed file. Keep existing task identity. |
| `ETHIC-BRAWL-TILE-07-RAIN_MARKET_GRID-20260914` | terminal / complete | landed+integrated | Installed 32×32 PNG, mapped to Sprawl encounter 0; Chronicle `file_00000000906c82438314cf0e2673f743`. |
| `ETHIC-BRAWL-TILE-08-HACKER_DEN_CABLEMAT-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG, mapped to Sprawl encounter 1; Chronicle `file_00000000f91481f49b5d49f6f75f1933`. Local+Chronicle evidence supersedes the stale “no synced image artifact” diagnosis for integration purposes only. |
| `ETHIC-BRAWL-TILE-09-TENEMENT_SERVICE_CONCRETE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG, mapped to Sprawl encounter 2; Chronicle `file_000000000be88243a00c1d3c15fd93a6`. Preserve accepted file. |
| `ETHIC-BRAWL-TILE-10-CORPORATE_MARBLE_CHECKPOINT-20260914` | claimed | genuinely-missing/retriable | Current Arcology Entrance encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-11-PROPAGANDA_GLASS-20260914` | claimed | genuinely-missing/retriable | Current Arcology Entrance encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-12-TURNSTILE_CARBON-20260914` | claimed | genuinely-missing/retriable | Current Arcology Entrance encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-13-STERILE_RESIN_GRID-20260914` | claimed | genuinely-missing/retriable | Current Arcology Labs encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-14-CONTAINMENT_GLASS_RUN-20260914` | claimed | genuinely-missing/retriable | Current Arcology Labs encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-15-HOLOGRAM_DIAGNOSTIC_FLOOR-20260914` | running | genuinely-missing/retriable | Current Arcology Labs encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-16-OBSIDIAN_SKYGLASS-20260914` | running | genuinely-missing/retriable | Current Arcology Penthouse encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-17-EXECUTIVE_GARDEN_STONE-20260914` | running | genuinely-missing/retriable | Current Arcology Penthouse encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-18-SERVER_ALTAR_GOLD-20260914` | running | genuinely-missing/retriable | Current Arcology Penthouse encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-19-AGORA_FORUM_MOSAIC-20260914` | claimed | superseded | Legacy Agora stage identity; not in current Story route/stage-depth tile IDs. Preserve task history; do not retry automatically. |
| `ETHIC-BRAWL-TILE-20-AGORA_MARKET_RELAY_STONE-20260914` | claimed | superseded | Legacy Agora stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-21-AGORA_ASSEMBLY_STEP_GRID-20260914` | claimed | superseded | Legacy Agora stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-22-PANOPTICON_WATCHLINE_CONCRETE-20260914` | claimed | superseded | Legacy Panopticon stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-23-PANOPTICON_CELLBLOCK_IRON_GRID-20260914` | claimed | superseded | Legacy Panopticon stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-24-PANOPTICON_OCULAR_RESONANCE_PLATE-20260914` | claimed | superseded | Legacy Panopticon stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-25-FALLEN_CITY_FRACTURE_ASPHALT-20260914` | claimed | superseded | Legacy Fallen City stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-26-FALLEN_CITY_FLOODED_TRANSIT_SLAB-20260914` | claimed | superseded | Legacy Fallen City stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-TILE-27-FALLEN_CITY_RUBBLE_SIGNAL_PAVER-20260914` | claimed | superseded | Legacy Fallen City stage identity; not in current Story route/stage-depth tile IDs. |
| `ETHIC-BRAWL-THUMB-01-BABYLON-20260914` | terminal / complete | landed+integrated | Installed 960×540 PNG; Chronicle `file_00000000e50081f484c46271160814f6`; mapped to Babylon. |
| `ETHIC-BRAWL-THUMB-02-BABYLON_POSTAPOCALYPSE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_000000002e1881f4bb1feef6bac8a59d`; mapped to Babylon Postapocalypse. Preserve despite stale lifecycle result. |
| `ETHIC-BRAWL-THUMB-03-THE_SPRAWL-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_00000000ebac8210b57d60e33d137c0f`; mapped to Sprawl. Preserve despite stale lifecycle result. |
| `ETHIC-BRAWL-THUMB-04-ARCOLOGY_ENTRANCE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_0000000032948210a4c0d001934c8916`; mapped to Arcology Entrance. Preserve despite stale lifecycle result. |
| `ETHIC-BRAWL-THUMB-05-ARCOLOGY_LABS-20260914` | claimed | genuinely-missing/retriable | Current stage thumbnail; no accepted installed file. Keep existing task identity. |
| `ETHIC-BRAWL-THUMB-06-ARCOLOGY_PENTHOUSE-20260914` | claimed | genuinely-missing/retriable | Current stage thumbnail; no accepted installed file. Keep existing task identity. |

## Installed file integrity

| Runtime file | Dimensions | SHA-256 |
| --- | ---: | --- |
| `public/assets/stages/thumbnails/arcology_entrance.png` | 960×540 | `724073aa628987b03e6acd826cded7dcd767ac19443a51c8a5e241833cfde70c` |
| `public/assets/stages/thumbnails/babylon.png` | 960×540 | `f2fd272a42b3e6205d5d0ac18bf9107e5e766ada8ec7af908fe9aa4553445e39` |
| `public/assets/stages/thumbnails/babylon_postapocalypse.png` | 960×540 | `e4cdffbbde1613d46d66ff4a5ae2743addbff72238caca64b7877981156a324a` |
| `public/assets/stages/thumbnails/sprawl.png` | 960×540 | `3e59fd8f32ec581c11d45c1d248da9a9bc13d42e8d60271e69dffdf32eb4ee29` |
| `public/assets/stages/tiles/babylon_postapocalypse_ruin_sandstone_circuit.png` | 32×32 | `d79c8ce25f5849b162cb80dc1ee63babfe796ff23ac252a7c61af75a52506576` |
| `public/assets/stages/tiles/babylon_ziggurat_step.png` | 32×32 | `29c3582e88f257313cc4d7d71975a39431627ac44dee50be7fe3ca3d9175bd9f` |
| `public/assets/stages/tiles/sprawl_hacker_den_cablemat.png` | 32×32 | `b7164773fa5ef4c1887bcf0ad69d009965369ee4e8465e02a8b2539423967970` |
| `public/assets/stages/tiles/sprawl_rain_market_grid.png` | 32×32 | `57c906a97d56e66087a435ed392170227689db520cd7afceced0879c7aba1a83` |
| `public/assets/stages/tiles/sprawl_tenement_service_concrete.png` | 32×32 | `4ce3630f80c174bd645d68e482a48a1814ff1c2ca89b30ef1dea588ccbe577c0` |

All nine files were successfully decoded as PNG during this convergence pass. No additional stage-like accepted PNG was found elsewhere in the checkout, so `generated-awaiting-integration` remains empty.

## Runtime fallback and production projection contract

`STORY_STAGE_VISUAL_ASSETS` is partial by design. Missing thumbnails return `null`; missing encounter tiles return `null`; invalid/negative/non-finite encounter indexes return `null`. The UI retains its existing gradient thumbnail fallback and the fight presentation keeps the base floor profile whenever `floorTileUrl` is absent. `STORY_STAGE_TILE_URLS` therefore preloads only the five installed encounter tiles.

The project intentionally has `publicDir: false`, so hard-coded `/assets/stages/...` URLs do not survive a production build. The typed mapping now imports each accepted PNG through Vite's `?url` asset pipeline. In the production build the four 960×540 thumbnails are emitted as base-aware hashed PNG URLs and the five sub-4 KiB tiles are inlined as asset URLs. This preserves the accepted source files while making `/ethic-brawl/` packaging correct without changing global Vite public-directory policy.

## Concurrent animation-v2/set2 work

Camus/Marx/Machiavelli animation-v2/set2 candidates are intentionally excluded from this integration pass. Running or dirty candidate state is not acceptance evidence. They remain eligible only after generation finishes and a separate visual/geometry review accepts them.

## Verification

| Gate | Result |
| --- | --- |
| PNG structural audit | PASS — all 9 installed files decode as PNG; thumbnails are 960×540 and tiles are 32×32; SHA-256 values recorded above. |
| Focused stage asset/provenance unit test | PASS — `pnpm test:single src/content/stages/story-stage-assets.test.ts`, 3/3 tests. |
| Typecheck | PASS — `pnpm typecheck`. |
| Full unit suite | PASS — `pnpm test:run`, 78/78 files and 275/275 tests. |
| Focused Biome check | PASS — stage asset source + test, no fixes required. |
| Production build | PASS — `pnpm build`; accepted thumbnails are emitted into `dist/assets`, tiles are bundled as asset URLs. |
| Representative browser/E2E | PASS — Chromium `e2e/stage-one.spec.ts` and `e2e/story-route-progression.spec.ts`, 2/2. Stage 1 records every HTTP response >=400 as a failure; the six-stage route completes without page/console errors. |

The first aggregate ws-bridge `typecheck + test + build` convenience check timed out at the harness level before returning diagnostics. Each required gate was then run explicitly and passed; the timeout is therefore not treated as a project failure.
