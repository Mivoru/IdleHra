<script lang="ts">
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';
  import MomentCard from '../lib/ui/MomentCard.svelte';
  import Money from '../lib/ui/Money.svelte';
  import { play } from '../lib/ui/audio';
  import { createQuery, keepPreviousData, useQueryClient } from '@tanstack/svelte-query';
  import { motionMs } from '../lib/ui/motion';
  import { commandResults, playerState, pushLocalNotice } from '../lib/stores/game';
  import { requestScreen } from '../lib/stores/navigation';
  import {
    queryKeys,
    fetchBreedingRoster,
    fetchBreedingPreview,
    fetchVillagerBreedingPreview,
    fetchVillageNewcomers,
    fetchTraits,
    fetchAncestorsHall,
    fetchRebirthPreview,
    fetchBreedingAdvice,
    type BreedingSuggestion,
    fetchFamilySummary,
  } from '../lib/net/rest';
  import { bloodGoalFor, bloodGoals, currentAccountId } from '../lib/ui/bloodGoal';
  import { bestAt, PREF_BREEDING_PURPOSE, goalVerdict, purposeFrom, WORKS, whereIs, workVerdicts, type Purpose } from '../lib/ui/bloodWork';
  import { memberName } from '../lib/ui/familyNext';
  import { workersOf } from '../lib/ui/workers';
  import { readPref, writePref } from '../lib/net/prefs';
  import {
    executeBreeding,
    executeVillagerBreeding,
    APTITUDES,
    selectableAptitudeCount,
    clampSelectionMask,
    upMutationPercent,
    bestVillagerAptitudeFor,
    SELECTION_UNLOCK_LEVELS,
    APTITUDE_VILLAGE_CEILING,
    setAncestorKept,
  } from '../lib/net/commands';
  import { connection } from '../lib/net/connection';
  import { backgroundUrl, raceIcon } from '../lib/ui/sprites';
  import { spriteUrl } from '../lib/ui/spriteUrl';
  import { APTITUDES as APTITUDE_VALUES } from '../lib/ui/aptitudes';
  import AptitudePanel from '../lib/ui/AptitudePanel.svelte';
  import BloodlinePath from '../lib/ui/BloodlinePath.svelte';
  import ChildForecast from '../lib/ui/ChildForecast.svelte';
  import ChildPreview from '../lib/ui/ChildPreview.svelte';
  import PersonPicker from '../lib/ui/PersonPicker.svelte';
  import QueryError from '../lib/ui/QueryError.svelte';
  import RaceIcon from '../lib/ui/RaceIcon.svelte';
  import { raceName } from '../lib/ui/races';
  import {
    heroPerson,
    partnerCharacterPerson,
    villagerPerson,
    sortForPicker,
    villagerBlockedReason,
    characterPartnerBlockedReason,
    toggleSelection,
    selectionMaskOf,
  } from '../lib/ui/breedingPicker';

  const client = useQueryClient();
  const roster = createQuery(() => ({ queryKey: queryKeys.breedingRoster, queryFn: fetchBreedingRoster }));
  const village = createQuery(() => ({
    queryKey: queryKeys.villageNewcomers,
    queryFn: fetchVillageNewcomers,
  }));
  const traitCatalogue = createQuery(() => ({ queryKey: queryKeys.traits, queryFn: fetchTraits, staleTime: Infinity }));
  const catalogue = $derived(traitCatalogue.data ?? []);

  // The loop around this screen (BloodlinePath): who is growing and who
  // carries come from the Hall, the bloodline ceiling from the rebirth preview.
  const hall = createQuery(() => ({
    queryKey: queryKeys.ancestorsHall,
    queryFn: fetchAncestorsHall,
    // A child grows up while the player looks at this screen; the server
    // settles it when the Hall is read, so read it again while one is growing.
    refetchInterval: (query) => (query.state.data?.Members.some((m) => m.AgePhase === 0) ? 60_000 : false),
  }));
  const rebirth = createQuery(() => ({ queryKey: queryKeys.rebirthPreview, queryFn: fetchRebirthPreview }));

  // Blood goals (1.154.0): the account's goal trait marks its carriers in both
  // pickers and its row in ChildPreview. The sources (for "neither parent
  // carries it") come from the family summary; the odds stay the preview's.
  const bloodAccount = currentAccountId();
  const bloodGoalId = $derived(bloodGoalFor($bloodGoals, bloodAccount));
  const familySummary = createQuery(() => ({
    queryKey: queryKeys.familySummary,
    queryFn: fetchFamilySummary,
    enabled: bloodGoalId !== null,
  }));
  const bloodGoalSource = $derived(familySummary.data?.TraitSources?.find((s) => s.TraitId === bloodGoalId) ?? null);
  const bloodGoalTrait = $derived(bloodGoalId === null ? null : (catalogue.find((t) => t.Id === bloodGoalId) ?? null));

  const snap = $derived($playerState);
  const breedingLevel = $derived(snap?.BreedingLevel ?? 0);

  // Modul: ONE QUESTION, NOT TWO TABS.
  //
  // This screen used to open on a tab choice - "Marry the village" against
  // "Cross your own" - which asks a player to understand the difference before
  // they are allowed to begin. It is one hero and one partner, with the partner
  // list grouped. The two engine methods still exist; which one gets called
  // falls out of what was picked.
  //
  // Modul: AND NO <select>. Both pickers were native selects whose options
  // counted down every second, which on Android's WebView closes the open
  // dialog or drops the choice - see PersonPicker.svelte and breedingPicker.ts.
  //
  // Modul: THE ANSWER BEFORE THE RULES (2026-10-14). The owner found the
  // screen hard to follow: the preview opened with a paragraph of odds per
  // aptitude and the button sat about two screens down on a phone. The order
  // is now the decision's own order - the pair, what you breed for, the child
  // drawn on one track per aptitude with a one-line verdict (ChildForecast),
  // then the price and the button - and the mechanics are behind a toggle.

  // --- who is breeding ------------------------------------------------------

  let heroId = $state('');

  /** '' when nobody is chosen; 'v:<id>' for a villager, 'c:<guid>' for one of your own. */
  let partnerKey = $state('');

  const candidates = $derived(roster.data ?? []);
  const newcomers = $derived(village.data?.Newcomers ?? []);
  const innLevel = $derived(village.data?.InnLevel ?? 0);

  const hero = $derived(candidates.find((c) => c.CharacterId === heroId));

  const partnerIsVillager = $derived(partnerKey.startsWith('v:'));
  const partnerVillagerId = $derived(partnerIsVillager ? Number(partnerKey.slice(2)) : 0);
  const partnerCharacterId = $derived(partnerKey.startsWith('c:') ? partnerKey.slice(2) : '');
  const partnerCharacter = $derived(candidates.find((c) => c.CharacterId === partnerCharacterId));

  // A rest is shown in whole minutes, so the clock does not need to be finer
  // than this - and nothing the player is touching re-renders every second.
  let nowSeconds = $state(Math.floor(connection.serverNowMs() / 1000));
  $effect(() => {
    const timer = setInterval(() => {
      nowSeconds = Math.floor(connection.serverNowMs() / 1000);
    }, 15_000);
    return () => clearInterval(timer);
  });

  const heroGroups = $derived([
    {
      title: 'Your line',
      hint: 'Any grown adult who is not resting. There is no level requirement.',
      people: sortForPicker(candidates.map((c) => heroPerson(c, nowSeconds, catalogue))),
    },
  ]);

  // THE VILLAGE FIRST, and that order is not cosmetic: a child copies each
  // aptitude whole from one parent, so crossing your own line converges on what
  // you already have. Outside blood is the only thing that puts a new number in.
  const partnerGroups = $derived([
    {
      title: 'From the village - new blood',
      hint: 'Only outside blood brings a number your line does not already have.',
      people: sortForPicker(newcomers.map((p) => villagerPerson(hero, p, catalogue))),
    },
    {
      title: 'Your own line - refines what you have',
      people: sortForPicker(candidates.map((c) => partnerCharacterPerson(hero, c, nowSeconds, catalogue))),
    },
  ]);

  // Modul: BEST MATCHES (2026-11-13). Choosing a partner meant opening the
  // preview for each candidate in turn and comparing bands by eye, while
  // dodging relatives nothing marked. The server ranks the eligible partners
  // by the child they would make (BreedingMatchmaker, from the same bands the
  // forecast draws) and says which aptitudes to tick; one tap takes both.
  //
  // Modul: FOR A PURPOSE (2026-12-24). The total alone could not tell a fighter
  // from a gatherer and ignored the blood goal. The player says what the child
  // is for; the server ranks this hero's partners by it and names the best pair
  // of the whole family (BreedingAdvisor).
  let storedPurpose = $state(readPref(PREF_BREEDING_PURPOSE));
  const purpose = $derived(purposeFrom(storedPurpose, bloodGoalId));
  const wantedTrait = $derived(purpose === 'trait' ? bloodGoalId : null);
  const purposes = $derived<{ id: Purpose; label: string; hint: string }[]>([
    { id: 'blood', label: 'Stronger blood', hint: 'the highest total' },
    { id: 'fight', label: 'Fighting', hint: 'damage and health' },
    { id: 'gather', label: 'Gathering', hint: 'speed and yield' },
    ...(bloodGoalTrait ? [{ id: 'trait' as const, label: bloodGoalTrait.Name, hint: 'your blood goal' }] : []),
  ]);
  const advice = createQuery(() => ({
    queryKey: queryKeys.breedingAdvice(purpose, wantedTrait, heroId),
    queryFn: () => fetchBreedingAdvice(purpose, wantedTrait, heroId),
    enabled: breedingLevel > 0,
    placeholderData: keepPreviousData,
  }));
  const partners = $derived(heroId === '' ? [] : (advice.data?.Partners ?? []));
  const bestPair = $derived(advice.data?.BestPair ?? null);

  function choosePurpose(next: Purpose) {
    storedPurpose = next;
    writePref(PREF_BREEDING_PURPOSE, next);
  }

  function takePair(pair: BreedingSuggestion) {
    selectHero(pair.HeroKey);
    takeSuggestion(pair.Key, pair.SelectionMask);
  }

  /** What a suggested pair promises for the chosen purpose, or '' for the total. */
  function promise(s: BreedingSuggestion): string {
    if (s.WorkLow) return `aptitudes give at least ${s.WorkLow}`;
    if (s.TraitChancePct > 0) return `${s.TraitChancePct}% chance of ${bloodGoalTrait?.Name ?? 'the trait'}`;
    return s.TraitChancePct === 0 ? `neither carries ${bloodGoalTrait?.Name ?? 'the trait'}` : '';
  }

  // Whoever does this work best now: what the child has to beat.
  const holder = $derived.by(() => {
    const work = WORKS.find((w) => w.work === purpose);
    const member = work ? bestAt(hall.data?.Members ?? [], work.work) : null;
    return work && member ? { who: work.who, member, line: work.of(member)?.Line ?? '' } : null;
  });

  function takeSuggestion(key: string, mask: number) {
    partnerKey = key;
    const order: number[] = [];
    for (let i = 0; i < APTITUDES.length; i++) if ((mask & (1 << i)) !== 0) order.push(i);
    selectionOrder = order;
  }

  const heroName = $derived(heroGroups[0].people.find((p) => p.key === 'c:' + heroId)?.name ?? 'your hero');

  // Modul: A HERO IS ALREADY CHOSEN (2026-11-13). The lab opened on an empty
  // "Choose a hero..." with the partner picker greyed out, so Best matches -
  // the list that answers "who should I pair with?" - stayed hidden until a
  // first tap nothing asked for. The strongest grown adult who is free to
  // breed (the picker's own first entry) is chosen once, when the roster
  // arrives; any later pick is the player's.
  let heroAutoPicked = false;
  $effect(() => {
    if (heroAutoPicked || heroId !== '') return;
    const first = heroGroups[0].people.find((p) => p.blocked === null);
    if (!first) return;
    heroAutoPicked = true;
    selectHero(first.key);
  });
  const partnerName = $derived(
    partnerGroups.flatMap((g) => g.people).find((p) => p.key === partnerKey)?.name ?? 'the partner',
  );

  /**
   * Choosing a hero also re-checks the partner. The old screen kept a partner
   * who could no longer pair with the new hero - two men, say - so the Breed
   * button went grey and nothing said why.
   */
  function selectHero(key: string) {
    heroId = key.slice(2);
    const nextHero = candidates.find((c) => c.CharacterId === heroId);
    if (!partnerKey || !nextHero) return;

    let stillValid = false;
    if (partnerKey.startsWith('v:')) {
      const person = newcomers.find((p) => 'v:' + p.Id === partnerKey);
      stillValid = person !== undefined && villagerBlockedReason(nextHero, person) === null;
    } else {
      const other = candidates.find((c) => 'c:' + c.CharacterId === partnerKey);
      stillValid = other !== undefined && characterPartnerBlockedReason(nextHero, other, nowSeconds) === null;
    }
    if (!stillValid) partnerKey = '';
  }

  // --- what you are breeding FOR --------------------------------------------

  /**
   * Modul: THE BREEDING GROUNDS FINALLY DOES SOMETHING.
   *
   * Its level was read in four places on the server and every one of them
   * tested `<= 0`, so every upgrade past the first changed no number anywhere
   * in the game. It buys SELECTION now: a chosen aptitude takes the better
   * parent's value outright instead of the weighted coin.
   */
  const selectableCount = $derived(selectableAptitudeCount(breedingLevel));

  /** The order the player ticked them in, so the OLDEST is the one dropped. */
  let selectionOrder = $state<number[]>([]);

  /** Trimmed the way the server trims it, so the screen cannot promise more than it sends. */
  const effectiveMask = $derived(
    clampSelectionMask(selectionMaskOf(selectionOrder.slice(-Math.max(0, selectableCount))), breedingLevel),
  );

  function toggleAptitude(index: number) {
    selectionOrder = toggleSelection(selectionOrder, index, selectableCount);
  }

  const nextSelectionLevel = $derived(
    SELECTION_UNLOCK_LEVELS.find((level) => level > breedingLevel) ?? null,
  );

  // --- the preview -----------------------------------------------------------

  const villagePreview = createQuery(() => ({
    queryKey: queryKeys.villagerBreedingPreview(heroId, partnerVillagerId),
    queryFn: () => fetchVillagerBreedingPreview(heroId, partnerVillagerId),
    enabled: heroId !== '' && partnerVillagerId > 0,
  }));

  /**
   * Modul: the roster pairing is ORDERED - the paternal side has to be the man -
   * and the player is not asked which is which. Whichever of the two is male
   * goes in first, exactly what the engine already does for a village pairing.
   */
  const paternalId = $derived(
    hero && partnerCharacter ? (hero.IsFemale ? partnerCharacter.CharacterId : hero.CharacterId) : '',
  );
  const maternalId = $derived(
    hero && partnerCharacter ? (hero.IsFemale ? hero.CharacterId : partnerCharacter.CharacterId) : '',
  );

  const rosterPreview = createQuery(() => ({
    queryKey: queryKeys.breedingPreview(paternalId, maternalId),
    queryFn: () => fetchBreedingPreview(paternalId, maternalId),
    enabled: paternalId !== '' && maternalId !== '' && paternalId !== maternalId,
  }));

  const preview = $derived(
    partnerKey === '' ? undefined : partnerIsVillager ? villagePreview.data : rosterPreview.data,
  );

  // Modul: THE CHILD'S RACE (2026-11-13). Any two races may pair, and the
  // child is born as one of the two parents' races. The options are the
  // preview's (the server's default first), so the picker never offers a race
  // the engine would replace. 0 = the default; reset with every new partner.
  let childRace = $state(0);
  const raceOptions = $derived(preview?.ChildRaceOptions ?? []);
  const chosenRace = $derived(
    raceOptions.includes(childRace) ? childRace : (raceOptions[0] ?? 0),
  );
  $effect(() => {
    void partnerKey;
    void heroId;
    childRace = 0;
  });

  const generation = $derived(
    !hero
      ? null
      : partnerIsVillager
        ? hero.GenerationIndex
        : partnerCharacter
          ? Math.max(hero.GenerationIndex, partnerCharacter.GenerationIndex)
          : null,
  );

  /**
   * Modul: the preview answers in SERVER CODES - "parent_on_cooldown" was
   * rendered to the player verbatim once. An unknown code falls through to the
   * raw string rather than a shrug, so a new one is visible rather than swallowed.
   */
  function refusal(code: string): string {
    switch (code) {
      case 'parent_not_adult':
        return 'A parent has to be a grown adult. A child grows up within an hour of birth.';
      case 'parent_locked_in_escrow':
        return 'That character is locked in a trade.';
      case 'parent_on_cooldown':
        return 'That character is still resting after the last child.';
      case 'villager_already_married':
        return 'They have already married into your line. Everyone marries once.';
      case 'same_sex':
        return 'A pair needs one of each.';
      case 'sex_roles_swapped':
        return 'Swap them over - the paternal side has to be the man.';
      case 'race_mismatch':
        return 'The two are of different races.';
      default:
        return code;
    }
  }

  // Modul: WHAT HAPPENED, AND WHAT NEXT. A birth used to clear the partner and
  // say nothing on this screen, so the one step everything else hangs on -
  // field the child - was small print under the button. The Hall is read
  // before the Breed press and again after; whoever is new is the child. That
  // keeps the banner true when the server refuses (no new member, no banner)
  // and names the actual child rather than a guess.
  let hallBefore = $state<Set<string> | null>(null);
  const bornChild = $derived(
    hallBefore === null ? undefined : (hall.data?.Members ?? []).find((m) => !hallBefore!.has(m.CharacterId)),
  );

  // A birth had no sound at all - the emotional centre of the long game
  // (AUDIO_REQUIREMENTS.md 3). Once per child, when the banner appears.
  const CHILD_BORN = 35;
  let lastBornId = '';
  let bornNode = $state<HTMLElement>();
  $effect(() => {
    if (!bornChild || bornChild.CharacterId === lastBornId) return;
    lastBornId = bornChild.CharacterId;
    play('childBorn');
    // The card says it; the toast with the same news would stand on top of it.
    commandResults.update((list) => list.filter((r) => r.code !== CHILD_BORN));
    // On a phone the forecast above folds away and leaves the news off-screen.
    requestAnimationFrame(() => bornNode?.scrollIntoView({ block: 'nearest', behavior: motionMs(1) ? 'smooth' : 'auto' }));
  });

  // Modul: KEEP THE CHILD AT BIRTH (2026-11-13). Marked members carry first,
  // so a child better than the weakest marked one is cut at the next rebirth
  // unless somebody acts - on production the owner had a 75 outside a marked
  // ten whose weakest was 46. The birth is the moment to ask: the banner
  // offers to keep the child in that member's place (WouldCarry is the
  // server's; two ordinary keep commands).
  const bornSwap = $derived.by(() => {
    if (!bornChild || bornChild.WouldCarry || bornChild.IsKept) return null;
    const total = (m: { AptitudeStrength: number; AptitudeSkill: number; AptitudeEndurance: number; AptitudeFortune: number }) =>
      m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune;
    const marked = (hall.data?.Members ?? []).filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter);
    if (marked.length === 0) return null;
    const weakest = marked.reduce((a, b) => (total(b) < total(a) ? b : a));
    return total(bornChild) > total(weakest) ? weakest : null;
  });
  let bornKeptId = $state('');

  // What the child turned out to be good for, against everybody else grown.
  // The asked-for work always gets its answer; the other one only when the
  // child is the best at it.
  const bornWork = $derived(
    bornChild ? workVerdicts(bornChild, hall.data?.Members ?? []).filter((v) => v.best || v.work === purpose) : [],
  );

  // Whether the trait they were bred for came through.
  const bornGoal = $derived(
    bornChild && wantedTrait !== null && bloodGoalTrait
      ? goalVerdict(bornChild.TraitMask, wantedTrait, bloodGoalTrait.Name)
      : null,
  );

  function keepBorn() {
    if (!bornChild || !bornSwap) return;
    const off = setAncestorKept(bornSwap.CharacterId, false);
    if (!off.ok) return pushLocalNotice(off.reason, 'error');
    const on = setAncestorKept(bornChild.CharacterId, true);
    if (!on.ok) return pushLocalNotice(on.reason, 'error');
    bornKeptId = bornChild.CharacterId;
    setTimeout(() => client.invalidateQueries({ queryKey: queryKeys.ancestorsHall }), 900);
  }

  function breed() {
    hallBefore = new Set((hall.data?.Members ?? []).map((m) => m.CharacterId));
    const outcome = partnerIsVillager
      ? executeVillagerBreeding(heroId, partnerVillagerId, breedingLevel, effectiveMask, chosenRace)
      : executeBreeding(paternalId, maternalId, breedingLevel, effectiveMask, chosenRace);

    if (!outcome.ok) {
      hallBefore = null;
      return pushLocalNotice(outcome.reason, 'error');
    }

    // A villager marries once, so the choice is spent the moment this lands;
    // a partner from your own line is now resting. Either way the old choice
    // cannot be pressed again, so it is cleared rather than left greyed.
    partnerKey = '';

    setTimeout(() => {
      client.invalidateQueries({ queryKey: queryKeys.breedingRoster });
      client.invalidateQueries({ queryKey: queryKeys.villageNewcomers });
      client.invalidateQueries({ queryKey: queryKeys.ancestorsHall });
      // The pair just used is resting or spent, so the old advice is wrong.
      client.invalidateQueries({ queryKey: queryKeys.breedingAdviceAll });
    }, 900);
  }

  const canBreed = $derived(
    breedingLevel > 0 &&
      heroId !== '' &&
      partnerKey !== '' &&
      (preview ? preview.IsEligible && preview.HasSufficientGold : false),
  );
</script>

<div class="breeding-screen">
  <ScreenBanner art="banner_breeding" line="Every child carries the best of two lines." />
  <BloodlinePath
    hall={hall.data}
    workers={workersOf(snap)}
    roster={candidates}
    {breedingLevel}
    {nowSeconds}
    newcomers={newcomers.length}
    ceilingNow={rebirth.data?.BloodlineCeilingNow ?? null}
    ceilingAfter={rebirth.data?.BloodlineCeilingAfter ?? null}
    capped={rebirth.data?.Capped ?? false}
  />

  <div class="grid">
    <section class="panel lab">
      <h2>Breeding lab</h2>

      <!-- Modul: WHERE THIS SITS. Task 109 cut five blocks of rules prose
           around the lab to one line per control; the full rules are the
           Wiki's Bloodline page, and BloodlinePath above carries the loop. -->
      <p class="interlocks dim tiny">
        What you breed into the <strong>Hall of Ancestors</strong> is what
        survives a rebirth; levels, gear, gold and the village folk do not.
      </p>

      <!-- Modul: the pickers below say "You have no characters" and "Nobody to
           choose from" when their lists are empty - which a failed request also
           produces. Name the failure above them instead. -->
      {#if roster.isError && roster.data === undefined}
        <QueryError query={roster} what="your characters" />
      {/if}
      {#if village.isError && village.data === undefined}
        <QueryError query={village} what="your village" />
      {/if}

      {#if breedingLevel > 0}
        <fieldset class="purpose" data-testid="breeding-purpose" data-purpose={purpose} aria-busy={advice.isPlaceholderData}>
          <legend>What is the next child for?</legend>
          <div class="purposes">
            {#each purposes as p (p.id)}
              <button type="button" class:on={purpose === p.id} aria-pressed={purpose === p.id} data-purpose-id={p.id} onclick={() => choosePurpose(p.id)}>
                <strong>{p.label}</strong> <span class="dim tiny">{p.hint}</span>
              </button>
            {/each}
            {#if !bloodGoalTrait}
              <button type="button" onclick={() => requestScreen('family', { tab: 'blood' })}>
                <strong>A trait</strong> <span class="dim tiny">choose a blood goal</span>
              </button>
            {/if}
          </div>
          {#if holder}
            <p class="tiny" data-testid="breeding-holder" data-character-id={holder.member.CharacterId}>
              Your best {holder.who} now: <strong>{memberName(holder.member)}</strong>, {whereIs(holder.member, hall.data?.PlayableSlots ?? 0)}.
              Their blood gives {holder.line}.
            </p>
          {/if}
          {#if bestPair}
            {@const heroPart = heroGroups[0].people.find((p) => p.key === bestPair.HeroKey)?.name ?? 'your hero'}
            <div class="best-pair" data-testid="breeding-best-pair" data-hero={bestPair.HeroKey} data-partner={bestPair.Key}>
              <span>
                <span class="dim tiny">Best pair in the family</span>
                <strong>{heroPart} and {bestPair.Name}</strong>
                <span class="dim tiny">
                  {promise(bestPair) || `a child of about ${Math.round(bestPair.ExpectedTotal)} in total`}{#if bestPair.IsRelated} &middot; <span class="risk">related</span>{/if}
                </span>
              </span>
              <button type="button" data-testid="breeding-take-pair" disabled={advice.isPlaceholderData} onclick={() => takePair(bestPair)}>
                {heroId && 'c:' + heroId === bestPair.HeroKey && partnerKey === bestPair.Key ? 'Chosen' : 'Choose both'}
              </button>
            </div>
          {:else if advice.isError && !advice.data}
            <QueryError query={advice} what="the best pair" />
          {:else if advice.data}
            <p class="dim tiny" data-testid="breeding-no-pair">No two people can marry right now.</p>
          {/if}
        </fieldset>
      {/if}

      <!-- The pair, side by side where there is room: the decision is one
           hero against one partner, and it reads as a pair. -->
      <div class="pair">
        <PersonPicker
          testId="hero-picker"
          label="Your hero"
          placeholder="Choose a hero..."
          groups={heroGroups}
          selectedKey={heroId ? 'c:' + heroId : ''}
          onSelect={selectHero}
          emptyText="You have no characters with a bloodline yet."
          goalTraitId={bloodGoalId}
        />
        <span class="times" aria-hidden="true">&times;</span>
        <PersonPicker
          testId="partner-picker"
          label="Partner"
          placeholder={heroId ? 'Choose a partner...' : 'Choose your hero first'}
          groups={partnerGroups}
          selectedKey={partnerKey}
          onSelect={(key) => (partnerKey = key)}
          disabled={heroId === ''}
          emptyText="Nobody to choose from here."
          goalTraitId={bloodGoalId}
        />
      </div>
      {#if bloodGoalTrait}
        <p class="blood-goal-line dim tiny" data-testid="breeding-blood-goal" data-trait-id={bloodGoalTrait.Id}>
          Blood goal: <strong>{bloodGoalTrait.Name}</strong>. People who carry it are marked <span class="goal-chip">goal</span>.
          <button type="button" class="inline-go" onclick={() => requestScreen('family', { tab: 'blood' })}>Family · Blood</button>
        </p>
      {/if}

      {#if partners.length > 0}
        <div class="matches" data-testid="breeding-matches">
          <strong class="small">Best matches for {heroName}</strong>
          <ul>
            {#each partners as s (s.Key)}
              <li>
                <button
                  type="button"
                  class="match"
                  class:on={partnerKey === s.Key}
                  data-testid="breeding-match"
                  data-key={s.Key}
                  onclick={() => takeSuggestion(s.Key, s.SelectionMask)}
                >
                  <RaceIcon raceId={s.RaceId} />
                  <span class="who">
                    <strong>{s.Name}</strong>
                    <span class="dim tiny">
                      {s.IsVillager ? 'newcomer' : 'your line'}{#if s.IsRelated} &middot; <span class="risk">related</span>{/if}{#if promise(s)}{' '}&middot; {promise(s)}{/if}
                    </span>
                  </span>
                  <span class="score" title="Expected aptitude total of the child (lowest possible in brackets)">
                    ~{Math.round(s.ExpectedTotal)} <span class="dim tiny">({s.ChildFloorTotal}+)</span>
                  </span>
                </button>
              </li>
            {/each}
          </ul>
          <p class="dim tiny">
            Ranked by the child they would make for this purpose. A tap picks the partner and the aptitudes to breed for.
            {#if holder}The figures are what the child's aptitudes give; traits can add or take away.{/if}
          </p>
        </div>
      {/if}

      <!-- Modul: WHICH LIST TO PICK FROM, stated rather than implied. The Inn
           figure is bestVillagerAptitudeFor, pinned to the server by
           serverMirrors.test.ts. -->
      <p class="dim tiny">
        A <strong>village</strong> newcomer raises a bloodline (Inn level {innLevel}:
        up to <strong>{bestVillagerAptitudeFor(innLevel)}</strong>, never past
        {APTITUDE_VILLAGE_CEILING}); <strong>your own</strong> line refines it.
      </p>

      {#if newcomers.length === 0 && village.data}
        <p class="dim tiny">
          Nobody has settled in your village yet. Somebody turns up every
          {Math.round(village.data.IntervalSeconds / 3600)}h while there is room.
        </p>
      {/if}

      <!-- Modul: BREED FOR SOMETHING - what the Breeding Grounds buys. -->
      <fieldset class="selection">
        <legend>Breed for</legend>

        {#if selectableCount === 0}
          <p class="dim tiny">
            Breeding Grounds level {SELECTION_UNLOCK_LEVELS[0]} lets you choose an
            aptitude that always grows.
          </p>
        {:else}
          <!-- One choice is a radio choice; toggleSelection already replaces
               the old pick at capacity 1, and a second tap clears it. -->
          <p class="dim tiny">
            {selectableCount === 1 ? 'Choose one' : `Choose up to ${selectableCount}`}: it takes the
            better parent's value and <strong>always grows</strong> (+1, or +2 far below your
            ceiling) until the ceiling. The rest roll. Every aptitude has a
            {upMutationPercent(breedingLevel)}% chance of one more.
          </p>

          <div class="apt-choices">
            {#each APTITUDES as aptitude, index (aptitude.field)}
              {@const on = (effectiveMask & (1 << index)) !== 0}
              <label class="apt-choice" class:on>
                <input
                  type={selectableCount === 1 ? 'radio' : 'checkbox'}
                  name="breed-for"
                  checked={on}
                  onclick={() => toggleAptitude(index)}
                />
                <span>
                  <strong>{aptitude.name}</strong>
                  <span class="dim tiny">{aptitude.blurb}</span>
                </span>
              </label>
            {/each}
          </div>

          {#if nextSelectionLevel !== null}
            <p class="dim tiny">
              Breeding Grounds level {nextSelectionLevel} buys another choice.
            </p>
          {/if}
        {/if}
      </fieldset>

      {#if preview}
        {@const p = preview}
        {#if raceOptions.length > 1}
          <fieldset class="race-pick" data-testid="child-race-picker">
            <legend>The child is born</legend>
            <div class="race-choices">
              {#each raceOptions as race (race)}
                <label class="race-choice" class:on={chosenRace === race}>
                  <input
                    type="radio"
                    name="child-race"
                    checked={chosenRace === race}
                    onclick={() => (childRace = race)}
                  />
                  <RaceIcon raceId={race} />
                  <span>{raceName(race)}</span>
                </label>
              {/each}
            </div>
            <p class="dim tiny">Aptitudes and traits carry over whichever race you pick.</p>
          </fieldset>
        {/if}
        <ChildForecast preview={p} selectionMask={effectiveMask} {heroName} {partnerName} />

        <!-- The price, the cost that matters most, and the button: together
             and straight under the forecast, so on a phone the action follows
             the answer instead of the rules. -->
        <div class="act">
          {#if !p.IsEligible}
            <p class="warn">{p.IneligibleReason ? refusal(p.IneligibleReason) : 'These two cannot pair.'}</p>
          {:else}
            <p class="cost" class:short={!p.HasSufficientGold}>
              Costs <Money amount={p.BreedingCostGold} />
              {#if !p.HasSufficientGold}&middot; not enough gold{/if}
              {#if p.IsInbredRisk}&middot; <span class="risk">related pair</span>{/if}
            </p>
          {/if}
          {#if partnerIsVillager}
            <p class="spent-note" data-testid="partner-spent-note">
              This villager is <strong>spent for ever</strong> once married.
            </p>
          {/if}
          <button class="breed" data-guide="breeding-start" onclick={breed} disabled={!canBreed}>Breed</button>
        </div>

        <ChildPreview preview={p} mode={partnerIsVillager ? 'village' : 'roster'} {generation} {catalogue} goalTraitId={bloodGoalId} goalSource={bloodGoalSource} />
      {:else}
        {#if partnerKey !== '' && (partnerIsVillager ? villagePreview : rosterPreview).isError}
          <QueryError query={partnerIsVillager ? villagePreview : rosterPreview} what="the child preview" />
        {:else if heroId === '' || partnerKey === ''}
          <p class="empty-forecast dim tiny" data-testid="forecast-empty">
            Choose a hero and a partner, and the child's four aptitudes are drawn here before you pay anything.
          </p>
        {/if}
        <button class="breed" data-guide="breeding-start" onclick={breed} disabled={!canBreed}>Breed</button>
      {/if}

      {#if bornChild}
        <!-- The same frame as every other moment (MomentCard), standing where
             the Breed button was pressed, because it asks something. -->
        <div class="born" bind:this={bornNode}>
          <MomentCard
            art={backgroundUrl('banner_breeding')}
            picture={spriteUrl('Moments/birth.webp')}
            look="inline"
            eyebrow={bornChild.IsEpicMutation ? 'An epic child' : 'A new life'}
            title="{bornChild.Name || 'A child'} is born"
            testid="born-banner"
          >
            {#snippet subject()}
              {@const face = raceIcon(bornChild.RaceId, bornChild.IsFemale)}
              {#if face}<img class="born-face" src={face} alt="" decoding="async" />{/if}
            {/snippet}
            <p class="born-apts">
              {#each APTITUDE_VALUES as a (a.name)}<span>{a.name} <strong>{a.of(bornChild)}</strong></span>{/each}
            </p>
            {#if bornGoal}
              <p data-testid="born-goal" data-passed={bornGoal.passed} class:passed={bornGoal.passed}>{bornGoal.text}</p>
            {/if}
            {#each bornWork as v (v.work)}
              <p data-testid="born-work" data-work={v.work} data-best={v.best}>
                {#if v.best}
                  <strong>Your best {v.who} yet:</strong> {v.line}.{#if v.rival}{' '}{memberName(v.rival)} gives {v.rivalLine}.{/if}
                {:else if v.rival && v.equal}
                  As good a {v.who} as {memberName(v.rival)}: {v.line}.
                {:else if v.rival}
                  {memberName(v.rival)} stays your best {v.who} with {v.rivalLine}. This child gives {v.line}.
                {/if}
              </p>
            {/each}
            {#if !bornGoal?.passed && !bornWork.some((v) => v.best) && bornChild.PlayableSlot < 0}
              <p data-testid="born-expedition">
                They can still earn their keep: a grown ancestor on the bench brings chests back from expeditions{#if (bornChild.ExpeditionPct ?? 0) > 0}, and this one adds {bornChild.ExpeditionPct}% to the better chest on a trip of 8 hours or more{/if}.
              </p>
            {/if}
            <p>They grow up on their own within an hour. Field them in the Hall of Ancestors to play them.</p>
            {#if bornSwap && bornKeptId !== bornChild.CharacterId}
              <p data-testid="born-not-carried">
                Not among those who carry through a rebirth: {bornSwap.Name || 'a weaker member'} is marked to keep instead.
              </p>
            {:else if bornKeptId === bornChild.CharacterId}
              <p data-testid="born-kept">Marked to keep - they carry through your next rebirth.</p>
            {/if}
            {#snippet actions()}
              {#if bornSwap && bornKeptId !== bornChild.CharacterId}
                <button type="button" data-testid="born-keep" onclick={keepBorn}>Keep instead of {bornSwap.Name || 'them'}</button>
              {/if}
              <button type="button" onclick={() => requestScreen('ancestors')}>Hall of Ancestors</button>
            {/snippet}
          </MomentCard>
        </div>
      {/if}
    </section>

    <!-- What the bloodline is worth now. Beside the lab on a wide screen,
         under it on a phone - the lab is what you came here to do. -->
    <AptitudePanel />
  </div>
</div>

<style>
  .breeding-screen {
    display: grid;
    gap: 1rem;
    padding: 1rem;
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: 1rem;
    align-items: start;
  }

  @media (max-width: 56rem) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }

  .tiny {
    font-size: var(--fs-note);
    margin: 0.35rem 0 0;
  }

  .warn {
    padding: 0.5rem 0.65rem;
    background: rgba(224, 85, 63, 0.12);
    border-left: 3px solid var(--danger);
    border-radius: 4px;
    font-size: 0.82rem;
    margin: 0 0 0.7rem;
  }

  .inline-go {
    margin-left: 0.4rem;
    min-height: 44px;
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: end;
    gap: 0.5rem;
  }

  .times {
    padding-bottom: 0.7rem;
    font-size: 1.2rem;
    color: var(--brass-lit, var(--text-dim));
  }

  @media (max-width: 40rem) {
    .pair {
      grid-template-columns: minmax(0, 1fr);
    }

    .times {
      display: none;
    }
  }

  .act {
    display: grid;
    gap: 0.4rem;
    margin: 0.8rem 0 0.4rem;
    padding: 0.6rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-raised);
  }

  .act .warn {
    margin: 0;
  }

  .cost {
    font-size: 0.85rem;
    margin: 0;
  }

  .cost.short {
    color: var(--danger-text);
  }

  .risk {
    color: var(--danger-text);
  }

  .spent-note {
    margin: 0;
    font-size: 0.8rem;
    color: var(--warn, var(--danger));
  }

  .breed {
    width: 100%;
    min-height: 44px;
    margin-top: 0.2rem;
  }

  .empty-forecast {
    margin: 0.8rem 0 0.6rem;
    padding: 0.9rem;
    border: 1px dashed var(--border);
    border-radius: var(--radius);
    text-align: center;
  }

  .born {
    margin-top: 0.8rem;
    scroll-margin: 6rem;
  }

  .born p {
    margin: 0;
  }

  .born-face {
    width: 6.5rem;
    height: 6.5rem;
    object-fit: contain;
    filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.6));
  }

  .born-apts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.2rem 1rem;
  }

  .born-apts strong {
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  .selection {
    margin: 0.6rem 0;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .selection legend {
    padding: 0 0.35rem;
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-dim);
  }

  .apt-choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.3rem;
    margin-top: 0.4rem;
  }

  /* Modul: the whole row is the target, not the box. Padding cannot enlarge a
     checkbox - the browser hit-tests its border box - so the LABEL carries the
     44px floor and the input rides inside it. */
  .apt-choice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.3rem 0.45rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
    font-size: 0.8rem;
    transition:
      border-color 160ms ease,
      background-color 160ms ease;
  }

  .apt-choice.on {
    border-color: var(--brass-lit, var(--border));
    background: color-mix(in srgb, var(--brass, #8a6a34) 16%, transparent);
  }

  .apt-choice input {
    flex-shrink: 0;
    width: 20px;
    height: 20px;
  }

  .apt-choice span {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  .apt-choice .tiny {
    margin: 0;
    display: block;
  }

  .purpose {
    display: grid;
    gap: 0.5rem;
    min-width: 0;
    margin: 0 0 0.7rem;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .purpose legend {
    padding: 0 0.35rem;
    font-weight: 600;
  }

  .purpose p {
    margin: 0;
    line-height: 1.4;
  }

  .purposes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0.35rem;
  }

  .purposes button {
    display: grid;
    align-content: center;
    min-height: 44px;
    padding: 0.3rem 0.5rem;
    text-align: left;
  }

  .purposes .tiny,
  .best-pair .tiny {
    margin: 0;
  }

  .purposes .on {
    border-color: var(--brass-lit, var(--border));
    background: color-mix(in srgb, var(--brass, #8a6a34) 16%, transparent);
  }

  .passed {
    font-weight: 600;
  }

  .best-pair {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--radius);
    background: var(--bg-raised);
  }

  .best-pair > span {
    display: grid;
    min-width: 0;
  }

  .best-pair button {
    flex-shrink: 0;
    min-height: 44px;
  }

  .interlocks {
    margin: 0 0 0.7rem;
    padding: 0.5rem 0.6rem;
    background: var(--bg);
    border-radius: var(--radius);
    line-height: 1.4;
  }

  @media (prefers-reduced-motion: reduce) {
    .apt-choice {
      transition: none;
    }
  }

  .race-pick {
    border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
    border-radius: 8px;
    padding: 0.5rem 0.75rem;
    margin: 0 0 0.75rem;
  }
  .race-pick legend {
    font-weight: 600;
    padding: 0 0.25rem;
  }
  .race-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .race-choice {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 44px;
    padding: 0.25rem 0.75rem;
    border-radius: 999px;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
    cursor: pointer;
  }
  .race-choice.on {
    border-color: var(--accent, #d4a64a);
    background: color-mix(in srgb, var(--accent, #d4a64a) 14%, transparent);
  }
  .race-choice input {
    margin: 0;
  }

  .matches {
    display: grid;
    gap: 0.35rem;
    margin: 0.25rem 0 0.5rem;
  }
  .matches ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .match {
    width: 100%;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.35rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .match.on {
    border-color: var(--accent, #d4a64a);
    background: color-mix(in srgb, var(--accent, #d4a64a) 12%, transparent);
  }
  .match .who {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  .match .score {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* Blood goals (1.154.0): the goal line under the pair, and its chip, which
     matches PersonPicker's "goal" mark. */
  .blood-goal-line {
    margin: 0.3rem 0 0;
  }

  .goal-chip {
    padding: 0 0.3rem;
    font-size: var(--fs-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border: 1px solid var(--brass-lit, var(--border));
    border-radius: 3px;
    color: var(--brass-lit, inherit);
  }
</style>
