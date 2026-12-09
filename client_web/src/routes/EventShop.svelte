<script lang="ts">
  // The seasonal event's screen: the shop, the boss, and the story. Names and
  // pictures are the server's answer; the story is the event's prose
  // (eventContent.ts).
  // Reached from the header's EventChip, never from the menu.
  //
  // Every word and number about the event is the server's answer (GET
  // /api/v1/event): dates, rates, the cap, the shop and its prices. The live
  // balance is the wire's EventCurrency, so it moves while the screen is open.
  // A purchase is the BuyEventShopItem command; its answer is a command result,
  // which invalidates every query, so Owned flips by itself.
  import EventGift from '../lib/ui/EventGift.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { buyEventShopItem } from '../lib/net/commands';
  import { chancePct, EVENT_PHASE, EVENT_SHOP_KIND, fetchSeasonalEvent, oneIn, seasonalEventKeys, type EventShopEntry } from '../lib/net/seasonalEvent';
  import { connectionStatus, playerState, pushLocalNotice } from '../lib/stores/game';
  import { loreFor } from '../lib/ui/eventContent';
  import { spriteUrl } from '../lib/ui/spriteUrl';
  import { formatExact } from '../lib/ui/format';
  import ChipGroup from '../lib/ui/ChipGroup.svelte';
  import DisabledReason from '../lib/ui/DisabledReason.svelte';
  import QueryError from '../lib/ui/QueryError.svelte';
  import SeasonalBossPanel from '../lib/ui/SeasonalBossPanel.svelte';

  const event = createQuery(() => ({
    queryKey: seasonalEventKeys.all,
    queryFn: fetchSeasonalEvent,
    refetchInterval: 60_000,
  }));

  type Tab = 'shop' | 'boss' | 'story';
  let tab = $state<Tab>('shop');

  const live = $derived($connectionStatus.phase === 'live');
  const ev = $derived(event.data ?? null);
  const balance = $derived(Number($playerState?.EventCurrency ?? 0));
  const today = $derived(Number($playerState?.EventCurrencyEarnedToday ?? 0));

  // Ticks once a minute: the countdown is in days and hours, and a control
  // that ticks faster has no business being on a phone (client_web/CLAUDE.md).
  let now = $state(Math.floor(Date.now() / 1000));
  $effect(() => {
    const id = setInterval(() => (now = Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(id);
  });

  function countdown(untilUtc: number): string {
    const left = Math.max(0, untilUtc - now);
    const days = Math.floor(left / 86_400);
    const hours = Math.floor((left % 86_400) / 3600);
    if (days > 0) return `${days} d ${hours} h`;
    const minutes = Math.floor((left % 3600) / 60);
    return `${hours} h ${minutes} min`;
  }

  const pct = chancePct;

  /** Why Buy is off, in words - never a silent grey. */
  function blockedReason(item: EventShopEntry): string | null {
    if (item.Owned) return null;
    if (!live) return 'Waiting for the connection.';
    if (balance < item.Price) return `You need ${formatExact(item.Price - balance)} more.`;
    return null;
  }

  function buy(item: EventShopEntry) {
    if (!ev) return;
    const outcome = buyEventShopItem(item.Index, ev.Id);
    if (!outcome.ok) pushLocalNotice(outcome.reason, 'error');
  }

  const SHOP_SECTIONS = [
    { kind: EVENT_SHOP_KIND.Avatar, title: 'Avatars', note: 'A face for your profile, chat and the boards. Worn from the Wardrobe.' },
    {
      kind: EVENT_SHOP_KIND.Pet,
      title: 'Pets',
      note: 'A pet follows one character and gives it its bonus - give it one on the Character screen. Pets stay yours after the event.',
    },
    {
      kind: EVENT_SHOP_KIND.Decoration,
      title: 'Village decorations',
      note: 'Purely for looks, kept for good. Bought pieces wait in your village storage - place them with Edit village on the Village map.',
    },
  ] as const;
  // Decorations are the client's own village art (public/village/decor), not a server sprite.
  const shopArt = (item: EventShopEntry) => (item.Kind === EVENT_SHOP_KIND.Decoration ? `/${item.Art}` : spriteUrl(item.Art));
</script>

<section class="panel event-screen" data-testid="event-screen">
  {#if event.isError}
    <QueryError query={event} what="the event" />
  {:else if !event.data && event.isPending}
    <p class="dim">Loading...</p>
  {:else if !ev}
    <p class="dim">No event is running right now.</p>
  {:else}
    {@const banner = loreFor(ev.Key).banner}
    {#if banner}
      <img class="event-banner" src={spriteUrl(banner)} alt="" decoding="async" />
    {/if}
    {#if ev.Gift}
      <EventGift gift={ev.Gift} currencyName={ev.CurrencyName} currencyArt={ev.CurrencyArt} />
    {/if}
    <header class="event-head">
      {#if ev.CurrencyArt}<img class="currency" src={spriteUrl(ev.CurrencyArt)} alt="" decoding="async" />{/if}
      <div>
        <h2>{ev.Name}</h2>
        {#if ev.Phase === EVENT_PHASE.Live}
          <p class="dim tiny">Ends in {countdown(ev.EndUtc)}</p>
        {:else}
          <p class="tiny warn">The event is over - the shop closes in {countdown(ev.ShopCloseUtc)}, and unspent {ev.CurrencyName.toLowerCase()} go with it.</p>
        {/if}
      </div>
      <div class="purse" data-testid="event-balance" data-exact={balance}>
        <strong>{formatExact(balance)}</strong>
        <span class="dim tiny">{ev.CurrencyName}</span>
        {#if ev.Phase === EVENT_PHASE.Live}
          <span class="dim tiny">+{formatExact(today)} today</span>
        {/if}
      </div>
    </header>

    {#if ev.Phase === EVENT_PHASE.Live}
      <p class="earn tiny">
        Every kill has a {pct(ev.KillChance)} chance of a {ev.CurrencyName.toLowerCase().replace(/s$/, '')} and every
        harvest {pct(ev.GatherChance)}{#if ev.OfflineFactor === 1}, the same while you are away{:else}, and time away
        earns at {Math.round(ev.OfflineFactor * 100)}% of that{/if}.
      </p>
    {/if}

    <ChipGroup
      label="Event"
      options={[
        { value: 'shop', label: 'Shop', testid: 'event-tab-shop' },
        { value: 'boss', label: 'Boss', testid: 'event-tab-boss' },
        { value: 'story', label: 'Story', testid: 'event-tab-story' },
      ]}
      bind:value={tab}
    />

    {#if tab === 'shop'}
      <!-- Owner, 2026-10-10: avatars and pets in two sections - one is a face,
           the other a bonus, and a single grid mixed the two. -->
      {#each SHOP_SECTIONS as section (section.kind)}
        {@const items = ev.Shop.filter((i) => i.Kind === section.kind)}
        {#if items.length > 0}
          <section class="shop-section" data-testid="event-shop-section" data-kind={section.kind}>
            <h3>{section.title}</h3>
            <p class="dim tiny">{section.note}</p>
            <ul class="shop" data-testid="event-shop">
              {#each items as item (item.Id)}
                {@const why = blockedReason(item)}
                <li class="item" class:owned={item.Owned} class:pet={item.Kind === EVENT_SHOP_KIND.Pet} data-testid="event-shop-item" data-item={item.Id}>
                  <img src={shopArt(item)} alt="" loading="lazy" decoding="async" />
                  <span class="name">{item.Name}</span>
                  {#if item.Bonuses.length > 0}
                    <span class="tiny bonus">{item.Bonuses.join(' · ')}</span>
                  {/if}
                  {#if item.Owned}
                    <span class="owned-label tiny" data-testid="event-shop-owned">Owned</span>
                  {:else}
                    <button type="button" disabled={why !== null} onclick={() => buy(item)} data-testid="event-shop-buy">
                      {formatExact(item.Price)}
                    </button>
                    <DisabledReason text={why} />
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/each}
      <!-- Owner, 2026-10-10: "nowhere do I see that a rare pet can drop, what
           its chance is or what it gives". Both odds are the server's numbers
           (PetRegistry), told as a ratio - 1 in 2,000,000 per kill rounds to
           "0%" in any percentage. -->
      {#if ev.RarePet || ev.BossPet}
        {@const unit = ev.CurrencyName.toLowerCase().replace(/s$/, '')}
        <section class="shop-section" data-testid="event-found-pets">
          <h3>Pets you cannot buy</h3>
          <p class="dim tiny">Found or won, never sold. Each account can own each pet once.</p>
          <ul class="shop">
            {#if ev.RarePet}
              <li class="item pet" class:owned={ev.RarePet.Owned} data-testid="event-rare-pet" data-item={ev.RarePet.Id}>
                <img src={spriteUrl(ev.RarePet.Art)} alt="" loading="lazy" decoding="async" />
                <span class="name">{ev.RarePet.Name} <span class="tag tiny">rare drop</span></span>
                <span class="tiny bonus">{ev.RarePet.Bonuses.join(' · ')}</span>
                <span class="tiny dim odds" data-testid="event-rare-pet-odds">
                  Every {unit} you earn has a {oneIn(ev.RarePetChancePerCurrency)} chance to bring {ev.RarePet.Name}
                  - about {oneIn(ev.RarePetChancePerCurrency * ev.KillChance)} per kill.
                </span>
                {#if ev.RarePet.Owned}<span class="owned-label tiny">Owned</span>{/if}
              </li>
            {/if}
            {#if ev.BossPet}
              <li class="item pet" class:owned={ev.BossPet.Owned} data-testid="event-boss-pet" data-item={ev.BossPet.Id}>
                <img src={spriteUrl(ev.BossPet.Art)} alt="" loading="lazy" decoding="async" />
                <span class="name">{ev.BossPet.Name} <span class="tag tiny">boss reward</span></span>
                <span class="tiny bonus">{ev.BossPet.Bonuses.join(' · ')}</span>
                <span class="tiny dim odds">Yours on the first clear of the boss's tier {ev.BossPetTier}.</span>
                {#if ev.BossPet.Owned}<span class="owned-label tiny">Owned</span>{/if}
              </li>
            {/if}
          </ul>
        </section>
      {/if}
    {:else if tab === 'boss'}
      <SeasonalBossPanel />
    {:else}
      {@const lore = loreFor(ev.Key)}
      <article class="story">
        {#if ev.BossArt}<img src={spriteUrl(ev.BossArt)} alt={ev.BossName} loading="lazy" decoding="async" />{/if}
        <div>
          <h3>{ev.BossName || ev.Name}</h3>
          {#each lore.story as paragraph, i (i)}
            <p>{paragraph}</p>
          {/each}
          {#if lore.storyClosing}<p class="dim">{lore.storyClosing}</p>{/if}
        </div>
      </article>
    {/if}
  {/if}
</section>

<style>
  /* The event's painted banner (Yule's hearth): a wide strip, cropped to the
     fire, above the header. Decorative, so alt is empty. */
  .event-banner {
    display: block;
    width: 100%;
    aspect-ratio: 21 / 6;
    /* A strip, not a poster: on a wide desk 21:6 alone is ~380px tall. */
    max-height: 13rem;
    object-fit: cover;
    object-position: 40% 60%;
    border-radius: var(--radius);
    border: 1px solid var(--border);
  }

  .event-screen {
    display: grid;
    gap: 0.9rem;
  }

  .event-head {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    flex-wrap: wrap;
  }

  .event-head h2 {
    margin: 0;
  }

  .event-head p {
    margin: 0.1rem 0 0;
  }

  .currency {
    width: 3rem;
    height: 3rem;
    object-fit: contain;
  }

  .purse {
    margin-left: auto;
    display: grid;
    justify-items: end;
    color: var(--event-accent, var(--gold));
    font-variant-numeric: tabular-nums;
  }

  .purse strong {
    font-size: 1.4rem;
  }

  .warn {
    color: var(--warn);
  }

  .earn {
    margin: 0;
  }

  .shop-section {
    display: grid;
    gap: 0.4rem;
  }

  .shop-section h3 {
    margin: 0.4rem 0 0;
  }

  .shop-section p {
    margin: 0;
  }

  .shop {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: 0.7rem;
  }

  .item {
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    padding: 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.6rem;
    background: var(--bg-raised);
    text-align: center;
  }

  .item img {
    width: 6.5rem;
    height: 6.5rem;
    object-fit: cover;
    border-radius: 50%;
    background: var(--bg);
  }

  .item.pet img {
    object-fit: contain;
    border-radius: 0;
    background: none;
  }

  .bonus {
    color: var(--good);
  }

  .item.owned {
    border-color: var(--event-accent, var(--accent));
  }

  .name {
    font-weight: 600;
  }

  .item button {
    min-width: 6rem;
  }

  .odds {
    line-height: 1.35;
  }

  .tag {
    font-weight: normal;
    opacity: 0.75;
  }

  .owned-label {
    color: var(--event-accent, var(--accent));
    font-weight: 600;
  }

  .story {
    display: grid;
    grid-template-columns: minmax(8rem, 14rem) 1fr;
    gap: 1rem;
    align-items: start;
  }

  .story img {
    width: 100%;
    height: auto;
  }

  .story h3 {
    margin-top: 0;
  }

  @media (max-width: 40rem) {
    .story {
      grid-template-columns: 1fr;
      justify-items: center;
    }

    .story img {
      max-width: 12rem;
    }
  }
</style>
