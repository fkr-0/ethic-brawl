# Stage backdrops

How the words relate:

| Term | What it is | Here |
|---|---|---|
| Tile | one small square that repeats without a visible seam | `public/assets/stages/tiles/*.png`, 32x32 floor surfaces |
| Tile set | matching tiles (middle, edges, corners, variants) for building surfaces | not needed yet: fights have one flat floor |
| Background texture | one large picture that does not repeat | `public/assets/stages/thumbnails/*.png`, 960x540 paintings |
| Parallax | layers moving at different speeds as the camera pans | `public/assets/stages/backdrops/*.webp`, cut from the paintings |

Tiles make surfaces you stand on, paintings make places you look at, and
parallax is what the renderer does with the layers.

## Layers

`scripts/build-stage-backdrops.py` turns each painting into:

- **far**: everything above the ground, with the near scenery painted out;
- **near**: the statues, stalls and pillars at the sides, cut out;
- **floor**: the painted ground, stretched so it starts behind the back lane.
  Where an encounter has its own 32px tile, that tile is laid on the floor in
  perspective (`<stage>-floor-<encounter>.webp`).

```sh
uv run scripts/build-stage-backdrops.py            # all stages, a few seconds
uv run scripts/build-stage-backdrops.py sprawl     # one stage
```

`public/` is git-ignored, so add new layers with `git add -f`.

## Movement

`src/content/stages/stage-backdrops.ts` owns the geometry; Canvas and Pixi both
draw from `layoutStageBackdrop`. Fighters keep fixed screen positions, so the
floor pivots around the front lane instead of scrolling: the far edge follows
the distant scenery and feet do not slide. The Impact Motion setting scales the
movement, and `none` holds the scene still.

Versus and showcase fights use the Sprawl. `arcology_labs` and
`arcology_penthouse` have no painting and borrow the Arcology entrance. If a
layer cannot be loaded, the older procedural skyline is drawn.

## Adding a stage

1. Put a 960x540 painting in `thumbnails/` with open ground across the lower part.
2. Add it to `STAGES` in the script: the row where the ground starts and a rough
   outline around each piece of near scenery.
3. Build, look at the result at both ends of the camera range, and register the
   files in `stage-backdrops.ts`.
