# Ethic Brawl asset convergence — 2026-09-27

Canonical OCP task: `ETHIC-BRAWL-ASSET-CONVERGENCE-20260927`  
Catalog prompt: `ethic-brawl-asset-integration-convergence-v1`  
Dispatch attempt: `961bceb27e7d4f0cba1b0cddf97e5647`

## Outcome

The accepted stage-art set is unchanged from the independently reviewed 2026-09-15 convergence. The checkout contains exactly nine accepted stage PNGs: four 960×540 thumbnails and five 32×32 encounter tiles. All nine remain wired through `src/content/stages/story-stage-assets.ts` with their original OCP task IDs and Chronicle file IDs. No additional accepted generated-but-uninstalled stage image was found in the checkout, so `generated-awaiting-integration` is empty.

The runtime mapping already provides the requested production-safe Vite `?url` imports and null-safe fallback behavior. Missing thumbnails and encounter tiles resolve to `null`; invalid, negative, NaN, or infinite encounter indexes also resolve to `null`. No source change is justified for this convergence pass.

The current OCP lifecycle data has drifted since the 2026-09-15 matrix. Several identities that were then shown as running are now terminal `blocked_retriable`. This document records the current OCP state without rewriting or mass-clearing stale task history.

## Per-task matrix

| Canonical task | Current OCP state | Convergence class | Evidence / action |
| --- | --- | --- | --- |
| `ETHIC-BRAWL-TILE-01-BABYLON_WET_PROCESSIONAL_STONE-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Babylon encounter 0; no accepted installed file. Existing canonical task remains the dependency. |
| `ETHIC-BRAWL-TILE-02-BABYLON_ARCHIVE_BRONZE-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Babylon encounter 1; no accepted installed file. Existing canonical task remains the dependency. |
| `ETHIC-BRAWL-TILE-03-BABYLON_ZIGGURAT_STEP-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG; Chronicle `file_00000000bf1482108d4ef625f31ff0d7`; mapped to Babylon encounter 2. Preserve despite stale lifecycle diagnosis. |
| `ETHIC-BRAWL-TILE-04-RUIN_SANDSTONE_CIRCUIT-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG; Chronicle `file_00000000bf3081f48930f3d2967691a0`; mapped to Babylon Postapocalypse encounter 0. |
| `ETHIC-BRAWL-TILE-05-OVERGROWN_SERVER_MOSAIC-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Babylon Postapocalypse encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-06-DUST_BURIED_PROCESSIONAL-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Babylon Postapocalypse encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-07-RAIN_MARKET_GRID-20260914` | terminal / complete | landed+integrated | Installed 32×32 PNG; Chronicle `file_00000000906c82438314cf0e2673f743`; mapped to Sprawl encounter 0. |
| `ETHIC-BRAWL-TILE-08-HACKER_DEN_CABLEMAT-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG; Chronicle `file_00000000f91481f49b5d49f6f75f1933`; mapped to Sprawl encounter 1. Local accepted file/provenance is stronger integration evidence than the stale empty-turn classification. |
| `ETHIC-BRAWL-TILE-09-TENEMENT_SERVICE_CONCRETE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 32×32 PNG; Chronicle `file_000000000be88243a00c1d3c15fd93a6`; mapped to Sprawl encounter 2. |
| `ETHIC-BRAWL-TILE-10-CORPORATE_MARBLE_CHECKPOINT-20260914` | claimed | genuinely-missing/retriable | Arcology Entrance encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-11-PROPAGANDA_GLASS-20260914` | claimed | genuinely-missing/retriable | Arcology Entrance encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-12-TURNSTILE_CARBON-20260914` | claimed | genuinely-missing/retriable | Arcology Entrance encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-13-STERILE_RESIN_GRID-20260914` | claimed | genuinely-missing/retriable | Arcology Labs encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-14-CONTAINMENT_GLASS_RUN-20260914` | claimed | genuinely-missing/retriable | Arcology Labs encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-15-HOLOGRAM_DIAGNOSTIC_FLOOR-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Arcology Labs encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-16-OBSIDIAN_SKYGLASS-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Arcology Penthouse encounter 0; no accepted installed file. |
| `ETHIC-BRAWL-TILE-17-EXECUTIVE_GARDEN_STONE-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Arcology Penthouse encounter 1; no accepted installed file. |
| `ETHIC-BRAWL-TILE-18-SERVER_ALTAR_GOLD-20260914` | terminal / blocked_retriable | genuinely-missing/retriable | Arcology Penthouse encounter 2; no accepted installed file. |
| `ETHIC-BRAWL-TILE-19-AGORA_FORUM_MOSAIC-20260914` | claimed | superseded | Legacy Agora identity absent from the current six-stage Story route. Preserve history; do not retry automatically. |
| `ETHIC-BRAWL-TILE-20-AGORA_MARKET_RELAY_STONE-20260914` | claimed | superseded | Legacy Agora identity absent from the current route. |
| `ETHIC-BRAWL-TILE-21-AGORA_ASSEMBLY_STEP_GRID-20260914` | claimed | superseded | Legacy Agora identity absent from the current route. |
| `ETHIC-BRAWL-TILE-22-PANOPTICON_WATCHLINE_CONCRETE-20260914` | claimed | superseded | Legacy Panopticon identity absent from the current route. |
| `ETHIC-BRAWL-TILE-23-PANOPTICON_CELLBLOCK_IRON_GRID-20260914` | claimed | superseded | Legacy Panopticon identity absent from the current route. |
| `ETHIC-BRAWL-TILE-24-PANOPTICON_OCULAR_RESONANCE_PLATE-20260914` | claimed | superseded | Legacy Panopticon identity absent from the current route. |
| `ETHIC-BRAWL-TILE-25-FALLEN_CITY_FRACTURE_ASPHALT-20260914` | claimed | superseded | Legacy Fallen City identity absent from the current route. |
| `ETHIC-BRAWL-TILE-26-FALLEN_CITY_FLOODED_TRANSIT_SLAB-20260914` | claimed | superseded | Legacy Fallen City identity absent from the current route. |
| `ETHIC-BRAWL-TILE-27-FALLEN_CITY_RUBBLE_SIGNAL_PAVER-20260914` | claimed | superseded | Legacy Fallen City identity absent from the current route. |
| `ETHIC-BRAWL-THUMB-01-BABYLON-20260914` | terminal / complete | landed+integrated | Installed 960×540 PNG; Chronicle `file_00000000e50081f484c46271160814f6`; mapped to Babylon. |
| `ETHIC-BRAWL-THUMB-02-BABYLON_POSTAPOCALYPSE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_000000002e1881f4bb1feef6bac8a59d`; mapped to Babylon Postapocalypse. |
| `ETHIC-BRAWL-THUMB-03-THE_SPRAWL-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_00000000ebac8210b57d60e33d137c0f`; mapped to Sprawl. |
| `ETHIC-BRAWL-THUMB-04-ARCOLOGY_ENTRANCE-20260914` | terminal / blocked_retriable | landed+integrated | Installed 960×540 PNG; Chronicle `file_0000000032948210a4c0d001934c8916`; mapped to Arcology Entrance. |
| `ETHIC-BRAWL-THUMB-05-ARCOLOGY_LABS-20260914` | claimed | genuinely-missing/retriable | Current stage thumbnail; no accepted installed file. Existing canonical task remains the dependency. |
| `ETHIC-BRAWL-THUMB-06-ARCOLOGY_PENTHOUSE-20260914` | claimed | genuinely-missing/retriable | Current stage thumbnail; no accepted installed file. Existing canonical task remains the dependency. |

Summary: **9 landed+integrated, 0 generated-awaiting-integration, 15 genuinely-missing/retriable, 9 superseded**.

## Installed asset integrity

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

## Animation-v2 / set2 gate

No animation-v2/set2 candidate was integrated by this lane.

- `ETHIC-BRAWL-SPRITE-V2-CAMUS-SET2-20260915` is terminal `blocked_retriable`; its current finish reason explicitly says required work remained incomplete.
- `ETHIC-BRAWL-SPRITE-V2-MARX-SET2-20260915` is terminal `blocked_retriable`; its current lifecycle evidence is a vanished-target/full-sync orphan.
- No canonical Machiavelli set2 OCP task with completed generation plus independent visual/geometry approval was found in the current OCP task inventory.

Dirty Camus/Marx/Machiavelli candidate files therefore remain untouched. Generation artifacts alone are not treated as acceptance.

## Verification contract

The focused provenance test must continue to assert all nine accepted task/file pairs. Typecheck, full unit tests, build, and representative Story-route browser/E2E rendering are rerun for this convergence task. Any failure is recorded in the task checkpoint/submission rather than being hidden by lifecycle cleanup.
