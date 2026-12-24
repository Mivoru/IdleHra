<script lang="ts">
  // Modul: REBIRTH ON DEMAND (task 88). The season no longer ends on a date;
  // the player ends their own run here, whenever they choose.
  //
  // Everything on this panel is the SERVER's answer (GET /api/v1/rebirth/
  // preview): what goes, what stays, who the Hall lets go, and whether this
  // rebirth raises Renown. The panel decides nothing - it would be a second
  // copy of the rollover's wipe list, and two copies of one truth is this
  // codebase's dominant bug class.
  //
  // TWO STEPS, and nothing in either that ticks. Step one only OPENS the
  // terms; step two is a plain pair of buttons. No <select> (an Android
  // WebView redraws it as a system dialog that a re-render closes), and no
  // countdown inside a control - see CLAUDE.md. The POST carries the count the
  // preview showed, so a double tap or a stale page is refused by the server
  // (409 AlreadyReborn) rather than rebirthing twice.
  //
  // Prose and <p>, never <li>: exercise.mjs counts `.panel li` on this screen
  // to find the Hall's roster rows.
  //
  // Modul: AND THE PLAYER TYPES THE WORD (2026-10-08). Two players rebirthed
  // by accident in one evening: "Yes, rebirth now" appeared exactly where
  // "Rebirth..." had been, so a double tap went straight through. Step two now
  // states plainly that it cannot be undone, Cancel comes first, and the
  // confirm button stays disabled until REBIRTH is typed. The server refuses
  // a request without the word (ConfirmationRequired), so an old bundle
  // cannot skip it.
  //
  // Modul: A REBIRTH WORTH TAKING (task 114, owner 2026-10-11). The terms now
  // say what a rebirth PAYS - skill points, faster re-levelling, the second
  // pet slot, the cap - and let the player keep pieces of gear for a gold
  // price by rarity. Every number is the preview's; the panel only adds up
  // the prices it was sent, and the server prices and checks the keep again.
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import {
    queryKeys,
    fetchRebirthPreview,
    fetchInventory,
    fetchAncestorsHall,
    requestRebirth,
    REBIRTH_CONFIRMATION_WORD,
    type RebirthOutcome,
  } from '../net/rest';
  import { invalidateOwnedItems } from '../net/queryClient';
  import { petKeys } from '../net/pets';
  import { prettifyBaseId } from '../net/content';
  import { checkTitles, pushLocalNotice } from '../stores/game';
  import { formatNumber } from './format';
  import { rarityColor, rarityName } from './rarity';
  import { keepAll, unkeptRare, VAULT_WARN_TIER } from './rebirthVault';
  import { EQUIPMENT_SLOTS, resolveSlotIndex } from './slots';
  import { contentRegistry } from '../net/registry.svelte';
  import RebirthRoadmap from './RebirthRoadmap.svelte';
  import AncestralBoons from './AncestralBoons.svelte';
  import { formatDuration } from '../net/commands';
  import { requestScreen } from '../stores/navigation';
  import { APTITUDES, APTITUDE_NAME_LIST } from './aptitudes';
  import { currentLifeLabel, handoverLine } from './household';

  const client = useQueryClient();
  const preview = createQuery(() => ({ queryKey: queryKeys.rebirthPreview, queryFn: fetchRebirthPreview }));
  const p = $derived(preview.data);

  // Modul: WHO THE NEXT RUN STARTS WITH (2026-10-14). The terms listed who the
  // Hall lets go, by name, and never who stays - so the one reason to breed
  // before a rebirth was invisible on the screen that takes it. The split is
  // the server's WouldCarry; this only sorts the carriers by their blood.
  const hall = createQuery(() => ({ queryKey: queryKeys.ancestorsHall, queryFn: fetchAncestorsHall }));
  const carriers = $derived(
    (hall.data?.Members ?? [])
      .filter((m) => m.WouldCarry)
      .map((m) => ({ ...m, total: m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 4),
  );

  // Modul: YOUR BEST BLOOD WOULD BE LOST (2026-11-13). Members marked "keep"
  // carry first, so a player who pinned ten and then bred a better child loses
  // that child at the rebirth - and the list above shows only who carries, so
  // nothing on this screen said so. On the dev fixture the strongest member
  // (54) sat outside a carried ten of 35-42. The warning names the strongest
  // member who will NOT carry when they beat the weakest who will; WouldCarry
  // is the server's own answer, nothing is re-ranked here.
  const lostBest = $derived.by(() => {
    const members = (hall.data?.Members ?? []).map((m) => ({
      ...m,
      total: m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune,
    }));
    // Compared with the weakest MARKED member: the founder carries
    // regardless and cannot be unmarked to make room.
    const carried = members.filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter);
    const left = members.filter((m) => !m.WouldCarry);
    if (carried.length === 0 || left.length === 0) return null;
    const weakestCarried = carried.reduce((a, b) => (b.total < a.total ? b : a));
    const best = left.reduce((a, b) => (b.total > a.total ? b : a));
    return best.total > weakestCarried.total ? { best, weakest: weakestCarried } : null;
  });

  let confirming = $state(false);
  const LET_GO_SHOWN = 12;
  let letGoOpen = $state(false);

  // THE VAULT (owner, 2026-10-11: "where is the save you can save your
  // equipment from rebirth"). Its own section, open before the terms, so the
  // choice is visible and made calmly rather than inside the confirmation.
  // The gear the player wears first, then the rarest of the rest. Loaded only
  // once the vault is opened - the inventory is big.
  const KEEP_PAGE = 40;
  let vaultOpen = $state(false);
  let keepRows = $state(KEEP_PAGE);
  const inventory = createQuery(() => ({
    queryKey: queryKeys.inventory,
    queryFn: fetchInventory,
    enabled: vaultOpen || confirming,
  }));
  const sortedGear = $derived(
    [...(inventory.data?.Equipment ?? [])].sort(
      (a, b) => Number(b.IsEquipped) - Number(a.IsEquipped) || b.QualityTier - a.QualityTier,
    ),
  );
  // Modul: THE VAULT FILTERS (owner, 2026-11-09: "so the player does not
  // have to scroll forever"). A late-game chest holds hundreds of pieces and
  // the Vault listed them forty at a time. The player narrows the list by
  // slot and by rarity. Buttons, not <select>: see the header comment on the
  // Android WebView. A filter only HIDES rows - a piece already ticked stays
  // in the keep and in the total, so a filter change never drops a choice.
  let slotFilter = $state<number | null>(null);
  let tierFilter = $state<number | null>(null);
  // Modul: AND BY REGION (owner, 2026-11-09). The region a piece comes from is
  // the item catalogue's RegionTier - the same number the rebirth's wear lock
  // (VaultLockRegion) is set from - so the player filters by the gate that
  // decides when the piece can be worn again.
  let regionFilter = $state<number | null>(null);
  function regionOf(baseItemId: string): number {
    return contentRegistry.current?.itemsByBaseId.get(baseItemId)?.RegionTier ?? 0;
  }
  const gearRegions = $derived(
    [...new Set(sortedGear.map((e) => regionOf(e.BaseItemId)))].filter((r) => r > 0).sort((a, b) => a - b),
  );
  const gearSlots = $derived(
    EQUIPMENT_SLOTS.map((s) => ({ ...s, count: sortedGear.filter((e) => resolveSlotIndex(e.BaseItemId) === s.index).length })).filter(
      (s) => s.count > 0,
    ),
  );
  const gearTiers = $derived(
    [...new Set(sortedGear.map((e) => e.QualityTier))].sort((a, b) => b - a),
  );
  const filteredGear = $derived(
    sortedGear.filter(
      (e) =>
        (slotFilter === null || resolveSlotIndex(e.BaseItemId) === slotFilter) &&
        (tierFilter === null || e.QualityTier === tierFilter) &&
        (regionFilter === null || regionOf(e.BaseItemId) === regionFilter),
    ),
  );
  $effect(() => {
    // A new filter starts at the top page again.
    void slotFilter;
    void tierFilter;
    void regionFilter;
    keepRows = KEEP_PAGE;
  });
  const keepCandidates = $derived(filteredGear.slice(0, keepRows));
  /** Each rarity once, rarest first, for the price list. */
  const priceRows = $derived(
    (p?.KeepPriceByTier ?? []).map((price, tier) => ({ tier, price })).filter((r) => r.tier > 0).reverse(),
  );
  let keep = $state<number[]>([]);
  function priceOf(tier: number): number {
    const prices = p?.KeepPriceByTier ?? [];
    if (prices.length === 0) return 0;
    return prices[Math.max(0, Math.min(tier, prices.length - 1))];
  }
  const keepTotal = $derived(
    sortedGear.filter((e) => keep.includes(e.Id)).reduce((sum, e) => sum + priceOf(e.QualityTier), 0),
  );
  const keepAffordable = $derived(!p || keepTotal <= p.Gold);
  // Legendary and better that the rebirth would take - named before the
  // terms, with one tap to keep them all (rebirthVault.ts).
  const atRisk = $derived(unkeptRare(sortedGear, keep, priceOf));
  function keepAtRisk() {
    keep = keepAll(keep, atRisk.ids);
  }
  function toggleKeep(id: number) {
    keep = keep.includes(id) ? keep.filter((k) => k !== id) : [...keep, id];
  }
  // Modul: A LEVEL FLOOR (owner, 2026-11-09). Rebirth opens at
  // MinimumLevel; below it every reward but Renown used to pay for a life
  // that lost nothing. The terms can still be read - the confirm is what is
  // shut - and the server refuses it anyway (LevelTooLow).
  const levelEnough = $derived(!p || p.Level >= (p.MinimumLevel ?? 0));
  let typed = $state('');

  // Modul: REBIRTH TRIALS (2026-11-13). An optional rule for the next life,
  // picked in the terms step; finished by the rebirth that ends that life.
  // Names, rules, rewards and which are done come from the preview.
  let trialId = $state(0);
  const trials = $derived(p?.Trials ?? []);
  const activeTrial = $derived(trials.find((t) => t.Active));
  const chosenTrial = $derived(trials.find((t) => t.Id === trialId));
  // Iron forbids the Vault: choosing it empties the keep list.
  $effect(() => {
    if (chosenTrial?.ForbidsVault && keep.length > 0) keep = [];
  });
  const wordTyped = $derived(typed.trim().toUpperCase() === REBIRTH_CONFIRMATION_WORD);
  let working = $state(false);
  let last = $state<RebirthOutcome | null>(null);

  function refreshAll() {
    client.invalidateQueries({ queryKey: queryKeys.rebirthPreview });
    client.invalidateQueries({ queryKey: queryKeys.ancestorsHall });
    client.invalidateQueries({ queryKey: queryKeys.breedingRoster });
    client.invalidateQueries({ queryKey: queryKeys.deeds });
    // The tenth rebirth brings the Phoenix, and its window reads this key.
    client.invalidateQueries({ queryKey: petKeys.all });
    invalidateOwnedItems(client);
  }

  async function rebirth() {
    if (!p || working || !wordTyped || !levelEnough) return;
    working = true;
    try {
      const outcome = await requestRebirth(p.RebirthCount, typed, keep, trialId);
      last = outcome;
      if (outcome.Result === 'Ok') {
        checkTitles();
        pushLocalNotice(
          outcome.Renowned
            ? `Reborn. Renown ${outcome.RenownedRebirths}: +${outcome.DamageBonusPct}% damage for good. +${formatNumber(outcome.ShardsEarned)} shards.`
            : `Reborn, below level ${p.RenownLevel}: no Renown this time. +${formatNumber(outcome.ShardsEarned)} shards.`,
          'info',
        );
      } else if (outcome.Result === 'ConfirmationRequired') {
        pushLocalNotice(`Type ${REBIRTH_CONFIRMATION_WORD} to confirm. Nothing was reset.`, 'error');
      } else if (outcome.Result === 'Capped') {
        pushLocalNotice('This server still caps rebirth. Nothing was reset.', 'error');
      } else if (outcome.Result === 'NotEnoughGold') {
        pushLocalNotice('Your gold does not cover the gear you chose to keep. Nothing was reset.', 'error');
      } else if (outcome.Result === 'LevelTooLow') {
        pushLocalNotice(`A rebirth opens at level ${p.MinimumLevel}. Nothing was reset.`, 'error');
      } else if (outcome.Result === 'TrialUnavailable') {
        pushLocalNotice('That trial is already finished or does not exist. Nothing was reset.', 'error');
      } else if (outcome.Result === 'TrialForbidsVault') {
        pushLocalNotice('The Trial of Iron starts a life with no kept gear - empty the Vault first. Nothing was reset.', 'error');
      } else if (outcome.Result === 'KeepNotOwned') {
        pushLocalNotice('A piece you chose to keep is no longer yours. Nothing was reset.', 'error');
      } else if (outcome.Result === 'AlreadyReborn' || outcome.Result === 'InFlight') {
        pushLocalNotice('That rebirth has already happened - the page was out of date.', 'error');
      } else {
        pushLocalNotice('The rebirth did not go through. Nothing was reset - try again.', 'error');
      }
    } catch {
      pushLocalNotice('The rebirth did not go through. Nothing was reset - try again.', 'error');
    } finally {
      working = false;
      confirming = false;
      typed = '';
      keep = [];
      trialId = 0;
      refreshAll();
    }
  }
</script>

<section class="panel rebirth" data-testid="rebirth-panel" data-guide="rebirth">
  {#if preview.isPending}
    <p class="dim tiny">Reading what a rebirth would do&hellip;</p>
  {:else if preview.isError || !p}
    <p class="warn">What a rebirth would do could not be loaded.</p>
  {:else}
    <!-- Where you stand. -->
    <div class="hero" data-testid="rebirth-hero">
      <div class="count">
        <span class="shield" class:max={p.RebirthCount >= p.MaxRebirths}>{p.RebirthCount}</span>
        <!-- U1: the same phrase as the Household, so "life 3" and "2 rebirths" are seen as one count. -->
        <span data-testid="rebirth-life">{currentLifeLabel(p.RebirthCount)}</span>
      </div>
      <div class="stats">
        <span class="stat"><strong>{p.BloodlineCeilingNow}</strong> bloodline ceiling{#if p.BloodlineCeilingAfter > p.BloodlineCeilingNow}&nbsp;({p.BloodlineCeilingAfter} after the next){:else} (the highest){/if}</span>
        <span class="stat"><strong>{p.SkillPointsFromRebirthsNow}</strong> skill points from rebirths</span>
        <span class="stat"><strong>+{p.DamageBonusPctNow}%</strong> damage (Renown {p.RenownedRebirths})</span>
        <span class="stat"><strong>+{p.ReLevelXpBonusPct}%</strong> XP below the level your last life reached ({p.PeakLevelAfter} after the next rebirth)</span>
      </div>
      <!-- Life records (2026-11-13): the fastest life that ended in a rebirth at
           level 50 and at 100. A life begun before the clock existed is untimed;
           the clock starts at the next rebirth. -->
      <div class="stats records" data-testid="rebirth-records">
        <span class="stat"><strong>{p.LifeSeconds ? formatDuration(p.LifeSeconds) : '—'}</strong> this life{#if !p.LifeSeconds}{' '}(timed from your next rebirth){/if}</span>
        <span class="stat"><strong>{p.BestLifeSecondsTo50 ? formatDuration(p.BestLifeSecondsTo50) : '—'}</strong> fastest life to a level-{50} rebirth</span>
        <span class="stat"><strong>{p.BestLifeSecondsTo100 ? formatDuration(p.BestLifeSecondsTo100) : '—'}</strong> fastest life to a level-100 rebirth</span>
      </div>
    </div>

    <p class="renown" data-testid="rebirth-renown">
      <strong>Renown {p.RenownedRebirths}</strong> &middot; +{p.DamageBonusPctNow}% damage, for good.
      {#if p.Renowned}
        Reborn now (level {p.Level}): <strong>+{p.DamageBonusPctAfter}%</strong>.
      {:else}
        Only a rebirth at level {p.RenownLevel} or above raises it &mdash; you are {p.Level}.
      {/if}
      <span class="dim">Each step is smaller; it never reaches {p.DamageBonusPctCap}%.</span>
    </p>

    <p class="pays" data-testid="rebirth-pays">
      <strong>Every rebirth</strong> pays <strong>Legacy Shards</strong> by the level the life reached
      ({formatNumber(p.ShardsEarned)} at level {p.Level}) for the Ancestral Boons below, and gives
      +{p.ReLevelXpBonusPct}% combat XP on every level below the one this life reached (level {p.PeakLevelAfter} after this one).
      {#if p.BloodlineCeilingAfter > p.BloodlineCeilingNow}
        It raises the bloodline ceiling - the highest an aptitude can be bred - from {p.BloodlineCeilingNow} to {p.BloodlineCeilingAfter}
        (rebirths 1 to {p.MaxRebirths}).
      {/if}
      <strong>The first {p.RewardedRebirths}</strong> also pay +2 skill points for good
      (now {p.SkillPointsFromRebirthsNow}) and Renown. {p.SecondPetSlotRebirths} rebirths open a second pet slot on every character.
      Rebirths 3, 5, 7 and 10 each bring an avatar, the tenth the Phoenix pet, and 20, 30 and 50 a title.
      There is no last rebirth.
    </p>

    {#if activeTrial}
      <p class="trial-active" data-testid="trial-active">
        <strong>This life is under the {activeTrial.Name}:</strong> {activeTrial.Rule}
        Reach the rebirth level and be reborn to finish it - {activeTrial.Reward}, and the title {activeTrial.TitleName}.
      </p>
    {/if}

    {#if p.Boons && p.Boons.length > 0}
      <AncestralBoons boons={p.Boons} shards={p.ShardBalance} />
    {/if}

    {#if trials.length > 0}
      <h3>Rebirth Trials</h3>
      <ul class="trials" data-testid="rebirth-trials">
        {#each trials as t (t.Id)}
          <li class:done={t.Completed} class:active={t.Active}>
            <strong>{t.Name}</strong>
            <span class="dim small">{t.Rule}</span>
            <span class="small">{t.Completed ? 'Finished' : t.Active ? 'This life' : 'Reward:'} {#if !t.Completed && !t.Active}{t.Reward} and the title {t.TitleName}{/if}</span>
          </li>
        {/each}
      </ul>
      <p class="dim tiny">
        Choose a trial when you are reborn. It holds for that whole life, and the rebirth that ends the life
        finishes it. Each pays once.
      </p>
    {/if}

    {#if carriers.length > 0}
      <h3>Your line after the rebirth</h3>
      {#if lostBest}
        <p class="warn lost-best" data-testid="rebirth-lost-best">
          <strong>{lostBest.best.Name || 'Your strongest member'}</strong> (aptitude total {lostBest.best.total}) will
          <strong>not</strong> carry: the members marked to keep go first, and {lostBest.weakest.Name || 'one of them'} has
          only {lostBest.weakest.total}. Unmark someone in the Hall to keep the better blood.
          <button type="button" class="inline-link" onclick={() => requestScreen('ancestors')}>Open the Hall</button>
        </p>
      {/if}
      <ul class="carriers" data-testid="rebirth-carriers">
        {#each carriers as m (m.CharacterId)}
          <li>
            <span class="who">
              <strong>{m.Name || 'Unnamed'}</strong>
              <span class="dim tiny">gen {m.GenerationIndex}{#if m.IsKept} &middot; kept{/if}{#if m.IsEpicMutation} &middot; epic{/if}</span>
            </span>
            <span class="apts" aria-label={APTITUDE_NAME_LIST}>
              {#each APTITUDES as apt (apt.short)}
                <span title={apt.name}>{apt.short} {apt.of(m)}</span>
              {/each}
            </span>
          </li>
        {/each}
      </ul>
      <p class="dim tiny">
        The strongest who carry, of {p.HallMembersKept}. Breed before you are reborn and the child can be among them -
        the next rebirth also lifts the bloodline ceiling to {p.BloodlineCeilingAfter}.
      </p>
    {/if}

    <h3>The road</h3>
    <RebirthRoadmap steps={p.Roadmap} taken={p.RebirthCount} />

    {#if !p.Capped}
      <!-- The Vault. -->
      <div class="vault" data-testid="rebirth-vault">
        <h3>The Vault &mdash; gear that survives</h3>
        <p class="dim small">
          A rebirth takes every piece of gear, except what you put in the Vault. Each piece costs gold by
          its rarity, paid from the gold the rebirth takes anyway, and waits in your chest, unworn, for the
          new run. You can wear it again once your attributes meet it <strong>and</strong> the new life has
          killed a monster in the region the piece comes from.
        </p>
        <div class="prices" data-testid="rebirth-vault-prices">
          {#each priceRows as row (row.tier)}
            <span class="price-chip" style:--rc={rarityColor(row.tier)}>
              <span class="r">{rarityName(row.tier)}</span>
              <span>{formatNumber(row.price)}</span>
            </span>
          {/each}
        </div>
        {#if !vaultOpen && !confirming}
          <button class="vault-open" onclick={() => (vaultOpen = true)}>Choose gear to keep&hellip;</button>
        {:else}
          {#if inventory.isPending}
            <p class="dim tiny">Reading your gear&hellip;</p>
          {:else if sortedGear.length === 0}
            <p class="dim tiny">No gear to keep.</p>
          {:else}
            <div class="vault-filters" role="group" aria-label="Filter by slot" data-testid="rebirth-keep-slots">
              <button class:active={slotFilter === null} onclick={() => (slotFilter = null)}>
                All <span class="count">{sortedGear.length}</span>
              </button>
              {#each gearSlots as s (s.index)}
                <button class:active={slotFilter === s.index} onclick={() => (slotFilter = s.index)}>
                  {s.label} <span class="count">{s.count}</span>
                </button>
              {/each}
            </div>
            <div class="vault-filters" role="group" aria-label="Filter by rarity" data-testid="rebirth-keep-tiers">
              <button class:active={tierFilter === null} onclick={() => (tierFilter = null)}>Any rarity</button>
              {#each gearTiers as t (t)}
                <button class:active={tierFilter === t} style:--rc={rarityColor(t)} class="tier" onclick={() => (tierFilter = t)}>
                  {rarityName(t)}
                </button>
              {/each}
            </div>
            {#if gearRegions.length > 1}
              <div class="vault-filters" role="group" aria-label="Filter by region" data-testid="rebirth-keep-regions">
                <button class:active={regionFilter === null} onclick={() => (regionFilter = null)}>Any region</button>
                {#each gearRegions as r (r)}
                  <button class:active={regionFilter === r} onclick={() => (regionFilter = r)}>Region {r}</button>
                {/each}
              </div>
            {/if}
            {#if keepCandidates.length === 0}
              <p class="dim tiny">No gear matches this filter.</p>
            {/if}
            <div class="keep-list" data-testid="rebirth-keep">
              {#each keepCandidates as e (e.Id)}
                <label class="keep-row">
                  <input type="checkbox" checked={keep.includes(e.Id)} disabled={working} onchange={() => toggleKeep(e.Id)} />
                  <span class="name" style="color: {rarityColor(e.QualityTier)}">{prettifyBaseId(e.BaseItemId)}</span>
                  <span class="dim tiny">[{rarityName(e.QualityTier)}]{#if regionOf(e.BaseItemId) > 0} &middot; R{regionOf(e.BaseItemId)}{/if}{#if e.IsEquipped} &middot; worn{/if}</span>
                  <span class="price">{formatNumber(priceOf(e.QualityTier))}</span>
                </label>
              {/each}
            </div>
            {#if filteredGear.length > keepRows}
              <button class="tiny-btn" onclick={() => (keepRows += KEEP_PAGE)}>
                Show {Math.min(KEEP_PAGE, filteredGear.length - keepRows)} more of {filteredGear.length}
              </button>
            {/if}
          {/if}
        {/if}
        <p class:warn={!keepAffordable} data-testid="rebirth-keep-total">
          Keeping {keep.length} {keep.length === 1 ? 'piece' : 'pieces'}: {formatNumber(keepTotal)} of
          {formatNumber(p.Gold)} gold.
        </p>
        {#if inventory.data !== undefined && atRisk.ids.length > 0 && !chosenTrial?.ForbidsVault}
          <div class="at-risk" data-testid="rebirth-at-risk">
            <p class="small">
              <strong>{atRisk.ids.length} {atRisk.ids.length === 1 ? 'piece' : 'pieces'}</strong> at
              <span style="color: {rarityColor(VAULT_WARN_TIER)}">{rarityName(VAULT_WARN_TIER)}</span> or better
              {atRisk.ids.length === 1 ? 'is' : 'are'} not in the Vault, the best
              <span style="color: {rarityColor(atRisk.bestTier)}">{rarityName(atRisk.bestTier)}</span>.
              The rebirth takes {atRisk.ids.length === 1 ? 'it' : 'them'}.
            </p>
            <button class="tiny-btn" data-testid="rebirth-keep-at-risk" disabled={working} onclick={keepAtRisk}>
              Keep {atRisk.ids.length === 1 ? 'it' : 'all of them'} &middot; {formatNumber(atRisk.price)} gold
            </button>
            <!-- Modul: say BEFORE the tap that the gold will not cover it
                 (signposts review, 2026-12-16): the total line turns red only
                 after, and the rebirth would then be refused as a whole. -->
            {#if keepTotal + atRisk.price > p.Gold}
              <span class="tiny warn" data-testid="rebirth-at-risk-short">
                more than your {formatNumber(p.Gold)} gold with what you keep already
              </span>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    <h3>Rebirth now</h3>
    {#if p.Capped}
      <p class="dim" data-testid="rebirth-capped">This server still caps rebirth at {p.MaxRebirths}.</p>
    {:else if !confirming}
      {#if !levelEnough}
        <p class="warn" data-testid="rebirth-level-floor">
          A rebirth opens at <strong>level {p.MinimumLevel}</strong> &mdash; you are {p.Level}. You can read the terms now.
        </p>
      {/if}
      <button class="rebirth-open" data-guide="rebirth-start" disabled={working} onclick={() => (confirming = true)}>
        Rebirth&hellip;
      </button>
    {:else}
      <div class="terms" data-testid="rebirth-terms">
        <p class="danger-note" data-testid="rebirth-warning">
          <strong>This cannot be undone.</strong> Your character goes back to
          level 1 and loses the gear, gold and materials listed below, for good.
          Read it through before you confirm.
        </p>
        {#if lostBest}
          <p class="danger-note" data-testid="rebirth-terms-lost-best">
            <strong>{lostBest.best.Name || 'Your strongest member'}</strong> ({lostBest.best.total}) is not among those
            who carry and will be lost.
          </p>
        {/if}
        <div class="columns">
          <div class="col lose">
            <strong>You lose</strong>
            <p>
              Level {p.Level} (back to 1), {formatNumber(p.Gold)} gold,
              {p.MaterialStacks} material {p.MaterialStacks === 1 ? 'stack' : 'stacks'},
              {Math.max(0, p.EquipmentPieces - keep.length)} {p.EquipmentPieces - keep.length === 1 ? 'piece' : 'pieces'} of gear{#if p.MarketListings > 0}
                and {p.MarketListings} market {p.MarketListings === 1 ? 'listing' : 'listings'}{/if},
              {p.SkillTreeLevels} skill tree {p.SkillTreeLevels === 1 ? 'level' : 'levels'},
              {p.AttributePoints} attribute points, your potions, the chronicle pass and
              the village gene pool ({p.VillageNewcomers} {p.VillageNewcomers === 1 ? 'newcomer' : 'newcomers'}).
              Everybody goes idle.
            </p>
          </div>
          <div class="col keep">
            <strong>You keep</strong>
            <p>
              {p.HallMembersKept} ancestors and their aptitudes,
              {p.Seals} {p.Seals === 1 ? 'Seal' : 'Seals'} ({p.SkillPointsFromSeals} skill points back at once),
              {p.InheritanceLevels} Inheritance levels, {formatNumber(p.ShardBalance)} shards,
              {formatNumber(p.Diamonds)} diamonds, {p.VillageBuildingLevels} village building levels,
              every pet, avatar, frame and title, your event currency (pumpkins) and event-shop buys,
              race and gathering masteries, the codex and your deeds{#if keep.length > 0},
                and the {keep.length} {keep.length === 1 ? 'piece' : 'pieces'} in the Vault{/if}.
            </p>
          </div>
          <div class="col gain">
            <strong>You gain</strong>
            <p>
              {formatNumber(p.ShardsEarned)} shards,
              a bloodline ceiling of {p.BloodlineCeilingAfter},
              {p.SkillPointsFromRebirthsAfter} skill points from rebirths, +{p.ReLevelXpBonusPct}% XP up to level
              {p.PeakLevelAfter}{#if p.Renowned}, and Renown {p.RenownedRebirths + 1} (+{p.DamageBonusPctAfter}% damage){/if}.
              {#each p.Roadmap.find((st) => st.Rebirth === p.RebirthCount + 1)?.Rewards.filter((r) => r.Kind !== 'skill_points' && r.Kind !== 'xp' && r.Kind !== 'bloodline') ?? [] as r (r.Kind + r.Name)}
                <span class="gain-item">{r.Name}{r.Kind === 'avatar' ? ' (avatar)' : ''}.</span>
              {/each}
            </p>
          </div>
        </div>
        {#if trials.some((t) => !t.Completed)}
          <fieldset class="trial-pick" data-testid="rebirth-trial-pick">
            <legend>Take a trial for the next life? (optional)</legend>
            <label class="trial-option">
              <input type="radio" name="rebirth-trial" checked={trialId === 0} onclick={() => (trialId = 0)} />
              <span>No trial</span>
            </label>
            {#each trials.filter((t) => !t.Completed) as t (t.Id)}
              <label class="trial-option">
                <input type="radio" name="rebirth-trial" checked={trialId === t.Id} onclick={() => (trialId = t.Id)} />
                <span><strong>{t.Name}</strong> <span class="dim small">{t.Rule} {t.Reward}.</span></span>
              </label>
            {/each}
            {#if chosenTrial}
              <p class="dim tiny">There is no way out of a trial but through it: the life lasts until it reaches the rebirth level.</p>
            {/if}
          </fieldset>
        {/if}
        {#if p.HeadName}
          <!-- F3: the handover, said before the player confirms (R7: an heir
               who no longer qualifies is set aside, and this says so first). -->
          <p class={p.HandoverHeirProblem ? 'warn' : 'dim'} data-testid="rebirth-handover">
            {handoverLine(p.HeadName, p.HandoverHeir, p.HandoverHeirProblem)}
          </p>
        {/if}
        {#if p.HallLetGo.length > 0}
          <!-- A count and the first names, not a wall: the dev fixture listed
               about 290 names here (2026-11-13), which read as noise right
               where the player decides. The whole list is one tap away. -->
          <p class="warn" data-testid="rebirth-letgo">
            <strong>The Hall lets go {p.HallLetGo.length}, permanently:</strong>
            {(letGoOpen ? p.HallLetGo : p.HallLetGo.slice(0, LET_GO_SHOWN)).join(', ')}{#if !letGoOpen && p.HallLetGo.length > LET_GO_SHOWN}
              &hellip; <button type="button" class="inline-link" onclick={() => (letGoOpen = true)}>and {p.HallLetGo.length - LET_GO_SHOWN} more</button>{:else}.{/if}
            Mark someone <em>Keep</em> in the Hall of Ancestors to change who.
          </p>
        {/if}
        {#if !levelEnough}
          <p class="warn" data-testid="rebirth-level-floor">
            A rebirth opens at <strong>level {p.MinimumLevel}</strong> &mdash; you are {p.Level}.
          </p>
        {/if}
        <label class="typeword">
          <span>Type <strong>{REBIRTH_CONFIRMATION_WORD}</strong> to confirm</span>
          <input
            data-testid="rebirth-confirm-word"
            bind:value={typed}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder={REBIRTH_CONFIRMATION_WORD}
            disabled={working}
          />
        </label>
        <div class="confirm-row">
          <button class="rebirth-cancel" disabled={working} onclick={() => { confirming = false; typed = ''; }}>
            Cancel
          </button>
          <button class="rebirth-confirm danger" disabled={working || !wordTyped || !keepAffordable || !levelEnough} onclick={rebirth}>
            {working ? 'Rebirthing…' : 'Yes, rebirth now'}
          </button>
        </div>
      </div>
    {/if}

    {#if last && last.Result === 'Ok'}
      <p class="dim tiny" data-testid="rebirth-last">
        Last rebirth: Renown {last.RenownedRebirths}, +{last.DamageBonusPct}% damage, +{formatNumber(last.ShardsEarned)} shards.
      </p>
    {/if}
  {/if}
</section>

<style>
  .panel {
    display: grid;
    gap: 0.5rem;
  }

  h2,
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }

  h3 {
    margin-top: 0.6rem;
    font-size: 0.95rem;
  }

  .hero {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 1.2rem;
    padding: 0.7rem;
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--accent) 10%, var(--bg));
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
  }

  .count {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .shield {
    display: inline-grid;
    place-items: center;
    /* width, not min-width: app.css's phone rule `.panel * { min-width: 0 !important }` flattens a min-width to a sliver. */
    flex: 0 0 auto;
    width: 2.8rem;
    height: 2.8rem;
    padding-bottom: 0.4rem;
    clip-path: polygon(0 0, 100% 0, 100% 62%, 50% 100%, 0 62%);
    background: color-mix(in srgb, var(--accent) 40%, var(--bg));
    font-size: 1.2rem;
    font-weight: 800;
  }

  .shield.max {
    background: linear-gradient(160deg, #fff4b0, #ffd700 45%, #b8860b);
    color: #3a2a00;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.9rem;
    font-size: 0.85rem;
  }

  .vault {
    display: grid;
    gap: 0.45rem;
    padding: 0.6rem;
    border-radius: var(--radius);
    border: 1px dashed color-mix(in srgb, var(--accent) 55%, var(--border));
  }

  .vault h3 {
    margin-top: 0;
  }

  .prices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .price-chip {
    display: inline-flex;
    gap: 0.35rem;
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    border: 1px solid var(--rc);
    font-size: 0.75rem;
  }

  .price-chip .r {
    color: var(--rc);
    font-weight: 700;
  }

  .vault-open {
    justify-self: start;
    flex-shrink: 0;
  }

  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 0.5rem;
  }

  .col {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    padding: 0.5rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
  }

  .col.lose strong {
    color: var(--danger-text);
  }

  .col.keep strong {
    color: var(--accent);
  }

  .col.gain strong {
    color: #7ed957;
  }

  .gain-item {
    font-weight: 700;
  }

  p {
    margin: 0;
    line-height: 1.4;
    max-width: 78ch;
    overflow-wrap: anywhere;
  }

  .terms {
    display: grid;
    gap: 0.4rem;
    padding: 0.5rem 0.6rem;
    background: var(--bg);
    border-radius: var(--radius);
  }

  .confirm-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.2rem;
  }

  .confirm-row button,
  .rebirth-open {
    flex-shrink: 0;
    justify-self: start;
  }

  .small {
    font-size: 0.85rem;
  }
  .warn {
    color: var(--warn);
  }

  .danger-note {
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--danger);
    border-radius: var(--radius);
    color: var(--danger-text);
  }

  .keep {
    display: grid;
    gap: 0.35rem;
  }

  .vault-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .vault-filters button {
    display: inline-flex;
    align-items: baseline;
    gap: 0.3rem;
    font-size: 0.8rem;
    color: var(--text-dim);
  }

  .vault-filters button.tier {
    color: var(--rc);
  }

  .vault-filters button.active {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 700;
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .vault-filters button.tier.active {
    border-color: var(--rc);
    color: var(--rc);
    background: color-mix(in srgb, var(--rc) 18%, transparent);
  }

  .vault-filters .count {
    font-size: var(--fs-xs);
    opacity: 0.75;
    font-variant-numeric: tabular-nums;
  }

  .at-risk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.6rem;
    padding: 0.4rem 0.5rem;
    border: 1px solid var(--brass);
    border-radius: var(--radius);
  }

  .at-risk p {
    margin: 0;
    flex: 1 1 14rem;
  }

  .keep-list {
    display: grid;
    gap: 0.15rem;
    max-height: 16rem;
    overflow-y: auto;
  }

  .keep-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 2.75rem;
    font-size: 0.85rem;
  }

  .keep-row input {
    flex-shrink: 0;
    width: 1.4rem;
    height: 1.4rem;
  }

  .keep-row .name {
    flex: 1 1 auto;
    min-width: 6rem;
    overflow-wrap: anywhere;
  }

  .keep-row .price {
    flex-shrink: 0;
    margin-left: auto;
  }

  .typeword {
    display: grid;
    gap: 0.25rem;
    font-size: 0.85rem;
  }

  .typeword input {
    max-width: 14rem;
    text-transform: uppercase;
  }

  .carriers {
    list-style: none;
    margin: 0 0 0.4rem;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }

  .carriers li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem 0.8rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
  }

  .carriers .who {
    display: grid;
    min-width: 0;
  }

  .carriers .apts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.6rem;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }

  .trial-active {
    border-left: 3px solid var(--accent, #d4a64a);
    padding: 0.4rem 0.6rem;
    margin: 0;
  }
  .trials {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .trials li {
    display: grid;
    gap: 0.15rem;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
    border-radius: 8px;
    padding: 0.45rem 0.7rem;
  }
  .trials li.done {
    opacity: 0.65;
  }
  .trials li.active {
    border-color: var(--accent, #d4a64a);
  }
  .trial-pick {
    border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
    border-radius: 8px;
    padding: 0.5rem 0.75rem;
    display: grid;
    gap: 0.3rem;
  }
  .trial-option {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    min-height: 44px;
    padding: 0.2rem 0;
  }

  .lost-best {
    margin: 0.2rem 0 0.5rem;
  }

  /* A link inside a sentence still needs a thumb-sized target (check:touch,
     390px): 44px tall via inline-flex, with the extra height taken back by
     negative margins so the line of text does not grow. */
  .inline-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -12px 0;
    padding: 0 2px;
    background: none;
    background-image: none;
    box-shadow: none;
    border: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
