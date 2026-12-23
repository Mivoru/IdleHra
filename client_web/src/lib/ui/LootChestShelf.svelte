<script lang="ts">
  // Modul: LOOT CHESTS ON THE CHEST SCREEN (CHESTS_DUNGEONS_DIAMONDS.md
  // section 1). Earned only - the Deep's new weekly floors from 10 and a
  // regional boss's first clear - and they stack, so the shelf shows a count
  // per tier and opens one or five. The server rolls and grants; this shows
  // what came out. The odds are the server's own lines, published here as the
  // cosmetic chests publish theirs.
  //
  // The opening is ChestStage: three automatic shakes while the request is in
  // flight, then the burst once the answer is back - the chest never opens on
  // a result the server has not given.
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { queryKeys, fetchLootChests, openLootChests, type OpenedLootChest } from '../net/rest';
  import { prettifyBaseId } from '../net/content';
  import { formatGold, formatNumber } from './format';
  import ChestStage from './ChestStage.svelte';
  import ItemIcon from './ItemIcon.svelte';
  import { rarityColor } from './rarity';
  import { isRareMaterial } from './wikiData';
  import { ticketIconForName } from './dungeonTickets';
  import Modal from './Modal.svelte';
  import { play } from './audio';
  import { invalidateOwnedItems } from '../net/queryClient';

  const client = useQueryClient();
  /** LootChestEngine.OpenAsync's cap per request. */
  const PER_REQUEST = 10;
  const shelf = createQuery(() => ({ queryKey: queryKeys.lootChests, queryFn: fetchLootChests }));

  let stageTier = $state(0);
  let taps = $state(0);
  let opened = $state(false);
  let results = $state<OpenedLootChest[]>([]);
  let error = $state<string | null>(null);
  let showOdds = $state<number | null>(null);

  const owned = $derived((shelf.data?.Chests ?? []).filter((c) => c.Count > 0));

  async function open(tier: number, count: number): Promise<void> {
    error = null;
    results = [];
    opened = false;
    taps = 0;
    stageTier = tier;
    const shakes = (async () => {
      for (let i = 1; i <= 3; i++) {
        taps = i;
        await new Promise((r) => setTimeout(r, 520));
      }
    })();
    try {
      // Modul: OPEN ALL (2026-11-19). Nav pays a chest for every new depth, so
      // a shelf can hold dozens; five at a time was a chore. The server opens
      // at most PER_REQUEST a call, so "all" is calls in a row, stopping at the
      // first that finds nothing - every chest opened is already granted, and
      // the ones not reached stay on the shelf.
      const first = Math.min(count, PER_REQUEST);
      const [res] = await Promise.all([openLootChests(tier, first), shakes]);
      let last = res;
      const all = res.Result === 'Ok' ? [...res.Opened] : [];
      for (let left = count - first; left > 0 && last.Result === 'Ok'; left -= PER_REQUEST) {
        last = await openLootChests(tier, Math.min(left, PER_REQUEST));
        if (last.Result === 'Ok') all.push(...last.Opened);
      }
      if (all.length === 0) {
        error = 'There was no chest of that kind left to open.';
        stageTier = 0;
      } else {
        results = all;
        opened = true;
        // The lid's sound by the chest's tier (1 Common ... 4 Legendary). Loot
        // chests opened in silence until 2026-10-31.
        play(tier >= 4 ? 'chestOpenLegendary' : tier === 3 ? 'chestOpenEpic' : 'chestOpenRare');
      }
      client.setQueryData(queryKeys.lootChests, (old: typeof shelf.data) => (old ? { ...old, Chests: last.Chests } : old));
      invalidateOwnedItems(client);
    } catch {
      error = 'The chest would not open. Try again in a moment.';
      stageTier = 0;
    }
  }

  function close(): void {
    stageTier = 0;
    results = [];
  }

  // The best pieces first; a big haul lists the top ones and counts the rest.
  const PIECES_SHOWN = 8;
  const pieces = $derived(results.filter((r) => r.Piece).sort((a, b) => b.Piece!.QualityTier - a.Piece!.QualityTier));
  const totalGold = $derived(results.reduce((a, r) => a + r.Gold, 0));
  const totalDiamonds = $derived(results.reduce((a, r) => a + r.Diamonds, 0));
  const tickets = $derived(results.map((r) => r.DungeonTicket ?? '').filter((t) => t !== ''));
  const upgraded = $derived(results.filter((r) => r.Upgraded).length);
  const materials = $derived.by(() => {
    const sum = new Map<string, number>();
    for (const r of results) for (const m of r.Materials) sum.set(m.ItemId, (sum.get(m.ItemId) ?? 0) + m.Quantity);
    return [...sum.entries()];
  });
</script>

{#if shelf.isError}
  <p class="dim tiny" role="alert">Your loot chests could not be loaded. They are safe - try again in a moment.</p>
{/if}
{#if owned.length > 0 || stageTier > 0}
  <section class="shelf panel" data-testid="loot-chest-shelf" aria-label="Loot chests">
    <h2>Loot chests</h2>
    <ul class="tiers">
      {#each owned as chest (chest.Tier)}
        <li class="tier" data-testid={`loot-chest-${chest.Tier}`}>
          <img src={`/chest/stage/loot-${['', 'common', 'rare', 'epic', 'legendary'][chest.Tier]}-closed.webp`} alt="" />
          <div class="meta">
            <strong>{chest.Name}</strong>
            <span class="dim">×{chest.Count}</span>
          </div>
          <div class="actions">
            <button class="primary" disabled={stageTier > 0} onclick={() => open(chest.Tier, 1)} data-testid={`loot-chest-open-${chest.Tier}`}>Open</button>
            {#if chest.Count > 1}
              <button disabled={stageTier > 0} onclick={() => open(chest.Tier, Math.min(5, chest.Count))}>Open ×{Math.min(5, chest.Count)}</button>
            {/if}
            {#if chest.Count > 5}
              <button disabled={stageTier > 0} onclick={() => open(chest.Tier, chest.Count)} data-testid={`loot-chest-open-all-${chest.Tier}`}>Open all ×{chest.Count}</button>
            {/if}
            <button class="link" onclick={() => (showOdds = showOdds === chest.Tier ? null : chest.Tier)}>Odds</button>
          </div>
          {#if showOdds === chest.Tier}
            <!-- Task 138 (audit C-30): a table, not a bullet paragraph. Each
                 server line is "what: chance", split at its first colon; a
                 line without one keeps the whole text in the first cell. -->
            <table class="odds" data-testid={`loot-chest-odds-${chest.Tier}`}>
              <tbody>
                {#each chest.Odds as line}
                  {@const at = line.indexOf(':')}
                  <tr>
                    <th scope="row">{at > 0 ? line.slice(0, at) : line}</th>
                    <td>{at > 0 ? line.slice(at + 1).trim() : ''}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        </li>
      {/each}
    </ul>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

{#if stageTier > 0}
  <!-- The chest cannot be closed while it opens: onClose exists only once
       the server has answered and the reveal is on screen. -->
  <Modal label="Opening a loot chest" onClose={opened ? close : undefined} width="28rem" layout="block" testid="loot-chest-dialog">
    <div class="stage-wrap">
      <ChestStage art="loot" rarity={stageTier} {taps} {opened} />
    </div>
    {#if opened}
      <div class="reveal panel" data-testid="loot-chest-reveal">
        <h3>{results.length > 1 ? `${results.length} chests opened` : 'Chest opened'}</h3>
        <!-- Modul: EACH LINE IN ITS OWN COLOUR (owner, 2026-10-31: "everything
             is white"). Gold and diamonds in their wallet colours, a rare
             material in the Rare colour, a piece in its rarity's colour - so
             the best line of a five-chest haul is found without reading. -->
        <ul>
          {#if totalGold > 0}<li class="gold headline" data-kind="gold">{formatGold(totalGold)}</li>{/if}
          {#if totalDiamonds > 0}<li class="diamonds headline" data-kind="diamonds">{formatNumber(totalDiamonds)} diamonds</li>{/if}
          {#if upgraded > 0}<li class="diamonds" data-kind="upgraded">Inheritance: {upgraded === 1 ? 'a chest' : `${upgraded} chests`} opened one tier higher</li>{/if}
          <!-- Gear before materials: a piece is the line a player opens a chest
               hoping for, so it comes straight after the money. -->
          {#each pieces.slice(0, PIECES_SHOWN) as r}
            <li class="piece" data-kind="piece" style={`--line: ${rarityColor(r.Piece!.QualityTier)}`}>
              <ItemIcon baseItemId={r.Piece!.BaseItemId} name={prettifyBaseId(r.Piece!.BaseItemId)} qualityTier={r.Piece!.QualityTier} size="sm" />
              <span>{r.Piece!.RarityName} {prettifyBaseId(r.Piece!.BaseItemId)}</span>
            </li>
          {/each}
          {#if pieces.length > PIECES_SHOWN}
            <li class="dim" data-kind="more-pieces">and {pieces.length - PIECES_SHOWN} more pieces - all in your Village Chest</li>
          {/if}
          {#each tickets as t, i (i)}<li data-kind="ticket">{#if ticketIconForName(t)}<img class="ticket" src={ticketIconForName(t)} alt="" width="24" height="24" />{/if}A dungeon ticket for {t}</li>{/each}
          {#each materials as [item, qty]}
            <li class="mat" class:rare={isRareMaterial(item)} data-kind={isRareMaterial(item) ? 'rare-material' : 'material'}>
              <ItemIcon baseItemId={item} name={prettifyBaseId(item)} size="sm" />
              <span>{formatNumber(qty)} × {prettifyBaseId(item)}</span>
            </li>
          {/each}
        </ul>
        <button class="primary" onclick={close} data-testid="loot-chest-collect">Collect</button>
      </div>
    {/if}
  </Modal>
{/if}

<style>
  .shelf { margin-bottom: 1rem; }
  .shelf h2 { margin: 0 0 8px; font-size: 1rem; }
  .tiers { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  /* Modul: a wrapping row, not a grid with an `auto` actions column. With
     "Open all" the buttons claimed the whole width and squeezed the name
     column to one letter, so "Bronze" and "Ancient" read downwards on a
     phone (owner, 2026-11-19). The name keeps its width now and the buttons
     drop under it when they do not fit. */
  .tier { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .tier img { flex: none; width: 56px; height: 56px; object-fit: contain; }
  .meta { flex: 1 0 5.5rem; display: flex; flex-direction: column; white-space: nowrap; }
  .actions { flex: 1 1 auto; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .tier > .odds { flex-basis: 100%; }
  .actions button { min-height: 44px; }
  /* display: table beats app.css's phone rule (every table a scrolling
     block), under which the odds stopped at their text instead of the row. */
  .odds {
    display: table;
    grid-column: 1 / -1;
    margin: 0;
    border-collapse: collapse;
    width: 100%;
    font-size: var(--fs-meta);
  }
  .odds th,
  .odds td {
    padding: 0.3rem 0.4rem;
    border-top: 1px solid var(--line);
    vertical-align: top;
    text-align: left;
  }
  .odds th {
    font-weight: 600;
    color: var(--text);
    width: 40%;
  }
  .odds td {
    color: var(--text-dim);
  }
  /* The vault the cosmetic chests open in, so a loot chest stands in a room
     rather than on a dark rectangle. */
  .stage-wrap {
    width: min(80vw, 380px);
    margin: 0 auto;
    border-radius: 12px;
    overflow: hidden;
    background: #0d0c10 url('/chest/bg-pc.jpg') center 60% / cover;
  }
  .reveal { width: min(92vw, 420px); text-align: center; }
  /* A centred heading: the global brass lozenge sits at the left edge, far
     from the words, so it is dropped here (and its padding with it). */
  .reveal h3 { padding-left: 0; }
  .reveal h3::before { display: none; }
  /* Modul: A HAUL READS AS A LIST, NOT A POEM (2026-12-01 audit). Every line
     was centred on its own, so the icons zig-zagged down the card at a
     different x per line and the eye had to find each one. The money stays
     centred as the headline; everything else is a left-aligned row, gear in
     its rarity's colour with a matching edge, and the rows arrive one after
     another (a one-shot entrance, off under reduced motion). */
  .reveal ul { list-style: none; padding: 0; margin: 8px 0 12px; display: grid; gap: 4px; max-height: 38dvh; overflow-y: auto; text-align: left; }
  .reveal li { display: flex; align-items: center; gap: 8px; padding: 3px 8px; border-radius: 6px; background: color-mix(in srgb, var(--bg-raised) 70%, transparent); animation: reveal-row 0.32s ease-out both; }
  .reveal li.headline { justify-content: center; background: none; font-size: 1.2rem; padding: 2px 0 6px; }
  .reveal li.piece { border-left: 3px solid var(--line); background: color-mix(in srgb, var(--line) 12%, var(--bg-raised)); }
  .reveal li:nth-child(2) { animation-delay: 70ms; }
  .reveal li:nth-child(3) { animation-delay: 140ms; }
  .reveal li:nth-child(4) { animation-delay: 210ms; }
  .reveal li:nth-child(5) { animation-delay: 280ms; }
  .reveal li:nth-child(6) { animation-delay: 350ms; }
  .reveal li:nth-child(7) { animation-delay: 420ms; }
  .reveal li:nth-child(n + 8) { animation-delay: 490ms; }
  @keyframes reveal-row {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .reveal li { animation: none; }
  }
  .reveal .gold { color: var(--gold); font-weight: 600; }
  .reveal .diamonds { color: var(--diamond); font-weight: 600; }
  .reveal img.ticket { width: 24px; height: 24px; }
  .reveal .mat { color: var(--text-dim, #cfc6b8); }
  .reveal .mat.rare { color: var(--rarity-4); font-weight: 600; }
  .reveal .piece { color: var(--line); font-weight: 700; }
  .reveal button { min-height: 44px; min-width: 140px; }
</style>
