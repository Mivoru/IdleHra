<script lang="ts">
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';
  import { formatNumber, numberTitle } from '../lib/ui/format';
  import Money from '../lib/ui/Money.svelte';
  import { PREF_WIKI_TAB, readPref, writePref } from '../lib/net/prefs';
  // Modul: the wiki. Fifteen pages, a search across all of them, and a ledger
  // at the end saying which of the game's screens each one covers.
  //
  // THE RULE THIS PAGE IS WRITTEN UNDER: a claim here is either read live from
  // the server, computed from a mirror that a test holds against the C#, or
  // sourced from a named engine file. It is not written from documentation.
  // Three of the sentences that used to be on this page were wrong in exactly
  // the way documentation goes wrong - plausible, confident, and describing a
  // rule the code had moved on from:
  //
  //   "DEX increases Accuracy and Dodge Rating"  - DEX grants no dodge at all;
  //                                                StatsCalculator sets
  //                                                DodgeChancePct to 0.
  //   "STR increases Attack Power and Block"     - block is CON's.
  //   "Inheritance: perks from your Ancestors"   - Inheritance is the diamond
  //                                                shop, and it has nothing to
  //                                                do with the Hall.
  //
  // See docs/breeding_model.md section 0 for the last of those: the words
  // aptitude / bloodline / gene / copy / ancestor / elder / gene pool /
  // fielding are canon, and "Inheritance" capitalised means the diamond screen
  // and nothing else.

  import { onMount } from 'svelte';
  import { fetchSkillTreeDefinition, type SkillTreeDefinition } from '../lib/net/rest';
  import { loadContent, type ContentRegistry, getArmourFamily } from '../lib/net/content';
  import { locationName, nodeLocation, LOCATION_NAMES } from '../lib/ui/locations';
  import { professionName, EQUIPMENT_SLOTS, HALT_REASONS, AGE_PHASES } from '../lib/ui/slots';
  import { RACE_NAMES } from '../lib/ui/races';
  import { APTITUDE_LABELS, APTITUDE_NAME_LIST } from '../lib/ui/aptitudes';
  import { RARITY_TIER_NAMES, rarityColor, MAX_QUALITY_TIER } from '../lib/ui/rarity';
  import MonsterPortrait from '../lib/ui/MonsterPortrait.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import WikiDropChances from '../lib/ui/WikiDropChances.svelte';
  import WikiMonsterDrops from '../lib/ui/WikiMonsterDrops.svelte';
  import WikiItemDatabase from '../lib/ui/WikiItemDatabase.svelte';
  import WikiVillage from '../lib/ui/WikiVillage.svelte';
  import WikiRecipes from '../lib/ui/WikiRecipes.svelte';
  import WikiGuildBuffs from '../lib/ui/WikiGuildBuffs.svelte';
  import WikiScreenIndex from '../lib/ui/WikiScreenIndex.svelte';
  import WikiSeasonalEvent from '../lib/ui/WikiSeasonalEvent.svelte';
  import {
    INHERITANCE_STATS,
    INHERITANCE_MAX_LEVEL,
    INHERITANCE_PCT_PER_LEVEL,
    inheritanceUpgradeCost,
    APTITUDES,
    APTITUDE_MAX,
    APTITUDE_VILLAGE_CEILING,
    APTITUDE_MILESTONE_AT,
    APTITUDE_MILESTONES,
    aptitudeBonusPercent,
    selectableAptitudeCount,
    upMutationPercent,
    bestVillagerAptitudeFor,
    ATTRIBUTE_CURVES,
    ATTRIBUTES,
    ATTRIBUTE_MILESTONES,
    EQUIP_REQUIREMENT_PER_REGION_TIER,
    EXPEDITION_THIRD_SLOT_GROUNDS,
    EXPEDITION_MAX_BOUGHT_SLOTS,
    EXPEDITION_SILVER_AT_8H_PCT,
    EXPEDITION_GOLD_AT_12H_PCT,
    EXPEDITION_APTITUDE_BONUS_MAX,
    EXPEDITION_PROVISION_PCT,
  } from '../lib/net/commands';
  import WikiPets from '../lib/ui/WikiPets.svelte';
  import WikiRebirthLive from '../lib/ui/WikiRebirthLive.svelte';
  import WikiRaces from '../lib/ui/WikiRaces.svelte';
  import { FIRST_CLEAR_HP_MULTIPLIERS, FIRST_CLEAR_ATTACK_MULTIPLIERS, BOSS_REQUIRED_QUALITY_TIER } from '../lib/ui/victories';
  import {
    REROLL_GOLD_BY_REGION,
    REROLL_RARITY_FACTOR,
    AFFIX_COUNT_BANDS,
    AFFIX_RARITIES,
    AFFIX_POOL,
    TOOL_TIERS,
    MASTERY_SPEED_PCT_AT_LEVEL_ONE,
    masterySpeedPct,
    VILLAGE_SPEED_PCT_PER_LEVEL,
    MIN_GATHER_TICKS,
    DEED_CHAPTERS,
    SKILL_POINTS_PER_SEAL,
    HALL_BASE_SLOTS,
    HALL_MAX_SLOTS,
    HALL_SLOT_COSTS,
    CULL_ORDER,
    SEASON_CARRIES,
    SEASON_LOST,
    REBIRTH_PAYS,
    bloodlineCeilingFor,
    REBIRTH_ROADMAP,
    REBIRTH_MAX,
    rebirthVaultPrice,
    GUILD_TAX_MIN_PCT,
    GUILD_TAX_MAX_PCT,
    MARKET_FEE_BRACKETS,
    WORLD_BOSS_HP_FACTOR_MIN,
    WORLD_BOSS_HP_FACTOR_MAX,
    WORLD_BOSS_REGISTRATION_LEVEL,
    WORLD_BOSS_MILESTONES,
    DUEL_MOVES,
    DUEL_OMENS,
    DUEL_BUILDS,
    duelAnswers,
    WORLD_BOSS_PLACE_GOLD_HOURS,
    WORLD_BOSS_KILL_GOLD_HOURS,
    WORLD_BOSS_SANDBAG_SHARE_PCT,
    SCALED_GOLD_FLOOR,
    WORLD_BOSS_ATTEMPTS,
    DEEP_STAKE_PCT,
    DEEP_RECORD_DIAMONDS,
    DELVE_WEEKLY_DIAMOND_CEILING,
    DEEP_WEEKLY_DIAMOND_CEILING,
    DEEP_FIRST_DIAMOND_FLOOR,
    DEEP_LAST_DIAMOND_FLOOR,
    DEEP_TOLL_GROWTH_PCT,
    DEEP_MIN_DOOR_CHANCE_PCT,
    DEEP_MAX_LANTERNS,
    DEEP_TITLE_FLOORS,
    WORLD_BOSS_DAMAGE_FLOOR,
    DAILY_LOGIN_WEEK,
    DAILY_LOGIN_DAY7_DIAMONDS,
    ACHIEVEMENTS,
    WIKI_SEARCH_INDEX,
    SLOT2_TOWN_HALL,
    SLOT3_TOWN_HALL,
    WAREHOUSE_PER_LEVEL,
  } from '../lib/ui/wikiData';

  let registry = $state<ContentRegistry | null>(null);
  // Task 52: the tab is remembered on this device. Validated against ALL_TABS
  // below, because a stored id can outlive the tab it named.
  let activeTab = $state(readPref(PREF_WIKI_TAB) ?? 'basics');
  $effect(() => writePref(PREF_WIKI_TAB, activeTab));
  let search = $state('');
  let page = $state<HTMLElement | null>(null);

  onMount(async () => {
    registry = await loadContent().catch(() => null);
  });

  interface Tab {
    id: string;
    label: string;
    sub: string;
  }

  const GROUPS: readonly { label: string; tabs: readonly Tab[] }[] = [
    {
      label: 'Starting out',
      tabs: [
        { id: 'basics', label: 'Basics', sub: 'The core loop' },
        { id: 'combat', label: 'Combat & stats', sub: 'Fighting and surviving' },
        { id: 'skills', label: 'Skill tree', sub: 'Where points go' },
      ],
    },
    {
      label: 'Gear',
      tabs: [
        { id: 'items', label: 'Items & rarity', sub: 'Loot and the catalogue' },
        { id: 'forge', label: 'Forge & rerolls', sub: 'Fusion and affixes' },
      ],
    },
    {
      label: 'The world',
      tabs: [
        { id: 'map', label: 'Map & regions', sub: 'Where things live' },
        { id: 'gathering', label: 'Gathering & tools', sub: 'The other half' },
        { id: 'crafting', label: 'Crafting', sub: 'The bench' },
      ],
    },
    {
      label: 'Your village',
      tabs: [
        { id: 'village', label: 'The Village', sub: 'Buildings and costs' },
        // Task 95: the menu entry is Bloodline, so the page about it is too.
        { id: 'breeding', label: 'Bloodline', sub: 'Breeding and aptitudes' },
        { id: 'longgame', label: 'The Long Game', sub: 'Rebirth, Seals, the Hall' },
      ],
    },
    {
      label: 'Together',
      tabs: [
        { id: 'guilds', label: 'Guilds & social', sub: 'Buffs and channels' },
        { id: 'economy', label: 'Market & mail', sub: 'Trading and diamonds' },
        { id: 'events', label: 'Events & rewards', sub: 'Seasonal events, pets, world boss' },
      ],
    },
    {
      label: 'Reference',
      tabs: [{ id: 'screens', label: 'Screen index', sub: 'What is documented' }],
    },
  ];

  const ALL_TABS = GROUPS.flatMap((g) => g.tabs);
  if (!ALL_TABS.some((t) => t.id === activeTab)) activeTab = 'basics';

  const currentTab = $derived(ALL_TABS.find((t) => t.id === activeTab) ?? ALL_TABS[0]);

  // Modul: task 109 - at 390 px the sixteen-entry contents stacked ABOVE the
  // article, about 1,300 px of buttons before the first sentence. On a narrow
  // column the list folds behind "Contents" (CSS decides when; this only says
  // whether it is open), and Previous/Next under the article walk the pages in
  // the same order, so a reader never has to scroll back up to move on.
  let contentsOpen = $state(false);
  const tabIndex = $derived(ALL_TABS.findIndex((t) => t.id === currentTab.id));
  const prevTab = $derived(tabIndex > 0 ? ALL_TABS[tabIndex - 1] : null);
  const nextTab = $derived(tabIndex >= 0 && tabIndex < ALL_TABS.length - 1 ? ALL_TABS[tabIndex + 1] : null);

  // --- search ---------------------------------------------------------------
  //
  // Over the hand-kept index in wikiData rather than over the DOM: only the
  // open tab is rendered, so a DOM search would only ever find the page the
  // reader is already on.
  const results = $derived.by(() => {
    const needle = search.trim().toLowerCase();
    if (needle.length < 2) return [];
    const words = needle.split(/\s+/);
    return WIKI_SEARCH_INDEX.filter((entry) => {
      const haystack = `${entry.title} ${entry.keywords} ${
        ALL_TABS.find((t) => t.id === entry.tab)?.label ?? ''
      }`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    }).slice(0, 12);
  });

  function goTo(tab: string, anchor?: string) {
    activeTab = tab;
    search = '';
    contentsOpen = false;
    // The section only exists after the tab has rendered.
    requestAnimationFrame(() => {
      if (!anchor) {
        page?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      document.getElementById(anchor)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  // --- derived content ------------------------------------------------------

  const armourFamilies = $derived.by(() => {
    if (!registry) return [];
    const sets = new Set<string>();
    for (const item of registry.items.values()) {
      const fam = getArmourFamily(item.BaseId);
      if (fam) sets.add(fam);
    }
    return Array.from(sets).sort();
  });

  /** The average gold an ordinary (non-boss) monster of a region pays. */
  const regionGold = $derived.by(() => {
    if (!registry) return [] as number[];
    return registry.regions.map((region) => {
      const regulars = region.slice(0, 4);
      if (regulars.length === 0) return 0;
      return regulars.reduce((sum, m) => sum + m.BaseGoldReward, 0) / regulars.length;
    });
  });

  /** A reroll priced in kills, which is the unit a player actually has. */
  const rerollInKills = $derived.by(() =>
    regionGold.map((gold, index) =>
      gold > 0 ? Math.ceil(REROLL_GOLD_BY_REGION[index + 1] / gold) : 0,
    ),
  );

  const nodesByProfession = $derived.by(() => {
    if (!registry) return [];
    const grouped = new Map<number, typeof registry.gatheringNodes>();
    for (const node of registry.gatheringNodes) {
      const list = grouped.get(node.ProfessionType) ?? [];
      list.push(node);
      grouped.set(node.ProfessionType, list);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  });

  // Modul: the race column read "Kobold" and "Moosleute" - the server's internal
  // identifiers - beside "Vila" and "Vodnik". Named from races.ts now, the one
  // table every other screen already reads.
  const REGION_BOSS_RACE: readonly { region: number; boss: string; race: string }[] = [
    { region: 1, boss: 'Alpha Wolf', race: RACE_NAMES[2] },
    { region: 2, boss: 'Shadow Lynx', race: RACE_NAMES[3] },
    { region: 3, boss: 'Magma Wyrm', race: RACE_NAMES[4] },
    { region: 4, boss: 'Frost Titan', race: RACE_NAMES[5] },
    { region: 5, boss: 'Malakor', race: RACE_NAMES[6] },
  ];

  // Modul: THE SERVER'S TREE, NOT A MIRROR (rework slice 2.5). This tab read
  // SKILL_TREE_NODES, a hand-kept copy of today's tree in commands.ts, and
  // would have gone on describing it after the switch. It reads the same
  // definition the Skill Tree screen draws.
  let treeDef = $state<SkillTreeDefinition | null>(null);
  let treeError = $state(false);
  fetchSkillTreeDefinition()
    .then((d) => (treeDef = d))
    .catch(() => (treeError = true));
  const ROW_NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
</script>

<ScreenBanner art="banner_wiki" line="The volkhv has seen it all." />

<div class="wrap">
  <div class="wiki-layout">
    <aside class="panel sidebar">
      <h2>Wiki</h2>
      <input
        class="search"
        type="search"
        bind:value={search}
        placeholder="Search every page…"
        aria-label="Search the wiki"
      />

      {#if search.trim().length >= 2}
        <div class="results">
          {#if results.length === 0}
            <p class="dim tiny">Nothing matches "{search.trim()}".</p>
          {:else}
            {#each results as result (result.tab + result.anchor)}
              <button class="result" type="button" onclick={() => goTo(result.tab, result.anchor)}>
                <span class="r-title">{result.title}</span>
                <span class="dim tiny">
                  {ALL_TABS.find((t) => t.id === result.tab)?.label}
                </span>
              </button>
            {/each}
          {/if}
        </div>
      {:else}
        <button
          class="contents-toggle"
          type="button"
          aria-expanded={contentsOpen}
          onclick={() => (contentsOpen = !contentsOpen)}
        >
          Contents: {currentTab.label} <span aria-hidden="true">{contentsOpen ? '▴' : '▾'}</span>
        </button>
        <nav class="wiki-nav" class:collapsed={!contentsOpen}>
          {#each GROUPS as group (group.label)}
            <p class="group">{group.label}</p>
            {#each group.tabs as tab (tab.id)}
              <button
                class="tab-btn"
                class:active={activeTab === tab.id}
                onclick={() => goTo(tab.id)}
              >
                <span class="t-label">{tab.label}</span>
                <span class="dim tiny">{tab.sub}</span>
              </button>
            {/each}
          {/each}
        </nav>
      {/if}
    </aside>

    <!-- article, not main: App.svelte holds the page's one <main>. -->
    <article class="panel content" bind:this={page}>
      {#if !registry}
        <Skeleton rows={10} />
      {:else}
        <div class="head">
          <h2>{currentTab.label}</h2>
          <span class="dim tiny">{currentTab.sub}</span>
        </div>

        <!-- ================================================== BASICS -->
        {#if activeTab === 'basics'}
          <p>
            FolkIdle plays itself. You choose what a character is doing — fighting
            a particular monster, working a particular gathering node, or crafting
            — and the server runs that choice ten times a second whether or not
            this page is open. Everything else in the game is a decision about
            what to point that loop at next.
          </p>

          <!-- Modul: THE LARDER IS FIRST, and "the fourth monster" was wrong.
               This list used to open with Fight and put the larder third,
               saying it was the fourth monster of a region that would kill an
               unfed character. Measured on a brand-new account: the FIRST
               monster kills it, at 29 seconds, with Field Mouse still on 264
               of its 465 HP. Onboarding made the same mistake and made it
               fatal - see docs/onboarding_steps.md section 2 - and a wiki that
               still taught the old order would have been the surviving copy of
               it. -->
          <h3 id="the-loop">The core loop</h3>
          <ol class="steps">
            <li><strong>Arm yourself, and keep the larder full.</strong> You start already fighting the first monster, with forty fish loaded into Auto-Eat - it heals you mid-fight, and without food the very first monster kills you before you can kill it. Wear the claymore waiting in your chest. When the fish run out, catch more and load them into Auto-Eat.</li>
            <li><strong>Fight.</strong> Kills pay experience, gold and — 15% of the time — a piece of equipment.</li>
            <li><strong>Wear what drops.</strong> Nearly all of your power is gear, not levels. A level gives a Warrior no health at all.</li>
            <li><strong>Gather.</strong> Logs and ore build the village; the village unlocks characters, breeding and offline income.</li>
            <li><strong>Beat the boss.</strong> Each region's boss opens the next region — and the gear of that region, which you may not wear before it.</li>
          </ol>

          <h3 id="work">One character per kind of work</h3>
          <p class="dim small">
            Up to three characters work at once, but never two at the same kind of
            work: one fighter, one woodcutter, one miner, one fisher and one crafter
            at most. Two fighters on two different monsters are refused just like
            two on the same one, so a second and third character spread your
            account across the world rather than doubling one loop.
          </p>

          <h3 id="offline">Offline progression</h3>
          <p class="dim small">
            When you close the page your characters keep their assignment and the
            server extrapolates what they would have done, up to a cap. You get a
            summary of the loot and experience on your return. The Town Hall pays
            gold and the Lumberjack and Mine produce materials over the same
            window into the Warehouse, which holds {formatNumber(WAREHOUSE_PER_LEVEL)} per level of each
            material and empties into the chest when you return — a Warehouse at level 0 banks nothing
            at all. What is already in your chest does not count against it.
          </p>

          <h3 id="halts">Why a character stopped</h3>
          <p class="dim small">
            An idle character and a halted one look identical, so the game names
            the reason. These are the ones it can say:
          </p>
          <ul class="styled-list">
            {#each Object.entries(HALT_REASONS).filter(([, text]) => text) as [code, text] (code)}
              <li>{text}</li>
            {/each}
          </ul>

          <h3 id="currencies">Gold, diamonds and materials</h3>
          <dl class="stats-list">
            <div>
              <dt>Gold</dt>
              <dd>
                Falls out of every kill and every sale. It buys village upgrades,
                fusions, affix rerolls, the Delve's gate and the Vault that keeps gear
                through a rebirth. A rebirth takes all of it.
              </dd>
            </div>
            <div>
              <dt>Diamonds</dt>
              <dd>
                The premium currency, and it survives every rebirth. Earned from the
                Delve, the day-7 login bonus, achievements, the weekly leaderboard, a
                rare 1-in-10,000 kill, and a monster pet you already own. Spent on two
                things: Inheritance levels and Hall of Ancestors slots.
              </dd>
            </div>
            <div>
              <dt>Materials</dt>
              <dd>
                Logs, ore and fish. Gathered, or produced by the village while you
                are away. Never sold to a vendor — they are what the village and
                the workbench eat.
              </dd>
            </div>
          </dl>

        <!-- ================================================== COMBAT -->
        {:else if activeTab === 'combat'}
          <p>
            Combat is automatic. Everything you decide happens before the fight
            starts: which monster, what you are wearing, and what is in the larder.
          </p>

          <h3 id="attributes">Might, Finesse, Vigour and Fortune</h3>
          <p class="dim small">
            Every level pays 7 attribute points to place (Character screen, Attributes); everything starts at 0. Flat
            effects grow by the point. Percentages grow with the <strong>square root</strong> of the value, so the first
            points are worth the most. From <code>StatsCalculator.Calculate</code>; no attribute grants dodge.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Attribute</th><th>What it gives</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Might</strong></td>
                  <td>+2 attack power and +1 armour penetration a point</td>
                </tr>
                <tr>
                  <td><strong>Finesse</strong></td>
                  <td>
                    +1 accuracy a point; crit chance {ATTRIBUTE_CURVES.critChancePerRootPoint} × √value % and attack speed
                    {ATTRIBUTE_CURVES.attackSpeedPerRootPoint} × √value %
                  </td>
                </tr>
                <tr>
                  <td><strong>Vigour</strong></td>
                  <td>
                    +15 max health, +1 armour and +0.1 health regen a second a point; block strength
                    {ATTRIBUTE_CURVES.blockStrengthPerRootPoint} × √value %
                  </td>
                </tr>
                <tr>
                  <td><strong>Fortune</strong></td>
                  <td>
                    Loot luck {ATTRIBUTE_CURVES.lootLuckPerRootPoint} × √value % and a chance to elevate a drop one rarity
                    {ATTRIBUTE_CURVES.rarityElevationPerRootPoint} × √value %
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h4>Milestones</h4>
          <p class="dim small">Reaching 25, 60, 120, 200 and 300 in one attribute adds a named bonus on top:</p>
          <div class="scroll">
            <table>
              <thead><tr><th>Attribute</th><th class="num">At</th><th>Milestone</th><th>Adds</th></tr></thead>
              <tbody>
                {#each ATTRIBUTE_MILESTONES as m (m.attribute + ':' + m.threshold)}
                  <tr>
                    <td>{ATTRIBUTES.find((a) => a.id === m.attribute)?.label}</td>
                    <td class="num">{m.threshold}</td>
                    <td>{m.name}</td>
                    <td class="dim">{m.effect}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            Gear from region 2 on asks for {EQUIP_REQUIREMENT_PER_REGION_TIER} points of one attribute per region tier
            above the first: weapons Might, gloves and boots Finesse, armour Vigour, amulets and rings Fortune. Tools
            ask for nothing.
          </p>
          <p class="dim tiny">
            Completing a region - 1,000 kills of each ordinary monster and 100 of its
            boss, tracked in the Codex - adds another +1% loot luck on top, permanently.
          </p>
          <p class="dim tiny">
            Every codex level also raises your damage against all monsters and the rolls on your harvests. The Codex
            shows both, and which monster raises them fastest for you.
          </p>

          <h3 id="damage">How a hit is resolved</h3>
          <ul class="styled-list">
            <li><strong>Armour cuts every hit by a share.</strong> It is a percentage, never a flat amount taken off, so no armour stops a hit completely. Penetration makes the share smaller. A monster's armour grows steeply across the five regions — which is why a weapon upgrade matters more than a level.</li>
            <li><strong>Lifesteal is capped at 1% of your maximum health per hit.</strong> Uncapped, a fast weapon with a lifesteal roll made a character unkillable; the cap keeps it sustain rather than immunity.</li>
            <li><strong>A boss always drops one piece of gear,</strong> and has the usual 15% chance of a second. The first win against each boss also pays one Demonic piece and a loot chest. Until you beat one the first time it is far stronger - from {FIRST_CLEAR_HP_MULTIPLIERS[0]}× health and {FIRST_CLEAR_ATTACK_MULTIPLIERS[0]}× damage in region 1 to {FIRST_CLEAR_HP_MULTIPLIERS[4]}× and {FIRST_CLEAR_ATTACK_MULTIPLIERS[4]}× in region 5 - and after that it is farmable at its listed stats.</li>
            <li><strong>Each boss asks for gear of its own region</strong> at a rarity - {BOSS_REQUIRED_QUALITY_TIER.map((t) => RARITY_TIER_NAMES[t]).join(', ')} for regions 1 to 5 - and from region 3 on for affixes of a rarity too: Rare, then Epic, then Legendary. The Combat screen says what the next boss wants and how much of it you wear.</li>
          </ul>

          <h3 id="autoeat">Auto-eat and the larder</h3>
          <p class="dim small">
            The larder holds three food slots and eats from them automatically when
            your health falls below the threshold you set. Anything with
            <code>_food</code> in its id counts, and so does every one of the ten
            raw fish — <strong>there is no cooking step</strong>, so a fish is the
            meal. Running out does not stop combat, but it removes the only healing
            you have, and the game says so.
          </p>
          <p class="dim small">
            <strong>Rations.</strong> From region 2 on, a fighting character eats one
            fish every 10 seconds (region 2), 8 (region 3), 7 (region 4) or 6 (region 5)
            whether it is hurt or not - 360 to 600 fish an hour. A ration heals nothing;
            it is upkeep. It takes a fish of the monster's region or a later one, and an
            older fish costs double for every region it is behind (a region-2 fish in
            region 4 is four fish a ration). A <strong>rare fish</strong> - the scarcer
            catch of each water - counts as three fish here; it heals the same as a
            common one. With no ration in the larder the character is
            <strong>hungry</strong>: it keeps fighting, but every kill pays half its XP
            and gold until the larder is stocked again. Region 1 eats no rations. An
            order (Character screen) can send a hungry character fishing by itself.
          </p>

          <h3 id="boss-challenges">Boss challenges</h3>
          <p>
            Every region boss has three optional challenges, listed under its region on the
            Combat screen: <strong>Starved</strong> (win without eating a single bite during the
            fight; rations heal nothing and do not count), <strong>Young blood</strong> (win at or below a level cap - 15, 35, 45, 60 and
            75 for the five regions) and <strong>Swift</strong> (win within a time limit - 104, 143,
            210, 232 and 301 seconds; the region's best gear at its level makes it, or come back
            stronger). They count on any kill, not only the first, and each pays a cosmetic
            chest once: Rare for the first two regions, Epic for the next two, Legendary for
            Malakor. Every one was measured to be winnable with the gear the boss is tuned for.
          </p>

          <h3 id="ascension">Boss Ascension</h3>
          <p class="dim small">
            Once a region boss is beaten it can be fought again on a ladder of
            ten steps, from the boss's own panel on the Combat screen.
            Every step makes the boss stronger in both health and attack, and the
            even steps also put a clock on the kill - from twice the Swift
            challenge's limit at step 2 down to 120% of it at step 10. Step 10 is
            about as strong as the boss two regions further on. The first clear of
            each step pays a title and a <strong>loot chest</strong> of this region (higher
            steps roll better chests; step 10 a Gold or Ancient one), and steps 5 and 10
            also a frame. Clearing step 10 adds <strong>+2% damage against that region's
            monsters</strong>, for good.
          </p>

          <h3 id="orders">Orders</h3>
          <p class="dim small">
            Each character can carry up to three standing orders, set on the
            Character screen under Work &amp; orders. The first slot is open from the
            start, the others at account level 40 and 60, and an order acts the same whether you are watching
            or away:
          </p>
          <ul class="styled-list">
            <li><strong>Fish when the larder runs dry</strong> - go to the fishing spot you chose instead of fighting on hungry. The
              catch goes straight into the larder, and after half an hour the character goes back to the monster it left. If that
              fight would kill it, it takes an easier one, or fishes on.</li>
            <li><strong>Step down after a death</strong> - respawn one monster down the ladder instead of standing idle.</li>
            <li><strong>Fuse new drops</strong> - fuse the stacks new drops land in, up to the tier you choose.</li>
          </ul>

          <h3 id="slots">The equipment slots, and the pet</h3>
          <p class="dim small">
            Eleven equipment slots: eight combat slots and three tool slots. The tools are equipment in
            exactly the same sense as a sword: they carry a rarity and roll their
            own affixes, and each character wears its own. Beside them sits the
            <strong>pet</strong> tile - one pet per character, two after five rebirths (see Pets below).
            A slot's list also shows pieces your other characters wear, with Move here.
          </p>
          <div class="slot-grid">
            {#each EQUIPMENT_SLOTS as slot (slot.index)}
              <div class="slot" class:tool={slot.index >= 8}>
                <span class="slot-n">{slot.index}</span>
                <span>{slot.label}</span>
              </div>
            {/each}
          </div>
          <p class="dim tiny">
            There is no offhand and no shield slot. Amulets and rings are real and
            always were — one of each per tier has been in the catalogue from the
            start.
          </p>

          <h3 id="pets">Pets</h3>
          <WikiPets />

          <h3 id="sets">Armour set bonuses</h3>
          <p class="dim small">
            Wearing several pieces of one family pays a bonus at
            <strong>2, 3 and 5 pieces</strong>. Every region has a light family
            (<strong>offence</strong>) and a heavy one (<strong>defence</strong>):
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Set</th><th class="num">2 pieces</th><th class="num">3 pieces</th><th class="num">5 pieces</th></tr>
              </thead>
              <tbody>
                <tr><td>Offence — linen, hunter, magus, brawler, doom</td><td class="num">+8% damage</td><td class="num">+15% damage</td><td class="num">+26% damage and burn</td></tr>
                <tr><td>Defence — steel, sentry, obsidian, monolith, dread</td><td class="num">+10% armour</td><td class="num">+18% armour</td><td class="num">+32% armour, thorns and bulwark</td></tr>
              </tbody>
            </table>
          </div>
          <p class="dim small">
            The numbers are for Rare pieces. The average rarity of the pieces you
            wear scales them, from ×0.4 for Normal up to ×2 at the top. Two
            families can pay at once — three of one and two of another gives both.
            <strong>Burn</strong> adds a quarter of each hit again as fire,
            <strong>thorns</strong> returns a fifth of each hit taken, and
            <strong>bulwark</strong> stops any single hit taking more than 20% of
            your health, except from a region boss you have not beaten yet. The Character screen shows what your sets pay right now.
            The families in the catalogue:
          </p>
          <div class="badge-list">
            {#each armourFamilies as fam (fam)}
              <span class="fam-badge">{fam}</span>
            {/each}
          </div>

          <h3 id="ageing">Ageing</h3>
          <p class="dim small">
            A character in one of your played slots ages while that slot is
            working — fighting, gathering or crafting — online and offline alike:
            {AGE_PHASES.join(' → ')}. <strong>An adult that is idle, or not in a
            played slot, does not age at all.</strong> Children are the exception:
            a newborn grows up on its own within an hour of birth, online or
            away, whether or not it works.
          </p>

        <!-- ================================================== SKILLS -->
        {:else if activeTab === 'skills'}
          <p>
            One skill point a level, plus {SKILL_POINTS_PER_SEAL} for each Seal you hold and 2 for every
            rebirth taken - both given back after every rebirth. Spend them on the Skill Tree screen.
          </p>

          <h3 id="rings">Columns, rows and bridges</h3>
          <p class="dim small">
            The tree has four columns - Fortune, Might, Precision and Guard - of eight rows each. A
            row opens once its column holds enough points. Some rows are a <strong>fork</strong>:
            taking one side closes the other until you respec or rebirth. A <strong>bridge</strong>
            joins two neighbouring columns; it needs points in both, and its own points count for
            both. Rows six to eight are each column's <strong>lane</strong>: Fortune farms (gold,
            experience, Momentum - faster with every kill in a row), Might breaks bosses (Sunder strips
            armour hit by hit, Giant's Bane hits region bosses harder), Precision wins long fights and the
            world boss (Lacerate bleeds on a crit), and Guard holds the dungeon and the Delve. Every
            column has three <strong>keystones</strong> - one at row five, two at the top - and most
            carry a price as well as a gain. You can hold only one keystone at a time: it is what your
            build is built around, and a respec changes it.
          </p>
          <p class="dim small">
            <strong>Builds.</strong> The Character screen keeps three saved builds - attributes and skill tree. Switching
            between them is free. Bind a build to the <strong>world boss</strong> or the <strong>dungeon</strong> and that
            fight uses the build's skill tree, while your current tree keeps farming. A bound build that costs more skill
            points than you have (after a rebirth) is not used until you have them again.
          </p>
          {#if treeDef}
            <div class="scroll">
              <table>
                <thead>
                  <tr><th>Row</th><th class="num">Opens at (points in its column)</th></tr>
                </thead>
                <tbody>
                  {#each treeDef.RowGates as gate, row (row)}
                    <tr><td>{ROW_NAMES[row] ?? `Row ${row + 1}`}</td><td class="num">{gate}</td></tr>
                  {/each}
                  <tr><td>Bridge</td><td class="num">{treeDef.BridgeGate} in both columns</td></tr>
                </tbody>
              </table>
            </div>
          {/if}
          <p class="dim tiny">
            A respec refunds every point: free once per run, then with a paid grant, or for gold.
          </p>

          <h3 id="nodes">Every node</h3>
          {#if treeError}
            <p class="dim small">The tree could not be loaded. Open the Skill Tree screen instead.</p>
          {:else if !treeDef}
            <p class="dim small">Reading the runes…</p>
          {:else}
            {#each treeDef.Columns as col (col.Id)}
              <div class="limb">
                <div class="limb-head">
                  <strong>{col.Name}</strong>
                </div>
                <ul class="styled-list">
                  {#each treeDef.Nodes.filter((n) => n.Column === col.Id).sort((a, b) => a.Row - b.Row || a.Lane - b.Lane) as node (node.Id)}
                    <li>
                      <strong>{node.Name}</strong>
                      <span class="dim tiny ring">{node.Kind.toLowerCase()} · {node.MaxLevel} × {node.Costs[0]} pt</span>
                      — {node.Effects[node.MaxLevel - 1]}
                      {#if node.Kind === 'Bridge'}
                        <span class="dim tiny">(with {treeDef.Columns[node.BridgeColumn]?.Name})</span>
                      {/if}
                    </li>
                  {/each}
                </ul>
              </div>
            {/each}
          {/if}
          <p class="dim tiny">
            Spend the points on the Skill Tree screen (Hero menu).
          </p>

        <!-- ================================================== ITEMS -->
        {:else if activeTab === 'items'}
          <p>
            Every equipment piece carries a <strong>rarity tier</strong> from 1 to
            {MAX_QUALITY_TIER}. The tier decides how many affixes the piece
            carries; each affix's own rarity decides how big it is. Two different
            axes, and confusing them is the commonest mistake about this game's
            loot.
          </p>

          <h3 id="rarity">The fourteen tiers</h3>
          <div class="tier-grid">
            {#each RARITY_TIER_NAMES.slice(1) as name, index (name)}
              <span class="t-badge" style="border-color: {rarityColor(index + 1)}; color: {rarityColor(index + 1)}">
                T{index + 1} {name}
              </span>
            {/each}
          </div>

          <div class="scroll narrow-top">
            <table>
              <thead>
                <tr><th>Rarity</th><th class="num">Affixes it carries</th></tr>
              </thead>
              <tbody>
                {#each AFFIX_COUNT_BANDS as band (band.tiers)}
                  <tr><td>{band.tiers}</td><td class="num">{band.count}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>

          <h3 id="droprates">Drop chances and luck</h3>
          <WikiDropChances />

          <h3 id="namespaces">Two kinds of material share one shelf</h3>
          <p class="dim small">
            Worth knowing, because it explains a stack you cannot spend. Two
            different families of id sit in the same inventory:
          </p>
          <ul class="styled-list">
            <li><strong>Catalogued items</strong> — everything with a picture, a region tier and a gold value. Logs, ores, fish, gear, tools. This is the real economy.</li>
            <li><strong>Gathering slugs</strong> — a handful of older ids like <code>wood</code> that have no catalogue entry at all. Nothing keyed on an item id will accept them.</li>
          </ul>
          <p class="dim small">
            There used to be a third family, fifty ids ending <code>_crafting_material</code>.
            None of them could be obtained or spent, nobody held one, and they were removed.
          </p>

          <h3 id="cosmetics">Cosmetics: chests, avatars and frames</h3>
          <p>
            A <strong>cosmetic chest</strong> comes in four rarities - Common, Rare, Epic and
            Legendary - and opens into an avatar or a frame in the <strong>Wardrobe</strong>. A chest's
            rarity sets the odds: it most often gives its own rarity, a rarer chest is always the better
            bet, and a Legendary chest never gives a Common. Seasonal events, Boss Ascension, Great Works
            and rebirths add avatars, frames and titles of their own, earned rather than found. Your avatar and frame show next to your name in chat, on
            the leaderboards, in your guild and on your profile. None of it makes you stronger.
          </p>
          <ul class="styled-list">
            <li><strong>Every fifth level</strong> pays one chest: 50% Common, 30% Rare, 15% Epic, 5% Legendary.</li>
            <li><strong>Any monster</strong> can drop one, about as often as an item of the matching tier: Common like a Mythic item, Rare like Relic, Epic like Ancient, Legendary like Divine. Luck does not change these odds.</li>
            <li>Avatars are the portraits of the world's monsters - the further in, the rarer; your own race's portrait is always free.</li>
          </ul>

          <h3 id="database">Item database</h3>
          <p class="dim small">Every item in the catalogue, searchable.</p>
          <WikiItemDatabase {registry} />

        <!-- ================================================== FORGE -->
        {:else if activeTab === 'forge'}
          <p>
            The Forge does two different things to an item you already own: it
            raises the item's rarity by consuming two others, and it rerolls the
            affixes on it. Both cost gold, and they answer different problems.
          </p>

          <h3 id="fusion">Fusion</h3>
          <ul class="styled-list">
            <li>A target plus <strong>two sacrifices</strong> becomes the target one rarity tier higher. The last two steps take more: four pieces in all out of Demonic, five out of Godly.</li>
            <li><strong>Your Forge building's level is the ceiling.</strong> A level 5 Forge cannot produce anything above rarity 5, and this is the reason most refused fusions are refused. A level 1 Forge cannot fuse anything yet: the smallest fusion makes rarity 2.</li>
            <li>Nothing currently equipped — on any of your characters — may be a target or a sacrifice.</li>
            <li>Rarity {MAX_QUALITY_TIER} is the top. An item already there is refused for that reason, not for the Forge level.</li>
          </ul>

          <h3 id="reroll">Affix rerolls, and what they cost</h3>
          <p class="dim small">
            The price depends on the item's <strong>region and rarity</strong>. It never
            escalates: the tenth reroll of a piece costs the same as the first.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Region</th>
                  <th class="num">Gold a reroll (Normal-Uncommon)</th>
                  <th class="num">Average kill in that region</th>
                  <th class="num">Kills to pay for it</th>
                </tr>
              </thead>
              <tbody>
                {#each LOCATION_NAMES as name, index (name)}
                  <tr>
                    <td>{index + 1}. {name}</td>
                    <td class="num" title={numberTitle(REROLL_GOLD_BY_REGION[index + 1])}>{formatNumber(REROLL_GOLD_BY_REGION[index + 1])}</td>
                    <td class="num"><Money amount={Math.round(regionGold[index] ?? 0)} /></td>
                    <td class="num">{rerollInKills[index] ?? '—'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="small">
            The price is then multiplied by the <b>item's</b> rarity:
            Normal to Uncommon &times;{REROLL_RARITY_FACTOR[1]}, Rare &times;{REROLL_RARITY_FACTOR[4]},
            Ultra Rare &times;{REROLL_RARITY_FACTOR[5]}, Epic &times;{REROLL_RARITY_FACTOR[6]},
            Legendary &times;{REROLL_RARITY_FACTOR[7]}, Mythic &times;{REROLL_RARITY_FACTOR[8]},
            Relic and above &times;{REROLL_RARITY_FACTOR[9]}. A Refine costs a quarter of the
            reroll. The Forge shows each piece's exact price on its buttons.
          </p>
          <p class="dim tiny">
            Worked example: a reroll on a Normal Scorched Wasteland item costs
            {formatNumber(REROLL_GOLD_BY_REGION[3])} gold, which is about
            {rerollInKills[2] ?? '—'} kills of an average Scorched Wasteland
            regular — a few minutes. The chase for a Legendary affix is measured in
            hundreds of attempts, which is exactly why the price is flat: an
            escalating one made its own headline outcome arithmetically
            unreachable.
          </p>
          <p class="dim tiny">
            An affix can be <strong>locked</strong>, and a locked item cannot be
            fused — the Forge will refuse it and the screen says which gate stopped
            it.
          </p>

          <h3 id="affixrarity">Affix rarity</h3>
          <p class="dim small">
            Every affix rolls one of five rarities of its own, independently. The
            magnitude multiplier is 1.6 per step, so a Legendary roll is 6.55× a
            Common one — a Rare item whose two affixes both came up Legendary can
            compete with a Godly item. <strong>The only way to raise an affix's rarity is to reroll it</strong>
            for gold: a reroll rolls the affix's type, rarity and size fresh together.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Affix rarity</th>
                  <th class="num">Chance on a fresh roll</th>
                  <th class="num">Magnitude</th>
                </tr>
              </thead>
              <tbody>
                {#each AFFIX_RARITIES as row (row.rarity)}
                  <tr>
                    <td>{row.name}</td>
                    <td class="num">{(row.weightPerMille / 10).toFixed(1)}%</td>
                    <td class="num">{row.multiplier.toFixed(2)}×</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            A Legendary affix is 1 roll in 100, so a five-affix item carries one about once in
            twenty items - rerolling, not the drop table, is the realistic path to a Legendary set.
          </p>

          <h3 id="affixpool">Which affixes roll where</h3>
          <p class="dim small">
            An affix only rolls on a slot it is legal for. When a slot's legal pool
            runs out — a chest piece has only three legal affixes — the roll
            <strong>stacks</strong> another instance of one it already has instead
            of leaving the item short.
          </p>
          <p class="dim small">
            Most percentages are the same size in every region.
            <strong>Lifesteal and dodge are stronger on gear from later regions</strong>
            (lifesteal from region 3, dodge from region 4), because monsters there hit much
            harder. The number on the item already includes it.
          </p>
          <div class="scroll">
            <table>
              <thead><tr><th>Affix</th><th>Legal slots</th></tr></thead>
              <tbody>
                {#each AFFIX_POOL as affix (affix.id)}
                  <tr><td>{affix.label}</td><td class="dim">{affix.slots}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>

        <!-- ================================================== MAP -->
        {:else if activeTab === 'map'}
          <h3 id="unlock">Unlocking a region</h3>
          <p class="dim small">
            <strong>One number answers two questions.</strong> Beating a region's
            boss opens the next region <em>and</em> permits you to wear that
            region's gear. There is no level requirement on equipment; what a piece
            asks for is attribute points (see Combat - attributes): region-2 gear and
            up wants {EQUIP_REQUIREMENT_PER_REGION_TIER} points of one attribute per region tier. The unlock is
            consecutive: killing a later boss out of order does not skip the ones before it.
          </p>

          <h3 id="races">Races: what each one does, and which boss unlocks it</h3>
          <WikiRaces />
          <div class="scroll">
            <table>
              <thead><tr><th>Region</th><th>Boss</th><th>Unlocks</th></tr></thead>
              <tbody>
                {#each REGION_BOSS_RACE as row (row.region)}
                  <tr>
                    <td>{row.region}. {locationName(row.region)}</td>
                    <td>{row.boss}</td>
                    <td>{row.race}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            Human needs no unlock. A locked race never appears among the newcomers
            at the Inn. Any two races may marry, and the child is born as either
            parent's race - so one strong line can carry its aptitudes into every
            race you have unlocked.
          </p>

          <h3 id="regions">The five regions</h3>
          <p class="dim small">
            Five monsters each — four regulars and a boss. The ladder is one
            continuous curve across all twenty-five, so a region border is never a
            step down.
          </p>

          <h3 id="monsters">Every monster and its drops</h3>
          {#each registry.regions as region, index (index)}
            <h4>{index + 1}. {locationName(index + 1)}</h4>
            <div class="monster-grid">
              {#each region as monster (monster.Id)}
                <div class="monster-card">
                  <div class="monster-header">
                    <MonsterPortrait monsterId={monster.Id} name={monster.Name} size="sm" />
                    <div class="monster-info">
                      <strong>{monster.Name}</strong>
                      <span class="dim tiny">
                        {formatNumber(monster.MaxHp)} hp · {monster.AttackPower} dmg ·
                        {monster.Armor} armour · {monster.DodgeRating} dodge
                      </span>
                      <span class="dim tiny">
                        <Money amount={monster.BaseGoldReward} /> · {formatNumber(monster.BaseXpReward)} xp
                      </span>
                    </div>
                  </div>
                  <WikiMonsterDrops monsterId={monster.Id} />
                </div>
              {/each}
            </div>
          {/each}

        <!-- ================================================== GATHERING -->
        {:else if activeTab === 'gathering'}
          <p>
            Not everything is solved with a sword. Logs and ore build the village;
            fish are the only healing you have.
          </p>

          <h3 id="professions">The professions</h3>
          <ul class="styled-list">
            <li><strong>Woodcutting</strong> — logs, for the village, tools and the guild depot.</li>
            <li><strong>Mining</strong> — ore, for the same. One common and one rare ore per region.</li>
            <li><strong>Fishing</strong> — the ten fish, which go straight into the larder uncooked.</li>
            <li><strong>Herbalism</strong> — one common and one rare herb per region, picked by hand: there is
              no herb tool, so mastery is what makes it faster. Herbs are not food; they are for potions.</li>
          </ul>
          <p class="dim tiny">
            Each has its own mastery track, levelled by working its nodes.
          </p>

          <h3 id="tools">Tools are equipment</h3>
          <p class="dim small">
            An axe, a pickaxe and a rod, worn in slots 8, 9 and 10 — a character
            carries all three at once and each accelerates its own profession. They
            are proper equipment: they roll a rarity and up to five affixes, out of
            a pool of three that only tools can have (gathering speed, gathering
            yield, and rare find).
          </p>
          <p class="dim small">
            Ten tiers, two per region band, on a geometric 1.35× curve. The
            within-band upgrade is the one you feel: whichever band you are in, the
            second tool is about a third faster than the first.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th class="num">Tier</th><th>Wood</th><th>Band</th><th class="num">Speed bonus</th></tr>
              </thead>
              <tbody>
                {#each TOOL_TIERS as tool (tool.tier)}
                  <tr>
                    <td class="num">{tool.tier}</td>
                    <td>{tool.wood}</td>
                    <td class="dim">{tool.band}</td>
                    <td class="num">+{tool.speedPct}%</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            The three starter tools (Normal axe, pickaxe and rod) are tier 0 and
            grant nothing. All thirty tiered tools are crafted, not dropped.
          </p>

          <h3 id="speed">What makes gathering faster</h3>
          <ul class="styled-list">
            <li><strong>Mastery</strong> — +{MASTERY_SPEED_PCT_AT_LEVEL_ONE}% at level 1 and {masterySpeedPct(100)}% at level 100 in that profession (it grows as the square root of the level, so early levels are worth the most), compounding with everything below.</li>
            <li><strong>Your tool's tier</strong> — the table above.</li>
            <li><strong>Your tool's affixes</strong> — gathering speed rolls on tools and nothing else.</li>
            <li><strong>The village</strong> — the Lumberjack speeds woodcutting and the Mine speeds mining, +{VILLAGE_SPEED_PCT_PER_LEVEL}% a level each.</li>
            <li><strong>The Logistics achievement</strong> — up to +15% on every profession, online and away.</li>
          </ul>
          <p class="dim tiny">
            Nothing can take a node below {MIN_GATHER_TICKS} ticks — a fifth of a
            second — per unit.
          </p>

          <h3 id="nodes">Node list</h3>
          {#each nodesByProfession as [profession, nodes] (profession)}
            <h4>{professionName(profession)}</h4>
            <div class="node-grid">
              {#each nodes as node (node.ActivityId)}
                <div class="node-card">
                  <strong>{locationName(nodeLocation(node.ActivityId))}</strong>
                  <span class="dim tiny">{node.BaseTickThreshold} ticks a unit, bare</span>
                  <span class="dim tiny">{node.BaseMasteryXpReward} mastery xp</span>
                </div>
              {/each}
            </div>
          {/each}

        <!-- ================================================== CRAFTING -->
        {:else if activeTab === 'crafting'}
          <h3 id="bench">How crafting works</h3>
          <ul class="styled-list">
            <li>Materials come out of your chest and the village stash together — you do not have to move anything first.</li>
            <li>A craft is an activity like any other: it occupies the character and runs on the tick, including while you are away.</li>
            <li>A craft <strong>repeats</strong> until you stop it or the materials run out.</li>
            <li><strong>Crafted equipment comes out Normal</strong> with one affix; rarity is raised afterwards at the Forge. A recipe that takes a <strong>rare material</strong> makes the piece one rarity higher, with one more affix.</li>
          </ul>
          <p class="dim tiny">
            The recipe list below is read from the server as you open this page, so
            it is exactly what the bench will accept.
          </p>

          <h3 id="recipes">Every recipe</h3>
          <WikiRecipes />

        <!-- ================================================== VILLAGE -->
        {:else if activeTab === 'village'}
          <p>
            The village is the half of the game that pays out while you are not
            playing, and the Town Hall gates all of it. Every upgrade costs logs
            and ore; everything except the two structural buildings also costs
            gold.
          </p>
          <p class="dim small">
            Slots for a second and third character come from the Town Hall at
            level {SLOT2_TOWN_HALL} and level {SLOT3_TOWN_HALL} — not from your
            character level.
          </p>
          <h3 id="commissions">Workshop commissions</h3>
          <p class="dim small">
            The Crafting Workshop can be commissioned to make one piece of gear at a
            time: any of the drops of a region you have opened, with one affix you
            choose. The Workshop's level sets the lowest rarity it can come out at -
            Common at level 1 up to Epic at level 5 - always at least two tiers below
            what that region's boss asks for, so a commission helps you gear up but
            never opens a region for you. It takes 1 to 8 hours, longer for a better
            floor, and costs that region's wood and ore - about what two characters
            gathering there produce in the time.
          </p>

          <h3 id="greatworks">Great Works</h3>
          <p class="dim small">
            Five monuments, one per region, each built in five stages from that
            region's common log and ore - tens of thousands of units for the first
            stage, millions for the last; the Great Works screen on the Home map
            prices each one. Every stage pays a small bonus that is permanent and
            survives a rebirth - +1% gathering yield (regions 1, 3 and 5) or +15
            minutes of offline time (regions 2, 4 and 5). Finishing a monument pays
            its own frame, and finishing The Ebon Crown (region 5) also one more
            Hall of Ancestors slot.
          </p>

          <WikiVillage />

        <!-- ================================================== BREEDING -->
        {:else if activeTab === 'breeding'}
          <p>
            Breeding is why a rebirth is a step rather than a loss. Levels and gear are
            wiped by a rebirth; a bloodline is not. In the menu it is
            <strong>Bloodline</strong>, with three tabs: Breeding, Ancestors and
            Inheritance.
          </p>

          <h3 id="words">The words</h3>
          <div class="scroll">
            <table>
              <thead><tr><th>Word</th><th>What it means</th></tr></thead>
              <tbody>
                <tr><td><strong>aptitude</strong></td><td>One of the four bred numbers: {APTITUDE_NAME_LIST}. {APTITUDE_LABELS[3].name} is the luck a character is born with - not the Fortune attribute, which you place points in.</td></tr>
                <tr><td><strong>bloodline</strong></td><td>The four aptitudes your line carries, collectively.</td></tr>
                <tr><td><strong>gene</strong></td><td>The race a character carries, as two copies; the child is born as one of its parents' races.</td></tr>
                <tr><td><strong>copy</strong></td><td>One half of a gene — the dominant copy and the recessive copy.</td></tr>
                <tr><td><strong>ancestor</strong></td><td>Anyone on the Hall of Ancestors roster.</td></tr>
                <tr><td><strong>newcomer</strong></td><td>Somebody who has arrived at the Inn and has not married.</td></tr>
                <tr><td><strong>elder</strong></td><td>A newcomer who has married into your line. They never marry again.</td></tr>
                <tr><td><strong>the gene pool</strong></td><td>Newcomers plus elders, as a resource. Not "the village" — that is the buildings.</td></tr>
                <tr><td><strong>fielding</strong></td><td>Putting an ancestor into one of your three played character slots.</td></tr>
                <tr><td><strong>the cull</strong></td><td>The deletion down to the Hall's cap when you rebirth. Who survives it <em>carries</em>.</td></tr>
                <tr><td><strong>Inheritance</strong></td><td>Capitalised, this is the diamond shop of permanent account bonuses — and nothing else. What a child gets from its parents, it <em>inherits</em>.</td></tr>
              </tbody>
            </table>
          </div>

          <h3 id="requirements">What you need</h3>
          <ul class="styled-list">
            <li>A <strong>Breeding Grounds</strong> at level 1 or better. That is the unlock.</li>
            <li>A hero who is an <strong>Adult</strong> — a child grows up on its own within an hour of birth, online or offline.</li>
            <li>One of each sex. <strong>Any two races</strong> may pair: you pick which of the two races the child is born as, and its aptitudes and traits carry over either way.</li>
            <li><strong>500 gold × (highest parent generation + 1)</strong>. A founder costs 500; a generation-3 parent costs 2,000.</li>
            <li>No breeding cooldown, and not locked in a market trade.</li>
          </ul>
          <p class="dim tiny">
            <strong>There is no level requirement.</strong> There used to be one —
            "level 50" — against a per-character level that nothing in the game ever
            raised, so it refused every player on every attempt. Characters share
            one account level; they do not have levels of their own.
          </p>
          <p class="dim tiny">
            Both parents rest for one hour afterwards. There is no gestation — the
            child exists the instant the pairing is confirmed.
          </p>

          <h3 id="pairings">The two pairings</h3>
          <div class="two-col">
            <div class="card">
              <strong>Hero × newcomer — the standard pair</strong>
              <p class="dim small">
                Only the hero needs to be an adult. The newcomer only has to be of
                the opposite sex, of any race you have unlocked. This pairing is
                <strong>never inbred</strong> — a newcomer has no parents in this
                world. They marry exactly once and are spent for ever afterwards.
                <strong>This is the pairing that raises a bloodline.</strong>
              </p>
            </div>
            <div class="card">
              <strong>Hero × hero — crossing your own</strong>
              <p class="dim small">
                Both parents must be adults. It <em>can</em> be inbred: sharing a
                parent, or one being the other's parent. That is allowed but
                degraded — a ticked aptitude gets no sure growth, the drift
                inverts so the down-chance becomes the up-chance, epic mutation
                falls from 5% to 1%, and a flaw becomes likely. Related means
                anyone within two generations: parents, grandparents, siblings,
                cousins, an aunt or uncle.
              </p>
            </div>
          </div>

          <p class="dim small">
            <strong>Best matches.</strong> Say what the next child is for: stronger blood, fighting, gathering, or your
            blood goal. The lab then names the best pair in your whole family, and ranks the partners for the hero you
            chose - relatives marked. A tap picks them and draws the child before you pay. Any two races can marry; when
            they differ, you choose the child's race.
          </p>

          <h3 id="inherits">What a child inherits</h3>
          <p class="dim small">For each aptitude, independently:</p>
          <ol class="steps">
            <li>
              <strong>A ticked aptitude always grows.</strong> If you
              <em>selected</em> it on the Grounds, the child takes the better
              parent's value and gains <strong>+1, or +2 while it is 10 or more
              below your ceiling</strong>, plus the luck roll below. It never falls.
            </li>
            <li>
              <strong>Any other aptitude copies one parent's exact value</strong>,
              weighted by who is stronger — a parent at 12 against a parent at 4
              gives a 75% chance of the 12, which also means a
              <strong>25% chance of the 4</strong>. While it is 10 or more below
              your ceiling it has a further 50% chance of +1.
            </li>
            <li><strong>A luck roll</strong>: {upMutationPercent(0)}% +1 (and, for an aptitude you did not tick, 10% −1) with no Breeding Grounds bonus, rising to {upMutationPercent(12)}% +1 at a maxed Grounds.</li>
            <li><strong>An epic mutation</strong>, 5% of the time, adds +1 to all four and marks the child.</li>
            <li>
              Capped at your <strong>bloodline ceiling</strong>: {bloodlineCeilingFor(0)} before your first
              rebirth, rising with every rebirth to {APTITUDE_MAX} at the {REBIRTH_MAX}th. A parent already above
              the ceiling still passes on what it has; the child just cannot climb past it.
            </li>
          </ol>

          <h4>Breeding for something — what the Grounds buys</h4>
          <p class="dim small">
            The Breeding Grounds level decides how many aptitudes you may
            <strong>choose</strong> before a pairing. A chosen aptitude skips the
            weighted coin, keeps the better parent's value and always grows, so the
            only limit on a line is your <strong>bloodline ceiling</strong> — which
            every rebirth raises. You can never select all four, so the partner's
            numbers still matter.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th class="num">Grounds level</th><th class="num">Aptitudes you may choose</th><th class="num">Chance of +1</th></tr>
              </thead>
              <tbody>
                {#each [1, 4, 7, 10, 12] as level (level)}
                  <tr>
                    <td class="num">{level}</td>
                    <td class="num">{selectableAptitudeCount(level)}</td>
                    <td class="num">{upMutationPercent(level)}%</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim small">
            <strong>The consequence that is the whole design:</strong> each aptitude
            independently favours whichever parent is better at it. Cross a fighter
            (12,4,4,4) with a gatherer (4,12,4,4) and the child comes out around
            (12,12,4,4) — good at both. You do not want two similar parents. You
            want two different ones.
          </p>
          <p class="dim small">
            <strong>The consequence that makes the village necessary:</strong> a child
            copies a value that already exists in the pair. Drift and the epic roll
            together average about +0.15 per aptitude per generation, so crossing
            your own converges on what you already have. Outside blood is the only
            thing that puts a new number into a bloodline.
          </p>

          <div class="scroll">
            <table>
              <thead>
                <tr><th>Aptitude</th><th>What it does</th><th class="num">At 20</th><th class="num">At {APTITUDE_MAX}</th></tr>
              </thead>
              <tbody>
                {#each APTITUDES as apt (apt.field)}
                  <tr>
                    <td><strong>{apt.name}</strong></td>
                    <td class="dim">{apt.blurb}</td>
                    <td class="num">+{aptitudeBonusPercent(APTITUDE_VILLAGE_CEILING).toFixed(1)}%</td>
                    <td class="num">+{aptitudeBonusPercent(APTITUDE_MAX).toFixed(1)}%</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            An aptitude point is worth 1.5% up to 20, 0.7% from 21 to 35 and 0.3%
            from 36 to {APTITUDE_MAX}. Deliberately diminishing, so a veteran's
            advantage is visible but never decisive on a shared leaderboard.
          </p>
          <p class="dim small">
            <strong>Milestones.</strong> At {APTITUDE_MILESTONE_AT.join(', ')} points each aptitude also unlocks a
            second bonus of its own kind, so the climb past 35 still pays:
          </p>
          <ul class="dim small" data-testid="wiki-aptitude-milestones">
            {#each APTITUDES as apt (apt.field)}
              <li>
                <strong>{apt.name} - {APTITUDE_MILESTONES[apt.field].name}:</strong>
                {APTITUDE_MILESTONES[apt.field].effects.map((e, i) => `${APTITUDE_MILESTONE_AT[i]}: ${e}`).join(' · ')}
              </li>
            {/each}
          </ul>

          <h4>Race</h4>
          <p class="dim small">
            A child is born as one of its parents' races - you pick which when the
            two differ - and keeps the other as a hidden second copy. The race
            decides the racial passives and mastery; the four aptitudes and the
            traits are what breeding is for, and they carry over whichever race
            you pick.
          </p>

          <h3 id="genepool">The Inn and the gene pool</h3>
          <p class="dim small">
            A newcomer contributes one race, one sex and four aptitudes — nothing
            else. Their aptitudes roll <strong>2 + up to half again the Inn's
            level</strong>, capped at {APTITUDE_VILLAGE_CEILING}. That is the whole
            two-phase climb: 0 → {APTITUDE_VILLAGE_CEILING} is village-driven, and
            above {APTITUDE_VILLAGE_CEILING} only drift and selection across generations
            can reach - and only as far as your rebirths have raised the ceiling, so the
            road from {APTITUDE_VILLAGE_CEILING} to {APTITUDE_MAX} is the {REBIRTH_MAX} rebirths.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th class="num">Inn level</th><th>Somebody arrives every</th><th class="num">Village holds</th><th>Aptitudes roll</th></tr>
              </thead>
              <tbody>
                <tr><td class="num">0</td><td>48h</td><td class="num">6</td><td>2–{bestVillagerAptitudeFor(0)}</td></tr>
                <tr><td class="num">1</td><td>46h</td><td class="num">7</td><td>2–{bestVillagerAptitudeFor(1)}</td></tr>
                <tr><td class="num">5</td><td>38h</td><td class="num">11</td><td>2–{bestVillagerAptitudeFor(5)}</td></tr>
                <tr><td class="num">12+</td><td>24h (the floor)</td><td class="num">16 (the ceiling)</td><td>2–{bestVillagerAptitudeFor(12)} (the ceiling)</td></tr>
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            <strong>Once your line passes what the Inn can roll, the village stops
            raising it</strong> and only brings unrelated blood. That is when the
            Breeding Grounds becomes the lever instead: at a level-1 Grounds a line
            fed by a level-5 Inn stalls around 11, and with one aptitude selected
            the same line reaches {APTITUDE_VILLAGE_CEILING}.
          </p>
          <h3 id="aging">Ageing, and why you replace a hero</h3>
          <p class="dim small">
            A grown character only ages while it is <strong>fielded</strong> in one of
            your slots; a benched ancestor does not get older. A child is the
            exception: it grows up within an hour of birth wherever it is. The phases are the
            reason to keep a bloodline going at all: a hero you have played for a
            week is past its best, and the child you bred is how you replace it.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Phase</th><th class="num">Fielded for</th><th>Effect</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>Child</strong></td><td class="num">first hour after birth</td><td class="dim">Grows up on its own, fielded or not. Cannot breed yet.</td></tr>
                <tr><td><strong>Adult</strong></td><td class="num">1–40h</td><td class="dim">Its prime. No penalty.</td></tr>
                <tr><td><strong>Veteran</strong></td><td class="num">40–80h</td><td class="dim">−5% damage, health and attack speed.</td></tr>
                <tr><td><strong>Elder</strong></td><td class="num">80h+</td><td class="dim">−10% damage, health and attack speed. It stops there.</td></tr>
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            An <strong>Elder character</strong> and an <strong>elder newcomer</strong>
            are unrelated things that happen to share a word. The first is an age;
            the second means a villager has already married and is spent. An Elder
            character breeds perfectly well.
          </p>

          <p class="dim tiny">
            <strong>A full village stops the clock entirely.</strong> Nothing is
            banked against a slot freeing up later, so a mediocre newcomer sitting
            in the last slot is costing you the arrival you would otherwise have
            had. Sending them on is a real move. A feast buys an arrival now for
            2,500 × 1.6ⁿ gold, where n is how many you have thrown since your last rebirth.
          </p>

        <!-- ================================================== LONG GAME -->
        {:else if activeTab === 'longgame'}
          <p>
            A rebirth ends your run and takes almost everything with it. What it
            leaves is the point of the whole system. You choose when: the Rebirth
            screen (Hero menu) shows what each rebirth pays, lets you keep gear in the
            Vault, and lists exactly what you keep and lose - and who the Hall would
            let go - before you confirm. No date ends a run for you.
          </p>

          <!-- 2026-11-13: one map of the endgame. The tracks existed; nothing put
               them side by side for a player past level 50 (Your road does it on
               the Home screen, this is the same list with the why). -->
          <h3 id="endgame">The endgame: your long goals</h3>
          <div class="scroll">
            <table data-testid="wiki-endgame">
              <thead><tr><th>Track</th><th>How often</th><th>What it pays</th></tr></thead>
              <tbody>
                <tr><td>Expeditions (Bloodline)</td><td>every few hours</td><td>A loot chest per trip from a benched ancestor; titles at 10 / 50 / 100 trips</td></tr>
                <tr><td>Dungeon</td><td>2 tickets a day per gate</td><td>Gear, XP or gold, first-clear diamonds, 20 stages with a title at stage 15 and stage 20; each gate forecasts your next stage</td></tr>
                <tr><td>The Delve and the Deep</td><td>weekly</td><td>Diamonds under a weekly cap, depth titles, the Deepest board</td></tr>
                <tr><td>Boss Ascension</td><td>whenever</td><td>A loot chest per new step; step 10 adds +2% damage in that region for good</td></tr>
                <tr><td>World boss</td><td>daily strike, weekly payout</td><td>Diamonds by damage, milestone titles</td></tr>
                <tr><td>Breeding to 50 / 50 / 50 / 50</td><td>a generation an hour or so</td><td>Aptitude bonuses, and milestones at 30 / 40 / 50 (crit damage, yield, block, gold); the Best blood board</td></tr>
                <tr><td>Rebirth</td><td>when a life has paid out</td><td>Legacy Shards for the Ancestral Boons, a Rebirth Trial, a higher bloodline ceiling, a life record</td></tr>
                <tr><td>Book of Deeds</td><td>as you go</td><td>A Seal per chapter: +2 skill points each, for good</td></tr>
              </tbody>
            </table>
          </div>

          <h3 id="season">What a rebirth resets</h3>
          <div class="two-col">
            <div class="card good">
              <strong>Carries</strong>
              <ul class="styled-list">
                {#each SEASON_CARRIES as line (line)}<li>{line}</li>{/each}
              </ul>
            </div>
            <div class="card bad">
              <strong>Is lost</strong>
              <ul class="styled-list">
                {#each SEASON_LOST as line (line)}<li>{line}</li>{/each}
              </ul>
            </div>
          </div>
          <h3 id="rebirth-pays">What a rebirth pays</h3>
          <p>
            A rebirth is open from the <strong>Rebirth</strong> screen in the Hero menu once your level reaches the Renown level. There is
            no limit on how many times you can be reborn, and every one pays something that lasts:
          </p>
          <ul class="styled-list">
            {#each REBIRTH_PAYS as line (line)}<li>{line}</li>{/each}
          </ul>

          <h3 id="rebirth-trials">Rebirth Trials and Ancestral Boons</h3>
          <WikiRebirthLive />
          <p class="dim small">
            Every life is also timed, from the rebirth that starts it to the one that ends it: your fastest life to a
            rebirth at the Renown level and to one at a hundred are kept on the Rebirth screen and ranked on the
            Fastest lives board.
          </p>

          <h3 id="rebirth-roadmap">The road</h3>
          <div class="scroll">
            <table>
              <thead><tr><th>Rebirth</th><th>What it brings</th></tr></thead>
              <tbody>
                {#each REBIRTH_ROADMAP as row (row.rebirth)}
                  <tr><td>{row.rebirth}</td><td>{row.rewards}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>

          <h3 id="rebirth-vault">The Vault: keeping gear</h3>
          <p>
            A rebirth takes your gear - except the pieces you put in the Vault on the Rebirth screen. Each piece
            costs gold by its rarity, paid from the gold the rebirth would take anyway, so you need to hold that
            much when you rebirth. Kept pieces wait in your chest, unworn. To wear one again your attributes must
            meet it: region-2 gear and up asks for 20 points of its attribute per region tier, and a reborn
            character starts at zero, so strong gear comes back as you level.
          </p>
          <div class="scroll">
            <table>
              <thead><tr><th>Rarity</th><th>Gold to keep one piece</th></tr></thead>
              <tbody>
                {#each Array.from({ length: 14 }, (_, i) => 14 - i) as tier (tier)}
                  <tr><td style="color: {rarityColor(tier)}">{RARITY_TIER_NAMES[tier]}</td><td>{formatNumber(rebirthVaultPrice(tier))}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>

          <h3 id="rebirth-good-to-know">Good to know</h3>
          <ul class="styled-list">
            <li>A rebirth taken early still pays its skill points and milestones; only Renown asks that you are halfway to level 100.</li>
            <li>The +50% XP counts against your best level ever, so climbing back is quick and the bonus ends where your old life ended.</li>
            <li>Pets, avatars, frames, titles, diamonds, Inheritance, Seals and village buildings are never lost.</li>
            <li>The rebirth asks you to type REBIRTH, and shows exactly what goes and stays before it happens.</li>
          </ul>
          <p class="dim tiny">
            The rollover sets every surviving ancestor back to Adult with its age
            reset, so the whole roster is breeding-age on day one and you can
            start crossing immediately &mdash; the aptitudes they carry are
            exactly what you spent the last run building.
          </p>

          <h3 id="deeds">The Book of Deeds, and Seals</h3>
          <p class="dim small">
            Six chapters of six deeds. Finishing a chapter awards a
            <strong>Seal</strong>, and a Seal is worth
            <strong>+{SKILL_POINTS_PER_SEAL} skill points, given back after every rebirth</strong>
            — a second source of points, earned by exploring the game rather than by
            levelling. Six Seals is +{SKILL_POINTS_PER_SEAL * 6} against a base of
            about a hundred. There is no claim button: a Seal is awarded the moment
            the server sees the chapter complete.
          </p>
          {#each DEED_CHAPTERS as chapter (chapter.index)}
            <div class="chapter">
              <div class="limb-head">
                <strong>{chapter.index}. {chapter.title}</strong>
                <span class="rate">{chapter.reward}</span>
              </div>
              <p class="dim small">{chapter.about}</p>
            </div>
          {/each}
          <p class="dim tiny">
            The live counters are on the <a href="#/progression">Progression screen</a>.
            The Village Road comes first. Once it is finished, Smiths, Hunters and
            Stewards are open together, and the Ledger of Legends opens when two of
            those three are done - so no loop you dislike blocks the others. The Long
            Blood, the bloodline's endgame, follows the Ledger.
          </p>

          <h3 id="hall">The Hall of Ancestors, and the cull</h3>
          <p class="dim small">
            Everyone you have bred lives on the Hall's roster. It holds
            <strong>{HALL_BASE_SLOTS}</strong>, plus one per diamond slot bought,
            hard cap <strong>{HALL_MAX_SLOTS}</strong>. Slots cost
            {HALL_SLOT_COSTS.map((c) => formatNumber(c)).join(' / ')} diamonds.
          </p>
          <p class="dim small">
            The Hall is also where you <strong>field</strong> a character into one
            of your played slots. A newborn grows up on its own within an hour of its
            birth, fielded or not; after that only fielded characters age.
          </p>
          <p class="dim small">
            If you hold more than the cap when you rebirth, the surplus is
            <strong>deleted</strong>. Who survives, in order:
          </p>
          <ol class="steps">
            {#each CULL_ORDER as line (line)}<li>{line}</li>{/each}
          </ol>
          <p class="dim tiny">
            Marking more than the cap is legal — the same ranking resolves it. The
            Hall screen shows who would go if you rebirthed right now, faded.
          </p>
          <p class="dim small">
            <strong>Marked members carry first.</strong> A better child bred after you set your marks would be
            lost at the next rebirth, so the game says so: the birth banner offers to keep the child in the weakest
            marked member's place, the Hall names who to unmark and has a <em>Swap the marks</em> button, and the
            Rebirth screen repeats the warning before you confirm.
          </p>

          <h3 id="expeditions">Expeditions</h3>
          <p class="dim small">
            A grown ancestor on the bench can go on an expedition from the Expeditions screen (Play menu), for
            4, 8 or 12 hours, and comes back with a <strong>loot chest of your highest region</strong>. You have
            two expedition slots, three from Breeding Grounds level {EXPEDITION_THIRD_SLOT_GROUNDS}, and up to {EXPEDITION_MAX_BOUGHT_SLOTS} more bought with gold (the
            first costs about a day of your own income, the second about three days). While away an ancestor cannot
            be fielded or bred. <em>Send the strongest</em> fills every free slot and <em>Claim all</em> collects every chest
            that is back.
          </p>
          <div class="scroll">
            <table data-testid="wiki-expeditions">
              <thead><tr><th>Trip</th><th>Brings back</th></tr></thead>
              <tbody>
                <tr><td>4 hours</td><td>A Bronze chest</td></tr>
                <tr><td>8 hours</td><td>A Bronze chest; Silver at {EXPEDITION_SILVER_AT_8H_PCT}% plus up to {EXPEDITION_APTITUDE_BONUS_MAX}% for aptitudes</td></tr>
                <tr><td>12 hours</td><td>A Silver chest; Gold at {EXPEDITION_GOLD_AT_12H_PCT}% plus up to {EXPEDITION_APTITUDE_BONUS_MAX}% for aptitudes</td></tr>
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            The aptitude bonus grows with the ancestor's four aptitudes added up: nothing at a founder's 16, the full
            {EXPEDITION_APTITUDE_BONUS_MAX} points at 200 (50 in all four). Titles at 10, 50 and 100 expeditions claimed: Pathfinder, Far-Strider
            and Lord of Long Roads.
          </p>
          <p class="dim tiny">
            <strong>Provisions:</strong> before sending, you can provision the party with gold - half the trip's
            length in hours of your own income (2, 4 or 6 hours of it). A provisioned trip adds {EXPEDITION_PROVISION_PCT} points to the
            chance of the better chest, and a 4-hour trip gets a {EXPEDITION_PROVISION_PCT}% chance of Silver. It never pays a better tier
            than the trip can reach.
          </p>

          <h3 id="inheritance">Inheritance</h3>
          <p class="dim small">
            Six permanent account bonuses bought with diamonds. Every level is
            +{INHERITANCE_PCT_PER_LEVEL} percentage points, every stat caps at
            {INHERITANCE_MAX_LEVEL} levels (+{INHERITANCE_MAX_LEVEL * INHERITANCE_PCT_PER_LEVEL}%),
            and the price climbs 28% a level from 40. So the only decision is how
            <em>wide</em> to go against how <em>deep</em>.
          </p>
          <div class="scroll">
            <table>
              <thead><tr><th>Bonus</th><th>What it moves</th></tr></thead>
              <tbody>
                {#each INHERITANCE_STATS as stat (stat.id)}
                  <tr><td><strong>{stat.name}</strong></td><td class="dim">{stat.blurb}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
          <div class="scroll">
            <table>
              <thead>
                <tr><th class="num">Level</th><th class="num">Diamonds for it</th><th class="num">Total spent</th><th class="num">Bonus</th></tr>
              </thead>
              <tbody>
                {#each [1, 5, 10, 15, 20] as level (level)}
                  <tr>
                    <td class="num">{level}</td>
                    <td class="num" title={numberTitle(inheritanceUpgradeCost(level - 1))}>{formatNumber(inheritanceUpgradeCost(level - 1))}</td>
                    <td class="num">
                      {formatNumber(
                        Array.from({ length: level }, (_, i) => inheritanceUpgradeCost(i)).reduce((a, b) => a + b, 0),
                      )}
                    </td>
                    <td class="num">+{level * INHERITANCE_PCT_PER_LEVEL}%</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            A full stat runs to roughly 20,000 diamonds. That is the sink the
            premium currency exists for, and it is why the Hall slots — four of
            them for {formatNumber(HALL_SLOT_COSTS.reduce((a, b) => a + b, 0))} —
            are a real competing choice rather than an obvious one.
          </p>

          <h3 id="leaderboard">Leaderboard rank</h3>
          <p class="dim small">
            The leaderboard ranks by level, then by the hardest monster you ever put
            down - so a rebirth drops you down it, by your own choice. You end your own
            run from the Rebirth screen, and a <em>renowned</em> rebirth - one taken halfway to
            level 100 or later - is one of the six deeds in the last chapter (a
            top-fifty season finish from before rebirths existed still counts).
          </p>
          <p class="dim small">
            Beside the standing, three boards that pay nothing - they are for bragging rights:
            <strong>Deepest</strong> (the deepest floor of the Deep this week), <strong>Fastest lives</strong>
            (the quickest life to a rebirth at the Renown level, and to a hundred) and <strong>Best blood</strong> (each bloodline's
            best child born since Monday, by its four aptitudes added up, then by its weakest one).
          </p>

        <!-- ================================================== GUILDS -->
        {:else if activeTab === 'guilds'}
          <p>
            A guild is a shared depot and four shared buffs. It is the only place in
            the game where somebody else's gathering makes you stronger.
          </p>

          <h3 id="roles">Roles</h3>
          <ul class="styled-list">
            <li><strong>Chieftain</strong> — the founder, one per guild. Everything an Elder can, plus making anyone up to Elder and handing the guild to another member.</li>
            <li><strong>Elder</strong> — at most two. Makes Members Wardens and back, and kicks Wardens and Members.</li>
            <li><strong>Warden</strong> — at most five. Reviews applications, activates buffs, kicks Members.</li>
            <li><strong>Member</strong> — donates and benefits. Cannot activate a buff.</li>
          </ul>
          <p class="dim tiny">
            Nobody can kick or demote someone of their own rank or higher. If the
            Chieftain does not log in for 14 days, the guild passes to the highest
            rank still playing, and the guild chat says so.
          </p>
          <p class="dim tiny">
            Joining is by name or by application, depending on how the guild is set.
            There is no invite-and-accept flow.
          </p>

          <h3 id="depot">The depot</h3>
          <p class="dim small">
            Members donate logs and ore into a shared depot. Donations raise the
            guild's tier and your own standing on the roster; the depot is what
            buffs are paid out of.
          </p>

          <h3 id="buffs">Guild buffs</h3>
          <WikiGuildBuffs />

          <h3 id="tax">The guild tax</h3>
          <p class="dim small">
            A guild takes a cut of every market sale one of its members makes,
            between {GUILD_TAX_MIN_PCT}% and {GUILD_TAX_MAX_PCT}%, set by the
            leader. It goes into the guild's treasury and comes off the seller's
            proceeds <em>on top of</em> the market's own fee.
          </p>

          <h3 id="chat">Chat</h3>
          <ul class="styled-list">
            <li><strong>World</strong> — everybody online.</li>
            <li><strong>Guild</strong> — your guild only.</li>
            <li><strong>Private</strong> — one conversation with one player, kept as a thread.</li>
          </ul>

        <!-- ================================================== ECONOMY -->
        {:else if activeTab === 'economy'}
          <h3 id="market">The market</h3>
          <p class="dim small">
            Player-to-player trading in equipment. A listing holds the item in
            escrow — it leaves your chest the moment you list it, so it cannot be
            equipped, fused or sold twice.
          </p>
          <ul class="styled-list">
            <li><strong>Buyers are region-gated.</strong> You cannot buy gear from a region you have not opened, for exactly the same reason you cannot wear it.</li>
            <li><strong>The seller pays a fee that scales with their own wealth</strong> — a gold sink aimed at the accounts that have too much of it.</li>
          </ul>
          <div class="scroll">
            <table>
              <thead><tr><th>Seller is holding</th><th class="num">Fee on the sale</th></tr></thead>
              <tbody>
                {#each MARKET_FEE_BRACKETS as bracket (bracket.wealth)}
                  <tr><td>{bracket.wealth}</td><td class="num">{bracket.feePct}%</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            The guild tax comes off on top of this, so a wealthy seller in a
            20% guild keeps 65% of the sale price.
          </p>

          <h3 id="mailbox">The mailbox</h3>
          <p class="dim small">
            Where things arrive that had nowhere else to go: world boss rewards,
            market goods that would not fit in a full chest, and anything an
            administrator sends. Items sit unclaimed until you claim them.
          </p>
          <p class="dim tiny">
            World boss rewards always arrive, however full the mailbox is. They used
            to be skipped for a full mailbox; since Chernobog they are not.
          </p>

          <h3 id="diamonds">Diamonds</h3>
          <p class="dim small">
            Earned from the Delve and the Deep (up to {DELVE_WEEKLY_DIAMOND_CEILING} a week), the day-7 login bonus
            ({DAILY_LOGIN_DAY7_DIAMONDS} at a time), achievements, the weekly leaderboard, a rare 1-in-10,000 kill, and a
            monster pet you already own. They survive every rebirth. Two sinks, both permanent:
          </p>
          <ul class="styled-list">
            <li><strong>Inheritance levels</strong> — the six permanent percentage bonuses. Roughly 20,000 for a full stat.</li>
            <li><strong>Hall of Ancestors slots</strong> — four of them, {formatNumber(HALL_SLOT_COSTS.reduce((a, b) => a + b, 0))} in total, taking the roster from {HALL_BASE_SLOTS} to {HALL_MAX_SLOTS}.</li>
          </ul>

          <h3 id="delve">The Delve</h3>
          <p class="dim small">
            The gold sink, and the only one that repeats. Pay at the gate,
            descend eight floors, and decide after every floor whether to bank
            what you are carrying or push for more. Three failures and you carry
            nothing out.
          </p>
          <ul class="styled-list">
            <li><strong>The fee follows the region you have reached</strong> — about forty minutes of that region's own income, from 7,000 gold at the start to 500,000 at the top. It is the same weight whenever you play it.</li>
            <li><strong>The reward follows your sheet, not your region.</strong> Each floor asks for a fixed attribute value — 20 on the first, 270 on the eighth — so how deep you get is decided by the attributes you placed.</li>
            <li><strong>Every door wants one attribute</strong>, and each floor offers three. A door that shows what it wants also shows your odds; a door that does not is the gamble.</li>
            <li><strong>Fortune decides how often a door tells you.</strong> 55% with none, 77% at 100, and it never reaches certainty. This is the one place Fortune does something you can watch happen.</li>
            <li><strong>Banking pays diamonds</strong> — a full clear is worth about 20, and walking out at floor five about 6. Pushing raises the multiplier on everything already banked, so a failure costs more the deeper it happens.</li>
            <li><strong>There is a weekly ceiling of {DELVE_WEEKLY_DIAMOND_CEILING} diamonds</strong>, and the screen shows how much of it you have taken. Past it a run pays gold back from the gate instead — worth playing, and still a net cost.</li>
          </ul>
          <p class="dim small">
            Nothing about a run is decided by your device: the odds, the doors
            and every outcome are rolled by the server, which is why the numbers
            on screen are the real ones.
          </p>

          <h3 id="deep">The Deep</h3>
          <p class="dim small">
            Below the eighth floor of the Delve, the dark goes on. The Deep pays no
            power. It pays how far you went - a record, titles and a place on a weekly
            board - and {DEEP_RECORD_DIAMONDS} diamonds for each of floors {DEEP_FIRST_DIAMOND_FLOOR}-{DEEP_LAST_DIAMOND_FLOOR}
            the first time it is your deepest of the week: up to {DEEP_WEEKLY_DIAMOND_CEILING} a week, on top of the
            Delve's own {DELVE_WEEKLY_DIAMOND_CEILING}.
          </p>
          <ul class="styled-list">
            <li><strong>Descending banks floors 1-8 first</strong>, exactly as climbing out would, then charges the first toll.</li>
            <li><strong>The stake is {DEEP_STAKE_PCT}% of the most gold you have held in the last seven days</strong> (never less than the gate's own price), and it is fixed for the rest of the run. Moving gold to another character does not lower it.</li>
            <li><strong>Each floor down tolls {DEEP_TOLL_GROWTH_PCT}% more than the last.</strong> The doors get harder too, slowly, but a door never drops below a {DEEP_MIN_DOOR_CHANCE_PCT}% chance.</li>
            <li><strong>When your lantern goes out, you can light another</strong> at the stake, then twice that, then twice again: up to {DEEP_MAX_LANTERNS} on one run. Or walk out. Walking out of the Deep ends the run and pays nothing, because the Deep was never about the gold.</li>
            <li><strong>Titles</strong> are earned at floors {DEEP_TITLE_FLOORS.join(', ')} of the Deep. Wear one from the Delve screen; it shows on your profile and on the board.</li>
            <li><strong>Deepest this week</strong> is its own tab on the Leaderboards. It starts again every Monday. The board itself pays nothing; the diamond comes from reaching a new deepest floor, not from rank.</li>
          </ul>

        <!-- ================================================== EVENTS -->
        {:else if activeTab === 'events'}
          <WikiSeasonalEvent />

          <h3 id="worldboss">The world boss: Chernobog</h3>
          <p class="dim small">
            Svarog sealed the black god Chernobog in a forged chest, but the bargain
            left darkness half the world - so every Monday he breaks the lock and
            walks among men again, and Svarog's forge needs mortals to drive him back
            before Sunday. One boss, one week, and the whole server fights it together.
          </p>
          <ul class="styled-list">
            <li><strong>A new week every Monday</strong> (00:00 UTC) until Sunday night. <strong>{WORLD_BOSS_ATTEMPTS} strike a day</strong>, refilled at midnight UTC.</li>
            <li>
              <strong>Monday and Tuesday are registration.</strong> His health is hidden. Strike on
              either day at level {WORLD_BOSS_REGISTRATION_LEVEL} or above and you are registered: your
              damage counts against him, and you share the reward if he falls.
            </li>
            <li>
              <strong>On Wednesday his health is revealed.</strong> It is every registered player's
              average daily damage from those two days, added up, times a hidden number between
              {WORLD_BOSS_HP_FACTOR_MIN} and {WORLD_BOSS_HP_FACTOR_MAX} - less what registration already
              dealt. So he is sized to the people fighting him, and he falls only if they keep
              striking.
            </li>
            <li>
              <strong>Your skill tree counts.</strong> From the week of 16 November a strike is your attack
              times what your skill tree adds to your sustained damage against a boss - crit,
              attack speed and your keystone all count. A build bound to the world boss (Character, Builds)
              strikes with its own tree.
            </li>
            <li>
              <strong>Strike from Wednesday without registering</strong> and your damage is yours alone:
              it counts for your milestones and your place, never against his health or for the kill
              reward.
            </li>
            <li>
              <strong>Below a quarter of his health he becomes the Black Serpent</strong>, with moves of his
              own: Venom Spit, Tail Sweep and Death Coil.
            </li>
            <li>
              <strong>You strike in a duel.</strong> Your character fights him with your world-boss build, and
              three times he winds up a named move - a Crushing Blow, the Black Flame, a curse, a shade. Read
              it and call <strong>Guard</strong>, <strong>Strike</strong> or <strong>Evade</strong>. Every right
              call adds to the strike, a call that only holds adds a little, and three right calls land
              Svarog's Hammer: up to 2x. There is no rush to it - you have six seconds a call.
            </li>
            <li>
              <strong>Your build changes the right answers.</strong> A Guard build can take the Crushing Blow on
              its shield; a Precision build slips the Black Flame and finds the gap in the Serpent Coil; a Might
              build breaks the Curse of Night before it closes. The deepest of your Might, Precision and Guard
              columns decides.
            </li>
            <li>
              <strong>An omen every day.</strong> Each day of the week one god changes one answer - Perun's
              Thunder on Monday says meet the Crushing Blow head-on - and that move always comes in that day's
              duel. The omen is on the World Boss screen before you fight.
            </li>
            <li>
              In no mood to fight? <strong>Quick strike</strong> hits once at the base multiplier. Practice is
              free and deals no damage, and the result card says which answer was right.
            </li>
            <li>Your hit is your character's real attack power, floored at {formatNumber(WORLD_BOSS_DAMAGE_FLOOR)} before any multiplier.</li>
            <li><strong>He stays after he falls.</strong> Keep striking for your milestones and your place until Sunday.</li>
          </ul>

          <h3 id="worldboss-duel">Duel answers by build</h3>
          <p class="dim small">
            Your build is the deepest of your Might, Precision and Guard columns in the build the world boss fights
            with (5 points or more, and deeper than the other two); anything else is Balanced. <strong>Bold</strong> is
            the right answer; "fair" holds, for a little. The day's omen overrides one move - see below.
          </p>
          <div class="scroll">
            <table data-testid="wiki-duel-answers">
              <thead><tr><th>Move</th>{#each DUEL_BUILDS as build}<th>{build}</th>{/each}</tr></thead>
              <tbody>
                {#each DUEL_MOVES as m (m.move)}
                  <tr>
                    <td>{m.name}{#if m.serpentOnly}{' '}<span class="dim tiny">(Serpent)</span>{/if}</td>
                    {#each DUEL_BUILDS as build}
                      {@const a = duelAnswers(m.move, build)}
                      <td><strong>{a.right.join(' / ')}</strong>{#if a.fair.length}{' '}<span class="dim tiny">- fair: {a.fair.join(', ')}</span>{/if}</td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim small">
            The omens. On its day, the omen's answer is right for everyone and the move always comes; the answer it
            replaces drops to fair, unless your build owns it.
          </p>
          <div class="scroll">
            <table>
              <thead><tr><th>Day</th><th>Omen</th><th>Move</th><th>Right answer</th></tr></thead>
              <tbody>
                {#each DUEL_OMENS as o (o.day)}
                  <tr>
                    <td>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][o.day]}</td>
                    <td>{o.name}</td>
                    <td>{DUEL_MOVES.find((m) => m.move === o.move)?.name ?? o.move}</td>
                    <td><strong>{o.answer}</strong></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          <h3 id="worldboss-rewards">Chernobog's rewards</h3>
          <p class="dim small">
            Gold is paid as <strong>time of your own income</strong>: "an hour" is what you earned in an
            average hour over the last week (combat, salvage, the Town Hall and chest sales), never less than
            {formatNumber(SCALED_GOLD_FLOOR)} gold. Avatars, titles and the pet are yours once; gold and
            diamonds come again every week you cross the line.
          </p>
          <div class="scroll">
            <table>
              <thead><tr><th class="num">Damage this week</th><th class="num">Gold</th><th class="num">Diamonds</th><th>Once ever</th></tr></thead>
              <tbody>
                {#each WORLD_BOSS_MILESTONES as row (row.damage)}
                  <tr>
                    <td class="num" title={numberTitle(row.damage)}>{formatNumber(row.damage)}</td>
                    <td class="num">{row.goldMinutes === 0 ? '-' : row.goldMinutes < 60 ? `${row.goldMinutes} min` : `${row.goldMinutes / 60} h`}</td>
                    <td class="num">{row.diamonds || '-'}</td>
                    <td>{row.reward || '-'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <ul class="styled-list">
            <li>Milestones are paid <strong>the moment you cross them</strong>, into the mailbox.</li>
            <li>
              <strong>If he falls</strong>, every registered player gets {WORLD_BOSS_KILL_GOLD_HOURS} hours of
              income and a <strong>Legendary chest</strong> on Sunday.
            </li>
            <li>
              <strong>The week's top three</strong> by damage get {WORLD_BOSS_PLACE_GOLD_HOURS.join(', ')} hours of
              income and a title to wear until next Sunday: Svarog's Hammer, Dazhbog's Light and
              Simargl's Wing.
            </li>
            <li>
              <strong>Holding back is noticed.</strong> A registered player who has shown the skill in an earlier
              week, throws every spear away on Monday and Tuesday to keep his health low, and then plays well from
              Wednesday gets {WORLD_BOSS_SANDBAG_SHARE_PCT}% of the kill gold, no chest - and a word from
              Chernobog in World chat. Quick strikes never count against you, and a player still learning is never flagged.
            </li>
          </ul>

          <h3 id="daily">The daily bonus</h3>
          <p class="dim small">
            A seven-day week of rewards, <strong>claimed by hand</strong>: the window opens at the first session of
            each day, and the same week sits on the Progress screen if you closed it with "Later". After day 7 the
            week starts again. <strong>Miss a day and nothing is lost</strong> - you carry on from the day you
            reached.
          </p>
          <p class="dim small">
            A "day" is the <strong>UTC day</strong>, so everybody crosses the boundary at the same second - midnight
            UTC. One claim per UTC day.
          </p>
          <p class="dim small">
            Gold is paid in <strong>minutes of your own income</strong> (what you earned over the last week, per hour,
            never below {formatNumber(SCALED_GOLD_FLOOR)}), so it is worth the same at every level. A ticket day adds a
            ticket to every dungeon gate.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Day</th><th class="num">Gold</th><th class="num">Diamonds</th><th>Also</th></tr>
              </thead>
              <tbody>
                {#each DAILY_LOGIN_WEEK as row (row.day)}
                  <tr>
                    <td>Day {row.day}</td>
                    <td class="num">{row.goldMinutes > 0 ? `${row.goldMinutes} min` : '-'}</td>
                    <td class="num">{row.diamonds > 0 ? row.diamonds : '-'}</td>
                    <td>
                      {[
                        row.lootChest ? `${row.lootChest} loot chest` : '',
                        row.wardrobeChest ? `${row.wardrobeChest} wardrobe chest` : '',
                        row.ticketsPerGate > 0 ? `+${row.ticketsPerGate} ticket, every dungeon` : '',
                      ].filter(Boolean).join(', ') || '-'}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          <h3 id="achievements">Achievements</h3>
          <p class="dim small">
            Four of them, in the Book of Deeds' <strong>Lifetime</strong> chapter
            on the Progress screen. Every tier has a name and pays itself the
            moment you reach it - there is no claim button. The book also holds
            a handful of <strong>hidden deeds</strong>, shown as "???" with only a
            category until you have done them.
          </p>
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Achievement</th><th>Counts</th><th>Thresholds</th><th>Pays</th></tr>
              </thead>
              <tbody>
                {#each ACHIEVEMENTS as row (row.name)}
                  <tr>
                    <td><strong>{row.name}</strong></td>
                    <td class="dim">{row.metric}</td>
                    <td class="dim">{row.thresholds}</td>
                    <td class="dim">{row.rewards}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="dim tiny">
            Logistics is the only one that pays a permanent stat as well as
            diamonds — +15% gathering speed in all, forever. It counts every completed harvest
            on any of your characters, online or away.
          </p>

        <!-- ================================================== SCREENS -->
        {:else if activeTab === 'screens'}
          <p>
            Every screen the game has, and where in this wiki it is written down —
            or why it needs no page. A test asserts this list against the screens
            that actually exist, so it cannot fall behind quietly.
          </p>
          <div id="ledger">
            <WikiScreenIndex onJump={(tab) => goTo(tab)} />
          </div>
        {/if}

        <nav class="pager" aria-label="Wiki pages">
          {#if prevTab}
            <button type="button" onclick={() => goTo(prevTab.id)}>← {prevTab.label}</button>
          {:else}<span></span>{/if}
          {#if nextTab}
            <button type="button" onclick={() => goTo(nextTab.id)}>{nextTab.label} →</button>
          {/if}
        </nav>
      {/if}
    </article>
  </div>
</div>

<style>
  /* Modul: a CONTAINER query, not a media query. The wiki sits inside a panel
     grid, so "the viewport is wide" and "this column is wide" are different
     facts - and the one that decides whether a table crops is the second. Dense
     panels cropping at a narrow container width has been a real shipped bug
     here more than once.

     The container is the WRAPPER, not the layout: a container query styles the
     container's descendants and can never style the container itself, so
     hanging `container-type` on `.wiki-layout` would have made the rule below
     silently do nothing - which looks exactly like a working responsive layout
     right up until somebody narrows the column. */
  .wrap {
    container: wiki / inline-size;
  }

  .wiki-layout {
    display: flex;
    gap: 1.5rem;
    align-items: flex-start;
  }

  .sidebar {
    flex: 0 0 15rem;
    position: sticky;
    /* Task 95: below the sticky app header. */
    top: calc(var(--sticky-header-h) + 1rem);
    padding: 1.25rem 0.9rem;
    min-width: 0;
  }

  /* Modul: THE BASE RULES COME BEFORE THE NARROW QUERIES. They used to sit
     after them with the same specificity, so they won: on a phone the toggle
     stayed display:none (no way to open the contents) and flex: 0 0 15rem,
     meant as the desktop column's width, became the stacked sidebar's HEIGHT -
     a 240px box holding a title and a search field. Only shown on a narrow
     column, by the two queries below. */
  .contents-toggle {
    display: none;
    width: 100%;
    justify-content: space-between;
    align-items: center;
    min-height: 44px;
    margin-bottom: 0.5rem;
  }

  @container wiki (max-width: 52rem) {
    .wiki-layout {
      flex-direction: column;
    }

    .sidebar {
      position: static;
      flex: 1 1 auto;
      width: 100%;
    }

    .contents-toggle {
      display: flex;
    }

    .wiki-nav.collapsed {
      display: none;
    }
  }

  /* The backstop for browsers without container queries, and for a genuinely
     narrow device. */
  @media (max-width: 52rem) {
    .wiki-layout {
      flex-direction: column;
    }

    .sidebar {
      position: static;
      flex: 1 1 auto;
      width: 100%;
    }

    .contents-toggle {
      display: flex;
    }

    .wiki-nav.collapsed {
      display: none;
    }
  }

  .sidebar h2 {
    margin: 0 0 0.75rem 0.4rem;
    font-size: 1.1rem;
  }

  .search {
    width: 100%;
    margin-bottom: 0.75rem;
  }

  .pager {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }

  .pager button {
    min-height: 44px;
  }

  .wiki-nav {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .group {
    margin: 0.75rem 0 0.25rem 0.5rem;
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-dim);
    opacity: 0.75;
  }

  .group:first-child {
    margin-top: 0;
  }

  .tab-btn,
  .result {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    background: transparent;
    border: 1px solid transparent;
    color: var(--text-dim);
    text-align: left;
    padding: 0.45rem 0.7rem;
    border-radius: var(--radius);
    cursor: pointer;
    font-size: 0.9rem;
    width: 100%;
    min-width: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    .tab-btn:hover,
    .result:hover {
      background: rgba(128, 128, 128, 0.12);
      color: var(--text);
    }
  }

  .tab-btn.active {
    background: rgba(128, 128, 128, 0.12);
    border-color: var(--border);
    color: var(--text);
  }

  .t-label,
  .r-title {
    color: inherit;
  }

  .tab-btn.active .t-label {
    font-weight: 600;
  }

  .results {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .content {
    flex: 1;
    min-width: 0;
    padding: 1.5rem;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.6rem;
    margin-bottom: 0.75rem;
  }

  .head h2 {
    margin: 0;
  }

  .content :global(h3) {
    margin: 2rem 0 0.75rem;
    color: var(--text);
    font-size: 1.1rem;
    scroll-margin-top: 1rem;
  }

  h4 {
    margin: 1.25rem 0 0.5rem;
    font-size: 0.95rem;
    color: var(--text);
  }

  /* A measure for prose: on a desktop column a paragraph ran 150 characters
     wide. Tables and the stat cards keep the full width. */
  p {
    margin: 0.6rem 0;
    line-height: 1.5;
    max-width: 70ch;
  }

  code {
    font-size: 0.85em;
    background: rgba(128, 128, 128, 0.15);
    padding: 0 0.25rem;
    border-radius: 3px;
    overflow-wrap: anywhere;
  }

  .styled-list,
  .steps {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-left: 1.2rem;
    margin: 0.5rem 0;
    color: var(--text-dim);
    font-size: 0.88rem;
    line-height: 1.45;
    max-width: 70ch;
  }

  .styled-list strong,
  .steps strong {
    color: var(--text);
  }

  .stats-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 1rem;
    background: rgba(0, 0, 0, 0.12);
    padding: 1rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    margin: 0.5rem 0;
  }

  .stats-list dt {
    font-weight: 600;
    color: var(--text);
    margin-bottom: 0.2rem;
  }

  /* Full-strength text: dim grey on the dark well read at well under 4.5:1. */
  .stats-list dd {
    margin: 0;
    color: var(--text);
    font-size: 0.86rem;
    line-height: 1.45;
  }

  /* Every table in the wiki scrolls inside its own box. A dense table is the
     one thing that cannot be made to wrap. */
  .scroll {
    overflow-x: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: rgba(0, 0, 0, 0.12);
    margin: 0.5rem 0;
  }

  .scroll table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85rem;
    min-width: 22rem;
  }

  .scroll th {
    text-align: left;
    padding: 0.5rem 0.6rem;
    border-bottom: 1px solid var(--border);
    color: var(--text-dim);
    font-weight: 600;
    white-space: nowrap;
  }

  .scroll td {
    padding: 0.45rem 0.6rem;
    border-bottom: 1px solid rgba(128, 128, 128, 0.12);
    vertical-align: top;
    line-height: 1.4;
  }

  .scroll tbody tr:last-child td {
    border-bottom: none;
  }

  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .narrow-top {
    margin-top: 0.75rem;
  }

  .tier-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .t-badge {
    display: block;
    padding: 0.35rem;
    text-align: center;
    border-radius: var(--radius-sm);
    font-size: 0.75rem;
    background: rgba(0, 0, 0, 0.2);
    border: 1px solid;
    font-family: monospace;
    overflow-wrap: anywhere;
  }

  .slot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
    gap: 0.4rem;
    margin: 0.5rem 0;
  }

  .slot {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.35rem 0.5rem;
    font-size: 0.82rem;
    background: rgba(0, 0, 0, 0.12);
    min-width: 0;
  }

  .slot.tool {
    border-color: var(--brass, var(--border));
    color: var(--accent);
  }

  .slot-n {
    font-family: monospace;
    font-size: var(--fs-xs);
    color: var(--text-dim);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 0 0.25rem;
  }

  .monster-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: 0.75rem;
  }

  .monster-card {
    display: flex;
    flex-direction: column;
    background: rgba(0, 0, 0, 0.12);
    padding: 0.6rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    min-width: 0;
  }

  .monster-header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }

  .monster-info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .node-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.5rem;
  }

  .node-card {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    background: rgba(0, 0, 0, 0.12);
    padding: 0.6rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    min-width: 0;
  }

  .badge-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin: 0.5rem 0;
  }

  .fam-badge {
    padding: 0.2rem 0.65rem;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.12);
    border: 1px solid var(--border);
    font-size: 0.82rem;
    text-transform: capitalize;
  }

  .fam-badge.icon {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .two-col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: 0.75rem;
    margin: 0.5rem 0;
  }

  .card {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.75rem;
    background: rgba(0, 0, 0, 0.12);
    min-width: 0;
  }

  .card.good {
    border-color: var(--good);
  }
  .card.bad {
    border-color: var(--danger);
  }

  .limb,
  .chapter {
    border-left: 2px solid var(--border);
    padding-left: 0.75rem;
    margin: 0.75rem 0;
  }

  .limb-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
  }

  .rate {
    font-size: var(--fs-xs);
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }

  .ring {
    text-transform: uppercase;
    letter-spacing: 0.05em;
    opacity: 0.7;
  }

  .small {
    font-size: 0.85rem;
  }
</style>
