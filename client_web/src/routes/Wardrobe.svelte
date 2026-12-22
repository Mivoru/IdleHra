<script lang="ts">
  import { aOrAn } from '../lib/ui/format';
  import ChestOpening from '../lib/ui/ChestOpening.svelte';
  import { oddsLine } from '../lib/ui/chestOpening';
  // Task 54: the Wardrobe - open cosmetic chests, and choose the face and the
  // frame other players see. Nothing here adds power.
  //
  // Everything a player owns is the server's answer (GET /api/v1/cosmetics);
  // the catalogue is the server's too. Unowned cosmetics are shown dimmed, so
  // there is a collection to complete rather than an empty list.
  import { onMount } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import Avatar from '../lib/ui/Avatar.svelte';
  import TitlePicker from '../lib/ui/TitlePicker.svelte';
  import {
    COSMETIC_KIND,
    COSMETIC_RESULT_SENTENCES,
    cosmeticKeys,
    equipCosmetic,
    fetchCosmetics,
    loadCosmeticCatalogue,
    openChest,
    unravelSpares,
    buyWithThreads,
    rarityClass,
    type CosmeticCatalogue,
    type CosmeticDefinition,
    type CosmeticsView,
    type OpenedCosmetic,
  } from '../lib/net/cosmetics';
  import { playerState } from '../lib/stores/game';
  import { forgetWorn, requestWorn, wornByPlayer } from '../lib/stores/worn';
  import { noteCosmeticsView } from '../lib/stores/cosmeticChests';
  import QueryError from '../lib/ui/QueryError.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const client = useQueryClient();
  const mine = createQuery(() => ({ queryKey: cosmeticKeys.mine, queryFn: fetchCosmetics }));

  let catalogue = $state<CosmeticCatalogue | null>(null);
  let loadError = $state('');
  onMount(() => {
    loadCosmeticCatalogue()
      .then((c) => (catalogue = c))
      .catch(() => (loadError = 'The wardrobe could not be loaded. Try again in a moment.'));
  });

  const view = $derived(mine.data ?? null);
  $effect(() => noteCosmeticsView(mine.data));
  const selfId = $derived(Number($playerState?.PlayerId ?? 0));
  $effect(() => {
    if (selfId > 0) requestWorn(selfId);
  });
  // Race and sex for the default portrait come from the same lookup other
  // players see, so the preview here is exactly what they get.
  const selfWorn = $derived(selfId > 0 ? ($wornByPlayer.get(selfId)?.worn ?? null) : null);

  let busy = $state(false);
  let message = $state('');
  // The chest being opened on the full-screen stage (ChestOpening.svelte),
  // or 0. The stage sends the open itself, on the third tap.
  let openingRarity = $state(0);
  /** How many the stage opens in one go: 1, or up to 5 from "Open ×5". */
  let openingBatch = $state(1);

  const ownedIds = $derived(new Set((view?.Owned ?? []).filter((o) => !o.IsListed && o.Kind !== COSMETIC_KIND.Chest).map((o) => o.DefinitionId)));
  const copies = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const o of view?.Owned ?? []) {
      if (o.Kind === COSMETIC_KIND.Chest) continue;
      counts.set(o.DefinitionId, (counts.get(o.DefinitionId) ?? 0) + 1);
    }
    return counts;
  });

  function byRarityThenName(a: CosmeticDefinition, b: CosmeticDefinition): number {
    return a.Rarity - b.Rarity || a.Name.localeCompare(b.Name);
  }
  const avatars = $derived((catalogue?.Items ?? []).filter((d) => d.Kind === COSMETIC_KIND.Avatar).sort(byRarityThenName));
  const frames = $derived((catalogue?.Items ?? []).filter((d) => d.Kind === COSMETIC_KIND.Frame).sort(byRarityThenName));
  const rarityNames = $derived(catalogue?.RarityNames ?? ['', 'Common', 'Rare', 'Epic', 'Legendary']);
  const totalChests = $derived((view?.Chests ?? []).reduce((a, b) => a + b, 0));
  const collected = $derived(ownedIds.size);
  const collectable = $derived(avatars.length + frames.length);

  function settle(next: CosmeticsView | null): void {
    if (!next) {
      message = 'The server did not answer. Try again.';
      return;
    }
    client.setQueryData(cosmeticKeys.mine, next);
    message = next.Result && next.Result !== 'Ok' ? (COSMETIC_RESULT_SENTENCES[next.Result] ?? '') : '';
  }

  // Modul: WARDROBE THREADS (owner, 2026-11-15). A duplicate from a chest
  // unravels into threads; spare copies already owned unravel on request; and
  // threads buy a missing chest piece or one of the thread-only frames.
  const threads = $derived(Number(view?.Threads ?? 0));
  const exclusives = $derived(view?.ThreadExclusives ?? []);
  const exclusiveIds = $derived(new Set(exclusives.map((e) => e.Id)));
  const spareCount = $derived.by(() => {
    let n = 0;
    for (const [id, c] of copies) {
      const def = (catalogue?.Items ?? []).find((d) => d.Id === id);
      if (def && !def.Bound && c > 1) n += c - 1;
    }
    return n;
  });

  function priceOf(def: CosmeticDefinition): number {
    const ex = exclusives.find((e) => e.Id === def.Id);
    if (ex) return ex.Price;
    if (def.Bound) return 0;
    return view?.ThreadPrice?.[def.Rarity] ?? 0;
  }

  async function unravel(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const next = await unravelSpares();
      settle(next);
      // Threads results are strings outside CosmeticResult (the server's
      // WardrobeThreads outcomes), so they are read as plain text.
      const result = String(next?.Result ?? '');
      const parts = result.split(':');
      if (parts[0] === 'Unravelled') message = `${parts[1]} spare copies unravelled into ${parts[2]} threads.`;
      else if (result === 'NothingSpare') message = 'You have no spare copies to unravel.';
    } finally {
      busy = false;
    }
  }

  async function buy(def: CosmeticDefinition): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const next = await buyWithThreads(def.Id);
      settle(next);
      const result = String(next?.Result ?? '');
      message = result === 'Ok' ? `${def.Name} is yours.`
        : result === 'NotEnoughThreads' ? `${def.Name} costs ${priceOf(def)} threads.`
        : result === 'AlreadyOwned' ? `You already have ${def.Name}.`
        : result === 'NotForSale' ? `${def.Name} cannot be bought with threads.` : message;
    } finally {
      busy = false;
    }
  }

  // A locked piece: buy it when threads can, otherwise say where it comes from.
  function tapLocked(def: CosmeticDefinition): void {
    const price = priceOf(def);
    if (price > 0 && threads >= price) void buy(def);
    else message = sourceOf(def);
  }

  function open(rarity: number, batch = 1): void {
    if (busy) return;
    message = '';
    openingBatch = batch;
    openingRarity = rarity;
  }

  // Called by the stage on the third tap. A refusal is said on this screen by
  // settle(); the stage only needs to know there is nothing to show.
  async function sendOpen(): Promise<OpenedCosmetic | null> {
    const next = await openChest(openingRarity);
    settle(next);
    return next?.Opened ?? null;
  }

  // Modul: task 109 - a locked tile was a disabled button with the source in a
  // hover title, which a phone never shows. It is tappable now and says where
  // the piece comes from: a chest of its rarity, or - for a Bound piece, which
  // is never in a chest (cosmetics.ts) - the Boss Ascension ladder.
  function sourceOf(def: CosmeticDefinition): string {
    if (exclusiveIds.has(def.Id)) return `${def.Name} is sold only for threads: ${priceOf(def)}. You have ${threads}.`;
    const price = priceOf(def);
    return def.Bound
      ? `${def.Name} is earned elsewhere in the game (the Boss Ascension ladder, a Great Work, an event or the Chronicle), never found in a chest.`
      : `${def.Name} is most likely from ${aOrAn(rarityNames[def.Rarity])} ${rarityNames[def.Rarity]} chest (any chest can give it), from the market, or for ${price} threads - you have ${threads}.`;
  }

  // "×4" said nothing; spare copies are what the cosmetic market sells.
  function copiesNote(id: string): string {
    const n = copies.get(id) ?? 0;
    return n > 1 ? ` - ${n} copies` : '';
  }

  // Owned-only is the view of a player dressing; All is the view of a
  // collector. Defaults to All, which is what the screen always showed.
  let ownedOnly = $state(false);
  const shownAvatars = $derived(ownedOnly ? avatars.filter((d) => ownedIds.has(d.Id)) : avatars);
  const shownFrames = $derived((ownedOnly ? frames.filter((d) => ownedIds.has(d.Id)) : frames).filter((d) => !exclusiveIds.has(d.Id)));

  async function wear(kind: number, id: string | null): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      settle(await equipCosmetic(kind, id));
      if (selfId > 0) forgetWorn(selfId);
    } finally {
      busy = false;
    }
  }
</script>

<section class="wardrobe">
  <ScreenBanner art="banner_wardrobe" line="Every face has a story to wear." />
  <header class="panel head">
    <Avatar
      avatarId={view?.EquippedAvatarId ?? null}
      frameId={view?.EquippedFrameId ?? null}
      raceId={selfWorn?.RaceId ?? 0}
      female={selfWorn?.IsFemale ?? false}
      size="lg"
    />
    <div>
      <h1>Wardrobe</h1>
      <p class="dim">
        Your face, frame and title, as other players see them in chat, on the boards and in your profile.
        Nothing here makes you stronger.
      </p>
      {#if catalogue}
        <p class="dim small">
          Collected {collected} of {collectable}.
          <label class="owned-toggle">
            <input type="checkbox" bind:checked={ownedOnly} data-testid="wardrobe-owned-only" />
            Owned only
          </label>
        </p>
      {/if}
    </div>
  </header>

  {#if loadError}
    <p class="error">{loadError}</p>
  {/if}
  {#if mine.isError && mine.data === undefined}
    <!-- Modul: without this the chests read 0 and nothing reads as owned -
         a wardrobe that looks emptied rather than one that did not load. -->
    <QueryError query={mine} what="your cosmetics" />
  {/if}
  {#if message}
    <p class="notice" role="status">{message}</p>
  {/if}

  <TitlePicker onchange={() => selfId > 0 && forgetWorn(selfId)} />

  <section class="panel threads" data-testid="wardrobe-threads">
    <h2>Threads <span class="count thread-count" data-testid="threads-balance">{threads}</span></h2>
    <p class="dim small">
      A piece you already own unravels into threads instead of a copy
      (Common {view?.ThreadsPerDuplicate?.[1] ?? 1}, Rare {view?.ThreadsPerDuplicate?.[2] ?? 3}, Epic {view?.ThreadsPerDuplicate?.[3] ?? 10}, Legendary {view?.ThreadsPerDuplicate?.[4] ?? 30}).
      Tap a locked piece to buy it, or take one of Mokosh's frames below - sold only for threads.
    </p>
    {#if spareCount > 0}
      <button onclick={unravel} disabled={busy} data-testid="unravel-spares">Unravel {spareCount} spare copies</button>
    {/if}
    {#if exclusives.length > 0}
      <div class="collection exclusive-row">
        {#each exclusives as ex (ex.Id)}
          {@const def = (catalogue?.Items ?? []).find((d) => d.Id === ex.Id)}
          {@const owned = ownedIds.has(ex.Id)}
          {#if def}
            <button
              class="tile {rarityClass(def.Rarity)}"
              class:locked={!owned}
              class:worn={view?.EquippedFrameId === def.Id}
              disabled={busy}
              onclick={() => (owned ? wear(COSMETIC_KIND.Frame, def.Id) : buy(def))}
              data-testid="exclusive-{def.Id}"
              title={owned ? `Wear ${def.Name}` : `${def.Name} - ${ex.Price} threads`}
            >
              <Avatar avatarId={view?.EquippedAvatarId ?? null} frameId={def.Id} raceId={selfWorn?.RaceId ?? 0} female={selfWorn?.IsFemale ?? false} size="tile" />
              <span class="tile-name">{def.Name}</span>
              <span class="tile-rarity">{owned ? 'Owned' : `${ex.Price} threads`}</span>
            </button>
          {/if}
        {/each}
      </div>
    {/if}
  </section>

  <section class="panel chests">
    <h2>Chests {#if totalChests > 0}<span class="count">{totalChests}</span>{/if}</h2>
    <p class="dim small">
      One every {catalogue?.LevelsPerChest ?? 5} levels, and a rare drop from any monster. A chest
      gives an avatar or a frame - the rarer the chest, the better the odds.
    </p>
    <!-- Four cards reading "0" were the first thing on the screen for most
         players. With nothing to open, the sentence above is all there is. -->
    {#if view && totalChests === 0}
      <p class="dim small" data-testid="no-chests">You have no chests to open yet.</p>
    {:else}
    <div class="chest-row">
      {#each [1, 2, 3, 4] as rarity}
        {@const count = view?.Chests[rarity] ?? 0}
        <div class="chest {rarityClass(rarity)}" class:has={count > 0}>
          <span class="chest-name">{rarityNames[rarity]}</span>
          <span class="chest-count">{count}</span>
          {#if catalogue?.ChestContentPermille?.[rarity]}
            <span class="chest-odds" data-testid="chest-odds-{rarity}">{oddsLine(catalogue.ChestContentPermille[rarity], rarityNames)}</span>
          {/if}
          <!-- Owner, 2026-10-28: Open and Open ×N side by side, smaller. -->
          <span class="open-row">
            <button disabled={busy || count === 0} onclick={() => open(rarity)} data-testid="open-chest-{rarity}">Open</button>
            {#if count >= 2}
              <button class="open-five" disabled={busy} onclick={() => open(rarity, Math.min(5, count))} data-testid="open-five-{rarity}">
                ×{Math.min(5, count)}
              </button>
            {/if}
          </span>
        </div>
      {/each}
    </div>
    {/if}

    {#if openingRarity > 0}
      <ChestOpening
        chestRarity={openingRarity}
        remaining={view?.Chests[openingRarity] ?? 0}
        {rarityNames}
        odds={catalogue?.ChestContentPermille?.[openingRarity]}
        equippedAvatarId={view?.EquippedAvatarId ?? null}
        equippedFrameId={view?.EquippedFrameId ?? null}
        raceId={selfWorn?.RaceId ?? 0}
        female={selfWorn?.IsFemale ?? false}
        open={sendOpen}
        batch={openingBatch}
        onWear={(o) => wear(o.Kind, o.DefinitionId)}
        onClose={() => (openingRarity = 0)}
      />
    {/if}
  </section>

  <section class="panel">
    <h2>Avatars</h2>
    <div class="collection">
      <button
        class="tile"
        class:worn={!view?.EquippedAvatarId}
        disabled={busy}
        onclick={() => wear(COSMETIC_KIND.Avatar, null)}
        data-testid="avatar-default"
      >
        <Avatar avatarId={null} frameId={null} raceId={selfWorn?.RaceId ?? 0} female={selfWorn?.IsFemale ?? false} size="tile" />
        <span class="tile-name">Your race</span>
        <span class="tile-rarity dim">Default</span>
      </button>
      {#each shownAvatars as def (def.Id)}
        {@const owned = ownedIds.has(def.Id)}
        <button
          class="tile {rarityClass(def.Rarity)}"
          class:locked={!owned}
          class:worn={view?.EquippedAvatarId === def.Id}
          aria-disabled={!owned}
          disabled={busy}
          onclick={() => (owned ? wear(COSMETIC_KIND.Avatar, def.Id) : tapLocked(def))}
          data-testid="avatar-{def.Id}"
          title={owned ? `Wear ${def.Name}` : `${def.Name} - from ${aOrAn(rarityNames[def.Rarity])} ${rarityNames[def.Rarity]} chest`}
        >
          <Avatar avatarId={def.Id} frameId={null} size="tile" />
          <span class="tile-name">{def.Name}</span>
          <span class="tile-rarity">{rarityNames[def.Rarity]}{copiesNote(def.Id)}</span>
        </button>
      {/each}
    </div>
  </section>

  <section class="panel">
    <h2>Frames</h2>
    <div class="collection">
      <button
        class="tile"
        class:worn={!view?.EquippedFrameId}
        disabled={busy}
        onclick={() => wear(COSMETIC_KIND.Frame, null)}
        data-testid="frame-default"
      >
        <Avatar avatarId={view?.EquippedAvatarId ?? null} frameId={null} raceId={selfWorn?.RaceId ?? 0} female={selfWorn?.IsFemale ?? false} size="tile" />
        <span class="tile-name">No frame</span>
        <span class="tile-rarity dim">Default</span>
      </button>
      {#each shownFrames as def (def.Id)}
        {@const owned = ownedIds.has(def.Id)}
        <button
          class="tile {rarityClass(def.Rarity)}"
          class:locked={!owned}
          class:worn={view?.EquippedFrameId === def.Id}
          aria-disabled={!owned}
          disabled={busy}
          onclick={() => (owned ? wear(COSMETIC_KIND.Frame, def.Id) : tapLocked(def))}
          data-testid="frame-{def.Id}"
          title={owned ? `Wear ${def.Name}` : `${def.Name} - from ${aOrAn(rarityNames[def.Rarity])} ${rarityNames[def.Rarity]} chest`}
        >
          <Avatar avatarId={view?.EquippedAvatarId ?? null} frameId={def.Id} raceId={selfWorn?.RaceId ?? 0} female={selfWorn?.IsFemale ?? false} size="tile" />
          <span class="tile-name">{def.Name}</span>
          <span class="tile-rarity">{rarityNames[def.Rarity]}{copiesNote(def.Id)}</span>
        </button>
      {/each}
    </div>
  </section>
</section>

<style>
  .wardrobe {
    display: grid;
    gap: 1rem;
  }

  .head {
    display: flex;
    gap: 1rem;
    align-items: center;
  }

  /* Task 138 (audit C-29): the size of every other screen's panel title.
     The browser's default h1 (2em) made Wardrobe the one screen whose title
     was twice the size of everyone else's. */
  .head h1 {
    margin: 0 0 0.25rem;
    font-size: var(--fs-lg);
  }

  .head p {
    margin: 0 0 0.25rem;
  }

  .notice {
    margin: 0;
    color: var(--warn);
  }

  .thread-count {
    color: var(--accent);
  }

  .exclusive-row {
    margin-top: 0.6rem;
  }

  .panel h2 {
    margin: 0 0 0.4rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .count {
    font-size: 0.8rem;
    padding: 0 0.45rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
  }

  /* The four words are item-tier words, so they take the item tiers'
     colours (app.css --rarity-common..legendary, task 138 D3). */
  .common {
    --c: var(--rarity-common);
  }
  .rare {
    --c: var(--rarity-rare);
  }
  .epic {
    --c: var(--rarity-epic);
  }
  .legendary {
    --c: var(--rarity-legendary);
  }

  .chest-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .open-row {
    display: flex;
    gap: 0.3rem;
    justify-content: center;
  }

  .open-row button {
    padding: 0 0.6rem;
    font-size: 0.82rem;
    min-width: 0;
  }

  /* The short "×5" label left it 37px wide - under the 44px thumb floor
     check:touch measures at 390px (audit 2026-11-02). */
  .open-row .open-five {
    min-width: 2.75rem;
  }

  .chest {
    display: grid;
    gap: 0.3rem;
    justify-items: center;
    padding: 0.6rem;
    border: 1px solid color-mix(in srgb, var(--c) 45%, transparent);
    border-radius: 8px;
    opacity: 0.6;
  }

  .chest.has {
    opacity: 1;
    background: color-mix(in srgb, var(--c) 10%, transparent);
  }

  .chest-name {
    color: var(--c);
    font-weight: 600;
  }

  .chest-odds {
    font-size: var(--fs-xs);
    line-height: 1.3;
    color: var(--text-dim);
    text-align: center;
  }

  .chest-count {
    font-size: 1.3rem;
    font-variant-numeric: tabular-nums;
  }

  .reveal {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 0.75rem;
    padding: 0.6rem 0.75rem;
    border-left: 3px solid var(--c);
    background: color-mix(in srgb, var(--c) 12%, transparent);
  }

  .reveal div {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .reveal button {
    flex-shrink: 0;
  }

  /* Not `.grid`: app.css turns every .grid into one column on a phone, and a
     collection of 41 tiles in one column is a very long scroll. */
  .collection {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: 0.5rem;
  }

  .tile {
    display: grid;
    justify-items: center;
    gap: 0.2rem;
    padding: 0.5rem 0.25rem;
    min-height: 44px;
    border: 1px solid color-mix(in srgb, var(--c, #666) 40%, transparent);
    border-radius: 8px;
    background: transparent;
    text-align: center;
  }

  .tile.worn {
    border-color: var(--c, var(--accent));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--c, var(--accent)) 60%, transparent);
  }

  /* Dimmed but still coloured, so an unowned piece shows what it would be.
     The picture dims, not the whole tile: a faded rarity label was unreadable. */
  .tile.locked > :global(:not(.tile-rarity)) {
    opacity: 0.5;
    filter: grayscale(0.45);
  }

  .owned-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    margin-left: 0.6rem;
    cursor: pointer;
  }

  .tile-name {
    /* Room under a painted frame's lower ornaments (2026-11-15). */
    margin-top: 0.5rem;
    font-size: 0.8rem;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .tile-rarity {
    font-size: var(--fs-xs);
    color: var(--c, var(--text-dim));
  }
</style>
