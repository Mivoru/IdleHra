<script lang="ts">
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';
  import { formatNumber } from '../lib/ui/format';
  import { play } from '../lib/ui/audio';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { playerState, pushLocalNotice } from '../lib/stores/game';
  import {
    queryKeys,
    fetchVillageQuote,
    fetchVillageBuilds,
    fetchVillageNewcomers,
    queueVillageBuild,
    unqueueVillageBuild,
    type VillageQuoteLine,
    type VillageActiveBuild,
  } from '../lib/net/rest';
  import { prettifyBaseId } from '../lib/net/content';
  import {
    BUILDINGS,
    upgradeBuilding,
    villageUpgradeDurationSeconds,
    formatDuration,
    villageUpgradeBlockedReason,
    maxLevelFor,
    absoluteMaxLevelFor,
    villageDurationLevelFor,
    TOWN_HALL_BUILDING_ID,
    WAREHOUSE_BUILDING_ID,
    SHRINE_TOWN_HALL_LEVEL,
  } from '../lib/net/commands';
  import { connection } from '../lib/net/connection';
  import type { StateUpdate } from '../lib/net/protocol.generated';
  import VillageFolk from '../lib/ui/VillageFolk.svelte';
  import GreatWorks from '../lib/ui/GreatWorks.svelte';
  import Stopwatch from '../lib/ui/Stopwatch.svelte';
  import QueryError from '../lib/ui/QueryError.svelte';
  import DisabledReason from '../lib/ui/DisabledReason.svelte';
  import VillageMap from '../lib/village/VillageMap.svelte';
  import MaterialCosts from '../lib/ui/MaterialCosts.svelte';
  import BuildingCard from '../lib/village/BuildingCard.svelte';
  import VillageStart from '../lib/village/VillageStart.svelte';
  import { selectedCharacterSlot } from '../lib/stores/selectedCharacter';
  import { linkFor, type CardAnchor, type CardData, type MapMark } from '../lib/village/buildingLinks';
  import { productionNote } from '../lib/ui/wikiData';
  import { innNote } from '../lib/ui/innNote';
  import { requestScreen } from '../lib/stores/navigation';
  import { screenLocks, tutorialPrompt } from '../lib/stores/tutorial';



  const snap = $derived($playerState);

  // Modul: THE PRICE COMES FROM THE SERVER (VillageManagementEngine
  // .QuoteUpgrade), with how much of each line the player holds. The key
  // carries every building's level and the pending slot, so a finished or
  // started upgrade asks again by itself; the interval catches what gathering
  // adds while the screen is open.
  const levelSignature = $derived(
    snap ? `${BUILDINGS.map((b) => snapshotLevel(snap, b.stateField)).join('.')}:${snap.PendingUpgradeBuildingId}` : '',
  );
  const quote = createQuery(() => ({
    queryKey: [...queryKeys.villageQuote, levelSignature] as const,
    queryFn: fetchVillageQuote,
    enabled: levelSignature !== '',
    refetchInterval: 20_000,
  }));

  // Modul: WHAT THE BUILDERS ARE DOING (2026-12-07). The snapshot carries one
  // pending upgrade - enough when the village had one builder, and still what
  // the tick completes in memory - so with more builders and a queue the list
  // comes from /api/v1/village/builds. Same key as the quote, so a finished or
  // started upgrade asks again; the interval catches the queue's own starts.
  const queryClient = useQueryClient();
  const builds = createQuery(() => ({
    queryKey: [...queryKeys.villageBuilds, levelSignature] as const,
    queryFn: fetchVillageBuilds,
    enabled: levelSignature !== '',
    refetchInterval: 15_000,
  }));

  function linesFor(buildingId: number): VillageQuoteLine[] | null {
    return quote.data?.Buildings.find((b) => b.BuildingId === buildingId)?.Lines ?? null;
  }

  /** Gold is read live, like the header; the quote's figure is the durable one. */
  function heldOf(line: VillageQuoteLine): number {
    return line.ItemId === 'gold' && snap ? Number(snap.Gold) : line.Held;
  }

  function lineName(line: VillageQuoteLine): string {
    return line.ItemId === 'gold' ? 'gold' : prettifyBaseId(line.ItemId);
  }

  /** A quote's lines as the building card and the list row both draw them. */
  function costsOf(lines: VillageQuoteLine[]) {
    return lines.map((line) => ({ id: line.ItemId, name: lineName(line), held: heldOf(line), need: line.Quantity }));
  }

  function shortfall(lines: VillageQuoteLine[] | null): string | null {
    if (!lines) return null;
    const missing = lines
      .filter((line) => heldOf(line) < line.Quantity)
      .map((line) => `${formatNumber(line.Quantity - heldOf(line))} ${lineName(line)}`);
    return missing.length > 0 ? `You need ${missing.join(', ')} more.` : null;
  }

  function snapshotLevel(state: StateUpdate, field: string): number | null {
    const value = (state as unknown as Record<string, unknown>)[field];
    return typeof value === 'number' ? value : null;
  }

  // Modul: THE SHRINE IS NOT ON THE WIRE (Village 2, 2026-11-21). Its level
  // changes a few times a month, so it rides the quote rather than a byte on
  // every snapshot; a building the snapshot does not carry reads the quote's
  // CurrentLevel. The signature above reads the snapshot only, or the quote
  // would key itself.
  function levelOf(state: StateUpdate, field: string): number {
    const fromSnapshot = snapshotLevel(state, field);
    if (fromSnapshot !== null) return fromSnapshot;
    const id = BUILDINGS.find((b) => b.stateField === field)?.id;
    return quote.data?.Buildings.find((b) => b.BuildingId === id)?.CurrentLevel ?? 0;
  }

  // Modul: PendingUpgradeBuildingId == 0 means no upgrade is in flight. Only
  // one can run at a time, so every other button is disabled while one is -
  // otherwise the player queues a second and it silently does nothing.
  const pendingId = $derived(snap ? snap.PendingUpgradeBuildingId : 0);
  const pendingUntil = $derived(snap ? Number(snap.PendingUpgradeCompletesAtEpoch) : 0);

  let nowSeconds = $state(Math.floor(connection.serverNowMs() / 1000));
  $effect(() => {
    // Server-corrected clock, never Date.now() - cooldowns and windows on this
    // wire are epoch-based and a browser clock can be arbitrarily wrong.
    const timer = setInterval(() => {
      nowSeconds = Math.floor(connection.serverNowMs() / 1000);
    }, 1000);
    return () => clearInterval(timer);
  });


  // Before the first builds answer the snapshot's one pending upgrade stands
  // in, so the screen never shows a free builder that is not.
  const active = $derived.by((): VillageActiveBuild[] => {
    if (builds.data) return builds.data.Active;
    if (pendingId === 0) return [];
    return [{ BuildingId: pendingId, TargetLevel: 0, CompletesAtEpoch: pendingUntil, DurationSeconds: pendingTotal }];
  });
  const builders = $derived(builds.data?.Builders ?? 1);
  const freeBuilders = $derived(Math.max(0, builders - active.length));
  const queueOn = $derived(builds.data?.QueueEnabled ?? false);
  const queue = $derived(builds.data?.Queue ?? []);
  const queueFull = $derived(queue.length >= (builds.data?.QueueCapacity ?? 0));

  function activeOf(buildingId: number): VillageActiveBuild | undefined {
    return active.find((a) => a.BuildingId === buildingId);
  }

  function remainingOf(build: VillageActiveBuild): number {
    return Math.max(0, build.CompletesAtEpoch - nowSeconds);
  }

  function progressOf(build: VillageActiveBuild): number {
    return build.DurationSeconds > 0
      ? Math.max(0, Math.min(1, (build.DurationSeconds - remainingOf(build)) / build.DurationSeconds))
      : 0;
  }

  function nameOf(buildingId: number): string {
    return BUILDINGS.find((b) => b.id === buildingId)?.name ?? `building ${buildingId}`;
  }

  const QUEUE_REFUSALS: Record<string, string> = {
    queue_full: 'The build queue is full.',
    already_queued: 'That building is already queued.',
    upgrading: 'That building is already being upgraded.',
    maxed: 'That building is maxed.',
    queue_disabled: 'There is no build queue.',
  };

  async function changeQueue(buildingId: number, add: boolean) {
    try {
      const answer = add ? await queueVillageBuild(buildingId) : await unqueueVillageBuild(buildingId);
      if (answer?.Refusal) pushLocalNotice(QUEUE_REFUSALS[answer.Refusal] ?? 'The queue did not change.', 'error');
    } catch {
      pushLocalNotice('The queue did not change - try again.', 'error');
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.villageBuilds });
  }

  // Modul: THE BAR NEEDS A START, AND THE WIRE ONLY CARRIES THE END.
  //
  // The duration is a pure function of the level the building is being
  // upgraded FROM - and while an upgrade is in flight the snapshot still
  // reports that level, because CurrentLevel only advances when the server
  // resolves it. So the start is `completesAt - duration(levelNow)`, with no
  // second timestamp on a packet that has no room for one. The formula is
  // mirrored in commands.ts and guarded by serverMirrors.test.ts.
  const townHallLevel = $derived.by(() => {
    const hall = BUILDINGS.find((b) => b.id === TOWN_HALL_BUILDING_ID);
    return hall && snap ? levelOf(snap, hall.stateField) : 0;
  });

  const pendingBuilding = $derived(BUILDINGS.find((b) => b.id === pendingId) ?? null);
  const pendingTotal = $derived(
    pendingBuilding && snap
      ? villageUpgradeDurationSeconds(villageDurationLevelFor(pendingBuilding.id, levelOf(snap, pendingBuilding.stateField)))
      : 0,
  );

  // Modul: AFFORDABLE FIRST (task 103). The list was in a fixed order with a
  // lone level number, a half-width button floating left on every row, and
  // "Maxed" as a disabled button - so the one upgrade a player could actually
  // make looked exactly like the seven they could not. Now the row being built
  // leads, then what can be afforded (the only FILLED Upgrade button), then
  // what is short (with what is missing), then what is capped (plain text, no
  // control). Within a group the order is BUILDINGS' own, so Town Hall still
  // leads its group.
  type RowState = 'building' | 'ready' | 'short' | 'loading' | 'capped';
  const STATE_RANK: Record<RowState, number> = { building: 0, ready: 1, short: 2, loading: 2, capped: 3 };

  /** The level this building can reach right now - the "/ 10" of "Lv 4 / 10". */
  function ceilingOf(buildingId: number): number {
    return maxLevelFor(buildingId, townHallLevel);
  }

  /** "Maxed" only when nothing can raise it further; otherwise it is the Town Hall that caps it. */
  function cappedLabel(buildingId: number, level: number, ceiling: number): string {
    if (ceiling === 0) return `Opens at Town Hall ${SHRINE_TOWN_HALL_LEVEL}`;
    return level >= absoluteMaxLevelFor(buildingId) ? 'Maxed' : 'Town Hall cap';
  }

  // Modul: WHY A QUEUED UPGRADE WAITS (2026-12-09). The queue used to say
  // "waits for materials" or nothing, so a player with a builder idle could
  // not tell what to fetch. Each entry now names its hold-up, in the order the
  // server's build pass checks them: the Town Hall ceiling, then the price
  // (with what is missing), then a free builder. Read from the same quotes and
  // snapshot as the list rows - the server still decides when it starts.
  // Walks the queue in order as the pass does: an entry that can start takes
  // a free builder, so the next one that could start waits for a builder.
  const queueWaits = $derived.by(() => {
    const waits = new Map<number, string>();
    let free = freeBuilders;
    for (const entry of queue) {
      const row = rows.find((r) => r.building.id === entry.BuildingId);
      const short = row?.lines?.filter((line) => heldOf(line) < line.Quantity) ?? [];
      if (!row) waits.set(entry.BuildingId, '');
      else if (row.blocked !== null) waits.set(entry.BuildingId, 'waits for a higher Town Hall');
      else if (short.length > 0)
        waits.set(entry.BuildingId, `needs ${short.map((line) => `${formatNumber(line.Quantity - heldOf(line))} ${lineName(line)}`).join(', ')}`);
      else if (free > 0) {
        free--;
        waits.set(entry.BuildingId, 'starting soon');
      } else waits.set(entry.BuildingId, 'waits for a builder');
    }
    return waits;
  });

  const rows = $derived.by(() => {
    if (!snap) return [];
    const list = BUILDINGS.map((building, order) => {
      const level = levelOf(snap, building.stateField);
      const blocked = villageUpgradeBlockedReason(building.id, level, townHallLevel);
      const lines = linesFor(building.id);
      const missing = shortfall(lines);
      const state: RowState =
        activeOf(building.id) !== undefined
          ? 'building'
          : blocked !== null
            ? 'capped'
            : lines === null
              ? 'loading'
              : missing !== null
                ? 'short'
                : 'ready';
      return { building, order, level, ceiling: ceilingOf(building.id), blocked, lines, missing, state };
    });
    return list.sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || a.order - b.order);
  });

  // A finished building used to land in silence (AUDIO_REQUIREMENTS.md 3).
  // Any level going up while this screen is open is a finished upgrade; the
  // first reading is only the baseline, so opening the screen is quiet.
  let levelTotal: number | null = null;
  $effect(() => {
    if (!snap) return;
    const total = BUILDINGS.reduce((sum, b) => sum + levelOf(snap!, b.stateField), 0);
    if (levelTotal !== null && total > levelTotal) play('buildingDone');
    levelTotal = total;
  });

  // What the map draws: the same levels and running upgrades as the list.
  const mapLevels = $derived(
    snap ? Object.fromEntries(BUILDINGS.map((b) => [b.id, levelOf(snap!, b.stateField)])) : {},
  );
  // What stands or is being built. The server picks the building the start card
  // names (VillageStart.NextBuilding) and never picks one once a Warehouse is
  // started, so from then on it is not asked.
  const startedIds = $derived(
    BUILDINGS.filter((b) => (mapLevels[b.id] ?? 0) > 0 || activeOf(b.id) !== undefined).map((b) => b.id),
  );
  const mapMaxLevels = Object.fromEntries(BUILDINGS.map((b) => [b.id, absoluteMaxLevelFor(b.id)]));
  const mapNames = Object.fromEntries(BUILDINGS.map((b) => [b.id, b.name]));
  // Progress and time left come from the server's completion epochs and the
  // server-corrected clock, the same as the builders panel - the map keeps no
  // timer of its own that could drift from it.
  const mapBuilding = $derived(
    Object.fromEntries(
      active.map((a) => [
        a.BuildingId,
        { progress: progressOf(a), left: remainingOf(a) > 0 ? formatDuration(remainingOf(a)) : 'finishing...' },
      ]),
    ),
  );

  // Modul: A TAP OPENS THE BUILDING'S CARD (2026-12-08). It used to scroll
  // the page to the building's row, which took the map - and the building
  // the player had just touched - off the screen. The card says the same
  // things as the row, from the same `rows`, beside the building on a wide
  // screen and as a sheet over the bottom of a phone.
  let selectedId = $state<number | null>(null);
  function selectFromMap(buildingId: number) {
    selectedId = selectedId === buildingId ? null : buildingId;
  }

  let wide = $state(typeof matchMedia === 'function' ? matchMedia('(min-width: 40.01rem)').matches : true);
  $effect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(min-width: 40.01rem)');
    const change = () => (wide = query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  });

  function queuePlace(buildingId: number): number {
    return queue.findIndex((q) => q.BuildingId === buildingId) + 1;
  }

  const mapMarks = $derived(
    Object.fromEntries(
      rows.map((row): [number, MapMark] => {
        const queuedAt = queuePlace(row.building.id);
        if (queuedAt > 0) return [row.building.id, { queuedAt, waiting: row.missing !== null }];
        return [row.building.id, { ready: row.state === 'ready' && freeBuilders > 0 }];
      }),
    ),
  );

  // What the Inn's level buys, from the answer the gene pool below already
  // asks for (same key). A finished Inn upgrade makes that answer old, so it is
  // asked again every few seconds until the levels agree, and until then the
  // card says nothing rather than describe the level before.
  const innLevel = $derived(snap ? Number(snap.InnLevel) : 0);
  const folk = createQuery(() => ({
    queryKey: queryKeys.villageNewcomers,
    queryFn: fetchVillageNewcomers,
    enabled: levelSignature !== '',
    refetchInterval: (query) => ((query.state.data?.InnLevel ?? innLevel) < innLevel ? 5_000 : false),
  }));

  /** What a building does, with what a producer or the Inn gives now and at its next step. */
  function whatOf(building: (typeof BUILDINGS)[number], level: number): string {
    const inn = building.stateField === 'InnLevel' && folk.data?.InnLevel === level;
    const note = inn ? innNote(folk.data?.InnNow, folk.data?.InnNext) : productionNote(building.id, level);
    return note ? `${building.what} ${note}` : building.what;
  }

  const card = $derived.by((): CardData | null => {
    const row = rows.find((r) => r.building.id === selectedId);
    if (!row) return null;
    const link = linkFor(row.building.id);
    return {
      id: row.building.id,
      name: row.building.name,
      what: whatOf(row.building, row.level),
      level: row.level,
      ceiling: row.ceiling,
      state: row.state,
      blocked: row.blocked,
      cappedLabel: cappedLabel(row.building.id, row.level, row.ceiling),
      lines: row.lines ? costsOf(row.lines) : null,
      missing: row.missing,
      run: mapBuilding[row.building.id] ?? null,
      queuedAt: queuePlace(row.building.id),
      builders: { busy: active.length, total: builders },
      queueOn,
      queueFull,
      link,
      linkLocked: link?.kind === 'screen' ? $screenLocks(link.screen) : null,
    };
  });

  function openFromCard() {
    const link = card?.link;
    if (!link) return;
    selectedId = null;
    if (link.kind === 'screen') {
      requestScreen(link.screen, link.tab ? { tab: link.tab } : {});
      return;
    }
    document.querySelector<HTMLElement>(link.selector)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Beside the roof, on whichever side has room - past the map's edge when
  // the map is narrow (the three-column desktop layout), so the card does not
  // cover the village it describes - and kept level with the map. Window
  // coordinates: the card is position: fixed, because the panel clips.
  const CARD_W = 264;
  const GAP = 18;
  function cardStyle(at: CardAnchor): string {
    const x = at.mapLeft + at.x;
    const xRight = at.mapLeft + at.xRight;
    const xLeft = at.mapLeft + at.xLeft;
    const rightEdge = window.innerWidth - 8;
    const fitsRight = xRight + GAP + CARD_W <= rightEdge;
    const fitsLeft = xLeft - GAP - CARD_W >= 8;
    const left = fitsRight
      ? xRight + GAP
      : fitsLeft
        ? xLeft - GAP - CARD_W
        : Math.max(8, Math.min(rightEdge - CARD_W, x - CARD_W / 2));
    const top = at.mapTop + Math.max(4, Math.min(at.y - 20, at.height - 200));
    return `left: ${left}px; top: ${top}px;`;
  }

  function upgrade(buildingId: number) {
    const outcome = upgradeBuilding(buildingId);
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');
  }

  // Modul: evict() is gone with the button that called it, and the panel it
  // sat in is gone too (task 77, in the markup). evictVillager still exists in
  // commands.ts and still has a live server handler; what it does not have is a
  // target, because the table it names has no rows and never did.

  // Modul: skills moved to the Character screen - they are combat abilities
  // that spend mana and have cooldowns, and they lived here between the
  // building queue and the mentor slots. See lib/ui/SkillsPanel.svelte.

  // Modul: the gathering-tool and mentor-slot state went with their panels.
  // What is left on this screen is the village itself.
</script>

<ScreenBanner art="banner_village" line="Every house you raise outlives a rebirth." />
{#if !snap}
  <p class="dim pad">Waiting for the first state snapshot...</p>
{:else}
  <div class="grid">
    <!-- Modul: THE BUILDINGS FIRST (task 103). The gene pool led this page,
         so at 390px the first building started about 1,050px down, after
         ~260px of prose - and a new player met marriage and bloodlines before
         the one thing they could act on. The people follow the buildings now;
         the Inn row says it is what feeds them. -->
    <section class="panel village">
      <div class="head">
        <h2>Village</h2>
        <!-- Modul: A COUNT, NOT A CAP. This read "Household 184 / 35 housing":
             every character the account owns against 10 + 5 x Inn. Nothing on
             the server enforces that capacity - no handler reads it - so the
             fraction promised a limit that does not exist, and turning it into
             a real one would have locked every player already past it. The
             real ceilings are the gene pool's places (below) and the Hall of
             Ancestors' cap at a rebirth. -->
        <span class="household" data-testid="village-household" title="Characters in your line">
          Household {snap.CurrentPopulationCount}
        </span>
      </div>

      <!-- Modul: no stock row. It showed Wood / Stone / Iron ore, legacy
           stocks no upgrade spends, above prices in logs and ores that were
           not in it - so a player could never check a price against the row.
           Each cost line below says what is held of it instead. -->

      <!-- Modul: A BUILD TIMER HAS TO LOOK LIKE ONE.
           This was a line of text and a raw second count, which was almost
           readable while every upgrade took thirty seconds and is not now
           that the top one takes three and a half hours - "12667s left" is
           not a time anybody reads. A stopwatch, a real duration and a bar
           that visibly fills are what say "this is running, come back".
           With builders (2026-12-07) there is one bar per running upgrade,
           and the queue is listed under them. -->
      {#if active.length > 0 || builders > 1 || queue.length > 0}
        <div class="pending" role="status" data-testid="village-builders">
          {#if builders > 1 || queueOn}
            <p class="pending-line dim tiny">
              <!-- One text node: the line is a flex row, which drops the space before a separate "·" node. -->
              {`Builders: ${active.length} of ${builders} at work`}{builds.data?.NextBuilderAtTownHall
                ? ` · another at Town Hall ${builds.data.NextBuilderAtTownHall}`
                : ''}
            </p>
          {/if}
          {#each active as build (build.BuildingId)}
            <p class="pending-line" data-testid="village-active-build" data-building-id={build.BuildingId}>
              <Stopwatch size={14} />
              Upgrading <strong>{nameOf(build.BuildingId)}</strong>
              &middot; {remainingOf(build) > 0 ? `${formatDuration(remainingOf(build))} left` : 'finishing...'}
            </p>
            <div
              class="progress"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.round(progressOf(build) * 100)}
            >
              <div class="progress-fill" style="width: {progressOf(build) * 100}%"></div>
            </div>
          {/each}
          {#if queue.length > 0}
            <!-- Nothing is paid while queued: a builder takes the price when it starts. -->
            <ol class="queue tiny" data-testid="village-queue">
              {#each queue as entry, index (entry.BuildingId)}
                <li data-building-id={entry.BuildingId}>
                  <span>{index + 1}. {nameOf(entry.BuildingId)} to {entry.TargetLevel}</span>
                  <span class="dim" data-testid="village-queue-wait">{queueWaits.get(entry.BuildingId) ?? ''}</span>
                  <button type="button" class="link" onclick={() => changeQueue(entry.BuildingId, false)}>Remove</button>
                </li>
              {/each}
            </ol>
            <p class="dim tiny">A queued upgrade starts by itself when a builder is free and you can pay for it.</p>
          {/if}
        </div>
      {/if}

      <!-- The guided first steps come first: until they are done there is one instruction on screen, not two. -->
      {#if !startedIds.includes(WAREHOUSE_BUILDING_ID) && $tutorialPrompt === null}
        <VillageStart
          slot={$selectedCharacterSlot}
          costsFor={(id) => {
            const lines = linesFor(id);
            return lines ? costsOf(lines) : null;
          }}
          secondsFor={(id) => quote.data?.Buildings.find((b) => b.BuildingId === id)?.UpgradeSeconds ?? 0}
          queued={(id) => queuePlace(id) > 0}
          started={startedIds}
          builderFree={freeBuilders > 0}
          onUpgrade={upgrade}
        />
      {/if}

      {#snippet cardOverlay(at: CardAnchor)}
        {#if card && wide}
          <BuildingCard
            {card}
            mode="anchored"
            style={cardStyle(at)}
            onUpgrade={() => upgrade(card.id)}
            onQueue={() => changeQueue(card.id, true)}
            onUnqueue={() => changeQueue(card.id, false)}
            onOpen={openFromCard}
            onClose={() => (selectedId = null)}
          />
        {/if}
      {/snippet}
      <VillageMap
        levels={mapLevels}
        maxLevels={mapMaxLevels}
        names={mapNames}
        building={mapBuilding}
        onSelect={selectFromMap}
        onDeselect={() => (selectedId = null)}
        selected={selectedId}
        marks={mapMarks}
        builders={builders > 1 || queueOn ? { busy: active.length, total: builders } : null}
        overlay={cardOverlay}
        gold={Number(snap.Gold)}
      />
      {#if card && !wide}
        <BuildingCard
          {card}
          mode="sheet"
          onUpgrade={() => upgrade(card.id)}
          onQueue={() => changeQueue(card.id, true)}
          onUnqueue={() => changeQueue(card.id, false)}
          onOpen={openFromCard}
          onClose={() => (selectedId = null)}
        />
      {/if}

      {#if quote.isError && quote.data === undefined}
        <!-- Without the quote every cost reads "..." and nothing says why. -->
        <QueryError query={quote} what="the upgrade costs" />
      {/if}

      <ul class="buildings" data-testid="village-buildings">
        {#each rows as row (row.building.id)}
          <!-- Modul: THE BUTTON REFUSES BEFORE THE SERVER DOES.
               A capped building's Upgrade click used to travel, get rolled back
               with MaxTierReached or TownHallCeilingReached, and show the player
               nothing at all. The ceilings are mirrored in commands.ts so the
               reason can be stated here instead of discovered by pressing. A
               capped row has no button at all now - "Maxed" is a fact, not a
               control. The server still enforces both. -->
          <li
            class:upgrading={row.state === 'building'}
            data-testid="village-building"
            data-building-id={row.building.id}
            data-state={row.state}
          >
            <div class="top">
              <span class="name">
                <!-- Modul: the stopwatch marks WHICH building is busy. -->
                {#if row.state === 'building'}
                  <Stopwatch size={12} label="Upgrade in progress" />
                {/if}
                <strong>{row.building.name}</strong>
                <!-- Modul: a building whose ceiling is 0 (the Shrine before Town
                     Hall 10) read "Lv 0 / 0" - a cap of zero looks like a bug.
                     It says Locked, and the status says what opens it. -->
                <span class="lvl" data-testid="village-building-level"
                  >{row.ceiling === 0 ? 'Locked' : `Lv ${row.level} / ${row.ceiling}`}</span
                >
              </span>
              {#if row.state === 'building'}
                {@const build = activeOf(row.building.id)}
                <span class="status"
                  >{build && remainingOf(build) > 0 ? formatDuration(remainingOf(build)) : 'finishing...'}</span
                >
              {:else if row.state !== 'capped' && queue.some((q) => q.BuildingId === row.building.id)}
                <span class="status dim">Queued</span>
              {:else if row.state !== 'capped' && queueOn && (freeBuilders === 0 || row.state === 'short')}
                <!-- Every builder busy, or short of materials: plan it. It
                     waits in the queue until a builder and the price are both
                     there. Modul (2026-12-09): a free builder used to hide this
                     behind a dead Upgrade, and short of materials is where a
                     village spends most of its time (builders measured 98% idle
                     waiting for resources). -->
                <button
                  type="button"
                  class="upgrade"
                  disabled={queueFull}
                  title={queueFull ? 'The build queue is full' : freeBuilders === 0 ? 'Start this when a builder is free' : 'Start this by itself once you can pay for it'}
                  onclick={() => changeQueue(row.building.id, true)}
                >
                  Queue
                </button>
              {:else if row.state === 'capped'}
                <span class="status dim">{cappedLabel(row.building.id, row.level, row.ceiling)}</span>
              {:else}
                <button
                  type="button"
                  class="upgrade"
                  data-guide={row.state === 'ready' && freeBuilders > 0 ? 'village-upgrade' : undefined}
                  class:primary={row.state === 'ready' && freeBuilders > 0}
                  disabled={freeBuilders === 0 || row.state !== 'ready'}
                  title={freeBuilders === 0
                    ? builders > 1
                      ? 'Every builder is busy'
                      : 'Another upgrade is already in progress'
                    : (row.missing ?? 'Upgrade to the next level')}
                  onclick={() => upgrade(row.building.id)}
                >
                  Upgrade
                </button>
              {/if}
            </div>
            <!-- Modul: WHAT IT DOES AND WHAT IT COSTS. The village listed a
                 name, a level and an Upgrade button, so raising anything was a
                 gamble with an invisible price against an unexplained benefit -
                 and the most valuable one, the Forge, gates fusion rarity
                 without ever saying so. -->
            <span class="what dim tiny">{whatOf(row.building, row.level)}</span>
            <div class="cost tiny">
              {#if row.blocked !== null}
                <span class="dim">{row.blocked}</span>
              {:else if row.lines}
                <MaterialCosts lines={costsOf(row.lines)}>
                  {#snippet line(l)}
                    <span class="line" class:short={l.held < l.need}>
                      {formatNumber(Math.min(l.held, l.need))}/{formatNumber(l.need)}
                      <span data-name>{l.name}</span>
                    </span>
                  {/snippet}
                </MaterialCosts>
              {:else}
                <span class="dim">...</span>
              {/if}
              <!-- Modul: the shortfall in words, on the row - a phone never
                   shows a disabled button's title. The same goes for the
                   one-upgrade-at-a-time rule. -->
              {#if row.blocked === null && row.state !== 'building'}
                <DisabledReason
                  text={row.missing ??
                    (freeBuilders === 0 && !queueOn
                      ? builders > 1
                        ? 'Every builder is busy.'
                        : 'Another upgrade is already in progress.'
                      : null)}
                />
              {/if}
            </div>
          </li>
        {/each}
      </ul>
      <!-- Town Hall gates every other building's ceiling, which is why it is
           listed first rather than in id order. -->
      <p class="dim tiny">Town Hall level caps every other building.</p>
      <!-- Modul: THE INTERLOCK, said where it bites.
           The village is rebuilt from nothing every season and the reason to
           bother is that THIS season's Inn decides what blood you can marry
           into THIS season's line - which was written down in the server and
           nowhere a player could read it. See docs/breeding_model.md. -->
      <p class="dim tiny">
        The <strong>Inn</strong> is what feeds the gene pool below: arrivals,
        capacity and how high a newcomer's aptitudes can roll all come off its
        level. Buildings survive a rebirth; the people in the village do not.
      </p>
    </section>

    <VillageFolk />

    <!-- Task 84: the long material sink. Buildings survive a rebirth and so
         do these; they are the destination for the stacks a rebirth deletes. -->
    <GreatWorks />

    <!-- Modul: THE "WORK SLOTS" PANEL IS GONE (task 77), and it was not dead -
         it was mislabelled. It started as "Villagers" over VillageResidents, a
         table nothing in the server ever writes; it was repointed at the
         character roster, renamed "Work slots" and captioned "production slots,
         not people". The rows were people - the same characters the Character
         screen and the breeding pickers show - and "working" meant only that a
         character had any activity at all, combat included. On the dev fixture
         it was a 168-row un-windowed list saying nothing true. The roster lives
         on the Character screen; VillageFolk above already draws the village's
         people. -->


    <!-- Modul: TWO PANELS REMOVED HERE - "Gathering tool" and "Mentor slots".
         The tool panel was a survival from when tools were a stackable
         material with one shared tier and an "Upgrade tool" button. They are
         ordinary equipment now: crafted, carried, rolled for affixes, and
         raised in rarity at the Forge like anything else, one per profession
         rather than one tier for all three. A second, parallel upgrade path
         for them was a way to be wrong in two places at once.

         Mentor slots went with the Mentorship feature - see
         BossFirstClearRules' neighbours in Domain/Combat for the pattern:
         removed features get their commands IGNORED server-side, so an old
         tab pressing an old button does nothing rather than being kicked. -->

  </div>
{/if}

<style>
  /* Modul: the build timer's own furniture. See the markup for why a line of
     text and a raw second count stopped being enough. */
  .queue {
    margin: 0.4rem 0 0.2rem;
    padding-left: 0;
    list-style: none;
    display: grid;
    gap: 0.2rem;
  }
  .queue li {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .queue .link {
    margin-left: auto;
  }
  .pending {
    display: grid;
    gap: 0.35rem;
    margin: 0 0 0.6rem;
    padding: 0.45rem 0.6rem;
    background: rgba(74, 163, 223, 0.12);
    border-left: 3px solid var(--accent);
    border-radius: 4px;
    font-size: 0.82rem;
  }

  .pending-line {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.85rem;
  }

  /* Modul: the stopwatch's styles and its history (the watch that spun whole,
     task 28) live in lib/ui/Stopwatch.svelte - one component, not two copies. */

  .progress {
    height: 6px;
    border-radius: 3px;
    background: var(--bg-sunken);
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: var(--accent);
    /* Matches the 1s ticker, so the bar creeps rather than stepping. */
    transition: width 1s linear;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr));
    gap: 1rem;
    padding: 1rem;
    align-items: start;
  }

  /* Modul: the bottom gap clears the corner bracket app.css paints 4px in
     from each corner (18px tall), so the closing note never sits on it. On a
     phone app.css forces every panel to 0.7rem, so the last child carries the
     gap there. */
  .panel {
    padding: 1rem 1rem 1.5rem;
  }

  @media (max-width: 40rem) {
    .panel > :last-child {
      margin-bottom: 0.75rem;
    }
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.3rem 1rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }

  .household {
    font-size: 0.8rem;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  .tiny {
    font-size: var(--fs-note);
  }
  .pad {
    padding: 1rem;
  }

  .panel > p {
    margin: 0.4rem 0 0;
  }

  .buildings {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }

  /* Modul: A ROW IS A NAME LINE AND A DETAIL LINE, not a grid of tracks.
     As `1fr auto auto` the cost column could never be narrower than its own
     content, so "2 690g + 100 Willow Log + 100 Hematite Ore" pushed the row
     151px past the panel - cut off mid-word and painted over the panel beside
     it. The name, its level pill and the action share the top line (the
     action pinned right, the same shape on every row); what it does and what
     it costs wrap underneath at whatever width the panel happens to be. */
  .buildings li {
    display: grid;
    gap: 0.15rem;
    font-size: 0.85rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.35rem;
    min-width: 0;
  }

  li.upgrading {
    border-left: 2px solid var(--accent);
    padding-left: 0.4rem;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  /* Modul: NOT `white-space: nowrap` on anything that holds prose - nowrap is
     inherited, and it once cut "Raises the level ceiling every other building
     i" off on every row. */
  .name {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.45rem;
    overflow-wrap: break-word;
  }

  .lvl {
    font-size: var(--fs-xs);
    padding: 0 0.35rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .status {
    flex: none;
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }

  .upgrade {
    flex: none;
    flex-shrink: 0;
    min-width: 6.5rem;
    font-size: 0.8rem;
    padding: 0.3rem 0.7rem;
  }

  /* The one upgrade that can actually be made, filled. Everything else is an
     outline at most. */
  /* The fill itself is app.css's button.primary - brass, like every primary
     since task 138. */

  .what {
    display: block;
    max-width: 52ch;
    line-height: 1.25;
  }

  .cost {
    overflow-wrap: break-word;
    display: flex;
    flex-wrap: wrap;
    gap: 0.1rem 0.6rem;
    min-width: 0;
  }

  .cost .line {
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  /* The words carry it too (the shortfall sentence beside it), so this is
     never colour-only. */
  .cost .line.short {
    color: var(--danger-text);
  }
</style>
