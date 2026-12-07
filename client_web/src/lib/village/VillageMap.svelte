<script lang="ts">
  // Modul: THE VILLAGE MAP (2026-12-07, prototype). A 2.5D view of the same
  // village the list below shows: the server's layout (where each building
  // stands, /api/v1/village/layout), the snapshot's levels, and the builders'
  // running upgrades. Tap a building to jump to its row; "Arrange" lets the
  // player drag buildings to other tiles and save. A building with painted art
  // (art.ts) is drawn as its sprite for the stage its level shows; the rest are
  // coloured iso blocks sized by footprint that grow with the four stages, so
  // the map reads correctly while the art lands one building at a time.
  //
  // PixiJS is imported inside onMount, so its ~450 kB is fetched only when
  // the Village screen opens, and nothing animates on a ticker: the map renders
  // when something changed (and once a second while an upgrade runs), which
  // keeps the main thread idle on a phone.
  import { onMount } from 'svelte';
  import type { Application, Container, Graphics, FederatedPointerEvent, Texture } from 'pixi.js';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { queryKeys, fetchVillageLayout, saveVillageLayout } from '../net/rest';
  import { pushLocalNotice } from '../stores/game';
  import QueryError from '../ui/QueryError.svelte';
  import { TILE_W, fits, paintOrder, stageOf, toGrid, toScreen, type Placement } from './iso';
  import { VILLAGE_ART, artUrl } from './art';

  interface Props {
    /** Current level of every building, by id. */
    levels: Record<number, number>;
    /** Highest level each building can ever reach, by id (the four looks spread over it). */
    maxLevels: Record<number, number>;
    names: Record<number, string>;
    /** Upgrades running now: building id to progress 0..1. */
    building: Record<number, number>;
    onSelect: (buildingId: number) => void;
  }
  let { levels, maxLevels, names, building, onSelect }: Props = $props();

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

  let host: HTMLDivElement;
  let pixi: typeof import('./pixi') | null = null;
  let app: Application | null = null;
  let world: Container | null = null;
  let failed = $state(false);

  // One colour per building until the art lands, so blocks are told apart.
  const HUES: Record<number, number> = {
    9: 0xc9a227, 10: 0x8d6e63, 1: 0xb5523b, 2: 0x6d8f4e, 3: 0xc27c9e,
    5: 0x7a5c3a, 7: 0x6f7c8a, 8: 0x9c7f4f, 11: 0x6a7fc0,
  };

  // Painted stages, loaded on first sight. Until a picture arrives (or if it
  // fails) the building is drawn as its block, so the map never waits on art.
  const textures = new Map<string, Texture | 'loading' | 'failed'>();
  function textureFor(url: string): Texture | null {
    const known = textures.get(url);
    if (known && known !== 'loading' && known !== 'failed') return known;
    if (!known && pixi) {
      textures.set(url, 'loading');
      const image = new Image();
      image.src = url;
      image
        .decode()
        .then(() => {
          if (!pixi) return;
          textures.set(url, pixi.Texture.from(image));
          render();
        })
        .catch(() => textures.set(url, 'failed'));
    }
    return null;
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

  function drawGround(g: Graphics) {
    const c = corners({ X: 0, Y: 0, Size: grid });
    g.poly([c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y]).fill({ color: 0x5f7f3a });
    if (editing) {
      for (let i = 0; i <= grid; i++) {
        const a = toScreen(i, 0), b = toScreen(i, grid), d = toScreen(0, i), e = toScreen(grid, i);
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).moveTo(d.x, d.y).lineTo(e.x, e.y);
      }
      g.stroke({ width: 1, color: 0xffffff, alpha: 0.18 });
    }
  }

  // Drag state, outside $state: it changes every pointer move.
  let dragging: { id: number; grabX: number; grabY: number; from: Placement } | null = null;
  let panning: { x: number; y: number } | null = null;
  /** How far the pointer travelled since it went down - a pan is not a tap. */
  let travelled = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchStart: { distance: number; scale: number } | null = null;

  function render() {
    if (!pixi || !app || !world) return;
    const { Graphics: G, Text: T, Container: C, Sprite: S } = pixi;
    world.removeChildren().forEach((child) => child.destroy({ children: true }));

    const ground = new G();
    drawGround(ground);
    world.addChild(ground);

    const sorted = paintOrder(placements);
    for (const p of sorted) {
      const level = levels[p.BuildingId] ?? 0;
      const stage = stageOf(level, maxLevels[p.BuildingId] ?? 20);
      const c = corners(p);
      const node = new C();
      node.eventMode = 'static';
      node.cursor = editing ? 'grab' : 'pointer';
      const g = new G();

      // The footprint: dirt, and green or red under a building being moved.
      const moving = dragging?.id === p.BuildingId;
      const ok = fits(grid, placements, p);
      g.poly([c.top.x, c.top.y, c.right.x, c.right.y, c.bottom.x, c.bottom.y, c.left.x, c.left.y]).fill({
        color: moving ? (ok ? 0x4caf50 : 0xe53935) : 0x7b6345,
        alpha: moving ? 0.7 : 0.9,
      });

      const color = HUES[p.BuildingId] ?? 0x999999;
      const height = stage === 0 ? 0 : 14 + stage * 16 + p.Size * 6;
      const art = VILLAGE_ART[p.BuildingId];
      const texture = art && stage !== 0 ? textureFor(artUrl(art, stage)) : null;
      let spriteTop: number | null = null;
      if (art && texture) {
        // The block's volume stays as an invisible hit shape: a sprite's hit
        // box is its whole frame, transparent corners included, which would
        // steal taps meant for the neighbours behind it.
        const ic = corners({ X: p.X + 0.18, Y: p.Y + 0.18, Size: p.Size - 0.36 });
        g.poly([
          ic.left.x, ic.left.y, ic.bottom.x, ic.bottom.y, ic.right.x, ic.right.y,
          ic.right.x, ic.right.y - height * 1.6, ic.top.x, ic.top.y - height * 1.6, ic.left.x, ic.left.y - height * 1.6,
        ]).fill({ color: 0x000000, alpha: 0.001 });
        const sprite = new S(texture);
        sprite.anchor.set(art.anchorX / art.width, art.anchorY / art.height);
        const centre = toScreen(p.X + p.Size / 2, p.Y + p.Size / 2);
        sprite.position.set(centre.x, centre.y);
        sprite.eventMode = 'none';
        if (moving) sprite.alpha = 0.8;
        node.addChild(g, sprite);
        spriteTop = centre.y - art.anchorY + (stage !== 0 ? art.tops[stage - 1] : 0);
      } else if (height > 0) {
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

      // Scaffolding and a progress bar on a building under construction.
      const progress = building[p.BuildingId];
      const topY = spriteTop ?? c.top.y - height;
      // Over a sprite the scaffolding needs its own layer: `g` holds the
      // footprint, which must stay UNDER the painting.
      const fx = spriteTop !== null ? new G() : g;
      if (progress !== undefined) {
        const poles = [c.left, c.bottom, c.right];
        for (const pole of poles) fx.moveTo(pole.x, pole.y).lineTo(pole.x, pole.y - height - 18);
        fx.moveTo(c.left.x, c.left.y - height - 10).lineTo(c.bottom.x, c.bottom.y - height - 10)
          .lineTo(c.right.x, c.right.y - height - 10);
        fx.stroke({ width: 3, color: 0xd9b26f });
        const barW = TILE_W * 0.9;
        fx.roundRect(c.top.x - barW / 2, topY - 34, barW, 8, 4).fill({ color: 0x000000, alpha: 0.55 });
        fx.roundRect(c.top.x - barW / 2, topY - 34, barW * Math.max(0.03, progress), 8, 4).fill({ color: 0xf2c94c });
      }
      if (!node.children.includes(g)) node.addChild(g);
      if (fx !== g) node.addChild(fx);

      const label = new T({
        text: `${names[p.BuildingId] ?? p.BuildingId} ${level > 0 ? level : ''}`.trim(),
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 15, fill: 0xffffff, stroke: { color: 0x000000, width: 3 } },
      });
      label.anchor.set(0.5, 1);
      // Labels keep their size on screen whatever the zoom, or a phone's
      // fitted view shrinks them to unreadable specks.
      label.scale.set(1 / world.scale.x);
      label.position.set(c.top.x, topY - (progress !== undefined ? 40 : 6) / world.scale.x);
      node.addChild(label);

      node.on('pointerdown', (event: FederatedPointerEvent) => startDrag(event, p));
      node.on('pointertap', () => {
        if (!editing && travelled < 8) onSelect(p.BuildingId);
      });
      world.addChild(node);
    }
    app.render();
  }

  function worldPoint(event: FederatedPointerEvent) {
    return world!.toLocal(event.global);
  }

  function startDrag(event: FederatedPointerEvent, p: Placement) {
    if (!editing) return;
    event.stopPropagation();
    const at = worldPoint(event);
    const g = toGrid(at.x, at.y);
    dragging = { id: p.BuildingId, grabX: g.gx - p.X, grabY: g.gy - p.Y, from: { ...p } };
    render();
  }

  function onStageDown(event: FederatedPointerEvent) {
    pointers.set(event.pointerId, { x: event.global.x, y: event.global.y });
    travelled = 0;
    if (pointers.size === 2 && world) {
      const [a, b] = [...pointers.values()];
      pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: world.scale.x };
      panning = null;
      // A pinch is never a tap, even when both fingers lift off one building.
      travelled = Infinity;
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
      panning = { x: event.global.x, y: event.global.y };
      app.render();
    }
  }

  function onStageUp(event: FederatedPointerEvent) {
    pointers.delete(event.pointerId);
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

  function zoomTo(scale: number, cx: number, cy: number) {
    if (!world || !app) return;
    const next = Math.max(0.15, Math.min(1.6, scale));
    const before = world.toLocal({ x: cx, y: cy });
    world.scale.set(next);
    const after = world.toGlobal(before);
    world.position.x += cx - after.x;
    world.position.y += cy - after.y;
    render();
  }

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
    const scale = Math.max(0.15, Math.min(1.2, app.screen.width / (maxX - minX), app.screen.height / (maxY - minY)));
    world.scale.set(scale);
    world.position.set(
      app.screen.width / 2 - ((minX + maxX) / 2) * scale,
      app.screen.height / 2 - ((minY + maxY) / 2) * scale,
    );
  }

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
        instance.stage.eventMode = 'static';
        instance.stage.hitArea = instance.screen;
        instance.stage.on('pointerdown', onStageDown);
        instance.stage.on('globalpointermove', onStageMove);
        instance.stage.on('pointerup', onStageUp);
        instance.stage.on('pointerupoutside', onStageUp);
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
        fitView();
        render();
      } catch (error) {
        console.warn('village map failed to start', error);
        failed = true;
      }
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
      app?.destroy(true, { children: true });
      for (const t of textures.values()) if (typeof t !== 'string') t.destroy(true);
      textures.clear();
      app = null;
      world = null;
    };
  });

  // Redraw when anything the map shows changes.
  $effect(() => {
    void placements;
    void levels;
    void building;
    void editing;
    render();
  });

  function startEditing() {
    if (!layoutQuery.data) return;
    draft = layoutQuery.data.Buildings.map((b) => ({ ...b }));
    editing = true;
  }

  function cancelEditing() {
    draft = null;
    editing = false;
  }

  const REFUSALS: Record<string, string> = {
    overlap: 'Two buildings would stand on the same tiles.',
    out_of_bounds: 'A building would stand off the map.',
    incomplete: 'The map was missing a building - reload and try again.',
  };

  async function save() {
    if (!draft) return;
    saving = true;
    try {
      const answer = await saveVillageLayout(draft.map(({ BuildingId, X, Y }) => ({ BuildingId, X, Y })));
      if (answer?.Refusal) {
        pushLocalNotice(REFUSALS[answer.Refusal] ?? 'The village was not rearranged.', 'error');
        return;
      }
      if (answer) queryClient.setQueryData(queryKeys.villageLayout, answer.Layout);
      draft = null;
      editing = false;
    } catch {
      pushLocalNotice('The village was not rearranged - try again.', 'error');
    } finally {
      saving = false;
    }
  }
</script>

<div class="map-wrap" data-testid="village-map">
  <div class="map" bind:this={host} class:editing></div>
  {#if layoutQuery.isError && layoutQuery.data === undefined}
    <QueryError query={layoutQuery} what="the village map" />
  {/if}
  {#if failed}
    <p class="dim tiny pad">The village map could not start on this device. The list below still works.</p>
  {/if}
  <div class="map-actions">
    {#if editing}
      <span class="dim tiny">Drag a building to a free spot.</span>
      <button type="button" onclick={cancelEditing} disabled={saving}>Cancel</button>
      <button type="button" class="primary" onclick={save} disabled={saving} data-testid="village-map-save">Save</button>
    {:else}
      <button type="button" onclick={startEditing} disabled={!layoutQuery.data || failed} data-testid="village-map-arrange">
        Arrange
      </button>
    {/if}
  </div>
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
  .map.editing {
    outline: 2px dashed rgba(255, 255, 255, 0.35);
  }
  .map-actions {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: flex-end;
    margin-top: 0.4rem;
  }
  .pad {
    padding: 0.4rem 0;
  }
</style>
