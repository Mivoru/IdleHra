# Village visuals (2026-12-08)

The Village screen shows a painted 2.5D village above the building list. The list and its
upgrade panels are unchanged and stay the way to upgrade; the map is a view of the same
state plus the one thing it owns, the layout. Builders, the queue and timers are
`VILLAGE_BUILDERS_2026_12_07.md`; this document is the picture.

## Architecture

| Piece | Where | What |
|---|---|---|
| Layout (server) | `server/.../Domain/Progression/VillageLayout.cs`, table `village_layout`, `GET/POST /api/v1/village/layout` | Grid size, footprints, positions; validates bounds, overlap, unknown/duplicate/missing buildings. Positions are visual only; nothing in the simulation reads them. |
| Map (client) | `client_web/src/lib/village/VillageMap.svelte` | PixiJS v8, imported lazily on the Village screen (`pixi.ts` re-exports only the classes used). No ticker: renders on change. |
| Geometry | `lib/village/iso.ts` | `toScreen`/`toGrid`, `fits`, `paintOrder`, `stageOf`. |
| Building art | `public/village/NAME_S.webp`, `lib/village/art.json` (generated), `art.ts` | Four stages per building, frame + anchor per building. |
| Surroundings | `public/village/env/*.webp`, `lib/village/decor.ts`, `envArt.ts` | Grass texture, forest ring, stream, paths, smoke points. |
| Pipeline | `tools/village-art/` | Blender blockouts, Gemini paint, key-out, frame pinning, export. |

### Layers

`world` holds six containers, bottom to top: ground (grass, wood floor, stream, paths, grid
lines in arrange mode), back decor (forest beyond the far edges), buildings, front decor
(forest beyond the near edges), fx (smoke), labels. The ground and both decor layers are
rebuilt only when the layout, the editor state or a loaded texture changes (`envKey`);
buildings and labels are rebuilt on every change, which is once a second while an upgrade
runs. Smoke redraws only the fx layer.

## Grid conventions

- 24 x 24 tiles, fixed (`VillageLayout.GridSize`); the map does not grow with the Town Hall.
- 2:1 isometric: `toScreen(gx, gy) = ((gx - gy) * 64, (gx + gy) * 32)`; one tile is 128 px
  wide at zoom 1. The Blender camera produces the same projection at the same scale, so
  sprites need no per-building scale.
- Footprints: Town Hall 4; Forge, Inn, Breeding Grounds, Warehouse, Crafting Workshop 3;
  Lumberjack, Mine, Shrine 2 (`VillageLayout.FootprintOf`).
- Doors face +y (the lower left of the screen). Paths run from each door to the Town Hall's.

## Building registry

The map shows the nine buildings of `VillageLayout.BuildingIds`, the same set as
`VillageManagementEngine.IsValidBuildingId`. The older design count of ten included the
Mentorship Academy (id 4), which was retired with its feature; it is not a valid building
id and has no art.

| Id | Building | Footprint | Level cap | Stage levels |
|---|---|---|---|---|
| 9 | Town Hall | 4 | 10 | 1-2, 3-5, 6-7, 8-10 |
| 1 | Forge | 3 | 14 | 1-3, 4-7, 8-10, 11-14 |
| 2 | Inn | 3 | 20 | 1-5, 6-10, 11-15, 16-20 |
| 3 | Breeding Grounds | 3 | 20 | 1-5, 6-10, 11-15, 16-20 |
| 5 | Lumberjack | 2 | 20 | 1-5, 6-10, 11-15, 16-20 |
| 7 | Mine | 2 | 20 | 1-5, 6-10, 11-15, 16-20 |
| 8 | Warehouse | 3 | 20 | 1-5, 6-10, 11-15, 16-20 |
| 10 | Crafting Workshop | 3 | 10 | 1-2, 3-5, 6-7, 8-10 |
| 11 | Shrine | 2 | 250 | 1-5, 6-10, 11-15, 16+ (visual cap 20) |

`stageOf(level, max) = ceil(4 * level / max)`, level 0 is an empty plot (a staked-out
site). The four looks spread over each building's own cap, so a Town Hall and a Forge both
show their last look only at the top. The Shrine has no practical cap; its looks spread over
its first 20 levels (`visualMax` in `art.json`, set by `produce.py`).

## Assets and naming

- `client_web/public/village/NAME_S.webp` - building `NAME` (buildings.json `name`), stage
  `S` 1-4. Lossy WebP with alpha, quality 86. All stages of one building share one frame.
- `client_web/src/lib/village/art.json` - written by `produce.py`, never by hand:
  `{ id: { name, width, height, anchorX, anchorY, tops[4], visualMax? } }`. `anchorX/Y` is the
  frame pixel on the footprint's centre; `tops` is the first painted row per stage (labels
  sit just above the roof). A building missing from it is drawn as a coloured block.
- Frame size follows the footprint: width `S * 128 + 64`, anchor `height - 36 - S * 32`.
  Heights: Town Hall 704, 3x3 buildings 512, Lumberjack and Mine 384, Shrine 448.
- `client_web/public/village/env/` - `grass.webp` (512 px, seamless) and eight forest pieces,
  pre-sized for the map.

## Pipeline (`tools/village-art/`)

1. **Blockout** - `render_building.py NAME OUT` in headless Blender: primitives on the fixed
   camera (ortho, rotation 60/0/45 degrees), sun and palette; writes `NAME_1..4.png` and
   `NAME.json` (frame, anchor).
2. **Brief** - `buildings.json`: what each stage shows, written from what the building does
   in the game.
3. **Paint** - `produce.py RENDER_DIR [--only] [--stages] [--force] [--no-prev]`. Each stage
   goes to Gemini (`tools/assets/gemini.mjs`, `gemini-3-pro-image`) with: the Village banner
   as the style reference, the blockout, a finished Forge stage as the set's style anchor
   (other buildings), and the previous painted stage (stages 2-4, unless `--no-prev`). An
   existing painting is never repainted without `--force`; the old one is kept as `*_prev`.
4. **Post** - `stylise.py post`: key out the green, refuse a painting with a dark backdrop or
   one that runs off the image, scale the painting to the blockout's width and pin its bottom
   centre to the blockout's, so every stage sits at the same anchor.
5. **Export** - webp into `public/village/`, `art.json` rewritten for complete buildings.
6. **Surroundings** - `env.py`: grass texture (made seamless by a half-offset blend) and the
   forest pieces on a magenta key.

Every call's tokens and estimated price are recorded in `tools/assets/generated.json`.
The API key is read from a file outside the repository and never printed.

## Surroundings

- The clearing is the grid itself, grass-textured; the wood floor around it is the same
  texture darker. The texture is laid with a matrix (rotate 45 degrees, squash to half
  height), which is the ground projection, so it lines up with the grid.
- Forest ring: `decorLayout` places trees, bushes, rocks and stumps from a fixed seed in the
  seven tiles beyond the grid, thin at the edge, dense further out, never in the stream.
  Nothing decorative stands on the grid, so decoration never blocks a placement.
- The stream runs along the far-left edge. Paths are quadratic curves from every door to
  the Town Hall's, recomputed from the layout, with a trodden square before the hall.
- Until a painted piece loads (or if it is missing) a plain silhouette is drawn in its place.

## Construction and animation

- Under construction: wooden scaffolding on the two front faces, sized to the painted
  building, with a progress bar and the time left. Both come from the builds endpoint's
  completion epochs and the server-corrected clock (`Village.svelte` `mapBuilding`); the map
  keeps no timer of its own.
- Completion: a level that rose since the last render gets a 1.2 s burst (ring, sparks, the
  new picture popping in) on `requestAnimationFrame`, then nothing runs.
- Smoke: chimney points per painted stage (`SMOKE` in `envArt.ts`); a 20 fps timer moves a
  few puffs on the fx layer while a chimney is on the map and the page is visible.
- `prefers-reduced-motion: reduce` turns off the burst and the smoke.
- Builders are not drawn as characters yet (see Remaining work).

## Depth and interaction

- `paintOrder` sorts footprints topologically: a footprint wholly behind another along one
  axis, while their spans on the other axis meet, is drawn first; the front-corner sum only
  breaks the rest. Decoration outside the grid is drawn in two groups, beyond the far edges
  before the buildings and beyond the near edges after them.
- A sprite takes no pointer events; each building has an invisible hit shape of its volume,
  so a sprite's transparent frame does not steal taps meant for a building behind it.
- Labels are placed greedily (running upgrades first, then front to back) and a label that
  would overlap a placed one is left out; zooming in brings it back.
- Arrange mode, drag, snap, green/red footprints, snap-back on a bad drop, Save/Cancel, tap,
  pan and pinch are unchanged from the prototype and covered by `npm run check:village-map`.

## Validation

- `client_web/tests/villageArt.test.ts` (vitest, runs in CI): every map building has art,
  four stages each, every file a WebP of its frame size with an alpha channel, the anchor and
  tops inside the frame, no stray files; decor pieces transparent, grass a power-of-two square.
- `npm run check:village-map`: touch gestures and layout round-trip on a dev box.
- `node scripts/village-preview.mjs`: screenshots of the real screen into
  `docs/design/screenshots/village/` (desktop, wide, zoomed, arrange, construction, mobile).

## Known limitations

- Paintings are AI-generated from blockouts. Each one was looked at on a review sheet and in
  the map, and the ones that drifted were repainted, but they have not had a human artist's
  pass. Proportions between stages of one building vary somewhat (the height column that
  `stylise.py` reports).
- Smoke points are measured by hand on the current paintings; repainting a stage moves its
  chimney, and `SMOKE` must be measured again.
- The forest ring is the same for every player and does not react to the season.
- Labels hide rather than move when crowded.

## Remaining work

- Builder characters (a small worker at each running upgrade).
- A painted scaffolding set to replace the drawn one, if the drawn one does not hold up.
- Flags, water shimmer and window light as further ambient animation.
- A human paint-over of the building set before the art is considered final.
