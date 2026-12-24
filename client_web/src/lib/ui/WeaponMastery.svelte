<script lang="ts">
  // Weapon Mastery (owner, 2026-12-24): kills per weapon type and the three
  // titles each one earns. Names, numbers and looks are the server's
  // (WeaponMastery.Types); this file only draws them.
  import type { WeaponMasteryView } from '../net/rest';
  import { nextMasteryTitle } from './weaponMastery';
  import Bar from './Bar.svelte';
  import TitleChip from './TitleChip.svelte';

  let { mastery }: { mastery: WeaponMasteryView } = $props();

  const whole = (n: number) => n.toLocaleString('en-US');
</script>

<section class="panel" data-testid="weapon-mastery">
  <h2>Weapon Mastery</h2>
  <p class="dim small">
    Every enemy killed on the Combat screen counts for the weapon in hand, bosses and time away included. Dungeons, Nav and
    Chernobog do not count. It earns titles only: no weapon type gets stronger.
  </p>
  <ul>
    {#each mastery.Types as type (type.Kind)}
      {@const next = nextMasteryTitle(type)}
      {@const earned = type.Titles.filter((t) => t.Earned)}
      <li data-testid="mastery-type" data-kind={type.Kind} data-kills={type.Kills}>
        <div class="line">
          <strong>{type.Name}</strong>
          <span>{whole(type.Kills)} {type.Kills === 1 ? 'kill' : 'kills'}</span>
        </div>
        {#if next}
          <Bar value={type.Kills} max={next.Kills} size="sm" tone="brass" ariaLabel="{type.Name} kills" label="{whole(type.Kills)} of {whole(next.Kills)} kills" />
          <div class="line small">
            <span class="chips" data-testid="mastery-next"><span class="dim">Next</span> <TitleChip name={next.Name} color={next.Color || null} effect={next.Effect || null} /></span>
            <span class="dim">at {whole(next.Kills)}</span>
          </div>
        {/if}
        {#if earned.length > 0}
          <div class="chips small" data-testid="mastery-earned">
            <span class="dim">{next ? 'Earned' : 'All earned'}</span>
            {#each earned as t (t.Slug)}<TitleChip name={t.Name} color={t.Color || null} effect={t.Effect || null} />{/each}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  <p class="dim small">
    Kills made before Weapon Mastery began were not recorded by weapon, so everyone started at zero. While you play, the count is
    saved every {mastery.SavedEveryMinutes} minutes.
  </p>
</section>

<style>
  h2,
  p {
    margin: 0;
  }

  ul {
    list-style: none;
    margin: 0.7rem 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
    gap: 1rem 1.5rem;
  }

  li {
    display: grid;
    align-content: start;
    gap: 0.35rem;
    min-width: 0;
  }

  h2 + p {
    margin-top: 0.3rem;
  }

  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.4rem;
  }

  .chips :global(.title-chip) {
    margin-left: 0;
  }
</style>
