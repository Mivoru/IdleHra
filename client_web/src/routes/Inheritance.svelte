<script lang="ts">
  import { formatNumber } from '../lib/ui/format';
  // Modul: what a season leaves behind, and the only real thing diamonds buy.
  //
  // The season wipes levels, gear, gold and materials every three months. Three
  // things survive it: the village you built, the race mastery you learned, and
  // these - the bonuses you chose. That makes a rollover a step rather than a
  // loss, and gives the premium currency a sink it did not have (nine producers
  // against one chronicle pass).
  import { playerState, pushLocalNotice } from '../lib/stores/game';
  import {
    INHERITANCE_STATS,
    INHERITANCE_MAX_LEVEL,
    INHERITANCE_PCT_PER_LEVEL,
    INHERITANCE_MILESTONE_LEVELS,
    inheritanceUpgradeCost,
    purchaseInheritanceLevel,
  } from '../lib/net/commands';
  import Money from '../lib/ui/Money.svelte';
  import Bar from '../lib/ui/Bar.svelte';
  import DisabledReason from '../lib/ui/DisabledReason.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const snap = $derived($playerState);
  const diamonds = $derived(snap?.PremiumCurrencyBalance ?? 0);

  // The wire carries one byte per stat. Indexed by the same ids the server's
  // InheritanceRegistry uses, so the two cannot drift on ordering.
  function levelOf(statId: number): number {
    if (!snap) return 0;
    switch (statId) {
      case 0: return snap.Inherit_Damage;
      case 1: return snap.Inherit_MaxHp;
      case 2: return snap.Inherit_XpGain;
      case 3: return snap.Inherit_GoldGain;
      case 4: return snap.Inherit_GatheringYield;
      case 5: return snap.Inherit_LootLuck;
      default: return 0;
    }
  }

  const rows = $derived(
    INHERITANCE_STATS.map((stat) => {
      const level = levelOf(stat.id);
      const cost = inheritanceUpgradeCost(level);
      return {
        ...stat,
        level,
        cost,
        capped: level >= INHERITANCE_MAX_LEVEL,
        bonus: level * INHERITANCE_PCT_PER_LEVEL,
        affordable: cost > 0 && diamonds >= cost,
      };
    }),
  );

  const totalSpent = $derived(
    rows.reduce((sum, r) => {
      let spent = 0;
      for (let i = 0; i < r.level; i++) spent += inheritanceUpgradeCost(i);
      return sum + spent;
    }, 0),
  );

  function buy(statId: number, level: number) {
    const outcome = purchaseInheritanceLevel(statId, level, diamonds);
    if (!outcome.ok) pushLocalNotice(outcome.reason, 'error');
  }
</script>

<div class="wrap">
  <ScreenBanner art="banner_inheritance" line="What you leave behind, they begin with." />
  <section class="panel">
    <header>
      <h2>Inheritance</h2>
      <span class="dim tiny">
        <Money amount={diamonds} kind="diamond" /> available
      </span>
    </header>

    <p class="dim small">
      These are permanent. A rebirth resets your level, your gear, your gold and
      your materials - it does not touch these, your village, or the race
      mastery you have earned. What you buy here is what makes the next run
      faster than this one.
    </p>

    {#if !snap}
      <p class="dim">Waiting for the first state snapshot...</p>
    {:else}
      <ul class="stats">
        {#each rows as row (row.id)}
          <li class:capped={row.capped}>
            <div class="head">
              <span class="name">{row.name}</span>
              <span class="value">
                <!-- Task 109: "not bought" said nothing about what buying is
                     worth. Current and ceiling, always. -->
                +{row.bonus}% <span class="dim of-max">of +{INHERITANCE_MAX_LEVEL * INHERITANCE_PCT_PER_LEVEL}%</span>
              </span>
            </div>

            <p class="blurb dim tiny">{row.blurb}</p>

            <!-- The extra effects at levels 5 and 10: a reason to finish a stat. -->
            <ul class="milestones" data-testid="inheritance-milestones">
              {#each row.milestones as line, i (i)}
                {@const at = INHERITANCE_MILESTONE_LEVELS[i]}
                <li class:reached={row.level >= at}>
                  <span class="lvl">Lv {at}</span>
                  <span>{line}</span>
                  {#if row.level >= at}<span class="got" aria-label="reached">✓</span>{/if}
                </li>
              {/each}
            </ul>

            <Bar
              value={row.level}
              max={INHERITANCE_MAX_LEVEL}
              color="var(--diamond)"
              label={`${row.level} / ${INHERITANCE_MAX_LEVEL}`}
            />

            <div class="buy">
              {#if row.capped}
                <span class="dim tiny">At maximum.</span>
              {:else}
                <button
                  data-guide={row.affordable ? 'inheritance-buy' : undefined}
                  disabled={!row.affordable}
                  title={row.affordable ? '' : `Needs ${formatNumber(row.cost)} diamonds`}
                  onclick={() => buy(row.id, row.level)}
                >
                  Buy +{INHERITANCE_PCT_PER_LEVEL}% for
                  <Money amount={row.cost} kind="diamond" />
                </button>
                <!-- Modul: said under the button, not only in its title -
                     a phone shows no tooltip on a disabled button. -->
                <DisabledReason
                  text={row.affordable ? null : `Needs ${formatNumber(row.cost)} diamonds - you have ${formatNumber(diamonds)}.`}
                />
              {/if}
            </div>
          </li>
        {/each}
      </ul>

      {#if totalSpent > 0}
        <p class="dim tiny footer">
          <Money amount={totalSpent} kind="diamond" /> invested so far. None of it
          resets.
        </p>
      {/if}
    {/if}
  </section>
</div>

<style>
  .wrap { display: grid; gap: 1rem; }

  .panel {
    border-radius: 8px;
    padding: 1rem 1.15rem 1.25rem;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.4rem;
  }
  header h2 { margin: 0; }
  header .dim { margin-left: auto; }

  .small { font-size: 0.9rem; max-width: 46rem; }
  .tiny  { font-size: 0.8rem; }
  .dim   { opacity: 0.75; }

  .stats {
    list-style: none;
    margin: 1.1rem 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 0.9rem;
  }

  /* Six cards in a 4+2 or 5+1 split on a wide screen; three columns make two
     even rows. */
  @media (min-width: 64rem) {
    .stats {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .stats li {
    display: grid;
    gap: 0.45rem;
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.04);
  }

  /* A maxed stat stays fully legible - it is an achievement, not a disabled
     control, and dimming it would read as "broken". */
  .stats li.capped { border-color: var(--diamond); }

  .head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }
  .name { font-weight: 650; }
  .value {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
  }
  .of-max { font-weight: 400; font-size: 0.8rem; }

  .blurb { margin: 0; }

  .milestones {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.2rem;
    font-size: 0.8rem;
  }
  .milestones li {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    opacity: 0.7;
  }
  .milestones li.reached { opacity: 1; color: var(--diamond); }
  .milestones .lvl {
    flex: none;
    min-width: 2.6rem;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
  }
  .milestones .got { margin-left: auto; }

  .buy { margin-top: 0.15rem; }
  .buy button {
    width: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    font-size: 0.85rem;
    padding: 0.4rem 0.6rem;
  }

  .footer { margin: 1rem 0 0; }
</style>
