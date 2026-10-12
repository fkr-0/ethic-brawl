# Sprite review workflow: Animation v2 sheets and the Arcade Atlas Editor

Status: 2026-10-12, written while repairing the Camus set.

This is the operating concept for fixing an Animation v2 sprite set when the
automatic pipeline is not enough. It names the single transform authority,
the tools on each side of the editor boundary, the order in which to use them,
and what is deliberately not automated.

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
5. `frame_scales` and `frame_offsets`: the only values the editor review patch changes
6. `clips`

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
