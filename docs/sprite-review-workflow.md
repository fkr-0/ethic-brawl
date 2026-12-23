# Sprite review workflow: Animation v2 sheets and the Arcade Atlas Editor

Status: 2026-10-12, written while repairing the Camus set.

This is the operating concept for fixing an Animation v2 sprite set when the
automatic pipeline is not enough. It names the single transform authority,
the tools on each side of the editor boundary, the order in which to use them,
and what is deliberately not automated.

## Quick path: the sprite lab

`pnpm sprites:lab` opens a local page that plays every clip with the game's own
animation clock. Press **N** for the next flagged clip, move a frame with the
arrow keys, press **S**. Saving writes `frame_offsets`, locks the frame against
automatic registration, rebuilds the fighter and re-runs `sprites:check`; if the
build rejects the edit, everything is put back. **Back to automatic** unlocks a
frame. "Sheet size" rescales a whole sheet and re-registers its unlocked frames.

Use the longer loop below only for what the lab does not do: wrong source grids
(`sprites:grid`, editor source-edge panel) and pixel repairs (Atlas Editor).

## Authority model (do not drift)

| Layer | Files | Owner |
| --- | --- | --- |
| Canonical transforms | `characters/<id>/animation-v2.atlas.json`, `characters/<id>/animation-v2.actions.json` | the game, hand curated |
| Generated runtime output | `assets/sprites/roster/<id>/source/animation-v2/*.png` + `manifest.json`, mirrored to `public/…` | `scripts/build-character-animation-v2.py` |
| Review session | `*.atls` project (`arcade-atlas-project/v1`) | Arcade Atlas Editor, review-only |
| Write-back | `ethic-brawl-curation-patch/v1` JSON | exported by the editor, applied by the game |

The editor never writes curation files. A patch only becomes canonical when
`scripts/camus-sprite-review-calibration.py apply-patch` accepts it against the
current curation hashes and the builder is re-run.

## Per-sheet curation knobs (builder)

Each sheet entry in a curation file supports, in slicing order:

1. `source`, `source_grid` `[columns, rows]`, `source_frames` (16 indices into the source grid)
2. `source_column_edges` / `source_row_edges`: explicit pixel boundaries (`columns + 1` / `rows + 1` ascending ints from 0 to the image size). Use these when the render drifted figures across the nominal grid lines. Cells are scaled with one uniform nominal factor so figure size stays constant; a crop larger than the runtime cell is shifted into transparent slack, and opaque overflow above 4 px fails the build.
3. `background_mode` (`light-edge`, `dark-edge`, `background-aware`, `polynomial`) and `background_threshold`, plus per-frame `background_overrides`
4. `cleanup_detached_edge_frames`: frames whose detached edge residue (shoe fragments from the row above, speed lines) is removed after normalisation
5. `clear_background_pockets` (default true, false for `special_effects`): clears paper enclosed by a figure, keeps dark coats that touch the cell border, and drops thin loose strips of a neighbouring drawing
6. `source_layout: "figures"` with `source_figure_rows`: slices by whole drawing instead of by grid line. Prefer it when a head or sole is cut by the grid
7. `frame_scales` and `frame_offsets`: the only transform. `sprites:register` computes offsets, the editor review patch adjusts them
8. `registration_locked`: frame indices tuned by hand that `sprites:register` must not rewrite and `sprites:check` must not judge
9. `clips`

The generated manifest records every knob plus per-frame `source_cell`,
`overflow_shift`, `overflow_clipped` and `opaque_bounds`, so `--check` and the
review tools can prove the output is current.

## The loop

```sh
# 0. tests for the python tooling (fast fail if the builder changed)
pnpm sprites:test

# 1. measure: per-frame geometry audit with contact sheets and GIFs
pnpm sprites:audit -- --character camus --output-dir .ws-bridge/visual-evidence/ethic-brawl/ethic-brawl-sprite-alignment/<phase>

# 2. fix grid drift deterministically before touching any frame by hand
pnpm sprites:grid -- --character camus            # proposes explicit edges, prints only
pnpm sprites:grid -- --character camus --write    # stores them for sheets with neutral offsets
python3 scripts/build-character-animation-v2.py --character camus
python3 scripts/build-character-animation-v2.py --character camus --check

# 2b. put every drawing on the ground line and centre it, rebuild, gate
pnpm sprites:register --character camus           # report only
pnpm sprites:register --character camus --write
python3 scripts/build-character-animation-v2.py --character camus
pnpm sprites:check                                # ground, sideways, cut-off; also runs in CI

# 3. hand review in the editor (only what the audit still flags)
atlas-review camus --open          # self-contained bundle from @arcade/atlas-tools
#   or, with an audit receipt as guarded baseline:
pnpm sprites:review -- export --output-dir <evidence dir> --receipt <receipt.json>
#   in the editor: Review workspace -> nudge X/Y/scale per frame -> "Export canonical patch"

# 4. hash-guarded write-back, rebuild, re-check, re-audit
pnpm sprites:review -- apply-patch --patch <patch.json> --authority <evidence dir>/camus-review-authority.json --dry-run
pnpm sprites:review -- apply-patch --patch <patch.json> --authority <evidence dir>/camus-review-authority.json
python3 scripts/build-character-animation-v2.py --character camus && python3 scripts/build-character-animation-v2.py --character camus --check
pnpm sprites:audit -- --character camus --output-dir <next phase>
```

Rules of thumb:

- Add a frame to `registration_locked` after hand tuning it, or the next `sprites:register --write` recomputes it.
- Never tune `frame_offsets` on a sheet whose source grid is wrong. Fix the grid (step 2) first; offsets tuned on shredded cells are worthless and were the reason the old Camus run sheet looked hand-tuned yet broken.
- `sprites:grid` skips sheets that already carry non-zero offsets. Pass `--include-tuned` only when you intend to re-tune them afterwards.
- A sheet with `provisional_sources` in its review block (currently Camus `run_start_loop_stop_4x4`, built from the 5x4 stride sheet `033_upload_file_…`) is a placeholder: render the prompt in `docs/prompts/fighter-animation-v2/render-jobs/<id>/<sheet>.md`, drop the result into `docs/prompts/fullset`, run `pnpm assets:fullset-v2`, then remove the provisional entry.
- `.ws-bridge/` is ignored by git. Treat it as evidence, not as a place for anything you need back. The Sept 30 ws-bridge review ref (`refs/ws-bridge/review/ws-8f7c6f76…/open`) was the only copy of the calibration tooling until it was restored into `scripts/` today; always commit tooling.

## Editor usage concept for manual fixes

What the Review workspace is good at, and should stay limited to:

1. Open one subject bundle (`atlas-review <id> --open`). Everything needed is embedded; no file hunting.
2. Walk the audit anomalies in clip order with onion skin and the current/proposed comparison, not the whole sheet.
3. Per frame change only X, Y and uniform scale. Copy previous/next, propagate to a selection, preview the batch, apply as one history step.
4. Use the Corrections inspector only for raster problems the builder cannot express (hand-drawn residue, palette fringes). Export those as a corrected *source* PNG into `docs/prompts/fullset/selected/<id>/` so the builder stays the only producer of runtime sheets.
5. Export the canonical patch, never the runtime manifest, back to the game.

## Review of the editor side: improvements worth doing

Found while validating the regenerated Camus bundles against `src/ethic-brawl-review-adapter.ts`:

1. **Rebuild command was wrong in `@arcade/atlas-tools` review bundles** (`python scripts/build-character-animation-v2.py camus --check` is not a valid invocation). Fixed in `arcade-atlas-tools/src/review.js` to `python3 scripts/build-character-animation-v2.py --character <subject>`; its 44 tests pass.
2. **Two bundle producers, two packagings.** `atlas-review` embeds PNGs and the runtime manifest; the python bridge writes `camus-review.runtime.json` plus a `review-source/` folder as sidecars. The editor handles both via drop, but agents and CI should standardise on the self-contained bundle. The python bridge should gain `--embed` (or be reduced to audit + apply-patch).
3. **`apply-patch` demands the bridge's own authority file.** A patch exported from an `atlas-review` bundle therefore has no apply path even though it carries exact curation guards. `apply-patch` should accept a bare patch when `--authority` is absent and verify the guards against the live curation hashes (fail closed on mismatch).
4. **Surface the grid-edge step in the editor.** The editor already has grid-guide tooling; the review workspace should show the builder's `source_cell` rectangles over the raw source and let the operator export `source_row_edges` / `source_column_edges` as part of the canonical patch (new change kind `source-edges`, same hash guards). Today this is CLI-only (`sprites:grid`).
5. **Expose `cleanup_detached_edge_frames` as a disposition.** The audit already lists detached components per frame; a one-click "drop detached edge residue" disposition that lands in the patch would remove the last manual JSON edit in the loop.
6. **Scale semantics.** Builder scale is around the bottom-centre root and offsets are applied after scaling. The editor documents the same; keep it that way and add a visible ground line at `y = 256` in the frame view so baseline drift (the most common Camus defect) is obvious.
7. **Bundle validation gate.** Add a unit test in the editor that loads a real `arcade-atlas-review-bundle/v1` fixture through `ethicBrawlReviewCatalogFromAtls` with its embedded manifest. The adapter currently throws a bare `TypeError` when the manifest is missing; it should report "bundle has no embedded runtime manifest; open the sidecar".

## Today's Camus repair in numbers

Geometry audit (`scripts/audit-sprite-frame-geometry.py --character camus`) before and after:

| Metric (frames) | before | after |
| --- | ---: | ---: |
| flagged for review | 114 | 91 |
| body touching a cell edge | 71 | 20 |
| detached edge residue | 33 | 6 |

The remaining edge contacts are large effects (dash smoke, bat swing, throw arc) touching cell borders, which is acceptable, and the provisional run sheet.

## Roster-wide application (2026-10-12, second pass)

Every fighter showed the same two defect classes as Camus (body cut at a cell
edge, detached residue in the neighbouring cell). The roster pass is fully
scripted and repeatable:

```sh
for c in $(python3 -c "import json;print(' '.join(json.load(open('release-train.json')).get('roster', [])))" 2>/dev/null || echo bakunin hegel deleuze_guattari kierkegaard schmitt anselm diogenes leibniz aquinas aristotle camus foucault stirner kant marx machiavelli socrates nietzsche); do
  pnpm sprites:audit -- --character $c --output-dir <evidence>/audit/$c
  pnpm sprites:grid  -- --character $c --include-tuned --json > <evidence>/grid/$c.json
done
# apply edges only to sheets the audit flags; compensate hand-tuned offsets;
# refuse sheets whose transparent-band layout contradicts the declared grid
python3 scripts/build-character-animation-v2.py --character all
python3 scripts/build-character-animation-v2.py --character all --check
```

`sprites:grid --include-tuned --compensate --write` keeps already-tuned frames
pixel-stable (tested in `tests/test_build_source_edges.py`), so edge fixes never
undo earlier manual calibration. `LAYOUT MISMATCH` in the grid report means the
source is not the layout the curation declares (the Camus 037 case); those
sheets need a different source, not edges.

Fighters without `animation-v2.atlas.json` (Bakunin, Hegel) build their
locomotion sheets from `CharacterSpec` defaults inside the builder. The audit
now treats the builder script as their base authority, but explicit edges for
those sheets require promoting them into a curation file first.

## Where the validation heuristics should live

Today the heuristics (ground band, body centre band, edge contact, detached
components, near-duplicate frames, temporal registration shift, safe-delta
proposals) are Python in `scripts/audit-sprite-frame-geometry.py`, operating on
PNG pixels and the generated manifest. They are pure functions over
`(pixels, frame rect, clip order)` and belong in `@arcade/runtime/sprites`,
next to `inspectArcadeSpriteFrame` (which already computes opaque bounds,
coverage, edge coverage and background-leak diagnostics) and
`createArcadeSpriteFrameGeometry`.

Recommended split:

1. **`@arcade/runtime/sprites` (renderer-neutral):** add `auditArcadeSpriteClip(pixels, frames, options)` returning per-frame ground/body/feet metrics, edge contacts, detached edge components and per-clip discontinuity + registration proposals. Same thresholds as the Python tool (`ALPHA 16`, ground fraction 0.18, body band 0.15..0.78, 4-connectivity, <=128 px detached components within 8 px of an edge). Port the Python tests as fixtures so both implementations agree byte-for-byte on the same PNGs.
2. **`@arcade/atlas-tools`:** `atlas-audit <subject>` CLI wrapping that function for CI and agents, emitting the same receipt schema the Python tool writes today, and `atlas-review` embedding the receipt into the bundle instead of requiring a sidecar `--receipt`.
3. **Arcade Atlas Editor review workspace:** consume the runtime function live, so the anomaly queue, ground line and "current vs proposed" onion preview come from the same code path as CI, and add the `source-edges` and `cleanup-detached` patch change kinds described above.
4. **In-game showcase (Ethic Brawl):** the existing AI showcase/spectator overlay can expose a "sprite review" detail level that draws the runtime's ground line, opaque bounds and the active clip's discontinuity flags over the live fighter. That gives gameplay-scale review (the thing the editor cannot show: real zoom, real floor, real opponent) without a second renderer.

The Python tool then becomes the reference implementation and the builder's
own regression guard; nothing in the game depends on it at runtime.

### Roster pass result and what is left

Edges were applied to every flagged sheet whose source layout matched its grid, with
hand-tuned offsets compensated. Sheets whose widened cells held figures wider than
the runtime cell failed the overflow guard and were reverted to their previous
curation (they still need either a smaller nominal scale or manual review):

- anselm: specials_4x4.png
- aquinas: normal_attacks_4x4.png, mobility_throw_4x4.png, specials_4x4.png, special_effects_4x4.png
- aristotle: normal_attacks_4x4.png
- bakunin: intro_taunt_victory_defeat_4x4.png
- deleuze_guattari: normal_attacks_4x4.png, damage_recovery_4x4.png, intro_taunt_victory_defeat_4x4.png
- diogenes: normal_attacks_4x4.png, special_effects_4x4.png
- foucault: damage_recovery_4x4.png
- kant: normal_attacks_4x4.png, intro_taunt_victory_defeat_4x4.png
- kierkegaard: normal_attacks_4x4.png, item_interactions_4x4.png
- leibniz: idle_turn_4x4.png, normal_attacks_4x4.png
- machiavelli: advanced_guard_4x4.png
- marx: mobility_throw_4x4.png, advanced_guard_4x4.png, damage_recovery_4x4.png, specials_4x4.png
- nietzsche: normal_attacks_4x4.png, mobility_throw_4x4.png
- schmitt: idle_turn_4x4.png, walk_forward_backward_4x4.png, jump_land_recovery_4x4.png, lane_guard_crouch_4x4.png, mobility_throw_4x4.png, intro_taunt_victory_defeat_4x4.png
- socrates: normal_attacks_4x4.png, mobility_throw_4x4.png
- stirner: normal_attacks_4x4.png, mobility_throw_4x4.png, advanced_guard_4x4.png, specials_4x4.png, intro_taunt_victory_defeat_4x4.png

Roster audit totals (frames): review 2555 -> 2378, body touching a cell edge
1784 -> 1414, detached edge residue 810 -> 551. Edge contacts that remain are
mostly full-width attacks and effects, plus sheets whose raw source has no
transparent gap at all and so cannot be separated by edges. Those need
re-rendering or the editor's per-frame crop tools. Camus and Machiavelli were
already tuned and moved least. The Camus run sheet is still provisional.

## Implemented cross-repo pieces (2026-10-13)

| Piece | Where |
| --- | --- |
| Renderer-neutral audit heuristics | `@arcade/runtime/sprites`: `auditArcadeSpriteSheet` and helpers (fragment `08-sprite-audit`) |
| CLI | `@arcade/atlas-tools`: `atlas-audit <fighter> [-o dir] [--json] [--fail-on-review]` |
| Bundle anomalies | `atlas-review` embeds audit findings, residue-cleanup baselines and ground-line data per frame |
| Editor | Review workspace: ground target/measured lines, "Drop edge residue" toggle, `cleanup-detached` patch change, clear error when a bundle has no manifest |
| Applier | `camus-sprite-review-calibration.py apply-patch` accepts `sheetChanges` and, without `--authority`, verifies the patch's own guards against live curation |

The Python audit remains the reference implementation. Both implementations use the
same rule for large fragments wholly below the body (the "next row's shoe" case) and
were verified frame-for-frame identical on Camus, Diogenes and Bakunin.

Source grid edges and GIF previews (2026-10-13, second pass):

- `atlas-review <fighter> --sources` embeds each sheet's raw render and its source
  grid/edges (the bundle grows by roughly 20 MB, so it is opt-in). The editor's review
  rail then shows a **Source grid edges** panel: drag lines on the source, type pixel
  lists, **Snap to gaps** (same empty-band rule as `pnpm sprites:grid`), **Reset** or
  **Nominal**. Edges that differ from the canonical curation are exported as a
  `source-edges` sheet change in the canonical patch.
- `apply-patch` writes `source_row_edges` / `source_column_edges` (null removes the key)
  and then **re-registers `frame_offsets`**: it builds the sheet in memory before and
  after, measures each frame's main body (centre-x, bottom-y) and adds the difference, so
  hand-tuned animation does not move. It verifies zero residual drift and fails otherwise.
  `--no-realign` skips this. Run the builder afterwards as usual.
- `atlas-audit <fighter> -o dir --gifs` (or `--all`) renders one looping GIF per clip with
  the audit drawn on it plus an `index.html` that lists flagged clips first. This replaces
  the planned in-game showcase overlay.

Not built: an in-game showcase overlay (superseded by the GIFs).

## 2026-11-01 pass: wrong source layouts, guide lines, figure layout

A roster-wide look at the runtime sheets (on a non-magenta backdrop; magenta
hid leftover key pixels in earlier reviews) found that most remaining defects
were not alignment but **renders that ignored the 4x4 contract**: 5 poses per
row, 5 rows of 4, ragged rows, drawn grid lines, and one collage. No amount of
edge snapping fixes those, because the declared grid is simply wrong.

New builder knobs (all recorded in the generated manifest and enforced by `--check`):

| Knob | Default | Purpose |
|---|---|---|
| `strip_guide_lines` | `true` | Clears thin, near-full-length opaque rows/columns within 8 px of a cell border (drawn grid lines). Thick content such as smoke banks or bodies fails the thinness test and is kept. The per-frame count is reported as `guide_lines_removed`. |
| `nominal_source_cell` | none | Pins the source-pixel scale reference, e.g. `[256, 256]` for a 5x3 render so the fighter keeps the density of its 4x4 sheets instead of being fitted into narrow cells. |
| `source_layout: figures` + `source_figure_rows` | `grid` | Ignores the grid: removes the background for the whole sheet, groups opaque pixels into drawings (touching neighbours are split at their thinnest column, detached effects attach to the nearest drawing), sorts them into rows by their feet and left to right, then places each drawing in its own reference cell with its lower-body centre on the cell centre and the row's lowest feet on the ground line (247/256). `source_frames` then index drawings. Fails closed if the counts disagree or a drawing is wider than the reference cell. |

Results, measured as frames whose opaque pixels run 20 px or more along the
top, left or right edge of their cell (bottom contact is the ground and does not count):

| | frames | sheets |
|---|---:|---:|
| before (HEAD 9e53636) | 815 | 113 |
| after re-slicing + first three v3 renders | 248 | 71 |
| after accepting 34 v3 renders | 208 | 72 |

What changed:

- Re-gridded to the true layout: Bakunin x4, Hegel x5, Kant/Kierkegaard guard, Socrates item/reactions (4x5, rows 0,1,2,4 picked; Socrates reactions rows 0-3), Schmitt idle/walk (5x3).
- Figure layout: Schmitt run/jump/lane, Machiavelli item/guard/reactions, Marx reactions, Foucault item/reactions/intro, and (via an automated trial that kept a change only when side cuts dropped) Aristotle guard, Deleuze & Guattari jump/mobility/item/specials, Diogenes idle, Kant reactions, Kierkegaard walk/jump, Leibniz idle/run/mobility, Schmitt intro, Stirner guard.
- Guide lines stripped wherever present (Aristotle, Deleuze & Guattari, Hegel, Bakunin, ...).

Remaining cuts are mostly attacks, specials and effect sheets whose effects
are wider than a cell. Thirty-five sheets (the 25 interim re-slices, whose
frame picks only approximate the intended rows, plus 10 still visibly broken
sheets) are queued for regeneration with a stricter prompt contract in
`docs/prompts/fighter-animation-v3/` (see its README for dispatch, harvest and
`accept-render.py`).

First v3 renders accepted (2026-11-01): Anselm reactions_knockdown, Foucault
specials, Leibniz normal_attacks. All three came back as clean 4x4 sheets on
flat magenta and passed `accept-render.py` on the first try. Flat-key renders
also need `clear_enclosed_key: true` (set by `accept-render.py`): the edge flood
fill cannot reach key-coloured pockets between legs or inside cage effects.
The geometry audit and the review bridge now read figure-layout source cells
from the manifest.

Known stale test: `tests.test_sprite_frame_geometry ...test_camus_idle_detached_edge_cleanup_preserves_actual_body_and_ground`
rebuilds Camus idle with nominal grid edges although the curation now pins
explicit edges; it fails identically with and without this pass.
