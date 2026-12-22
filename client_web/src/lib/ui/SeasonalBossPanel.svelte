<script lang="ts">
  // The seasonal boss's six tiers (The Cailleach's winters, Karachun's nights).
  // The ladder. Shown on the World
  // Boss screen (owner: "in the window with the world boss") and on the event
  // screen's Boss tab. Each tier is a region boss at its first-clear strength,
  // the sixth a step past region 5; only a first clear pays, and attempts are
  // unlimited. The ladder, bosses and rewards are the server's answer; cleared
  // tiers and beaten region bosses come off the wire so the next tier unlocks
  // the moment one falls.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchSeasonalBoss, seasonalBossKeys, seasonalTierBlocked, tierCleared, ROMAN, type SeasonalBossTier } from '../net/seasonalBoss';
  import { connectionStatus, playerState } from '../stores/game';
  import { seasonalFight, setSeasonalFightHidden } from '../stores/seasonalFight';
  import { fightSeasonalTier } from './seasonalFightStart';
  import { formatExact, formatNumber } from './format';
  import { spriteUrl } from './spriteUrl';
  import QueryError from './QueryError.svelte';
  import DisabledReason from './DisabledReason.svelte';
  import { eventThemeKey } from '../net/seasonalEvent';
  import { loreFor, tierWordCap, currencyWord } from './eventContent';

  interface Props {
    /** The compact form for the World Boss screen: no lore paragraph. */
    compact?: boolean;
  }

  const { compact = false }: Props = $props();

  const view = createQuery(() => ({ queryKey: seasonalBossKeys.all, queryFn: fetchSeasonalBoss, refetchInterval: 60_000 }));

  const live = $derived($connectionStatus.phase === 'live');
  const clearedMask = $derived(Number($playerState?.SeasonalBossClearedMask ?? 0));
  const bossMask = $derived(Number($playerState?.DefeatedRegionBossMask ?? 0));
  const armed = $derived(Number($playerState?.SeasonalBossTier ?? 0));
  const eventId = $derived(view.data?.EventId ?? 0);
  const tiers = $derived(view.data?.Tiers ?? []);
  const lore = $derived(loreFor(eventThemeKey(Number($playerState?.SeasonalEventId ?? 0))));
  const Tier = $derived(tierWordCap(lore));
  const NAME = $derived(view.data?.Name || 'The seasonal boss');
  const COIN = $derived(currencyWord(view.data?.CurrencyName) || 'event currency');

  function isCleared(t: SeasonalBossTier): boolean {
    return t.Cleared || tierCleared(clearedMask, t.Tier);
  }

  /** Why Fight is off, in words. */
  function blocked(t: SeasonalBossTier): string | null {
    return seasonalTierBlocked(t, tiers, clearedMask, bossMask, live, lore.tierWord);
  }

  // Modul: THE FIGHT STAYS HERE (owner, 2026-10-10). Fight used to jump to the
  // Combat screen, which showed the region boss she borrows her strength from;
  // it opens SeasonalFightWindow over this screen instead.
  function fight(t: SeasonalBossTier) {
    fightSeasonalTier(t, eventId, clearedMask);
  }

  /** A fight whose window was hidden while it runs on. */
  const hiddenFight = $derived($seasonalFight?.hidden ? $seasonalFight : null);

  // Modul: SHE IS THE ONE YOU FIGHT (owner, 2026-10-10). A row named after a
  // region boss read as "fight the Alpha Wolf again"; the region boss is only
  // the yardstick for how hard this winter is, so it goes in the description.
  function strength(t: SeasonalBossTier): string {
    if (t.HpPct > 0 || t.AttackPct > 0) {
      return `Harder than ${t.BossName} at full strength: +${t.HpPct}% health, +${t.AttackPct}% attack.`;
    }
    return `As strong as ${t.BossName}, region ${t.Region}'s boss, the first time you met it.`;
  }

  function reward(t: SeasonalBossTier): string {
    const parts = [`${t.Diamonds} diamonds`, `${formatNumber(t.Gold)} gold`, `${formatExact(t.Currency)} ${COIN}`];
    if (t.Title) parts.push(`the title “${t.Title}”`);
    if (t.Pet) parts.push(`the ${t.Pet}`);
    return parts.join(' · ');
  }
</script>

{#if view.isError}
  <QueryError query={view} what="the seasonal boss" />
{:else if view.data && eventId > 0 && tiers.length > 0}
  <section class="panel cailleach" data-testid="seasonal-boss">
    <div class="head">
      {#if view.data.Art}<img src={spriteUrl(view.data.Art)} alt="" decoding="async" />{/if}
      <div>
        <h2>{NAME}</h2>
        {#if !compact}
          <p class="dim tiny">
            Six {lore.tierWord}s, each as hard as a region's boss the first time you met it - and the sixth harder than
            anything in the valley. The first fall at each {lore.tierWord} pays; you may try as often as you like.
          </p>
        {:else}
          <p class="dim tiny">The event's boss: six {lore.tierWord}s, the first fall of each pays.</p>
        {/if}
      </div>
    </div>

    {#if hiddenFight}
      <button type="button" class="primary" onclick={() => setSeasonalFightHidden(false)} data-testid="seasonal-boss-watch">
        Watch the fight - {lore.tierWord} {ROMAN[hiddenFight.tier]}
      </button>
    {/if}

    <ol class="tiers">
      {#each tiers as t (t.Tier)}
        {@const done = isCleared(t)}
        {@const why = done ? null : blocked(t)}
        <li class="tier" class:done class:armed={armed === t.Tier} data-testid="seasonal-boss-tier" data-tier={t.Tier}>
          <div class="what">
            <strong class="winter">{Tier} {ROMAN[t.Tier]}</strong>
            <span class="tiny dim">{strength(t)}</span>
            <span class="tiny reward">{done ? 'Broken - its first fall is paid.' : reward(t)}</span>
          </div>
          {#if done}
            <button type="button" class="tiny-btn" disabled={!live} onclick={() => fight(t)} data-testid="seasonal-boss-again">Again</button>
          {:else}
            <div class="go">
              <button type="button" class="primary" disabled={why !== null} onclick={() => fight(t)} data-testid="seasonal-boss-fight">Fight</button>
              <DisabledReason text={why} />
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  </section>
{/if}

<style>
  .cailleach {
    display: grid;
    gap: 0.7rem;
    border-color: var(--event-accent, var(--border));
  }

  .head {
    display: flex;
    gap: 0.8rem;
    align-items: center;
  }

  .head img {
    width: 4.5rem;
    height: 4.5rem;
    object-fit: contain;
    flex: none;
  }

  .head h2 {
    margin: 0;
  }

  .head p {
    margin: 0.2rem 0 0;
  }

  .tiers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }

  .tier {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
  }

  .tier.done {
    opacity: 0.75;
  }

  .tier.armed {
    border-color: var(--event-accent, var(--accent));
  }

  .winter {
    font-family: var(--font-display);
    font-size: 1.05rem;
    color: var(--event-accent, var(--accent));
  }

  .what {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .reward {
    color: var(--event-accent, var(--text-dim));
  }

  .go {
    display: grid;
    justify-items: end;
    flex-shrink: 0;
  }

  .tier > button {
    flex-shrink: 0;
  }
</style>
