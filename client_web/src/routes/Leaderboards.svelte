<script lang="ts">
  import RankBadge from '../lib/ui/RankBadge.svelte';
  import { formatNumber } from '../lib/ui/format';
  import PlayerAvatar from '../lib/ui/PlayerAvatar.svelte';
  import PlayerTitle from '../lib/ui/PlayerTitle.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import {
    queryKeys,
    fetchLeaderboard,
    fetchBotStanding,
    fetchGuildLeaderboard,
    fetchDeepestBoard,
    fetchLifeRecordBoard,
    fetchBloodlineWeekBoard,
  } from '../lib/net/rest';
  import { withBots } from '../lib/ui/botStanding';
  import { raceName } from '../lib/ui/races';
  import { formatDuration } from '../lib/net/commands';
  import { connection } from '../lib/net/connection';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import { profileLink, guildLink } from '../lib/ui/profileLink';
  import { tierNameStyle } from '../lib/ui/leaderboardTiers';
  import Tabs from '../lib/ui/Tabs.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const leaderboard = createQuery(() => ({ queryKey: queryKeys.leaderboard, queryFn: fetchLeaderboard }));
  // The playtest bots among the players (withBots). Quiet when it fails: the
  // board is the players' and is drawn without them.
  const bots = createQuery(() => ({ queryKey: queryKeys.botStanding, queryFn: fetchBotStanding, retry: false }));
  const standing = $derived(withBots(leaderboard.data ?? [], bots.isError ? [] : (bots.data ?? [])));
  const guildBoard = createQuery(() => ({ queryKey: queryKeys.guildLeaderboard, queryFn: fetchGuildLeaderboard }));

  /*
    Modul: THE DEEPEST BOARD PAYS NOTHING, and says so. It is a plain query on
    the server, not a Redis board, so the diamond payout cannot pick it up.
    Its own tab rather than a third panel, because it is a different question
    ("how far down did anyone get this week") and it resets weekly.
  */
  let tab = $state<'standing' | 'deepest' | 'lives' | 'bloodline'>('standing');
  const deepest = createQuery(() => ({
    queryKey: queryKeys.deepestBoard,
    queryFn: fetchDeepestBoard,
    enabled: tab === 'deepest',
  }));
  // The Fastest lives board (2026-11-13): life records, glory only.
  const lives = createQuery(() => ({
    queryKey: queryKeys.lifeRecordBoard,
    queryFn: fetchLifeRecordBoard,
    enabled: tab === 'lives',
  }));
  // The Bloodline week board (2026-11-13): each account's best child bred
  // since Monday. Glory only - breeding's weekly race between the few
  // players there are, on their own time.
  const bloodline = createQuery(() => ({
    queryKey: queryKeys.bloodlineWeekBoard,
    queryFn: fetchBloodlineWeekBoard,
    enabled: tab === 'bloodline',
  }));
</script>

<ScreenBanner art="banner_leaderboards" line="The songs remember a few names." />

<!-- Underlined: this row sits under Community's own tabs, and the two levels
     must not look alike. -->
<div class="tabrow">
  <Tabs
    bind:value={tab}
    label="Leaderboard"
    variant="underline"
    tabs={[
      { value: 'standing', label: 'Standing' },
      { value: 'deepest', label: 'Deepest' },
      { value: 'lives', label: 'Fastest lives' },
      { value: 'bloodline', label: 'Best blood' },
    ]}
  />
</div>

{#if tab === 'bloodline'}
  <div class="grid">
    <section class="panel deepest" data-testid="bloodline-board">
      <h2>Best blood this week</h2>
      <p class="dim tiny">
        Each bloodline's best child born since Monday, by its four aptitudes added up, then by its weakest one.
        Glory only: this board pays nothing, and it starts again every week.
      </p>
      {#if bloodline.isPending}
        <Skeleton />
      {:else if bloodline.isError}
        <p class="warn">Could not load the leaderboard.</p>
        <button class="retry" onclick={() => bloodline.refetch()}>Retry</button>
      {:else if (bloodline.data ?? []).length === 0}
        <p class="dim">No child has been born this week yet.</p>
      {:else}
        <ol class="board">
          {#each bloodline.data ?? [] as row (row.PlayerId)}
            <li class:self={row.PlayerId === connection.currentPlayerId}>
              <span class="rank dim"><RankBadge rank={row.Rank} /></span>
              <button class="who who-btn" use:profileLink={{ playerId: row.PlayerId, name: row.Name }}>
                <PlayerAvatar playerId={row.PlayerId} size="sm" />
                {row.Name}
                <PlayerTitle playerId={row.PlayerId} />
              </button>
              <span class="xp" title="{row.ChildrenThisWeek} bred this week">
                {row.ChildName || raceName(row.ChildRaceId)}: {row.AptitudeTotal} (lowest {row.LowestAptitude})
              </span>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </div>
{:else if tab === 'lives'}
  <div class="grid">
    <section class="panel deepest" data-testid="lives-board">
      <h2>Fastest lives</h2>
      <p class="dim tiny">
        The fastest life that ended in a rebirth at level 50 - from the rebirth that began it to the one that
        ended it - and the fastest to a level-100 rebirth beside it. Glory only: this board pays nothing.
      </p>
      {#if lives.isPending}
        <Skeleton />
      {:else if lives.isError}
        <p class="warn">Could not load the leaderboard.</p>
        <button class="retry" onclick={() => lives.refetch()}>Retry</button>
      {:else if (lives.data ?? []).length === 0}
        <p class="dim">No timed life has ended in a rebirth yet. The clock starts at a rebirth.</p>
      {:else}
        <ol class="board">
          {#each lives.data ?? [] as row (row.PlayerId)}
            <li class:self={row.PlayerId === connection.currentPlayerId}>
              <span class="rank dim"><RankBadge rank={row.Rank} /></span>
              <button class="who who-btn" use:profileLink={{ playerId: row.PlayerId, name: row.Name }}>
                <PlayerAvatar playerId={row.PlayerId} size="sm" />
                {row.Name}
                <PlayerTitle playerId={row.PlayerId} />
              </button>
              <span class="xp">{formatDuration(row.BestTo50)}{#if row.BestTo100 > 0} &middot; 100 in {formatDuration(row.BestTo100)}{/if}</span>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </div>
{:else if tab === 'deepest'}
  <div class="grid">
    <section class="panel deepest">
      <h2>Deepest this week</h2>
      <p class="dim tiny">
        The deepest floor of the Deep cleared since Monday. Glory only: this board pays nothing, and it
        starts again every week.
      </p>
      {#if deepest.isPending}
        <Skeleton />
      {:else if deepest.isError}
        <p class="warn">Could not load the leaderboard.</p>
        <button class="retry" onclick={() => deepest.refetch()}>Retry</button>
      {:else if (deepest.data ?? []).length === 0}
        <p class="dim">Nobody has gone below the Delve this week.</p>
      {:else}
        <ol class="board">
          {#each deepest.data ?? [] as row (row.PlayerId)}
            <li class:self={row.PlayerId === connection.currentPlayerId}>
              <span class="rank dim"><RankBadge rank={row.Rank} /></span>
              <button class="who who-btn" use:profileLink={{ playerId: row.PlayerId, name: row.Name }}>
                <PlayerAvatar playerId={row.PlayerId} size="sm" />
                {row.Name}
                <PlayerTitle playerId={row.PlayerId} />
              </button>
              <span class="xp">floor {row.Floor}</span>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </div>
{:else}

<div class="grid">
  <section class="panel">
    <h2>Player Leaderboard</h2>
    <p class="dim tiny">
      Ranked by level, then by the hardest monster you have ever beaten, then
      by how many times you have beaten it.
    </p>
    {#if leaderboard.isPending}
      <Skeleton />
    {:else if leaderboard.isError}
      <!-- Modul: an error is not an empty board. This fell through to "No
           ranked players yet", which reads as "nobody plays this". -->
      <p class="warn">Could not load the leaderboard.</p>
      <button class="retry" onclick={() => leaderboard.refetch()}>Retry</button>
    {:else if standing.length === 0}
      <p class="dim">No ranked players yet.</p>
    {:else}
      <ol class="board players">
        {#each standing as entry (entry.row.PlayerId)}
          {#if entry.bot}
            {@const row = entry.row}
            <li class="bot" data-testid="bot-row">
              <span class="rank dim" aria-label="no rank">&ndash;</span>
              <span class="who bot-name"><PlayerAvatar playerId={row.PlayerId} size="sm" />{row.Name}</span>
              <span class="lv dim tiny">lv {row.Level}</span>
              <span class="meta tiny">
                <span class="progress dim">
                  {row.HardestMonsterName || 'no kills yet'}{#if row.KillsOfHardest > 0}&nbsp;&times;{formatNumber(row.KillsOfHardest)}{/if}
                </span>
              </span>
            </li>
          {:else}
          {@const row = entry.row}
          <li class:self={row.PlayerId === connection.currentPlayerId}>
            <span class="rank dim"><RankBadge rank={row.Rank} /></span>
            <!-- Modul: the colour and the glow come from the tier the SERVER
                 resolved, not from Rank read again here - see
                 lib/ui/leaderboardTiers.ts for why the thresholds are not
                 mirrored. An untiered row gets an empty style and keeps the
                 page's own text colour, so the decorated names stand out by
                 contrast rather than by shouting.

                 A button, like the Deepest tab's rows: this board is where a
                 player meets everyone else, and only the weekly tab could
                 open a profile. -->
            <button
              class="who who-btn tiered"
              style={tierNameStyle(row.TierId)}
              title={row.TierName}
              use:profileLink={{ playerId: row.PlayerId, name: row.DisplayName }}
            >
              <PlayerAvatar playerId={row.PlayerId} size="sm" />
              {row.DisplayName}
              <PlayerTitle playerId={row.PlayerId} />
            </button>
            <span class="lv dim tiny">lv {row.Level}</span>
            <!-- Modul: ONE cell for everything optional. The row used to put up
                 to six children into a four-column grid, so a tiered, paid row
                 wrapped its last two cells onto a second line - the monster
                 name landing in the 2.5rem rank column, cut to "Mou...", even
                 at 1440 wide. The second line is a named area now. -->
            <span class="meta tiny">
              {#if row.TierName}
                <span class="tier tiered" style={tierNameStyle(row.TierId)}>{row.TierName}</span>
              {/if}
              {#if row.WeeklyDiamonds > 0}
                <span class="reward" title="Paid every week while this rank holds">
                  {row.WeeklyDiamonds}&#9670;/wk
                </span>
              {/if}
              <span class="progress dim">
                {#if row.HardestMonsterName}
                  {row.HardestMonsterName}
                  {#if row.KillsOfHardest > 0}&times;{formatNumber(row.KillsOfHardest)}{/if}
                {:else}
                  no kills yet
                {/if}
              </span>
            </span>
          </li>
          {/if}
        {/each}
      </ol>
      {#if standing.some((r) => r.bot)}
        <p class="dim tiny">Bots are test characters that play by themselves to find faults. They hold no rank and win no prize.</p>
      {/if}
    {/if}
  </section>

  <section class="panel">
    <h2>Guild Leaderboard</h2>
    {#if guildBoard.isPending}
      <Skeleton />
    {:else if guildBoard.isError}
      <p class="warn">Could not load the leaderboard.</p>
      <button class="retry" onclick={() => guildBoard.refetch()}>Retry</button>
    {:else if (guildBoard.data ?? []).length === 0}
      <p class="dim tiny">No ranked guilds yet.</p>
    {:else}
      <ol class="board">
        {#each guildBoard.data ?? [] as row (row.GuildId)}
          <li>
            <span class="rank dim"><RankBadge rank={row.Rank} /></span>
            <!-- A guild row opens the guild's public view (stores/profile.ts). -->
            <button class="who who-btn" use:guildLink={{ guildId: row.GuildId, name: row.Name }}>{row.Name}</button>
            <span class="dim tiny">tier {row.GuildTier}</span>
            <span class="xp">{formatNumber(row.GuildMMR)} MMR</span>
          </li>
        {/each}
      </ol>
    {/if}
  </section>
</div>
{/if}


<style>
  /* Task 54: the face sits inside the name cell, so the grid keeps its columns. */
  .who :global(.avatar) {
    margin-right: 0.3rem;
  }

  .tabrow {
    padding: 1rem 1rem 0;
  }

  .deepest .board li {
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
    align-items: center;
  }

  .bot-name {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    min-width: 0;
    color: var(--text-dim);
  }

  .who-btn {
    min-height: 44px;
    min-width: 0;
    text-align: left;
    background: none;
    border: none;
    box-shadow: none;
    padding: 0;
    color: inherit;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
    gap: 1rem;
    padding: 1rem;
    align-items: start;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }

  .board {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.2rem;
    max-height: 28rem;
    overflow-y: auto;
  }

  .board li {
    display: grid;
    grid-template-columns: 2.5rem minmax(0, 1fr) auto auto;
    gap: 0.5rem;
    align-items: baseline;
    font-size: 0.83rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.2rem;
  }

  .board li.self {
    color: var(--accent);
    font-weight: 700;
  }

  .rank,
  .xp {
    font-variant-numeric: tabular-nums;
  }

  /* A long title goes under the name; neither is ever cut. */
  .who {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1rem 0;
    min-width: 0;
    overflow-wrap: anywhere;
    /* The tier colour arrives as an inline style, so the weight is the part
       that has to live here - a glow on thin text reads as a smudge. */
    font-weight: 600;
  }

  .tier {
    flex: none;
    font-weight: 600;
    letter-spacing: 0.02em;
    opacity: 0.9;
  }

  .reward {
    flex: none;
    color: var(--diamond);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .progress {
    text-align: right;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Two named lines: name and level on top, tier / reward / hardest monster
     below. Rank spans both. */
  .players li {
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
    grid-template-areas:
      'rank who lv'
      'rank meta meta';
    row-gap: 0;
    align-items: center;
  }

  .players .rank {
    grid-area: rank;
  }

  .players .who {
    grid-area: who;
  }

  .players .lv {
    grid-area: lv;
  }

  .players .meta {
    grid-area: meta;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }

  .players .progress {
    flex: 1 1 auto;
    min-width: 0;
  }

  /* leaderboardTiers.ts declares both colours as custom properties; the
     theme picks one here. Undefined on an untiered row, so the colour falls
     back to inherit. The white halo is for dark wood - on parchment it only
     blurs the ink. */
  .tiered {
    color: var(--tier-color);
    text-shadow: var(--tier-shadow);
  }

  /* Light scheme: [data-scheme] on <html>, set by appearance.ts and boot.js. */
  :global(:where(:root[data-scheme='light'])) .tiered {
    color: var(--tier-color-light);
    text-shadow: none;
  }


  .warn {
    color: var(--danger-text);
    margin: 0 0 0.5rem;
  }

  .retry {
    min-height: 44px;
  }
</style>
