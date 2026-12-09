<script lang="ts">
  // Modul: THE VILLAGE MAP (2026-12-07, prototype). A 2.5D view of the same
  // village the list below shows: the server's layout (where each building
  // stands, /api/v1/village/layout), the snapshot's levels, and the builders'
  // running upgrades. Tap a building to open its card; "Arrange" lets the
  // player drag buildings to other tiles and save. A building with painted art
  // (art.ts) is drawn as its sprite for the stage its level shows; the rest are
  // coloured iso blocks sized by footprint that grow with the four stages, so
  // the map reads correctly while the art lands one building at a time.
  //
  // PixiJS is imported inside onMount, so its ~450 kB is fetched only when
  // the Village screen opens, and nothing animates on a ticker: the map renders
  // when something changed (and once a second while an upgrade runs), which
  // keeps the main thread idle on a phone.
  import { onMount, untrack, type Snippet } from 'svelte';
  import type { Application, Container, Graphics, FederatedPointerEvent, Sprite, Texture } from 'pixi.js';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import {
    queryKeys,
    fetchVillageLayout,
    saveVillageLayout,
    fetchVillageDecorations,
    buyDecoration,
    placeDecoration,
    storeDecoration,
    layPath,
    erasePath,
    claimDecoration,
    type VillageDecorationsAnswer,
  } from '../net/rest';
  import { pushLocalNotice } from '../stores/game';
  import QueryError from '../ui/QueryError.svelte';
  import { TILE_W, fits, paintOrder, stageOf, toGrid, toScreen, type Placement } from './iso';
  import { VILLAGE_ART, artUrl } from './art';
  import { decorLayout, splitByDepth, streamPath, RING, FAR, STREAM_HALF, type Decor } from './decor';
  import { BUILDER_ART, ENV_ART, SMOKE } from './envArt';
  import type { CardAnchor, MapMark } from './buildingLinks';
  import { lookOf, DECOR_ART, decorArtUrl } from './decorArt';
  import { ambientOf, drawAmbient, type AmbientSlot } from './ambient';
  import DecorPanel from './DecorPanel.svelte';
  import { eventLook } from '../ui/eventTheme';
  import { flakeCanvas, moveFlakes, snowCanvas, SNOW } from './snow';
  import { analyseArt, multiply, nightNow, nightTint, LIGHT_COLOURS, type ArtLights } from './night';
  import { play } from '../ui/audio';
  import { formatGold } from '../ui/format';

  interface Props {
    /** Current level of every building, by id. */
    levels: Record<number, number>;
    /** Highest level each building can ever reach, by id (the four looks spread over it). */
    maxLevels: Record<number, number>;
    names: Record<number, string>;
    /** Upgrades running now: building id to progress 0..1 and the time left, already formatted. */
    building: Record<number, { progress: number; left: string }>;
    onSelect: (buildingId: number) => void;
    /** A tap on open ground, away from every building. */
    onDeselect?: () => void;
    /** The building whose card is open: outlined, and always named. */
    selected?: number | null;
    /** What the small badge over each building says besides its level. */
    marks?: Record<number, MapMark>;
    /** Builders at work and in all, for the corner chip; null hides it. */
    builders?: { busy: number; total: number } | null;
    /** Drawn over the map beside the selected building (the card), given where its roof is on screen. */
    overlay?: Snippet<[CardAnchor]>;
    /** Live gold, for the decoration shop's early refusals. */
    gold?: number;
  }
  let {
    levels, maxLevels, names, building, onSelect, onDeselect, selected = null, marks = {}, builders = null, overlay, gold = 0,
  }: Props = $props();

  // Modul: NAMES WHEN THERE IS ROOM (2026-12-08). At the fitted zoom only
  // about four full names fitted and the rest were dropped, so most buildings
  // said nothing at all. Every badge is a short "Lv N" now, with the full name
  // once the player zooms in past this scale or selects the building.
  const NAME_ZOOM = 0.62;

  const queryClient = useQueryClient();
  const layoutQuery = createQuery(() => ({
    queryKey: queryKeys.villageLayout,
    queryFn: fetchVillageLayout,
    staleTime: 60_000,
  }));

  let editing = $state(false);
  let saving = $state(false);
  /** The arrangement being edited; null outside the editor. */
  let draft = $state<Placement[] | null>(null);
  const placements = $derived<Placement[]>(draft ?? layoutQuery.data?.Buildings ?? []);
  const grid = $derived(layoutQuery.data?.GridSize ?? 24);

  // Modul: DECORATING (2026-12-08). A second editor beside Arrange: buy
  // pieces, place them from storage with a tap on a tile, move, turn and
  // store them. Every write goes to the server, which checks the spot against
  // the buildings and the other pieces (VillageDecorations); the green/red
  // here is only the live preview. A tap places rather than a drag, so it
  // works the same under a finger and a mouse.
  const decorQuery = createQuery(() => ({
    queryKey: queryKeys.villageDecorations,
    queryFn: fetchVillageDecorations,
    staleTime: 60_000,
  }));
  let decorating = $state(false);
  let decorBusy = $state(false);
  /** The piece being put down: where its ghost stands now, and which way it faces. */
  let placing = $state<{ id: number; kind: string; size: number; x: number; y: number; rotation: number } | null>(null);
  // Modul: DRAWN PATHS (package 3, 2026-12-08). With a path tool chosen, a
  // one-finger drag paints tiles instead of panning, and the stroke is sent
  // whole when the finger lifts (stored tiles first, the rest bought - the
  // server lays all of it or none). The eraser lifts path tiles back into
  // storage. Two fingers still pinch, and cancel the stroke.
  let pathTool = $state<{ mode: 'lay'; kind: string } | { mode: 'erase' } | null>(null);
  let stroke = $state<{ X: number; Y: number }[]>([]);
  let stroking = false;
  const pathKinds = $derived((decorQuery.data?.Catalog ?? []).filter((k) => k.Path));

  /** A placed piece tapped while decorating: Move, Turn and Store act on it. */
  let pickedPiece = $state<number | null>(null);
  // Piece ids live beside building ids in one draw order.
  const PIECE_BASE = 1_000_000;
  const placedPieces = $derived(
    (decorQuery.data?.Pieces ?? []).filter((p) => p.X !== null && p.Y !== null && p.Id !== placing?.id),
  );
  const piecePlacements = $derived<Placement[]>(
    placedPieces.map((p) => ({ BuildingId: PIECE_BASE + p.Id, X: p.X!, Y: p.Y!, Size: p.Size })),
  );
  const ghostPlacement = $derived<Placement | null>(
    placing ? { BuildingId: PIECE_BASE + placing.id, X: placing.x, Y: placing.y, Size: placing.size } : null,
  );
  const ghostFits = $derived(
    ghostPlacement !== null && fits(grid, [...placements, ...piecePlacements], ghostPlacement),
  );
  // Recomputed only when something moves - not on the once-a-second redraw of a running upgrade.
  const drawOrder = $derived(paintOrder([...placements, ...piecePlacements, ...(ghostPlacement ? [ghostPlacement] : [])]));
  const pieceById = $derived(new Map((decorQuery.data?.Pieces ?? []).map((p) => [p.Id, p])));
  const pathKindIds = $derived(new Set(pathKinds.map((k) => k.Id)));
  /** Placed path tiles by cell, for the auto-join: a tile draws a rim only where no tile of its kind is beside it. */
  const pathAt = $derived(
    new Map(
      (decorQuery.data?.Pieces ?? [])
        .filter((p) => p.X !== null && pathKindIds.has(p.Kind))
        .map((p) => [`${p.X},${p.Y}`, p.Kind]),
    ),
  );

  let host: HTMLDivElement;
  let pixi: typeof import('./pixi') | null = null;
  let app: Application | null = null;
  let world: Container | null = null;
  // Modul: PERSISTENT LAYERS (2026-12-08). The ground, stream, paths and the
  // forest ring change only when the layout or the editor does; buildings
  // change every second while an upgrade runs. Each layer is rebuilt only
  // when its own inputs change, so a running build does not recreate a
  // hundred trees a second.
  interface Badge {
    x: number;
    y: number;
    name: string;
    run?: { progress: number; left: string };
    built: boolean;
    picked: boolean;
    depth: number;
    mark?: MapMark;
  }
  let groundLayer: Container | null = null;
  let backLayer: Container | null = null;
  let buildingLayer: Container | null = null;
  let frontLayer: Container | null = null;
  let fxLayer: Container | null = null;
  let smokeLayer: Container | null = null;
  let strokeLayer: Container | null = null;
  /** Names and timers, above every building and tree, so no roof hides one. */
  let labelLayer: Container | null = null;
  let envKey = '';
  let snowTexture: Texture | null = null;
  // Decoded paintings, kept so night.ts can read their fires and roof lines.
  const images = new Map<string, HTMLImageElement>();
  // Per painting and footprint size: what analyseArt found, and its glow as a texture.
  const lightsCache = new Map<string, { lights: ArtLights; glow: Texture | null }>();
  let failed = $state(false);

  // One colour per building until the art lands, so blocks are told apart.
  const HUES: Record<number, number> = {
    9: 0xc9a227, 10: 0x8d6e63, 1: 0xb5523b, 2: 0x6d8f4e, 3: 0xc27c9e,
    5: 0x7a5c3a, 7: 0x6f7c8a, 8: 0x9c7f4f, 11: 0x6a7fc0,
  };

  // Painted stages, loaded on first sight. Until a picture arrives (or if it
  // fails) the building is drawn as its block, so the map never waits on art.
  const textures = new Map<string, Texture | 'loading' | 'failed'>();
  const loads = new Map<string, Promise<void>>();
  function requestTexture(url: string): Promise<void> {
    const known = loads.get(url);
    if (known) return known;
    textures.set(url, 'loading');
    const image = new Image();
    images.set(url, image);
    image.src = url;
    const load = image
      .decode()
      .then(() => {
        if (!pixi) return;
        // Modul: GROUND FILLS GET MIPMAPS (task 139). The grass and path
        // textures are drawn at a third of their size or less at the fitted
        // zoom; sampled without mipmaps the painted cobbles broke up into
        // speckled "gravel". Sprites (buildings, trees) are drawn near their
        // own size and keep the plain texture.
        const ground = url === ENV_ART.grass || Object.values(ENV_ART.paths).includes(url);
        textures.set(
          url,
          ground
            ? new pixi.Texture({ source: new pixi.ImageSource({ resource: image, autoGenerateMipmaps: true }) })
            : pixi.Texture.from(image),
        );
        envKey = '';
        if (shown) render();
      })
      .catch(() => {
        textures.set(url, 'failed');
      });
    loads.set(url, load);
    return load;
  }
  function textureFor(url: string): Texture | null {
    const known = textures.get(url);
    if (known && known !== 'loading' && known !== 'failed') return known;
    if (!known && pixi) void requestTexture(url);
    return null;
  }

  /**
   * A building's painting for `stage`; while that one is still loading (a
   * level-up crossed into a new look), the nearest stage already loaded, so
   * the building never drops to a placeholder block for a frame.
   */
  function stageTexture(art: (typeof VILLAGE_ART)[number], stage: 1 | 2 | 3 | 4): Texture | null {
    const wanted = textureFor(artUrl(art, stage));
    if (wanted) return wanted;
    for (const s of [stage - 1, stage + 1, stage - 2, stage + 2, stage - 3, stage + 3]) {
      if (s < 1 || s > 4) continue;
      const t = textures.get(artUrl(art, s as 1 | 2 | 3 | 4));
      if (t && t !== 'loading' && t !== 'failed') return t;
    }
    return null;
  }

  // Modul: NO PLACEHOLDER FLASH (task 139, 2026-12-08). The map used to draw
  // its first frames before any painting had loaded, so opening Village showed
  // coloured blocks and cone trees for a moment - the owner's first complaint.
  // Nothing is drawn now until every texture the current layout needs has
  // decoded (or REVEAL_CAP_MS passes, so a missing file never blanks the map),
  // and the canvas fades in over the wood-green backdrop. The silhouettes
  // remain only for art that failed or a stage the layout did not need yet.
  const REVEAL_CAP_MS = 5000;
  let shown = $state(false);
  let revealing = false;
  // Silhouettes drawn since the map was shown, on the wrapper as
  // data-placeholders: opening the screen must leave it at 0
  // (check:village-map reads it). Not $state - render() writes it.
  let placeholders = 0;
  function texturesNeeded(): string[] {
    const urls = new Set<string>([ENV_ART.grass]);
    if (Object.keys(building).length > 0) urls.add(BUILDER_ART.url);
    for (const d of [...decor.back, ...decor.front]) urls.add(ENV_ART.decor[d.kind].url);
    for (const p of placements) {
      const art = VILLAGE_ART[p.BuildingId];
      if (!art) continue;
      const stage = stageOf(levels[p.BuildingId] ?? 0, art.visualMax ?? maxLevels[p.BuildingId] ?? 20);
      if (stage !== 0) urls.add(artUrl(art, stage));
    }
    for (const piece of decorQuery.data?.Pieces ?? []) {
      if (piece.X !== null && DECOR_ART[piece.Kind]) urls.add(decorArtUrl(piece.Kind));
      if (piece.X !== null && ENV_ART.paths[piece.Kind]) urls.add(ENV_ART.paths[piece.Kind]);
    }
    return [...urls];
  }
  async function reveal(cap: Promise<void>) {
    await Promise.race([Promise.all(texturesNeeded().map(requestTexture)), cap]);
    if (!app || shown) return;
    shown = true;
    envKey = '';
    render();
  }

  function shade(color: number, factor: number): number {
    const r = Math.min(255, Math.round(((color >> 16) & 255) * factor));
    const g = Math.min(255, Math.round(((color >> 8) & 255) * factor));
    const b = Math.min(255, Math.round((color & 255) * factor));
    return (r << 16) | (g << 8) | b;
  }

  function corners(p: { X: number; Y: number; Size: number }) {
    return {
      top: toScreen(p.X, p.Y),
      right: toScreen(p.X + p.Size, p.Y),
      bottom: toScreen(p.X + p.Size, p.Y + p.Size),
      left: toScreen(p.X, p.Y + p.Size),
    };
  }

  const decor = $derived(splitByDepth(grid, decorLayout(grid)));

  /** A diamond of grid cells (x0, y0) .. (x1, y1) as a flat point list. */
  function diamond(x0: number, y0: number, x1: number, y1: number): number[] {
    const a = toScreen(x0, y0), b = toScreen(x1, y0), c = toScreen(x1, y1), d = toScreen(x0, y1);
    return [a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y];
  }

  /**
   * The ground texture laid on the iso diamond: a square, seamless texture
   * turned 45 degrees and squashed to half height is exactly what the 2:1
   * projection does to the ground, so one tile of texture covers `tiles`
   * grid tiles and lines up with the grid.
   */
  function groundFill(texture: Texture, tiles: number, tint: number) {
    const m = new pixi!.Matrix();
    const side = (TILE_W / Math.SQRT2) * tiles;
    m.scale(side / texture.width, side / texture.height).rotate(Math.PI / 4).scale(1, 0.5);
    return { texture, matrix: m, color: multiply(tint, dark) };
  }

  function drawEnvironment() {
    if (!pixi || !groundLayer || !backLayer || !frontLayer) return;
    const key = `${grid}|${winter}|${dark}|${editing || decorating}|${placements.map((p) => `${p.BuildingId}:${p.X},${p.Y}`).join(';')}`;
    if (key === envKey) return;
    envKey = key;
    const { Graphics: G, Sprite: S } = pixi;
    for (const layer of [groundLayer, backLayer, frontLayer]) layer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const grass = textureFor(ENV_ART.grass);
    const g = new G();
    // The wood floor outside the clearing, darker, then the clearing itself.
    const outer = diamond(-RING, -RING, grid + RING, grid + RING);
    const deep = diamond(-FAR, -FAR, grid + FAR, grid + FAR);
    if (grass) {
      g.poly(deep).fill(groundFill(grass, 4, 0x5d6b48));
      g.poly(outer).fill(groundFill(grass, 4, 0x8a9a6a));
    } else {
      g.poly(deep).fill({ color: 0x34481f });
      g.poly(outer).fill({ color: 0x46602c });
    }
    const inner = diamond(0, 0, grid, grid);
    if (grass) g.poly(inner).fill(groundFill(grass, 4, 0xffffff));
    else g.poly(inner).fill({ color: 0x5f7f3a });
    // A soft rim where the clearing meets the wood.
    g.poly(inner).stroke({ width: 10, color: 0x2e3f1c, alpha: 0.25 });
    // Modul: SNOW FOR YULE (2026-12-09). While the Yule look is worn the
    // ground lies under snow: a pale wash over the grass, thicker in the wood
    // than in the trodden clearing, so the painted grass still reads through
    // as texture. Paths are drawn after this, so a laid path is a cleared one.
    if (winter) {
      snowTexture ??= new pixi.Texture({ source: new pixi.ImageSource({ resource: snowCanvas(), autoGenerateMipmaps: true }) });
      g.poly(deep).fill({ ...groundFill(snowTexture, 3, 0xe6ecf0), alpha: SNOW.woodAlpha });
      g.poly(outer).fill({ ...groundFill(snowTexture, 3, 0xf4f7f9), alpha: SNOW.ringAlpha });
      g.poly(inner).fill({ ...groundFill(snowTexture, 3, 0xffffff), alpha: SNOW.clearingAlpha });
    }

    // The stream along the far-left edge: banks, water, a lighter current.
    const line = streamPath(grid).map((q) => toScreen(q.gx, q.gy));
    const ribbon = (half: number) => {
      const left = streamPath(grid).map((q) => toScreen(q.gx - half, q.gy));
      const right = streamPath(grid).map((q) => toScreen(q.gx + half, q.gy)).reverse();
      return [...left, ...right].flatMap((q) => [q.x, q.y]);
    };
    // In winter the stream is frozen: pale ice, white banks, a crack of light.
    g.poly(ribbon(STREAM_HALF + 0.25)).fill({ color: multiply(winter ? 0xe4ebef : 0x5b4a2c, dark) });
    g.poly(ribbon(STREAM_HALF)).fill({ color: multiply(winter ? SNOW.ice : 0x3b6a80, dark) });
    g.poly(ribbon(STREAM_HALF * 0.45)).fill({ color: multiply(winter ? SNOW.iceLight : 0x5a92a8, dark), alpha: 0.7 });
    g.moveTo(line[0].x, line[0].y);
    for (const q of line.slice(1)) g.lineTo(q.x, q.y);
    g.stroke({ width: 3, color: 0xcfe8ee, alpha: winter ? 0.7 : 0.35 });

    // Modul: NO AUTOMATIC PATHS (task 139, owner 2026-12-08). The map used
    // to draw door-to-hall paths and a trodden oval before the Town Hall until
    // the player laid a tile; they met buildings at odd angles and the owner
    // wants no path he did not lay. Every path on the map is a player's tile.

    if (editing || decorating) {
      for (let i = 0; i <= grid; i++) {
        const a = toScreen(i, 0), b = toScreen(i, grid), d = toScreen(0, i), e = toScreen(grid, i);
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).moveTo(d.x, d.y).lineTo(e.x, e.y);
      }
      // Modul: pixelLine - one screen pixel at any zoom. A 1-unit world line
      // was a third of a pixel at the fit-to-screen zoom, so arrange mode
      // showed no tiles at all until a building was picked up.
      g.stroke({ width: 1, pixelLine: true, color: 0xffffff, alpha: 0.4 });
    }
    groundLayer.addChild(g);

    const place = (layer: Container, d: Decor) => {
      const art = ENV_ART.decor[d.kind];
      const at = toScreen(d.gx, d.gy);
      const texture = textureFor(art.url);
      if (texture) {
        const sprite = new S(texture);
        sprite.anchor.set(art.anchorX, art.anchorY);
        sprite.position.set(at.x, at.y);
        sprite.scale.set(d.scale * art.scale * (d.flip ? -1 : 1), d.scale * art.scale);
        sprite.eventMode = 'none';
        // A cold winter light on the wood, so autumn leaves do not glow in the snow.
        sprite.tint = multiply(winter ? SNOW.woodTint : 0xffffff, dark);
        layer.addChild(sprite);
      } else {
        // Until the painted decor loads: a plain silhouette in the same place.
        placeholders++;
        const f = new G();
        const tall = d.kind.startsWith('pine') || d.kind === 'birch' || d.kind === 'oak';
        if (tall) {
          f.rect(at.x - 4, at.y - 30 * d.scale, 8, 30 * d.scale).fill({ color: 0x4a3420 });
          f.poly([at.x, at.y - 150 * d.scale, at.x + 40 * d.scale, at.y - 30 * d.scale, at.x - 40 * d.scale, at.y - 30 * d.scale])
            .fill({ color: d.kind === 'birch' ? 0x6f8f3a : 0x2f4a22 });
        } else {
          f.ellipse(at.x, at.y - 14 * d.scale, 26 * d.scale, 16 * d.scale).fill({ color: d.kind.startsWith('rock') ? 0x7a776e : 0x3d5a26 });
        }
        f.eventMode = 'none';
        layer.addChild(f);
      }
    };
    for (const d of decor.back) place(backLayer, d);
    for (const d of decor.front) place(frontLayer, d);
  }

  // Drag state, outside $state: it changes every pointer move.
  let dragging: { id: number; grabX: number; grabY: number; from: Placement } | null = null;
  let panning: { x: number; y: number } | null = null;
  /** How far the pointer travelled since it went down - a pan is not a tap. */
  let travelled = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStart: { distance: number; scale: number } | null = null;

  /** Wooden scaffolding round the front of a footprint, `h` px tall. */
  function drawScaffold(f: Graphics, p: Placement, h: number) {
    const c = corners({ X: p.X + 0.1, Y: p.Y + 0.1, Size: p.Size - 0.2 });
    const poles = [c.left, c.bottom, c.right];
    for (const pole of poles) f.moveTo(pole.x, pole.y).lineTo(pole.x, pole.y - h);
    // Mid poles on the two front faces.
    const midL = { x: (c.left.x + c.bottom.x) / 2, y: (c.left.y + c.bottom.y) / 2 };
    const midR = { x: (c.bottom.x + c.right.x) / 2, y: (c.bottom.y + c.right.y) / 2 };
    for (const pole of [midL, midR]) f.moveTo(pole.x, pole.y).lineTo(pole.x, pole.y - h * 0.85);
    f.stroke({ width: 5, color: 0x6b4a2a, cap: 'round' });
    // Two decks of planks and a brace on each face.
    for (const k of [0.45, 0.85]) {
      f.moveTo(c.left.x, c.left.y - h * k).lineTo(c.bottom.x, c.bottom.y - h * k).lineTo(c.right.x, c.right.y - h * k);
    }
    f.stroke({ width: 6, color: 0xc4975a, cap: 'round', join: 'round' });
    f.moveTo(c.left.x, c.left.y - h * 0.45).lineTo(midL.x, midL.y - h * 0.85)
      .moveTo(midR.x, midR.y - h * 0.45).lineTo(c.right.x, c.right.y - h * 0.85);
    f.stroke({ width: 3, color: 0x8a6438 });
  }

  /** Name, and under construction a progress bar and the time left; counter-scaled so it reads at any zoom. */
  // Modul: THE MAP SAYS WHAT NEEDS YOU (2026-12-08). One small sign beside a
  // building's level: a green arrow when the next level is affordable and a
  // builder is free, the queue place on an amber disc when it is queued, and
  // a crate beside that disc when the queued upgrade waits for materials. A
  // running upgrade already shows its bar and timer, so it gets no sign.
  const MARK_W = 22;
  function drawMark(mark: MapMark): Container {
    const { Container: C, Graphics: G, Text: T } = pixi!;
    const icon = new C();
    const g = new G();
    if (mark.queuedAt) {
      g.circle(0, 0, 9).fill({ color: 0xd99a2b }).stroke({ width: 2, color: 0x000000, alpha: 0.7 });
      icon.addChild(g);
      const n = new T({
        text: String(mark.queuedAt),
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 12, fontWeight: '700', fill: 0x1c1712 },
      });
      n.anchor.set(0.5);
      icon.addChild(n);
      if (mark.waiting) {
        const crate = new G();
        crate.rect(5, 2, 10, 9).fill({ color: 0x8d6e4a }).stroke({ width: 1.5, color: 0x2a1e12 });
        crate.moveTo(5, 2).lineTo(15, 11).moveTo(15, 2).lineTo(5, 11).stroke({ width: 1, color: 0x2a1e12 });
        icon.addChild(crate);
      }
    } else if (mark.ready) {
      g.circle(0, 0, 9).fill({ color: 0x4f9a3a }).stroke({ width: 2, color: 0x000000, alpha: 0.7 });
      g.poly([0, -5, 5, 2, 2, 2, 2, 5, -2, 5, -2, 2, -5, 2]).fill({ color: 0xffffff });
      icon.addChild(g);
    }
    return icon;
  }

  // Where each building's roof is in the world, for the card's anchor.
  const roofs = new Map<number, { x: number; y: number; left: number; right: number }>();
  let anchor = $state<CardAnchor | null>(null);
  // Where the piece the toolbar acts on stands on screen: the ghost being
  // placed, else the picked piece. Kept with the card's anchor, so both
  // follow a pan.
  let toolAnchor = $state<{ x: number; y: number } | null>(null);
  function updateToolAnchor() {
    let at: { gx: number; gy: number } | null = null;
    if (placing) at = { gx: placing.x + placing.size / 2, gy: placing.y + placing.size / 2 };
    else if (pickedPiece !== null) {
      const piece = pieceById.get(pickedPiece);
      if (piece && piece.X !== null && piece.Y !== null) at = { gx: piece.X + piece.Size / 2, gy: piece.Y + piece.Size / 2 };
    }
    if (!at || !world || pieceDrag?.moving) {
      if (toolAnchor !== null) toolAnchor = null;
      return;
    }
    const g = world.toGlobal(toScreen(at.gx, at.gy));
    // Kept inside the map: the bar is ~13rem wide and stands above the piece.
    const w = app?.screen.width ?? 400;
    toolAnchor = { x: Math.min(Math.max(g.x, 110), w - 110), y: Math.max(g.y, 120) };
  }

  function updateAnchor() {
    updateToolAnchor();
    const roof = selected !== null && !editing ? roofs.get(selected) : undefined;
    if (!roof || !world || !app) {
      if (anchor !== null) anchor = null;
      return;
    }
    const at = world.toGlobal(roof);
    const leftAt = world.toGlobal({ x: roof.left, y: roof.y });
    const rightAt = world.toGlobal({ x: roof.right, y: roof.y });
    // The map's place in the window too: the panel clips its overflow, so a
    // card that may stand beside a narrow map is positioned against the
    // window, and has to follow the map when the page scrolls.
    const rect = host.getBoundingClientRect();
    anchor = { x: at.x, y: at.y, xLeft: leftAt.x, xRight: rightAt.x, width: app.screen.width, height: app.screen.height, mapLeft: rect.left, mapTop: rect.top };
  }

  function onPageScroll() {
    if (selected !== null) updateAnchor();
  }

  function drawBadge(x: number, y: number, name: string, run: { progress: number; left: string } | undefined, mark?: MapMark) {
    const { Container: C, Graphics: G, Text: T } = pixi!;
    const badge = new C();
    const label = new T({
      text: name,
      style: { fontFamily: 'system-ui, sans-serif', fontSize: 15, fill: 0xffffff, stroke: { color: 0x000000, width: 3 } },
    });
    label.anchor.set(0.5, 1);
    badge.addChild(label);
    if (mark) {
      // The indicator sits left of the text, on the text's own baseline row.
      const icon = drawMark(mark);
      icon.position.set(-label.width / 2 - MARK_W / 2, (run ? -30 : 0) - 10);
      label.position.x = MARK_W / 2;
      icon.position.x += MARK_W / 2;
      badge.addChild(icon);
    }
    if (run) {
      label.position.y = -30;
      const bar = new G();
      bar.roundRect(-50, -24, 100, 9, 4).fill({ color: 0x000000, alpha: 0.6 });
      bar.roundRect(-50, -24, 100 * Math.max(0.03, run.progress), 9, 4).fill({ color: 0xf2c94c });
      badge.addChild(bar);
      const time = new T({
        text: run.left,
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 12, fill: 0xf2e6c8, stroke: { color: 0x000000, width: 3 } },
      });
      time.anchor.set(0.5, 1);
      time.position.set(0, -2);
      badge.addChild(time);
    }
    badge.scale.set(1 / world!.scale.x);
    badge.position.set(x, y - 6 / world!.scale.x);
    labelLayer?.addChild(badge);
  }

  // Modul: COMPLETION (2026-12-08). A level that went UP since the last
  // render gets a short burst - a ring and sparks over the building, the new
  // picture popping in. The first levels seen are only the baseline, so
  // opening the screen is quiet. Runs on requestAnimationFrame for ~1.2 s and
  // then stops; nothing animates while nothing happens.
  let seenLevels: Record<number, number> | null = null;
  const celebrating = new Map<number, number>();
  // Bursts started since mount, on the wrapper as data-bursts: opening the
  // screen must leave it at 0 (check:village-map reads it).
  let bursts = $state(0);
  let celebrateFrame = 0;
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CELEBRATE_MS = 1200;

  function noteLevels() {
    if (seenLevels) {
      // Modul: only a building whose level was ALREADY KNOWN can rise. The
      // levels arrive after the first render, and counting an unseen building
      // as level 0 played the burst on all nine every time the screen opened
      // (measured: 55% of a 4x-throttled main thread for the first 12 s).
      for (const [id, level] of Object.entries(levels)) {
        const seen = seenLevels[Number(id)];
        if (seen !== undefined && level > seen && !reducedMotion) {
          celebrating.set(Number(id), performance.now());
          // untracked: noteLevels runs inside the redraw effect, which must
          // not come to depend on its own counter.
          untrack(() => bursts++);
        }
      }
    }
    seenLevels = { ...levels };
    if (celebrating.size > 0 && !celebrateFrame) celebrateFrame = requestAnimationFrame(celebrateTick);
  }

  function celebrateTick() {
    celebrateFrame = 0;
    const now = performance.now();
    for (const [id, at] of celebrating) if (now - at > CELEBRATE_MS) celebrating.delete(id);
    render();
    if (celebrating.size > 0) celebrateFrame = requestAnimationFrame(celebrateTick);
  }

  function drawCelebration(fx: Graphics, p: Placement, topY: number, t: number) {
    const centre = toScreen(p.X + p.Size / 2, p.Y + p.Size / 2);
    const ease = 1 - (1 - t) * (1 - t);
    fx.ellipse(centre.x, centre.y, TILE_W * p.Size * 0.6 * ease, TILE_W * p.Size * 0.3 * ease)
      .stroke({ width: 6 * (1 - t), color: 0xffe08a, alpha: 1 - t });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 30 + 90 * ease;
      const x = centre.x + Math.cos(a) * r * (p.Size / 3);
      const y = topY + (centre.y - topY) * 0.5 + Math.sin(a) * r * 0.5 - 60 * ease;
      fx.circle(x, y, 4 * (1 - t) + 1).fill({ color: i % 2 ? 0xfff2b0 : 0xffc04a, alpha: 1 - t });
    }
  }

  /** One decoration, placed or the ghost being put down, in the building layer's draw order. */
  function drawPiece(p: Placement) {
    const { Graphics: G, Container: C, Sprite: S } = pixi!;
    const id = p.BuildingId - PIECE_BASE;
    const ghost = placing?.id === id;
    const piece = pieceById.get(id);
    const kind = ghost ? placing!.kind : (piece?.Kind ?? '');
    const rotation = ghost ? placing!.rotation : (piece?.Rotation ?? 0);
    const look = lookOf(kind);
    const c = corners(p);
    const node = new C();
    const g = new G();
    const picked = pickedPiece === id;
    const ground = [c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y];
    if (ghost) g.poly(ground).fill({ color: ghostFits ? 0x4caf50 : 0xe53935, alpha: 0.55 });
    const centre = toScreen(p.X + p.Size / 2, p.Y + p.Size / 2);
    const art = DECOR_ART[kind];
    // Modul: A PIECE NEEDS SOMETHING TO PRESS (task 139). The painted sprite
    // ignores the pointer (its frame's transparent corners would steal taps)
    // and a placed piece drew nothing else, so it had no hit area at all and
    // could never be tapped, moved or stored - the owner's "decorations
    // cannot be rearranged". An invisible footprint-plus-height shape is the
    // hit area, as the buildings have.
    if (!ghost) {
      const rise = Math.max(24, art ? art.anchorY * 0.75 : look.height);
      g.poly([c.left.x, c.left.y, c.bottom.x, c.bottom.y, c.right.x, c.right.y, c.right.x, c.right.y - rise, c.top.x, c.top.y - rise, c.left.x, c.left.y - rise])
        .fill({ color: 0x000000, alpha: 0.001 });
    }
    const texture = art ? textureFor(decorArtUrl(kind)) : null;
    if (art && texture) {
      const sprite = new S(texture);
      sprite.anchor.set(art.anchorX / art.width, art.anchorY / art.height);
      sprite.position.set(centre.x, centre.y);
      // A painted piece has one view; odd quarter turns show it mirrored.
      sprite.scale.set(rotation % 2 === 1 ? -1 : 1, 1);
      sprite.eventMode = 'none';
      sprite.tint = dark;
      node.addChild(g, sprite);
    } else if (pathKindIds.has(kind)) {
      drawPathTile(g, kind, look.color, p);
      node.addChild(g);
    } else {
      if (art) placeholders++;
      drawPiecePlaceholder(g, look, p, c, centre, rotation);
      node.addChild(g);
    }
    if (picked) {
      const ring = new G();
      ring.poly(ground).stroke({ width: 3 / world!.scale.x, color: 0xf2c94c, alpha: 0.95 });
      node.addChild(ring);
    }
    const ambient = ghost ? undefined : ambientOf(kind);
    if (ambient) {
      const fx = new G();
      fx.eventMode = 'none';
      node.addChild(fx);
      ambientSlots.push({ g: fx, kind: ambient, x: centre.x, y: centre.y, mirror: rotation % 2 === 1, seed: (id * 0.618) % 1 * 10 });
    }
    if (ghost) node.alpha = 0.85;
    // Modul: ONE EDIT MODE (task 139). A placed piece is pressed and dragged
    // like a building (pressPiece); a tap picks it for the toolbar beside it.
    // Path tiles are the path tool's, and with a tool chosen every piece lets
    // the swipe through to the stage so it can paint across them.
    const pathTile = pathKindIds.has(kind);
    node.eventMode = !pathTool && !pathTile && (ghost || !placing) ? 'static' : 'none';
    node.cursor = decorating ? 'grab' : 'default';
    node.on('pointerdown', (event: FederatedPointerEvent) => pressPiece(event, p, ghost));
    buildingLayer!.addChild(node);
  }

  /**
   * A path tile fills its whole diamond, so neighbours of one kind run together
   * as one path; the darker rim is drawn only on the sides with no tile of the
   * same kind next door - that is all the joining a straight, corner, T or
   * crossing needs.
   */
  // Modul: PAINTED PATHS WITH SOFT EDGES (task 139). A tile used to be a
  // flat diamond with a hard dark rim - "barevné kosočtverce" to the owner.
  // The fill is the kind's painted texture when ENV_ART.paths has one,
  // aligned to the world (groundFill), so neighbouring tiles continue one
  // picture with no seam. Each open side - no tile of the same kind next to
  // it - is a wobbly line rather than a ruled edge: a faint shadow just
  // inside gives the path a little depth, and grass-coloured strokes over
  // the line let the grass grow into the path. The wobble is a hash of the
  // edge's own grid coordinates, so the two tiles that could share an edge
  // agree on it and it never changes between redraws.
  function edgeLine(g: Graphics, a: { x: number; y: number }, b: { x: number; y: number }, seed: number, amp: number) {
    const nx = -(b.y - a.y), ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    g.moveTo(a.x, a.y);
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
      const w = (h - Math.floor(h) - 0.5) * 2 * amp * Math.sin(t * Math.PI);
      g.lineTo(a.x + (b.x - a.x) * t + (nx / len) * w, a.y + (b.y - a.y) * t + (ny / len) * w);
    }
    g.lineTo(b.x, b.y);
  }

  const PATH_REPEAT: Record<string, number> = { stone_path: 7 };
  function drawPathTile(g: Graphics, kind: string, color: number, p: Placement) {
    const c = corners(p);
    const url = ENV_ART.paths[kind];
    const texture = url ? textureFor(url) : null;
    const diamond = [c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y];
    // One texture repeat covers 4x4 tiles, as the grass does; the painted
    // cobbles (about 16 across their picture) need a wider repeat to read as
    // stones rather than grey grain at the fitted zoom.
    if (texture) g.poly(diamond).fill(groundFill(texture, PATH_REPEAT[kind] ?? 4, 0xffffff));
    else g.poly(diamond).fill({ color });
    const same = (dx: number, dy: number) => pathAt.get(`${p.X + dx},${p.Y + dy}`) === kind;
    const open: [{ x: number; y: number }, { x: number; y: number }, number][] = [];
    // Seeds from the edge's grid position: x*1000+y of its first end, and which axis it runs on.
    if (!same(0, -1)) open.push([c.top, c.right, p.X * 1000 + p.Y * 2]);
    if (!same(1, 0)) open.push([c.right, c.bottom, (p.X + 1) * 1000 + p.Y * 2 + 1]);
    if (!same(0, 1)) open.push([c.bottom, c.left, p.X * 1000 + (p.Y + 1) * 2]);
    if (!same(-1, 0)) open.push([c.left, c.top, p.X * 1000 + p.Y * 2 + 1]);
    if (open.length === 0) return;
    const grass = textureFor(ENV_ART.grass);
    // Depth: a soft shadow just inside the open sides.
    // Light comes from the upper left, so the shadow falls 3 px down.
    for (const [a, b, seed] of open) edgeLine(g, { x: a.x, y: a.y + 3 }, { x: b.x, y: b.y + 3 }, seed, 4);
    g.stroke({ width: 7, color: 0x2a1d10, alpha: 0.22, cap: 'round', join: 'round' });
    // The grass growing over the edge: wide and faint, then narrow and solid.
    for (const [width, alpha] of [[16, 0.45], [8, 0.9]] as const) {
      for (const [a, b, seed] of open) edgeLine(g, a, b, seed, 5);
      if (grass) g.stroke({ width, ...groundFill(grass, 4, 0xffffff), alpha, cap: 'round', join: 'round' });
      else g.stroke({ width, color: 0x5f7f3a, alpha, cap: 'round', join: 'round' });
    }
  }

  /** The stroke being drawn: a light diamond per cell, red where the eraser passes. */
  // Modul: THE STROKE HAS ITS OWN LAYER (task 139). It used to live in the
  // fx layer, which the smoke timer empties 20 times a second, so a path
  // being drawn blinked in and out under the finger - the flicker the owner
  // saw. Smoke now owns smokeLayer and nothing else clears this one.
  function drawStroke() {
    if (!pixi || !strokeLayer) return;
    strokeLayer.removeChildren().forEach((c) => c.destroy());
    if (stroke.length === 0) return;
    const g = new pixi.Graphics();
    const color = pathTool?.mode === 'erase' ? 0xe53935 : lookOf(pathTool?.kind ?? '').color;
    for (const t of stroke) {
      const c = corners({ X: t.X, Y: t.Y, Size: 1 });
      g.poly([c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y]).fill({ color, alpha: 0.55 });
    }
    g.eventMode = 'none';
    strokeLayer.addChild(g);
  }

  function strokeCell(event: FederatedPointerEvent) {
    const at = worldPoint(event);
    const g = toGrid(at.x, at.y);
    const cell = { X: Math.floor(g.gx), Y: Math.floor(g.gy) };
    if (cell.X < 0 || cell.Y < 0 || cell.X >= grid || cell.Y >= grid) return;
    const last = stroke[stroke.length - 1];
    if (last && last.X === cell.X && last.Y === cell.Y) return;
    // Fill the cells a fast drag jumped over, one grid step at a time.
    const steps = last ? Math.max(Math.abs(cell.X - last.X), Math.abs(cell.Y - last.Y)) : 1;
    const next = [...stroke];
    for (let i = 1; i <= steps; i++) {
      const x = last ? last.X + Math.round(((cell.X - last.X) * i) / steps) : cell.X;
      const y = last ? last.Y + Math.round(((cell.Y - last.Y) * i) / steps) : cell.Y;
      if (!next.some((t) => t.X === x && t.Y === y)) next.push({ X: x, Y: y });
    }
    stroke = next.slice(0, 120);
  }

  // Modul: the stroke stays drawn until the server's answer is in the cache.
  // Clearing it on lift left a gap - preview gone, tiles not yet there - that
  // read as the path blinking out and back. A new stroke started meanwhile
  // owns `stroke`, so only a stroke that is still this one is cleared.
  async function finishStroke() {
    const tiles = stroke;
    const tool = pathTool;
    if (!tool || tiles.length === 0) {
      stroke = [];
      return;
    }
    if (tool.mode === 'erase') await decorWrite(() => erasePath(tiles));
    else await decorWrite(() => layPath(tool.kind, tiles));
    if (stroke === tiles) stroke = [];
  }

  function drawPiecePlaceholder(
    g: Graphics,
    look: ReturnType<typeof lookOf>,
    p: Placement,
    c: ReturnType<typeof corners>,
    centre: { x: number; y: number },
    rotation: number,
  ) {
    const s = p.Size;
    const flip = rotation % 2 === 1 ? -1 : 1;
    const inset = (k: number) => corners({ X: p.X + k, Y: p.Y + k, Size: s - 2 * k });
    switch (look.shape) {
      case 'flat': {
        const ic = inset(0.04);
        g.poly([ic.top.x, ic.top.y, ic.right.x, ic.right.y, ic.bottom.x, ic.bottom.y, ic.left.x, ic.left.y])
          .fill({ color: look.color, alpha: 0.95 });
        break;
      }
      case 'tree':
      case 'conifer': {
        g.rect(centre.x - 4, centre.y - look.height * 0.35, 8, look.height * 0.35).fill({ color: look.shape === 'tree' ? 0xe8e2d0 : 0x4a3420 });
        if (look.shape === 'tree') g.ellipse(centre.x, centre.y - look.height * 0.65, 28 * s, 34).fill({ color: look.color });
        else g.poly([centre.x, centre.y - look.height, centre.x + 30 * s, centre.y - look.height * 0.25, centre.x - 30 * s, centre.y - look.height * 0.25])
          .fill({ color: look.color });
        break;
      }
      case 'bush':
      case 'round':
        g.ellipse(centre.x, centre.y - look.height / 2, 30 * s, Math.max(10, look.height / 2 + 6)).fill({ color: look.color });
        g.ellipse(centre.x - 8 * flip, centre.y - look.height * 0.7, 10 * s, 6).fill({ color: 0xffffff, alpha: 0.18 });
        break;
      case 'tall':
        g.rect(centre.x - 9 * s, centre.y - look.height, 18 * s, look.height).fill({ color: look.color });
        g.rect(centre.x - 9 * s + (flip > 0 ? 12 * s : 0), centre.y - look.height, 6 * s, look.height).fill({ color: 0x000000, alpha: 0.18 });
        break;
      default: {
        const ic = inset(0.15);
        const h = look.height;
        g.poly([ic.left.x, ic.left.y, ic.bottom.x, ic.bottom.y, ic.bottom.x, ic.bottom.y - h, ic.left.x, ic.left.y - h])
          .fill({ color: shade(look.color, flip > 0 ? 0.72 : 0.55) });
        g.poly([ic.bottom.x, ic.bottom.y, ic.right.x, ic.right.y, ic.right.x, ic.right.y - h, ic.bottom.x, ic.bottom.y - h])
          .fill({ color: shade(look.color, flip > 0 ? 0.55 : 0.72) });
        g.poly([ic.top.x, ic.top.y - h, ic.right.x, ic.right.y - h, ic.bottom.x, ic.bottom.y - h, ic.left.x, ic.left.y - h])
          .fill({ color: shade(look.color, 1.05) });
      }
    }
    void c;
  }

  /** Smoke emitters of the painted buildings now on the map, in world coordinates. */
  let emitters: { x: number; y: number }[] = [];
  /** Animated decorations (bonfire, fountain) now on the map; refilled by render(). */
  let ambientSlots: AmbientSlot[] = [];
  /** Builder figures at running upgrades; refilled by render(). */
  let builderSlots: { sprite: Sprite; dust: Graphics; x: number; y: number; seed: number }[] = [];

  // Modul: the cost of the last full rebuild, on the wrapper as
  // data-render-ms, so a check (and a person in devtools) can see whether a
  // partial redraw is ever worth its complexity (task 139 point 6).
  function render() {
    const started = performance.now();
    renderNow();
    host?.parentElement?.setAttribute('data-render-ms', (performance.now() - started).toFixed(1));
  }

  function renderNow() {
    if (!pixi || !app || !world || !buildingLayer || !shown) return;
    const { Graphics: G, Container: C, Sprite: S } = pixi;
    drawEnvironment();
    buildingLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    labelLayer?.removeChildren().forEach((child) => child.destroy({ children: true }));
    const now = performance.now();
    const smoke: { x: number; y: number }[] = [];
    const badges: Badge[] = [];
    roofs.clear();
    ambientSlots = [];
    builderSlots = [];
    bulbSlots = [];

    for (const p of drawOrder) {
      if (p.BuildingId >= PIECE_BASE) {
        drawPiece(p);
        continue;
      }
      const level = levels[p.BuildingId] ?? 0;
      const art = VILLAGE_ART[p.BuildingId];
      const stage = stageOf(level, art?.visualMax ?? maxLevels[p.BuildingId] ?? 20);
      const c = corners(p);
      const node = new C();
      node.eventMode = 'static';
      node.cursor = editing ? 'grab' : 'pointer';
      const g = new G();

      // The footprint: dirt, and green or red under a building being moved.
      const moving = dragging?.id === p.BuildingId;
      const ok = fits(grid, placements, p);
      g.poly([c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y]).fill({
        color: moving ? (ok ? 0x4caf50 : 0xe53935) : multiply(0x7b6345, nightTint(night * 0.6)),
        alpha: moving ? 0.7 : art && stage !== 0 ? 0.35 : 0.9,
      });
      if (!editing && selected === p.BuildingId) {
        g.stroke({ width: 3 / world.scale.x, color: 0xf2c94c, alpha: 0.95 });
      }

      const color = HUES[p.BuildingId] ?? 0x999999;
      const height = stage === 0 ? 0 : 14 + stage * 16 + p.Size * 6;
      const texture = art && stage !== 0 ? stageTexture(art, stage) : null;
      const centre = toScreen(p.X + p.Size / 2, p.Y + p.Size / 2);
      const celebration = celebrating.get(p.BuildingId);
      const t = celebration !== undefined ? Math.min(1, (now - celebration) / CELEBRATE_MS) : 1;
      let spriteTop: number | null = null;
      if (art && texture && stage !== 0) {
        // The building's volume stays as an invisible hit shape: a sprite's
        // hit box is its whole frame, transparent corners included, which
        // would steal taps meant for the neighbours behind it.
        const ic = corners({ X: p.X + 0.18, Y: p.Y + 0.18, Size: p.Size - 0.36 });
        const hitH = Math.max(40, art.anchorY - art.tops[stage - 1] - (ic.bottom.y - ic.top.y) / 2);
        g.poly([
          ic.left.x, ic.left.y, ic.bottom.x, ic.bottom.y, ic.right.x, ic.right.y,
          ic.right.x, ic.right.y - hitH * 0.8, ic.top.x, ic.top.y - hitH, ic.left.x, ic.left.y - hitH * 0.8,
        ]).fill({ color: 0x000000, alpha: 0.001 });
        const sprite = new S(texture);
        sprite.anchor.set(art.anchorX / art.width, art.anchorY / art.height);
        sprite.position.set(centre.x, centre.y);
        // The new look pops in: a small overshoot that settles.
        sprite.scale.set(t < 1 ? 1 + Math.sin(t * Math.PI) * 0.06 : 1);
        sprite.eventMode = 'none';
        sprite.tint = dark;
        if (moving) sprite.alpha = 0.8;
        node.addChild(g, sprite);
        addLights(node, art, stage, p.Size, centre, sprite.scale.x);
        spriteTop = centre.y - art.anchorY + art.tops[stage - 1];
        for (const [sx, sy] of SMOKE[p.BuildingId]?.[stage] ?? []) {
          smoke.push({ x: centre.x - art.anchorX + sx, y: centre.y - art.anchorY + sy });
        }
      } else if (stage === 0) {
        // Modul: AN EMPTY PLOT is a staked-out building site - four stakes
        // and a rope round the footprint - so a building the player has not
        // raised yet still reads as a place for one, not a stain.
        const ic = corners({ X: p.X + 0.2, Y: p.Y + 0.2, Size: p.Size - 0.4 });
        const ring = [ic.top, ic.right, ic.bottom, ic.left];
        g.moveTo(ic.top.x, ic.top.y - 14);
        for (const q of [...ring.slice(1), ic.top]) g.lineTo(q.x, q.y - 14);
        g.stroke({ width: 2, color: 0xe8d9b0, alpha: 0.85 });
        for (const q of ring) g.moveTo(q.x, q.y).lineTo(q.x, q.y - 22);
        g.stroke({ width: 5, color: 0x6b4a2a, cap: 'round' });
      } else if (height > 0) {
        if (art) placeholders++;
        // Inset the block from the footprint edge so neighbours read apart.
        const inset = 0.18;
        const ic = corners({ X: p.X + inset, Y: p.Y + inset, Size: p.Size - 2 * inset });
        g.poly([ic.left.x, ic.left.y, ic.bottom.x, ic.bottom.y, ic.bottom.x, ic.bottom.y - height, ic.left.x, ic.left.y - height])
          .fill({ color: shade(color, 0.72) });
        g.poly([ic.bottom.x, ic.bottom.y, ic.right.x, ic.right.y, ic.right.x, ic.right.y - height, ic.bottom.x, ic.bottom.y - height])
          .fill({ color: shade(color, 0.55) });
        g.poly([
          ic.top.x, ic.top.y - height, ic.right.x, ic.right.y - height,
          ic.bottom.x, ic.bottom.y - height, ic.left.x, ic.left.y - height,
        ]).fill({ color: shade(color, 1.05) }).stroke({ width: 1, color: shade(color, 0.4) });
      }
      if (!node.children.includes(g)) node.addChild(g);

      // Under construction: scaffolding over the front faces, sized to the
      // building it wraps, which stays visible behind the poles.
      const run = building[p.BuildingId];
      const topY = spriteTop ?? c.top.y - height;
      if (run || t < 1) {
        const fx = new G();
        if (run) drawScaffold(fx, p, Math.max(50, (centre.y - topY) * 0.55));
        if (t < 1) drawCelebration(fx, p, topY, t);
        fx.eventMode = 'none';
        node.addChild(fx);
      }
      // Modul: THE BUILDER AT WORK (task 139 point 3). One painted figure
      // per running upgrade, at the footprint's front-left edge, so a second
      // builder is something the player sees, not only a number in a chip.
      // The ambient timer swings him (tilt into the blow, a puff of dust on
      // impact); the sprite is the same for every builder.
      const builderTexture = run ? textureFor(BUILDER_ART.url) : null;
      if (run && builderTexture) {
        const sprite = new S(builderTexture);
        sprite.anchor.set(0.5, 0.96);
        sprite.scale.set(-BUILDER_ART.scale, BUILDER_ART.scale);
        sprite.tint = dark;
        const at = { x: c.left.x + (c.bottom.x - c.left.x) * 0.55 - 6, y: c.left.y + (c.bottom.y - c.left.y) * 0.55 + 8 };
        sprite.position.set(at.x, at.y);
        sprite.eventMode = 'none';
        const dust = new G();
        dust.eventMode = 'none';
        node.addChild(sprite, dust);
        builderSlots.push({ sprite, dust, x: at.x, y: at.y, seed: p.BuildingId * 0.37 });
      }
      const picked = !editing && selected === p.BuildingId;
      const named = picked || world.scale.x >= NAME_ZOOM;
      const levelText = level > 0 ? `Lv ${level}` : 'Plot';
      badges.push({
        x: c.top.x, y: topY, run, built: level > 0, picked, depth: p.X + p.Y + 2 * p.Size,
        name: named ? `${names[p.BuildingId] ?? p.BuildingId} \u00b7 ${levelText}` : levelText,
        mark: editing ? undefined : marks[p.BuildingId],
      });
      roofs.set(p.BuildingId, { x: c.top.x, y: topY, left: c.left.x, right: c.right.x });

      node.on('pointerdown', (event: FederatedPointerEvent) => {
        if (editing) startDrag(event, p);
        else armLongPress(event, () => {
          startEdit();
          const at = worldPoint(event);
          const g = toGrid(at.x, at.y);
          dragging = { id: p.BuildingId, grabX: g.gx - p.X, grabY: g.gy - p.Y, from: { ...p } };
        });
      });
      node.on('pointertap', () => {
        if (!editing && !decorating && travelled < 8) onSelect(p.BuildingId);
      });
      buildingLayer.addChild(node);
    }
    placeBadges(badges);
    drawStroke();
    updateAnchor();
    emitters = smoke;
    ensureSmoke();
    host.parentElement?.setAttribute('data-placeholders', String(placeholders));
    app.render();
  }

  // Modul: LABELS DO NOT PILE UP (2026-12-08). At a phone's fitted zoom nine
  // names overlapped into an unreadable heap. Labels are placed greedily -
  // running upgrades first (their timer matters), then front to back - and
  // one that would overlap a placed label is left out; zooming in brings it
  // back. Sizes are on-screen pixels, since badges are counter-scaled.
  function placeBadges(badges: Badge[]) {
    const scale = world!.scale.x;
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
    // Modul: running upgrades first, then standing buildings, then empty
    // plots - front to back within each. Front-to-back alone let the empty
    // plots on the near edge crowd out the Forge and the Inn.
    const rank = (b: Badge) => (b.picked ? 3 : b.run ? 2 : b.built ? 1 : 0);
    const order = [...badges].sort((a, b) => rank(b) - rank(a) || b.depth - a.depth);
    for (const b of order) {
      const w = (b.name.length * 8.4 + 10 + (b.mark ? MARK_W : 0)) / scale;
      const h = (b.run ? 52 : 22) / scale;
      const box = { x0: b.x - w / 2, x1: b.x + w / 2, y0: b.y - h, y1: b.y };
      if (taken.some((t) => box.x0 < t.x1 && t.x0 < box.x1 && box.y0 < t.y1 && t.y0 < box.y1)) continue;
      taken.push(box);
      drawBadge(b.x, b.y, b.name, b.run, b.mark);
    }
  }

  // Modul: AMBIENT SMOKE (2026-12-08). The only continuous animation on the
  // map (with the bonfire/fountain overlays of ambient.ts, task 139, which
  // ride the same timer and keep it alive): a few puffs per chimney, moved at
  // 20 frames a second on a timer that runs only while there is a chimney or
  // an animated piece, the page is visible and the player
  // has not asked for reduced motion. It touches only the fx layer, so a
  // frame costs a handful of circles, not a rebuild of the village.
  let smokeTimer: ReturnType<typeof setInterval> | null = null;
  let smokeStart = 0;
  function ensureSmoke() {
    const want = (emitters.length > 0 || ambientSlots.length > 0 || builderSlots.length > 0 || bulbSlots.length > 0 || winter) && !reducedMotion;
    if (want && !smokeTimer) {
      smokeStart = performance.now();
      smokeTimer = setInterval(smokeTick, 50);
    } else if (!want && smokeTimer) {
      clearInterval(smokeTimer);
      smokeTimer = null;
      smokeLayer?.removeChildren().forEach((c) => c.destroy());
    }
    if (!winter || !smokeTimer) dropSnow();
  }

  function smokeTick() {
    if (!pixi || !app || !smokeLayer || document.hidden) return;
    smokeLayer.removeChildren().forEach((c) => c.destroy());
    const f = new pixi.Graphics();
    const time = (performance.now() - smokeStart) / 1000;
    const PUFFS = 5;
    const LIFE = 3.2;
    emitters.forEach((e, n) => {
      for (let i = 0; i < PUFFS; i++) {
        const age = (time + (i * LIFE) / PUFFS + n * 0.7) % LIFE;
        const k = age / LIFE;
        const x = e.x + Math.sin(age * 1.7 + n) * 6 + k * 22;
        const y = e.y - k * 70;
        f.circle(x, y, 6 + k * 14).fill({ color: multiply(0xd8d4cc, dark), alpha: 0.45 * (1 - k) * Math.min(1, k * 6) });
      }
    });
    smokeLayer.addChild(f);
    if (winter) moveSnow(time);
    for (const slot of ambientSlots) {
      if (!slot.g.destroyed) drawAmbient(slot, time);
    }
    for (const b of builderSlots) {
      if (!b.sprite.destroyed) swingBuilder(b, time);
    }
    for (const bulb of bulbSlots) {
      if (bulb.core.destroyed) continue;
      // Each bulb breathes on its own clock; now and then one flares.
      const k = 0.6 + 0.4 * Math.sin(time * (1.3 + (bulb.seed % 1)) + bulb.seed * 7);
      bulb.core.alpha = bulb.base * k;
      if (!bulb.halo.destroyed) bulb.halo.alpha = bulb.haloBase * k;
    }
    app.render();
  }

  // The falling snow: sprites on the stage above the world, so they keep one
  // size on screen at any zoom. Made on the first winter frame, taken away
  // when the look ends.
  const FLAKE_PX = 16;
  let snowLayer: Container | null = null;
  let flakeTexture: Texture | null = null;
  function moveSnow(time: number) {
    if (!pixi || !app) return;
    if (!snowLayer) {
      snowLayer = new pixi.Container();
      snowLayer.eventMode = 'none';
      for (let i = 0; i < SNOW.flakes; i++) {
        const flake = new pixi.Sprite(flakeTex());
        flake.anchor.set(0.5);
        snowLayer.addChild(flake);
      }
      app.stage.addChild(snowLayer);
    }
    moveFlakes(snowLayer.children as Sprite[], time, app.screen.width, app.screen.height, FLAKE_PX);
  }
  function flakeTex(): Texture {
    flakeTexture ??= pixi!.Texture.from(flakeCanvas(FLAKE_PX));
    return flakeTexture;
  }

  // The roof lights (Yule) and the fire glow (night) of one building, inside
  // its node so the buildings in front hide them. Read from the painting the
  // first time it is needed (night.ts); nothing when neither applies.
  let bulbSlots: { core: Sprite; halo: Sprite; base: number; haloBase: number; seed: number }[] = [];
  function addLights(node: Container, art: (typeof VILLAGE_ART)[number], stage: 1 | 2 | 3 | 4, size: number, centre: { x: number; y: number }, scale: number) {
    if (!pixi || (night <= 0.02 && !winter)) return;
    const url = artUrl(art, stage);
    const image = images.get(url);
    if (!image || !image.complete || image.naturalWidth === 0) return;
    const key = `${url}|${size}`;
    let found = lightsCache.get(key);
    if (!found) {
      const lights = analyseArt(image, art.anchorX, art.anchorY, size);
      found = { lights, glow: lights.glow ? pixi.Texture.from(lights.glow) : null };
      lightsCache.set(key, found);
    }
    const ox = centre.x - art.anchorX * scale, oy = centre.y - art.anchorY * scale;
    if (night > 0.02) {
      // Lamplight spilling onto the ground in front of a lived-in building.
      const pool = new pixi.Sprite(flakeTex());
      pool.anchor.set(0.5);
      pool.position.set(centre.x, centre.y + size * 18);
      pool.scale.set((size * 70) / FLAKE_PX, (size * 30) / FLAKE_PX);
      pool.tint = 0xffa448;
      pool.blendMode = 'add';
      pool.alpha = 0.45 * night;
      pool.eventMode = 'none';
      node.addChildAt(pool, Math.min(1, node.children.length));
    }
    if (night > 0.02 && found.glow) {
      const glow = new pixi.Sprite(found.glow);
      glow.anchor.set(art.anchorX / art.width, art.anchorY / art.height);
      glow.position.set(centre.x, centre.y);
      glow.scale.set(scale);
      glow.blendMode = 'add';
      glow.alpha = night;
      glow.eventMode = 'none';
      node.addChild(glow);
    }
    if (!winter) return;
    const P = pixi;
    const tex = flakeTex();
    found.lights.roof.forEach(([x, y], i) => {
      const colour = LIGHT_COLOURS[(i + art.anchorX) % LIGHT_COLOURS.length];
      const seed = i * 1.7 + size * 3.1 + art.anchorY * 0.01;
      const halo = new P.Sprite(tex);
      halo.anchor.set(0.5);
      halo.position.set(ox + x * scale, oy + y * scale);
      halo.scale.set(26 / FLAKE_PX);
      halo.tint = colour;
      halo.blendMode = 'add';
      halo.eventMode = 'none';
      const core = new P.Sprite(tex);
      core.anchor.set(0.5);
      core.position.copyFrom(halo.position);
      core.scale.set(7 / FLAKE_PX);
      core.tint = colour;
      core.eventMode = 'none';
      const slot = { core, halo, base: 0.85 + 0.15 * night, haloBase: 0.12 + 0.5 * night, seed };
      core.alpha = slot.base;
      halo.alpha = slot.haloBase;
      // By day a halo would not show; leaving it out halves the sprites.
      if (night > 0.1) node.addChild(halo, core);
      else {
        halo.destroy();
        node.addChild(core);
      }
      bulbSlots.push(slot);
    });
  }

  function dropSnow() {
    snowLayer?.destroy({ children: true });
    snowLayer = null;
  }

  // One blow every BLOW seconds: a slow lift (lean back), a fast strike
  // (lean in), a short rest; dust puffs from the impact for a moment after.
  const BLOW = 0.9;
  function swingBuilder(b: (typeof builderSlots)[number], time: number) {
    const k = ((time + b.seed) % BLOW) / BLOW;
    const lean = k < 0.6 ? -0.06 * (k / 0.6) : k < 0.72 ? -0.06 + 0.16 * ((k - 0.6) / 0.12) : 0.1 * (1 - (k - 0.72) / 0.28);
    // Mirrored (he faces the building), so leaning in is a negative turn.
    b.sprite.rotation = -lean;
    b.sprite.scale.set(-BUILDER_ART.scale, BUILDER_ART.scale * (k >= 0.72 && k < 0.8 ? 0.97 : 1));
    b.dust.clear();
    if (k >= 0.72) {
      const d = (k - 0.72) / 0.28;
      for (let i = 0; i < 3; i++) {
        b.dust.circle(b.x + 16 + d * (6 + i * 5), b.y - 4 - d * (4 + i * 3), 2 + d * 3).fill({ color: 0xd9c7a0, alpha: 0.5 * (1 - d) });
      }
    }
  }

  function worldPoint(event: FederatedPointerEvent) {
    return world!.toLocal(event.global);
  }

  function startDrag(event: FederatedPointerEvent, p: Placement) {
    // With a path tool chosen the press belongs to the stroke, and while a
    // piece is being placed a tap anywhere - even on a tall roof's hit shape
    // that rises over the tiles behind it - moves the ghost there.
    if (!editing || pathTool || placing) return;
    event.stopPropagation();
    const at = worldPoint(event);
    const g = toGrid(at.x, at.y);
    dragging = { id: p.BuildingId, grabX: g.gx - p.X, grabY: g.gy - p.Y, from: { ...p } };
    render();
  }

  // Modul: LONG PRESS PICKS UP (task 139, owner). Holding a building or a
  // decoration still for LONG_PRESS_MS outside the editor opens it and lifts
  // what was held, as in similar builders; moving first is a pan, as before.
  const LONG_PRESS_MS = 450;
  let longPress: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
  function armLongPress(event: FederatedPointerEvent, lift: () => void) {
    cancelLongPress();
    if (failed || !layoutQuery.data || !decorQuery.data) return;
    longPress = {
      x: event.global.x,
      y: event.global.y,
      timer: setTimeout(() => {
        longPress = null;
        panning = null;
        travelled = Infinity; // the release is not a tap that opens a card
        navigator.vibrate?.(15);
        lift();
        render();
      }, LONG_PRESS_MS),
    };
  }
  function cancelLongPress() {
    if (longPress) clearTimeout(longPress.timer);
    longPress = null;
  }

  /**
   * A press on a decoration. In the editor: a drag moves it (the ghost
   * follows the finger; a placed piece is written where it is dropped, a
   * piece from storage waits for "Place here"), a tap picks it. Outside the
   * editor a long press opens the editor with the piece already lifted.
   */
  let pieceDrag: { id: number; startX: number; startY: number; grabX: number; grabY: number; moving: boolean; fromStore: boolean } | null = null;
  function pressPiece(event: FederatedPointerEvent, p: Placement, ghost: boolean) {
    const id = p.BuildingId - PIECE_BASE;
    const at = worldPoint(event);
    const g = toGrid(at.x, at.y);
    const grab = { grabX: g.gx - p.X, grabY: g.gy - p.Y };
    if (!decorating) {
      armLongPress(event, () => {
        startEdit();
        beginPlacing(id, false);
        pieceDrag = { id, startX: event.global.x, startY: event.global.y, ...grab, moving: true, fromStore: false };
      });
      return;
    }
    event.stopPropagation();
    pieceDrag = { id, startX: event.global.x, startY: event.global.y, ...grab, moving: ghost, fromStore: ghost && placingFromStore };
  }

  function onStageDown(event: FederatedPointerEvent) {
    pointers.set(event.pointerId, { x: event.global.x, y: event.global.y });
    travelled = 0;
    if (pointers.size === 2 && world) {
      // A second finger is a pinch, never part of a path.
      stroking = false;
      stroke = [];
      const [a, b] = [...pointers.values()];
      pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: world.scale.x };
      panning = null;
      // A pinch is never a tap, even when both fingers lift off one building.
      travelled = Infinity;
      return;
    }
    if (pathTool && decorating) {
      stroking = true;
      panning = null;
      stroke = [];
      strokeCell(event);
      return;
    }
    if (!dragging) panning = { x: event.global.x, y: event.global.y };
  }

  function onStageMove(event: FederatedPointerEvent) {
    if (!world || !app) return;
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, { x: event.global.x, y: event.global.y });
    if (pinchStart && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      zoomTo(pinchStart.scale * (Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.distance), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (longPress && Math.abs(event.global.x - longPress.x) + Math.abs(event.global.y - longPress.y) > 8) cancelLongPress();
    if (stroking) {
      strokeCell(event);
      return;
    }
    if (pieceDrag) {
      if (!pieceDrag.moving) {
        if (Math.abs(event.global.x - pieceDrag.startX) + Math.abs(event.global.y - pieceDrag.startY) <= 8) return;
        pieceDrag.moving = true;
        beginPlacing(pieceDrag.id, false);
      }
      if (placing) {
        const at = worldPoint(event);
        const g = toGrid(at.x, at.y);
        const x = Math.round(g.gx - pieceDrag.grabX);
        const y = Math.round(g.gy - pieceDrag.grabY);
        if (placing.x !== x || placing.y !== y) placing = { ...placing, x, y };
      }
      return;
    }
    if (dragging && draft) {
      const at = worldPoint(event);
      const g = toGrid(at.x, at.y);
      const x = Math.round(g.gx - dragging.grabX);
      const y = Math.round(g.gy - dragging.grabY);
      const current = draft.find((d) => d.BuildingId === dragging!.id);
      if (current && (current.X !== x || current.Y !== y)) {
        draft = draft.map((d) => (d.BuildingId === dragging!.id ? { ...d, X: x, Y: y } : d));
      }
      return;
    }
    if (panning) {
      travelled += Math.abs(event.global.x - panning.x) + Math.abs(event.global.y - panning.y);
      world.position.x += event.global.x - panning.x;
      world.position.y += event.global.y - panning.y;
      clampView();
      panning = { x: event.global.x, y: event.global.y };
      updateAnchor();
      app.render();
    }
  }

  function onStageUp(event: FederatedPointerEvent) {
    pointers.delete(event.pointerId);
    cancelLongPress();
    if (pieceDrag) {
      const drop = pieceDrag;
      pieceDrag = null;
      travelled = Infinity;
      if (!drop.moving) {
        pickedPiece = pickedPiece === drop.id ? null : drop.id;
      } else if (!drop.fromStore && placing) {
        // A placed piece moved by hand is written where it was dropped; a
        // drop on a taken spot puts it back where it stood.
        if (ghostFits) void confirmPlacing();
        else placing = null;
      }
      return;
    }
    if (stroking) {
      stroking = false;
      travelled = Infinity; // the tap that ends a stroke picks nothing
      void finishStroke();
      return;
    }
    if (pointers.size < 2) pinchStart = null;
    // One finger left after a pinch keeps panning from where it is, instead of
    // freezing the map until it lifts too.
    const [left] = [...pointers.values()];
    panning = left && !dragging ? { x: left.x, y: left.y } : null;
    if (dragging && draft) {
      const moved = draft.find((d) => d.BuildingId === dragging!.id);
      // A drop on an occupied or off-map spot goes back where it came from.
      if (moved && !fits(grid, draft, moved)) {
        const from = dragging.from;
        draft = draft.map((d) => (d.BuildingId === from.BuildingId ? { ...from } : d));
      }
      dragging = null;
      render();
    }
  }

  // Modul: THE VIEW STAYS IN THE WOOD (task 139). Panning used to run off
  // the map into plain CSS green. Two rules now: the middle of the screen
  // stays over the clearing (plus one tile), and the zoom-out floor is set so
  // that wherever that middle is, the visible rectangle stays inside the
  // painted wood (FAR tiles, less a margin). On the iso projection both are
  // rhombi round the grid's centre (half-width a, half-height b = a/2); a
  // rectangle of half-size hw x hh centred at a point on the inner rhombus
  // stays in the outer one when inner/outer + hw/a + hh/b <= 1.
  function rhombus(halfTiles: number) {
    const c = toScreen(grid / 2, grid / 2);
    return { x: c.x, y: c.y, a: halfTiles * TILE_W, b: halfTiles * (TILE_W / 2) };
  }
  const innerHalf = () => grid / 2 + 1;
  const outerHalf = () => grid / 2 + FAR - 2;
  function minScale(): number {
    if (!app) return 0.15;
    const o = rhombus(outerHalf());
    const room = 1 - innerHalf() / outerHalf();
    return Math.max(0.15, (app.screen.width / 2 / o.a + app.screen.height / 2 / o.b) / room);
  }
  function clampView() {
    if (!world || !app) return;
    if (world.scale.x < minScale()) world.scale.set(minScale());
    const s = world.scale.x;
    const r = rhombus(innerHalf());
    // The world point at the middle of the screen.
    let cx = (app.screen.width / 2 - world.position.x) / s;
    let cy = (app.screen.height / 2 - world.position.y) / s;
    const d = Math.abs(cx - r.x) / r.a + Math.abs(cy - r.y) / r.b;
    if (d <= 1) return;
    cx = r.x + (cx - r.x) / d;
    cy = r.y + (cy - r.y) / d;
    world.position.set(app.screen.width / 2 - cx * s, app.screen.height / 2 - cy * s);
  }

  function zoomTo(scale: number, cx: number, cy: number) {
    if (!world || !app) return;
    const next = Math.max(minScale(), Math.min(1.6, scale));
    const before = world.toLocal({ x: cx, y: cy });
    world.scale.set(next);
    const after = world.toGlobal(before);
    world.position.x += cx - after.x;
    world.position.y += cy - after.y;
    clampView();
    // Modul: ZOOM DOES NOT REBUILD THE VILLAGE PER STEP (task 139 point 6).
    // A pinch fires a zoom on every pointer move and render() rebuilt every
    // node each time - measured 26 ms median, 43 ms max at 4x CPU throttle,
    // more than a frame per step. Only the counter-scaled badges and the
    // name threshold depend on the zoom, so the step just moves the camera
    // and one full render follows once the zoom settles.
    updateAnchor();
    app.render();
    if (zoomSettle) clearTimeout(zoomSettle);
    zoomSettle = setTimeout(() => {
      zoomSettle = null;
      render();
    }, ZOOM_SETTLE_MS);
  }
  const ZOOM_SETTLE_MS = 120;
  let zoomSettle: ReturnType<typeof setTimeout> | null = null;

  /** Frame the buildings (not the whole, mostly empty, map) with a little room around them. */
  function fitView() {
    if (!world || !app || placements.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of placements) {
      const c = corners({ X: p.X - 1, Y: p.Y - 1, Size: p.Size + 2 });
      minX = Math.min(minX, c.left.x);
      maxX = Math.max(maxX, c.right.x);
      minY = Math.min(minY, c.top.y - 150); // room for the tallest block and its label
      maxY = Math.max(maxY, c.bottom.y);
    }
    const scale = Math.max(minScale(), Math.min(1.2, app.screen.width / (maxX - minX), app.screen.height / (maxY - minY)));
    world.scale.set(scale);
    world.position.set(
      app.screen.width / 2 - ((minX + maxX) / 2) * scale,
      app.screen.height / 2 - ((minY + maxY) / 2) * scale,
    );
    clampView();
  }

  // The reveal starts once the layout, the levels and the decorations are all
  // known - preloading for an empty layout would load nothing and show blocks
  // a moment later. The cap starts at mount, so a slow answer still shows the map.
  let revealCap: Promise<void> | null = null;
  function startReveal() {
    if (revealing || !app || !revealCap) return;
    const ready = placements.length > 0 && Object.keys(levels).length > 0 && (decorQuery.data || decorQuery.isError);
    if (!ready) {
      // Whatever is still missing, the cap shows the map at the latest.
      void revealCap.then(() => {
        if (!revealing && app) {
          revealing = true;
          void reveal(Promise.resolve());
        }
      });
      return;
    }
    revealing = true;
    void reveal(revealCap);
  }
  $effect(() => {
    void placements;
    void levels;
    void decorQuery.data;
    void decorQuery.isError;
    untrack(startReveal);
  });

  // The first layout to arrive frames the view once; later changes keep the player's pan and zoom.
  let framed = false;
  $effect(() => {
    if (!framed && placements.length > 0 && app) {
      framed = true;
      fitView();
      render();
    }
  });

  onMount(() => {
    let disposed = false;
    let observer: ResizeObserver | null = null;
    (async () => {
      try {
        pixi = await import('./pixi');
        if (disposed) return;
        const instance = new pixi.Application();
        await instance.init({
          resizeTo: host,
          backgroundAlpha: 0,
          antialias: true,
          autoStart: false,
          resolution: Math.min(2, window.devicePixelRatio || 1),
          autoDensity: true,
          // The bundle carries only what pixi.ts imports; do not let init pull the rest back in.
          manageImports: false,
        });
        if (disposed) {
          instance.destroy(true);
          return;
        }
        app = instance;
        instance.ticker.stop();
        host.appendChild(instance.canvas);
        world = new pixi.Container();
        instance.stage.addChild(world);
        groundLayer = new pixi.Container();
        backLayer = new pixi.Container();
        buildingLayer = new pixi.Container();
        frontLayer = new pixi.Container();
        fxLayer = new pixi.Container();
        smokeLayer = new pixi.Container();
        strokeLayer = new pixi.Container();
        labelLayer = new pixi.Container();
        for (const layer of [groundLayer, backLayer, frontLayer, fxLayer, smokeLayer, strokeLayer, labelLayer]) layer.eventMode = 'none';
        world.addChild(groundLayer, backLayer, buildingLayer, frontLayer, fxLayer, smokeLayer, strokeLayer, labelLayer);
        instance.stage.eventMode = 'static';
        instance.stage.hitArea = instance.screen;
        instance.stage.on('pointerdown', onStageDown);
        instance.stage.on('globalpointermove', onStageMove);
        instance.stage.on('pointerup', onStageUp);
        instance.stage.on('pointerupoutside', onStageUp);
        instance.stage.on('pointertap', (event: FederatedPointerEvent) => {
          if (travelled >= 8) return;
          if (placing) {
            // The tapped tile becomes the ghost's middle.
            const at = worldPoint(event);
            const g = toGrid(at.x, at.y);
            placing = { ...placing, x: Math.floor(g.gx - placing.size / 2 + 0.5), y: Math.floor(g.gy - placing.size / 2 + 0.5) };
            return;
          }
          if (event.target !== instance.stage) return;
          if (decorating) pickedPiece = null;
          else if (!editing) onDeselect?.();
        });
        instance.canvas.addEventListener(
          'wheel',
          (e) => {
            e.preventDefault();
            const rect = instance.canvas.getBoundingClientRect();
            zoomTo(world!.scale.x * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX - rect.left, e.clientY - rect.top);
          },
          { passive: false },
        );
        observer = new ResizeObserver(() => {
          instance.resize();
          fitView();
          render();
        });
        observer.observe(host);
        window.addEventListener('scroll', onPageScroll, { capture: true, passive: true });
        fitView();
        revealCap = new Promise((resolve) => setTimeout(resolve, REVEAL_CAP_MS));
        startReveal();
      } catch (error) {
        console.warn('village map failed to start', error);
        failed = true;
      }
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener('scroll', onPageScroll, { capture: true });
      if (smokeTimer) clearInterval(smokeTimer);
      if (zoomSettle) clearTimeout(zoomSettle);
      if (celebrateFrame) cancelAnimationFrame(celebrateFrame);
      app?.destroy(true, { children: true });
      for (const t of textures.values()) if (typeof t !== 'string') t.destroy(true);
      textures.clear();
      snowTexture?.destroy(true);
      snowTexture = null;
      flakeTexture?.destroy(true);
      flakeTexture = null;
      for (const { glow } of lightsCache.values()) glow?.destroy(true);
      lightsCache.clear();
      images.clear();
      snowLayer = null;
      loads.clear();
      app = null;
      world = null;
      groundLayer = backLayer = buildingLayer = frontLayer = fxLayer = smokeLayer = strokeLayer = labelLayer = null;
    };
  });

  // The Yule look (or the developer's ?devTheme=yule) puts the village under snow.
  let winter = $state(false);
  $effect(() => eventLook.subscribe((key) => (winter = key === 'yule')));

  // The time of day (night.ts), re-read every minute; a change of a few
  // percent redraws the ground and the tints, which is cheap once a minute.
  let night = $state(nightNow());
  const dark = $derived(nightTint(night));
  $effect(() => {
    const timer = setInterval(() => {
      const next = nightNow();
      if (Math.abs(next - night) >= 0.02 || (next === 0) !== (night === 0)) night = next;
    }, 60_000);
    return () => clearInterval(timer);
  });

  // Redraw when anything the map shows changes.
  $effect(() => {
    void winter;
    void night;
    void placements;
    void levels;
    void building;
    void editing;
    void selected;
    void marks;
    void drawOrder;
    void placing;
    void pickedPiece;
    void decorating;
    void pathTool;
    noteLevels();
    render();
  });

  // A stroke under the finger redraws only its own layer: rebuilding every
  // building per cell cost frames on a phone and made the drag stutter.
  $effect(() => {
    void stroke;
    untrack(() => {
      if (!shown || !app) return;
      drawStroke();
      app.render();
    });
  });

  // Modul: ONE EDIT MODE (task 139, owner). Arrange and Decorate were two
  // editors the owner kept confusing - decorations could not be moved from
  // Arrange and buildings not from Decorate. One "Edit" now does both:
  // buildings drag freely and are saved together by Done; decorations and
  // paths are written the moment they change, as before.
  function startEdit() {
    if (!layoutQuery.data || editing) return;
    onDeselect?.();
    draft = layoutQuery.data.Buildings.map((b) => ({ ...b }));
    editing = true;
    decorating = true;
    pickedPiece = null;
    placing = null;
  }

  function cancelEdit() {
    draft = null;
    editing = false;
    stopDecorating();
  }

  async function finishEdit() {
    const before = layoutQuery.data?.Buildings ?? [];
    const changed = (draft ?? []).some((d) => {
      const b = before.find((o) => o.BuildingId === d.BuildingId);
      return !b || b.X !== d.X || b.Y !== d.Y;
    });
    if (changed && !(await save())) return;
    cancelEdit();
  }

  const REFUSALS: Record<string, string> = {
    overlap: 'Two buildings would stand on the same tiles.',
    out_of_bounds: 'A building would stand off the map.',
    incomplete: 'The map was missing a building - reload and try again.',
  };

  const DECOR_REFUSALS: Record<string, string> = {
    unknown_kind: 'That decoration is not sold.',
    locked: 'Your Town Hall is too low for that decoration.',
    limit: 'You already own as many of those as you can.',
    gold: 'Not enough gold.',
    not_found: 'That piece is gone - the list has been refreshed.',
    out_of_bounds: 'That spot is off the map.',
    on_building: 'A building stands there.',
    overlap: 'Another decoration stands there.',
  };

  /** One decoration write: the answer's view replaces the cached one, a refusal is said. */
  async function decorWrite(call: () => Promise<VillageDecorationsAnswer | null>): Promise<boolean> {
    decorBusy = true;
    try {
      const answer = await call();
      if (answer) queryClient.setQueryData(queryKeys.villageDecorations, answer.View);
      if (answer?.Refusal) {
        pushLocalNotice(DECOR_REFUSALS[answer.Refusal] ?? 'The decoration did not change.', 'error');
        return false;
      }
      return answer !== null;
    } catch {
      pushLocalNotice('The decoration did not change - try again.', 'error');
      return false;
    } finally {
      decorBusy = false;
    }
  }

  function stopDecorating() {
    pathTool = null;
    stroke = [];
    decorating = false;
    pickedPiece = null;
    placing = null;
  }

  async function claim(kind: string) {
    if (await decorWrite(() => claimDecoration(kind))) play('itemSold');
  }

  async function buy(kind: string) {
    if (await decorWrite(() => buyDecoration(kind))) play('itemSold');
  }

  /** Whether the ghost came from storage (waits for "Place here") or was lifted off the map. */
  let placingFromStore = $state(false);
  /** Starts putting a piece down: from storage the ghost appears in the middle of the map (a tap or a drag moves it). */
  function beginPlacing(pieceId: number, fromStore = true) {
    const piece = pieceById.get(pieceId);
    if (!piece) return;
    pathTool = null;
    const mid = Math.floor(grid / 2 - piece.Size / 2);
    placing = {
      id: piece.Id, kind: piece.Kind, size: piece.Size,
      x: piece.X ?? mid, y: piece.Y ?? mid, rotation: piece.Rotation,
    };
    pickedPiece = null;
    placingFromStore = fromStore;
    if (fromStore) host?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function confirmPlacing() {
    if (!placing) return;
    const { id, x, y, rotation } = placing;
    if (await decorWrite(() => placeDecoration(id, x, y, rotation))) placing = null;
  }

  async function turnPicked() {
    const piece = pickedPiece !== null ? pieceById.get(pickedPiece) : undefined;
    if (!piece || piece.X === null || piece.Y === null) return;
    await decorWrite(() => placeDecoration(piece.Id, piece.X!, piece.Y!, piece.Rotation + 1));
  }

  async function storePicked() {
    if (pickedPiece === null) return;
    const id = pickedPiece;
    if (await decorWrite(() => storeDecoration(id))) pickedPiece = null;
  }

  async function save(): Promise<boolean> {
    if (!draft) return true;
    saving = true;
    try {
      const answer = await saveVillageLayout(draft.map(({ BuildingId, X, Y }) => ({ BuildingId, X, Y })));
      if (answer?.Refusal) {
        pushLocalNotice(REFUSALS[answer.Refusal] ?? 'The village was not rearranged.', 'error');
        return false;
      }
      if (answer) queryClient.setQueryData(queryKeys.villageLayout, answer.Layout);
      // A building moved onto decorations sent them to storage on the server.
      await queryClient.invalidateQueries({ queryKey: queryKeys.villageDecorations });
      return answer !== null;
    } catch {
      pushLocalNotice('The village was not rearranged - try again.', 'error');
      return false;
    } finally {
      saving = false;
    }
  }

  /** A path kind chosen from the shop: the tool is armed and the map brought into view to swipe on. */
  function drawPath(kind: string) {
    placing = null;
    pickedPiece = null;
    pathTool = pathTool?.mode === 'lay' && pathTool.kind === kind ? null : { mode: 'lay', kind };
    if (pathTool) host?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
</script>

<div class="map-wrap" data-testid="village-map" data-bursts={bursts} data-ready={shown} data-night={night.toFixed(2)}>
  <div class="map" bind:this={host} class:editing={editing || decorating} class:shown></div>
  {#if builders && !editing && !decorating}
    <span class="builders-chip" data-testid="village-map-builders" title="Builders at work">
      Builders {builders.busy}/{builders.total}{builders.busy < builders.total ? ' \u00b7 free' : ''}
    </span>
  {/if}
  {#if overlay && anchor}
    {@render overlay(anchor)}
  {/if}
  {#if layoutQuery.isError && layoutQuery.data === undefined}
    <QueryError query={layoutQuery} what="the village map" />
  {/if}
  {#if failed}
    <p class="dim tiny pad">The village map could not start on this device. The list below still works.</p>
  {/if}
  {#if decorating && toolAnchor}
    <!-- Modul: the toolbar stands beside the piece it acts on (task 139): the
         owner never found Turn / Store in the row under the map. -->
    <div class="piece-tools" style="left: {toolAnchor.x}px; top: {toolAnchor.y}px" data-testid="piece-tools">
      {#if placing}
        <button type="button" onclick={() => placing && (placing = { ...placing, rotation: placing.rotation + 1 })} data-testid="decor-turn-ghost">Turn</button>
        <button type="button" onclick={() => (placing = null)} disabled={decorBusy} data-testid="decor-cancel">Cancel</button>
        {#if placingFromStore}
          <button type="button" class="primary" onclick={confirmPlacing} disabled={decorBusy || !ghostFits} data-testid="decor-confirm">Place</button>
        {/if}
      {:else}
        <button type="button" onclick={turnPicked} disabled={decorBusy} data-testid="decor-turn">Turn</button>
        <button type="button" class="danger" onclick={storePicked} disabled={decorBusy} title="Back to storage" data-testid="decor-store">Remove</button>
      {/if}
    </div>
  {/if}
  <div class="map-actions">
    {#if editing}
      <span class="dim tiny hint">
        {#if pathTool}
          Swipe on the map to {pathTool.mode === 'erase' ? 'lift path tiles' : 'lay the path'}; two fingers move the map.
        {:else if placing && placingFromStore}
          Drag it, or tap a tile, then Place.
        {:else}
          Drag buildings and decorations; tap a decoration to turn or remove it.
        {/if}
      </span>
      <button type="button" onclick={cancelEdit} disabled={saving} data-testid="village-map-cancel">Cancel</button>
      <button type="button" class="primary" onclick={finishEdit} disabled={saving || decorBusy} data-testid="village-map-done">Done</button>
    {:else}
      <span class="dim tiny hint">Hold a building or decoration to move it.</span>
      <button type="button" onclick={startEdit} disabled={!decorQuery.data || !layoutQuery.data || failed} data-testid="village-map-edit">
        Edit village
      </button>
    {/if}
  </div>
  {#if decorating && decorQuery.data}
    <div class="path-tools" role="group" aria-label="Paths" data-testid="path-tools">
      <span class="dim tiny">Paths - pick one, then swipe on the map:</span>
      {#each pathKinds as kind (kind.Id)}
        {@const locked = decorQuery.data.TownHall < kind.TownHall}
        <button
          type="button"
          class:primary={pathTool?.mode === 'lay' && pathTool.kind === kind.Id}
          disabled={locked || decorBusy}
          title={locked ? `Town Hall ${kind.TownHall}` : `Swipe on the map to lay ${kind.Name.toLowerCase()} - stored tiles first, then ${formatGold(kind.Gold)} a tile`}
          onclick={() => drawPath(kind.Id)}
          data-testid="path-tool"
          data-kind={kind.Id}>{kind.Name}</button
        >
      {/each}
      <button
        type="button"
        class:primary={pathTool?.mode === 'erase'}
        disabled={decorBusy}
        onclick={() => {
          placing = null;
          pathTool = pathTool?.mode === 'erase' ? null : { mode: 'erase' };
        }}
        data-testid="path-eraser">Eraser</button
      >
    </div>
    <DecorPanel view={decorQuery.data} {gold} busy={decorBusy} onBuy={buy} onPlace={(id) => { pathTool = null; beginPlacing(id); }} onClaim={claim} onDrawPath={drawPath} activePath={pathTool?.mode === 'lay' ? pathTool.kind : null} />
  {/if}
</div>

<style>
  .map-wrap {
    position: relative;
  }
  .map {
    height: clamp(280px, 52vw, 460px);
    border-radius: 10px;
    overflow: hidden;
    background: radial-gradient(ellipse at center, #3d5a2a 0%, #23331a 100%);
    touch-action: none;
  }
  .builders-chip {
    position: absolute;
    top: 0.5rem;
    left: 0.5rem;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    background: rgba(16, 13, 10, 0.72);
    border: 1px solid var(--line);
    color: var(--text);
    font-size: 0.8rem;
    pointer-events: none;
  }
  /* The canvas fades in once its paintings have loaded (see NO PLACEHOLDER FLASH). */
  .map :global(canvas) {
    opacity: 0;
    transition: opacity 0.25s ease-out;
  }
  .map.shown :global(canvas) {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .map :global(canvas) {
      transition: none;
    }
  }
  .map.editing {
    outline: 2px dashed rgba(255, 255, 255, 0.35);
  }
  /* Modul: THE MAP'S OWN ROW (task 139). "Edit village" sat 4 px above the
     first building's Upgrade in the same gilded style, so the two read as one
     stack of buttons. The row is now a band of its own - a rule under it and
     clear space before the list - and its buttons get a thumb's height. */
  .map-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    justify-content: flex-end;
    margin: 0.5rem 0 0.9rem;
    padding-bottom: 0.6rem;
    border-bottom: 1px solid var(--line);
  }
  .map-actions button {
    white-space: nowrap;
    min-height: 44px;
  }
  .map-actions .hint {
    margin-right: auto;
  }
  .piece-tools {
    position: absolute;
    transform: translate(-50%, calc(-100% - 2.5rem));
    display: flex;
    gap: 0.3rem;
    padding: 0.3rem;
    border-radius: 10px;
    background: rgba(16, 13, 10, 0.88);
    border: 1px solid var(--line);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
    z-index: 3;
  }
  .piece-tools button {
    min-height: 2.75rem;
    min-width: 4.5rem;
  }
  .path-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
    margin-top: 0.5rem;
  }
  .path-tools button {
    min-height: 2.75rem;
  }
  .map-actions span {
    flex: 1 1 12rem;
  }
  .pad {
    padding: 0.4rem 0;
  }
</style>
