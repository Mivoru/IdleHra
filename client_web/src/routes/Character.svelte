<script lang="ts">
  // Modul: TASK 97 - GEAR FIRST ON A PHONE.
  //
  // At 390 px the gear slots sat about 1,500 px down, behind a health bar, a
  // combat rating block and four attribute cards - while the deed a new player
  // is following says "Open Character and tap the weapon slot". The screen also
  // never said WHO it was about: the title was the word "Character", the name
  // appeared only in Orders, and the slot switcher lived inside Equipment even
  // though the rating beside it was per-character too.
  //
  // So: one sticky person switcher at the top that drives every panel, then
  // three tabs - Gear (default; all eleven slots as one icon grid), Attributes
  // and Work & orders. Attributes opens first only when there are points to
  // place AND a weapon to fight with; before the weapon, gear is the thing to
  // do, and the tutorial's weapon step must find the slot without a tab press
  // (the guided layer fences every other control).
  import { setScaleNote, SET_MAX_SCALE } from '../lib/ui/setScale';
  import { setSourceKeys, fetchSetSources, missingPieces, describeMissing, setSwapNote, splitOwned } from '../lib/ui/setSources';
  import { formatNumber, numberTitle } from '../lib/ui/format';
  import { requestScreen, screenRequest, takeRequestedTab } from '../lib/stores/navigation';
  import PlayerAvatar from '../lib/ui/PlayerAvatar.svelte';
  import { newTitles } from '../lib/stores/titleNews';
  import { unopenedChests } from '../lib/stores/cosmeticChests';
  import { createQuery } from '@tanstack/svelte-query';
  import { playerState, visualState, pushLocalNotice, connectionStatus } from '../lib/stores/game';
  import { connection } from '../lib/net/connection';
  import { CommandType } from '../lib/net/protocol.generated';
  import {
    queryKeys,
    fetchInventory,
    fetchGearPreview,
    GEAR_PREVIEW_PIECES,
    fetchRecipes,
    fetchBreedingRoster,
    fetchCombatProjection,
    type InventoryEquipment,
  } from '../lib/net/rest';
  import { loadContent, prettifyBaseId, monsterName, type ContentRegistry } from '../lib/net/content';
  import {
    EQUIPMENT_SLOTS,
    agePhaseName,
    HALT_REASON_SHORT,
    isGatheringActivity,
    isCombatActivity,
    professionName,
    resolveSlotIndex,
    isCraftingActivity,
    craftingActivityId,
    craftingProfessionName,
    SLOT_UNLOCK_TOWN_HALL,
    SLOT_AXE,
    SLOT_PICKAXE,
    SLOT_ROD,
    isSameKindOfWork,
  } from '../lib/ui/slots';
  import { isPrism, rarityColor, rarityName, shouldGlow } from '../lib/ui/rarity';
  import Affixes from '../lib/ui/Affixes.svelte';
  import Bar from '../lib/ui/Bar.svelte';
  import RaceIcon from '../lib/ui/RaceIcon.svelte';
  import ItemIcon from '../lib/ui/ItemIcon.svelte';
  import DisabledReason from '../lib/ui/DisabledReason.svelte';
  import { pickerRows, strongestFirst } from '../lib/ui/equipPicker';
  import { previewLine } from '../lib/ui/gearPreview';
  import { bestPick } from '../lib/ui/huntingEstimate';
  import { selectedCharacterSlot } from '../lib/stores/selectedCharacter';
  import PetPanel from '../lib/ui/PetPanel.svelte';
  import DetailSheet from '../lib/ui/DetailSheet.svelte';
  import { compareCandidate, comparisonLine, isUpgrade } from '../lib/ui/lootCompare';
  import { summarizeAffixes } from '../lib/ui/itemRow';
  import { isNarrow } from '../lib/ui/media';
  import { fetchPets, petKeys, isRarePet } from '../lib/net/pets';
  import { spriteUrl } from '../lib/ui/spriteUrl';
  import { assignCharacterActivity, EMPTY_GUID } from '../lib/net/commands';
  import AttributePanel from '../lib/ui/AttributePanel.svelte';
  import BuildPresetsPanel from '../lib/ui/BuildPresetsPanel.svelte';
  import CharacterStatsPanel from '../lib/ui/CharacterStatsPanel.svelte';
  import AutomationRulesPanel from '../lib/ui/AutomationRulesPanel.svelte';
  import { ATTRIBUTES, equipRequirement } from '../lib/net/commands';
  import { locationName, nodeLocation } from '../lib/ui/locations';
  import { raceName } from '../lib/ui/races';
  import { writePref } from '../lib/net/prefs';
  import { lastActivityKey } from '../lib/ui/homeNow';
  import { onMount, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { play } from '../lib/ui/audio';
  import QueryError from '../lib/ui/QueryError.svelte';
  import SetPlanner from '../lib/ui/SetPlanner.svelte';
  import { goalSummary, goalRest, goalAriaLabel } from '../lib/ui/setPlanner';
  import { setGoals, goalFor, goalPlan, focusPlanner, plannerFocus } from '../lib/ui/setGoal';
  import { huntMonster, huntReason, huntTieNote, recommendHunt, type HuntPick } from '../lib/ui/hunt';
  import { regionLockReason } from '../lib/ui/regionLock';
  import { gearFromTab, regionToShop, type GearTrip } from '../lib/ui/gearPath';
  import { buildFromTab } from '../lib/ui/bossBuild';
  import GearSources from '../lib/ui/GearSources.svelte';
  import GearTripBar from '../lib/ui/GearTripBar.svelte';

  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory }));
  // Recipes carry no id of their own on the wire - the crafting activity id is
  // the recipe's INDEX in this list, which is the same order the server holds.
  const recipeList = createQuery(() => ({ queryKey: queryKeys.recipes, queryFn: fetchRecipes }));
  // Modul: names come from the breeding roster, the one place the server
  // publishes a character's name (HomeCards reads the same key, task 73).
  const names = createQuery(() => ({ queryKey: queryKeys.breedingRoster, queryFn: fetchBreedingRoster, staleTime: 60_000 }));
  const nameById = $derived(new Map((names.data ?? []).map((c) => [c.CharacterId, c.Name])));

  let registry = $state<ContentRegistry | null>(null);
  onMount(async () => {
    registry = await loadContent().catch(() => null);
  });

  const snap = $derived($playerState);

  // Modul: the attribute pool and the four values, straight off the wire -
  // StateUpdatePacket carries STR/DEX/CON/LCK already and gained
  // UnspentAttributePoints when levelling stopped allocating them. They are the
  // ACCOUNT's (PlayerRecords), not one character's, which is why the
  // Attributes tab does not change with the switcher.
  const attributePoints = $derived(Number(snap?.UnspentAttributePoints ?? 0));

  // Named rather than indexed: the four are real typed fields on the packet,
  // and a string lookup would go stale silently if one were ever renamed.
  function attributeValue(key: string): number {
    if (!snap) return 0;
    if (key === 'STR') return Number(snap.STR ?? 0);
    if (key === 'DEX') return Number(snap.DEX ?? 0);
    if (key === 'CON') return Number(snap.CON ?? 0);
    return Number(snap.LCK ?? 0);
  }

  // Modul: WHAT A PIECE ASKS BEFORE YOU PRESS WEAR.
  //
  // Gear has attribute minimums now (EquipmentAttributeGate). The server
  // refuses correctly either way, but a refusal a player could not see coming
  // is the failure this codebase keeps finding at the bottom of "the button
  // does nothing" - so the requirement is on the row, and the row says whether
  // this character meets it.
  function requirementFor(baseItemId: string): { label: string; minimum: number; met: boolean } | null {
    const slotIndex = resolveSlotIndex(baseItemId);
    if (slotIndex < 0) return null;

    const definition = registry?.itemsByBaseId.get(baseItemId);
    const requirement = equipRequirement(slotIndex, Number(definition?.RegionTier ?? 0));
    if (!requirement) return null;

    const attribute = ATTRIBUTES.find((a) => a.id === requirement.attribute);
    if (!attribute) return null;

    return {
      label: attribute.label,
      minimum: requirement.minimum,
      met: attributeValue(attribute.key) >= requirement.minimum,
    };
  }

  // The region gate (regionLock.ts): the server's HighestUnlockedRegion
  // against the piece's own RegionTier. Null when the piece may be worn.
  const unlockedRegion = $derived(Number($playerState?.HighestUnlockedRegion) || 1);
  function regionLock(baseItemId: string): string | null {
    const definition = registry?.itemsByBaseId.get(baseItemId);
    return definition ? regionLockReason(Number(definition.RegionTier ?? 0), unlockedRegion) : null;
  }

  // Modul: WHAT STOPS "MOVE HERE" (2026-12-16). Move here takes the piece off
  // its wearer first and only then asks the server to put it on this person.
  // When the server is bound to refuse that second command, the first one
  // still lands: the other person is undressed and the piece goes to the bag.
  // So a refusal this screen can see coming disables the button instead.
  function moveBlock(item: InventoryEquipment): string | null {
    const locked = regionLock(item.BaseItemId);
    if (locked) return locked;
    const req = requirementFor(item.BaseItemId);
    return req && !req.met ? `needs ${req.minimum} ${req.label}` : null;
  }

  const visual = $derived($visualState);
  // The wire's own maximum, as Combat reads it. Clamped against PlayerHp so a
  // bar can never read over-full while a stat change is still propagating.
  const playerMaxHp = $derived(Math.max(1, $playerState?.PlayerMaxHp ?? 0, $playerState?.PlayerHp ?? 0));

  // Modul: worn by ANYONE, not just by the character on screen. This used to
  // read the wire's equipped ids, which are the ACTIVE character's only - so a
  // sword on character 2 was offered to character 1 as free, and the server
  // refused it with nothing visible happening.
  // Modul: the Vault lock (2026-10-20). A piece kept through a rebirth cannot
  // be worn until this life has killed in its region; the server refuses it
  // (VaultLocked, 72), so the picker says why before the press.
  const lifeRegion = $derived(inventory.data?.LifeHighestRegion ?? 0);
  function vaultLocked(item: InventoryEquipment): boolean {
    return (item.VaultLockRegion ?? 0) > lifeRegion;
  }

  const equippedIds = $derived(
    new Set(
      (inventory.data?.Equipment ?? [])
        .filter((item) => item.EquippedByCharacterSlot >= 0)
        .map((item) => item.Id),
    ),
  );
  // The pick is shared with Combat, Gathering and Crafting (2026-10-08) - the
  // person chosen here is the one those screens put to work.
  const selectedSlot = $derived($selectedCharacterSlot);

  // Modul: StateUpdate's three combat rating fields are the ACTIVE character's
  // only. /api/v1/player/inventory carries each character's own rating,
  // computed from that character's own gear - looked up by slot rather than
  // trusting the wire for anyone but the active character.
  const selectedCombatStats = $derived(
    inventory.data?.RosterCombatStats?.find((s) => s.SlotIndex === selectedSlot - 1) ?? null,
  );

  // Modul: set bonuses are READ from the server (task 63). The numbers below
  // are the server's own SetBonusEngine evaluation of this character's gear.
  const activeSets = $derived(selectedCombatStats?.ActiveSets ?? []);

  // Where the pieces this character lacks are found (setSources.ts). Static
  // content, so it is asked once an hour at most.
  const setSources = createQuery(() => ({ queryKey: setSourceKeys.all, queryFn: fetchSetSources, staleTime: 60 * 60_000 }));
  const selectedWornBaseIds = $derived.by(() => {
    const ids = new Set<string>();
    if (!selected) return ids;
    for (const item of inventory.data?.Equipment ?? []) {
      if (item.EquippedByCharacterSlot === selected.slot - 1) ids.add(item.BaseItemId);
    }
    return ids;
  });
  // What every character wears, for the build preview: attributes are the
  // account's, so a respec concerns all of them. Null until both the bag and
  // the content are read - "nothing worn" and "not known" are different answers.
  const wornByAnyone = $derived.by(() => {
    const items = registry?.itemsByBaseId;
    if (!items || !inventory.data) return null;
    return (inventory.data.Equipment ?? [])
      .filter((item) => item.EquippedByCharacterSlot >= 0)
      .map((item) => ({
        baseItemId: item.BaseItemId,
        name: prettifyBaseId(item.BaseItemId),
        regionTier: Number(items.get(item.BaseItemId)?.RegionTier ?? 0),
      }));
  });
  // A missing set piece the player already owns is not "still to find":
  // loose copies are "in your bag", copies worn by another person are named
  // with who wears them (setSources.splitOwned).
  const looseBaseIds = $derived(new Set((inventory.data?.Equipment ?? [])
    .filter((item) => item.EquippedByCharacterSlot < 0).map((item) => item.BaseItemId)));
  const wornElsewhereBaseIds = $derived.by(() => {
    const byBase = new Map<string, number>();
    if (!selected) return byBase;
    for (const item of inventory.data?.Equipment ?? []) {
      if (item.EquippedByCharacterSlot < 0 || item.EquippedByCharacterSlot === selected.slot - 1) continue;
      if (!byBase.has(item.BaseItemId)) byBase.set(item.BaseItemId, item.EquippedByCharacterSlot);
    }
    return byBase;
  });

  const candidatesBySlot = $derived.by(() => {
    const bySlot = new Map<number, InventoryEquipment[]>();
    for (const item of inventory.data?.Equipment ?? []) {
      if (equippedIds.has(item.Id)) continue;
      const index = resolveSlotIndex(item.BaseItemId);
      if (index < 0) continue;
      const list = bySlot.get(index) ?? [];
      list.push(item);
      bySlot.set(index, list);
    }
    const wearable = (piece: InventoryEquipment) => !vaultLocked(piece) && regionLock(piece.BaseItemId) === null;
    for (const [index, list] of bySlot) bySlot.set(index, strongestFirst(registry, list, wearable));
    return bySlot;
  });

  // Modul: A PIECE ANOTHER CHARACTER WEARS IS STILL YOURS (2026-10-11). A
  // player crafted a rod, pressed Wear in the Chest - which dresses the FIRST
  // character - and then could not find it in the third character's rod slot,
  // because this picker hid everything worn by anyone. It was in the Chest and
  // "not in the list". Those pieces are listed now, marked with who wears
  // them, and Move here takes it off them and puts it on this character.
  const wornElsewhereBySlot = $derived.by(() => {
    const bySlot = new Map<number, InventoryEquipment[]>();
    if (!selected) return bySlot;
    for (const item of inventory.data?.Equipment ?? []) {
      if (item.EquippedByCharacterSlot < 0 || item.EquippedByCharacterSlot === selected.slot - 1) continue;
      const index = resolveSlotIndex(item.BaseItemId);
      if (index < 0) continue;
      const list = bySlot.get(index) ?? [];
      list.push(item);
      bySlot.set(index, list);
    }
    return bySlot;
  });

  // SimulationEngine routes ChangeActivity by TargetGuid, and
  // CharacterSlotEngine unlocks slot 2 at Town Hall 3 and slot 3 at Town Hall 5.
  const townHall = $derived(snap?.TownHallLevel ?? 0);

  const jobChoices = $derived.by(() => {
    if (!registry) return [] as { id: number; label: string; group: string }[];
    const out: { id: number; label: string; group: string }[] = [];
    for (const node of registry.gatheringNodes) {
      out.push({
        id: node.ActivityId,
        label: `${professionName(node.ProfessionType)} - ${locationName(nodeLocation(node.ActivityId))}`,
        group: 'Gathering',
      });
    }
    for (const region of registry.regions) {
      for (const monster of region) {
        out.push({ id: monster.Id, label: monster.Name, group: 'Combat' });
      }
    }
    (recipeList.data?.Recipes ?? []).forEach((recipe, index) => {
      out.push({
        id: craftingActivityId(index),
        label: `${craftingProfessionName(recipe.ProfessionType)}: ${prettifyBaseId(recipe.ResultBaseItemId)}`,
        group: 'Crafting',
      });
    });
    return out;
  });

  const gatheringJobs = $derived(jobChoices.filter((j) => j.group === 'Gathering'));
  const combatJobs = $derived(jobChoices.filter((j) => j.group === 'Combat'));
  const craftingJobs = $derived(jobChoices.filter((j) => j.group === 'Crafting'));

  // CharacterSlotEngine.IsActivityOccupiedByAnotherSlot: two of your own
  // characters may not do the same KIND of work (one fighter, one woodcutter,
  // one miner, one fisher, one crafter). The server answers NodeOccupied;
  // showing it here means the player never has to find out that way.
  function occupiedBy(activityId: number, bySlot: number): string | null {
    if (activityId <= 0 || !snap) return null;
    const who = (slot: number, id: string) => personName(id, 0) || `Slot ${slot}`;
    if (bySlot !== 1 && isSameKindOfWork(Number(snap.ActiveActivityId), activityId)) return who(1, snap.Slot1_CharacterId);
    if (bySlot !== 2 && isSameKindOfWork(snap.Slot2ActivityId, activityId)) return who(2, snap.Slot2_CharacterId);
    if (bySlot !== 3 && isSameKindOfWork(snap.Slot3ActivityId, activityId)) return who(3, snap.Slot3_CharacterId);
    return null;
  }

  let jobPick = $state<Record<number, number>>({});

  function assign(slot: number, characterId: string) {
    const activityId = jobPick[slot] ?? 0;
    const outcome = assignCharacterActivity(characterId, activityId, {
      unlocked: townHall >= SLOT_UNLOCK_TOWN_HALL[slot - 1],
      takenBy: occupiedBy(activityId, slot),
    });
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');
    // Task 73: Home's "Continue" resumes whatever was given last, wherever.
    if (activityId > 0) writePref(lastActivityKey(characterId), String(activityId));
  }

  function stopWork(slot: number, characterId: string) {
    const outcome = assignCharacterActivity(characterId, 0);
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');
    jobPick = { ...jobPick, [slot]: 0 };
  }

  function activityLabel(activityId: number, haltReason: number): string {
    if (activityId === 0) {
      const halt = HALT_REASON_SHORT[haltReason];
      return halt ? `Idle - ${halt}` : 'Idle';
    }
    if (isGatheringActivity(activityId)) {
      const profession = professionName(Math.floor(activityId / 1000) - 1);
      return `${profession} - ${locationName(nodeLocation(activityId))}`;
    }
    if (isCraftingActivity(activityId)) {
      const job = craftingJobs.find((j) => j.id === activityId);
      return job ? job.label : `Crafting #${activityId}`;
    }
    return `Fighting ${monsterName(registry, activityId)}`;
  }

  /** The person's name, or their race until the roster has answered. */
  function personName(id: string, raceId: number): string {
    return nameById.get(id) || (raceId > 0 ? raceName(raceId) : '');
  }

  const roster = $derived(
    snap
      ? [
          {
            slot: 1,
            id: snap.Slot1_CharacterId,
            agePhase: snap.Slot1_AgePhase,
            raceId: snap.Slot1_RaceId,
            activity: Number(snap.ActiveActivityId),
            halt: snap.ActivityHaltReason,
          },
          {
            slot: 2,
            id: snap.Slot2_CharacterId,
            agePhase: snap.Slot2_AgePhase,
            raceId: snap.Slot2_RaceId,
            activity: snap.Slot2ActivityId,
            halt: snap.Slot2ActivityHaltReason,
          },
          {
            slot: 3,
            id: snap.Slot3_CharacterId,
            agePhase: snap.Slot3_AgePhase,
            raceId: snap.Slot3_RaceId,
            activity: snap.Slot3ActivityId,
            halt: snap.Slot3ActivityHaltReason,
          },
        ].map((c) => ({
          ...c,
          unlocked: townHall >= SLOT_UNLOCK_TOWN_HALL[c.slot - 1],
          occupied: c.id !== EMPTY_GUID,
        }))
      : [],
  );

  // Modul: the switcher offers only people who can actually be acted on - a
  // slot behind a Town Hall level, or one nobody stands in, is a line on the
  // Work tab saying why, not a person to select.
  const people = $derived(roster.filter((c) => c.unlocked && c.occupied));
  const idleSlots = $derived(roster.filter((c) => !c.unlocked || !c.occupied));

  const selected = $derived(people.find((c) => c.slot === selectedSlot) ?? people[0] ?? null);

  function choosePerson(slot: number) {
    selectedCharacterSlot.set(slot);
    pickerSlot = -1;
  }

  // ---------------------------------------------------------------- tabs
  type Tab = 'gear' | 'attributes' | 'stats' | 'work';
  let tab = $state<Tab | null>(null);

  // Modul: THE DEFAULT IS DECIDED ONCE, at the first snapshot, and then left
  // alone. Re-deriving it would yank a player off Attributes the moment they
  // placed their last point. Attributes first only when there are points AND
  // the weapon slot is filled: a character with no weapon has a more urgent
  // thing to do, and it is the thing the tutorial's second step asks for.
  // EquippedWeaponId is the wire's, i.e. the active character's, who is also
  // the one the switcher opens on.
  $effect(() => {
    const asked = takeRequestedTab($screenRequest, 'character');
    if (asked === 'gear') tab = asked;
    // The boss card names a saved build: its preview is on Attributes.
    const build = buildFromTab(asked);
    if (build > 0) {
      tab = 'attributes';
      askedBuild = build;
    }
    // The Market, the Workshop or the boss card names a slot: open it.
    const path = gearFromTab(asked);
    if (path) {
      trip = path;
      tab = 'gear';
      pickerSlot = path.slot;
    }
    if (tab !== null || !snap) return;
    tab = attributePoints > 0 && Number(snap.EquippedWeaponId) > 0 ? 'attributes' : 'gear';
  });
  const shownTab = $derived<Tab>(tab ?? 'gear');

  function chooseTab(next: Tab) {
    tab = next;
    pickerSlot = -1;
  }

  // ---------------------------------------------------------------- set goal
  // Modul: THE GOAL BADGE (2026-12-17). The set planner's goal was visible
  // only on the planner's own folded header, at the bottom of the Gear tab.
  // The badge puts it above the tabs, for the person on screen: the goal set,
  // how many pieces this person wears, owns but does not wear, and has still
  // to find. It is the planner's own plan (setPlanner.planSet) of the goal the
  // planner stores (setGoal.ts) - no count of its own, no second goal. A tap
  // opens the Gear tab and the planner on that set.
  const goalSetId = $derived(selected ? goalFor($setGoals, selected.id) : null);
  const goal = $derived.by(() => {
    if (!selected) return null;
    const equipment = inventory.data === undefined ? undefined : (inventory.data.Equipment ?? []);
    const plan = goalPlan(goalSetId, setSources.data, equipment, selected.slot - 1, (item) => !vaultLocked(item as InventoryEquipment));
    if (!plan) return null;
    const summary = goalSummary(plan);
    // Recommended Hunt (hunt.ts): read off the same plan, so a piece in the
    // bag or on another person never sends anyone hunting. No registry yet
    // means no line rather than a guess; it is derived per person, so a
    // switch never shows the previous person's pick.
    const hunt = registry && !summary.complete ? recommendHunt(plan.pieces, registry.regions, unlockedRegion) : null;
    return { setId: plan.set.SetId, summary, hunt };
  });
  /** The hunt line's words, as one string so template whitespace cannot glue them. */
  function huntWhy(hunt: HuntPick): string {
    const reason = huntReason(hunt);
    return hunt.place.kind === 'locked' ? `${reason} · opens after the ${locationName(hunt.place.region - 1)} boss` : reason;
  }
  function huntAria(hunt: HuntPick): string {
    const tie = huntTieNote(hunt);
    return `Hunt next: ${monsterName(registry, hunt.monsterId)}, ${huntWhy(hunt)}.${tie ? ` ${tie}.` : ''} Opens its card in Combat without starting a fight.`;
  }
  // No goal: a quiet way into the planner, once the catalogue is known to
  // have sets at all, so a failed or empty catalogue shows nothing here.
  const showGoalPrompt = $derived(selected !== null && goal === null && (setSources.data?.length ?? 0) > 0);

  function openGoal(setId: number | null) {
    chooseTab('gear');
    focusPlanner(setId);
  }

  // A planner focus that arrives from another screen (Combat's "Back to the
  // set", after hunt this piece) arrives while this screen mounts. The planner
  // lives on Gear and takes the focus (clearing it) as soon as it mounts -
  // which, with `tab` still null, is on the very first render. The
  // first-snapshot default above then moved a fixture with points to spend
  // onto Attributes, unmounting the planner it had just opened, and the focus
  // was already gone (measured: the way back landed on Attributes). So the
  // tab is fixed here, before anything renders: a focus waiting at mount means
  // Gear, chosen, which the default leaves alone.
  if (get(plannerFocus)) tab = 'gear';
  $effect(() => {
    if ($plannerFocus && shownTab !== 'gear') untrack(() => chooseTab('gear'));
  });

  // ---------------------------------------------------------------- DPS
  // Modul: "Skill pts" sat in the combat rating and linked nowhere - the tree
  // has its own screen. A rating wants a number for how hard this person hits.
  // There is no attack figure on any wire, and a client-side damage model is
  // the thing this codebase keeps deleting (huntingEstimate.ts), so this is the
  // SERVER's projection (HuntingProjection) divided out: a monster's health
  // over the projected time to kill it - misses, crits and its armour
  // included. Against whoever this person is fighting, else the first monster.
  const projection = createQuery(() => ({
    queryKey: queryKeys.combatProjection(Math.max(0, (selected?.slot ?? 1) - 1)),
    queryFn: () => fetchCombatProjection(Math.max(0, (selected?.slot ?? 1) - 1)),
    enabled: $connectionStatus.phase === 'live' && shownTab === 'gear' && selected !== null,
    staleTime: 60_000,
    retry: false,
  }));

  const dps = $derived.by(() => {
    if (!registry || !selected) return null;
    const estimates = projection.data?.Monsters ?? [];
    if (estimates.length === 0) return null;
    const fighting = isCombatActivity(selected.activity) ? selected.activity : 0;
    const firstId = registry.regions[0]?.[0]?.Id ?? 0;
    const estimate =
      estimates.find((e) => e.MonsterId === fighting) ?? estimates.find((e) => e.MonsterId === firstId) ?? null;
    const monster = estimate ? registry.monsters.get(estimate.MonsterId) : undefined;
    if (!estimate || !monster) return null;
    if (!estimate.CanDamage || estimate.SecondsPerKill <= 0) return { value: 0, against: monster.Name };
    return { value: monster.MaxHp / estimate.SecondsPerKill, against: monster.Name };
  });

  // ---------------------------------------------------------------- gear
  // Modul: gear per character, from the inventory snapshot rather than the
  // wire. The hot-path packet carries only the ACTIVE character's equipment,
  // so /api/v1/player/inventory's EquippedByCharacterSlot is the only place
  // characters 2 and 3's loadouts exist at all. That field is ZERO-BASED; this
  // screen numbers slots from one.
  //
  // INDEXED ONCE, not scanned per slot: eleven boxes on each of three
  // characters against 17,836 pieces was 600,000 iterations a render.
  const wornByIndex = $derived.by(() => {
    const index = new Map<string, InventoryEquipment>();
    for (const item of inventory.data?.Equipment ?? []) {
      if (item.EquippedByCharacterSlot < 0) continue;
      index.set(`${item.EquippedByCharacterSlot}:${item.EquippedInSlotIndex}`, item);
    }
    return index;
  });

  function wornBy(slotOneBased: number, equipSlotIndex: number): InventoryEquipment | null {
    return wornByIndex.get(`${slotOneBased - 1}:${equipSlotIndex}`) ?? null;
  }

  // Which slot the picker is open on, or -1 for closed.
  let pickerSlot = $state(-1);

  // The slot another screen sent the player to, and the boss it is for, if any.
  let trip = $state<GearTrip | null>(null);
  // The saved build the boss card sent the player to look at, 0 for none.
  let askedBuild = $state(0);
  // "Where to get a better one", folded by the player for one slot; until they
  // choose, it is open exactly when the chest holds nothing better.
  let sourcesPick = $state<{ slot: number; open: boolean } | null>(null);

  // Modul: THE FIGHT, NOT THE BASE STATS (2026-12-23). The rows at the top of
  // the list are asked about on the server: the same fight, with the piece on
  // (gearPreview.ts). The fight is the one this person is in, else the best
  // one open to them. Tools (slots 8-10) fight nothing, so they are not asked.
  const larderEmpty = $derived(
    snap ? Number(snap.Food1_Count) + Number(snap.Food2_Count) + Number(snap.Food3_Count) === 0 : false,
  );
  const previewMonsterId = $derived.by(() => {
    if (!registry || !selected) return 0;
    if (isCombatActivity(selected.activity)) return selected.activity;
    const open = new Set(registry.regions.slice(0, unlockedRegion).flatMap((r) => r.map((m) => m.Id)));
    const best = bestPick(projection.data?.Monsters ?? [], (id) => open.has(id), !larderEmpty);
    return best ?? registry.regions[0]?.[0]?.Id ?? 0;
  });
  const previewIds = $derived(
    pickerSlot >= 0 && pickerSlot < 8
      ? pickerRows(candidatesBySlot.get(pickerSlot) ?? [], GEAR_PREVIEW_PIECES).rows.map((r) => r.piece.Id)
      : [],
  );
  const gearPreview = createQuery(() => {
    const slot = Math.max(0, (selected?.slot ?? 1) - 1);
    return {
      queryKey: queryKeys.gearPreview(slot, previewMonsterId, previewIds),
      queryFn: () => fetchGearPreview(slot, previewMonsterId, previewIds),
      enabled: $connectionStatus.phase === 'live' && previewMonsterId > 0 && previewIds.length > 0 && !projection.isPending,
      staleTime: 30_000,
      retry: false,
    };
  });
  const previewById = $derived.by(() => {
    const answer = gearPreview.data;
    if (!answer) return new Map<number, ReturnType<typeof previewLine>>();
    return new Map(answer.Pieces.map((p) => [p.Id, previewLine(answer.Now, p.Fight, larderEmpty)]));
  });

  // Modul: THE PET IS A SLOT (owner, 2026-10-10: "I don't see any empty item
  // slot for pet"). It used to be a line under the set bonuses, shown only once
  // a pet was owned, so a player looking at the gear grid for where a pet goes
  // found nothing. The twelfth tile fills the gap the three tools leave on the
  // last row, empty or not, and opens PetPanel where the gear picker opens.
  // A sentinel past the eleven equipment indices - never sent to the server.
  const PET_PICKER = 100;
  const pets = createQuery(() => ({ queryKey: petKeys.all, queryFn: fetchPets }));
  const petOf = $derived(
    selected
      ? // Slot 1's pet on the tile; a character with only a slot-2 pet (task 114) still shows it.
        ((pets.data?.Pets ?? [])
          .filter((p) => p.Owned && p.CharacterId === selected.id)
          .sort((a, b) => (a.Slot ?? 0) - (b.Slot ?? 0))[0] ?? null)
      : null,
  );

  /** Owned pets following nobody: an empty tile says so, or their bonus goes unused unseen. */
  const restingPets = $derived((pets.data?.Pets ?? []).filter((p) => p.Owned && !p.CharacterId).length);

  // Modul: ALL ELEVEN, in slot order - the eight combat slots, then the three
  // tools, which land on the grid's third row on their own. Every list in this
  // codebase that stopped at eight was a bug (root CLAUDE.md).
  const TOOL_INDICES: readonly number[] = [SLOT_AXE, SLOT_PICKAXE, SLOT_ROD];

  // Modul: BOTH COMMANDS NAME THE CHARACTER. EquipItem and UnequipItem carry a
  // TargetGuid, and Guid.Empty resolves to the main character - so sending it
  // without one silently dressed slot 1 no matter who was on screen.
  function equipInstance(instanceId: number) {
    if (!selected) return;
    connection.send({
      Command: CommandType.EquipItem,
      TargetId: instanceId,
      TargetGuid: selected.id,
    });
    // On send, like every command: a refusal answers with the error tone.
    play('itemEquipped');
    pickerSlot = -1;
  }

  /**
   * Takes a piece off the character who wears it and puts it on this one.
   *
   * Modul: ONE COMMAND, ONE SERVER TRANSACTION (2026-12-16). This used to
   * send UnequipItem to the wearer, then EquipItem 400 ms later; when the
   * equip was refused (region lock, attribute minimum, Vault lock) or lost,
   * the wearer had already been undressed and the piece sat in the bag.
   * EquipItem with IsBuy = 1 now means "take it from whoever wears it": the
   * server clears the wearer's slot inside the equip's own transaction, after
   * every gate has passed, so a refusal changes nothing. The region / attribute
   * checks that disable the button stay - they explain the refusal before the
   * tap - but they are no longer what keeps the wearer dressed.
   */
  function moveHere(item: InventoryEquipment) {
    if (!selected) return;
    const owner = people.find((c) => c.slot - 1 === item.EquippedByCharacterSlot);
    if (!owner) return;
    connection.send({ Command: CommandType.EquipItem, TargetId: item.Id, TargetGuid: selected.id, IsBuy: 1 });
    play('itemEquipped');
    pickerSlot = -1;
  }

  // Modul: UnequipItem's TargetId is a SLOT INDEX (0-10) - NOT an item
  // instance id, which is what EquipItem takes. Equip names the ITEM, unequip
  // names the SLOT, because a slot is what you are emptying.
  function unequip(slotIndex: number) {
    connection.send({
      Command: CommandType.UnequipItem,
      TargetId: slotIndex,
      TargetGuid: selected?.id ?? EMPTY_GUID,
    });
  }


  // The person card's height, for the switcher's sticky offset on a phone.
  let meHeight = $state(0);
</script>

{#snippet equipPicker(inSheet: boolean)}
            {@const slot = EQUIPMENT_SLOTS.find((sl) => sl.index === pickerSlot)}
            {@const worn = wornBy(selected.slot, pickerSlot)}
            {@const candidates = candidatesBySlot.get(pickerSlot) ?? []}
            {@const elsewhere = wornElsewhereBySlot.get(pickerSlot) ?? []}
            {@const picked = pickerRows(candidates)}
            {@const chestHelps = picked.rows.some(({ piece }) => {
              const versus = compareCandidate(registry, piece, worn, pickerSlot);
              return versus !== null && isUpgrade(versus) && !vaultLocked(piece) && moveBlock(piece) === null;
            })}
            {@const sourcesOpen = sourcesPick?.slot === pickerSlot ? sourcesPick.open : inventory.data !== undefined && !chestHelps}
            <div class="picker" data-testid="equip-picker" data-slot-index={pickerSlot}>
              {#if !inSheet}
                <header>
                  <strong>{slot?.label}</strong>
                  <button class="tiny-btn" onclick={() => (pickerSlot = -1)}>Close</button>
                </header>
              {/if}

              {#if worn}
                <div class="wornrow">
                  <span class="wornname">Wearing <span style="color: {rarityColor(worn.QualityTier)}">{prettifyBaseId(worn.BaseItemId)}</span> [{rarityName(worn.QualityTier)}]</span>
                  <button class="tiny-btn" data-testid="take-off" data-piece-id={worn.Id} onclick={() => unequip(pickerSlot)}>Take off</button>
                </div>
                <Affixes affixes={worn.Affixes} baseItemId={worn.BaseItemId} qualityTier={worn.QualityTier} />
              {/if}

              <button
                class="tiny-btn sources-toggle"
                aria-expanded={sourcesOpen}
                data-testid="gear-sources-toggle"
                onclick={() => (sourcesPick = { slot: pickerSlot, open: !sourcesOpen })}
              >Where to get a better one <span aria-hidden="true">{sourcesOpen ? '▴' : '▾'}</span></button>
              {#if sourcesOpen}
                <GearSources
                  slot={pickerSlot}
                  characterSlot={selected.slot}
                  region={regionToShop(pickerSlot, unlockedRegion)}
                  bossId={trip?.bossId ?? 0}
                />
              {/if}

              {#if candidates.length === 0 && elsewhere.length === 0}
                <p class="dim tiny">Nothing in the chest fits this slot.</p>
              {:else if candidates.length === 0}
                <p class="dim tiny">Nothing free in the chest fits this slot - but another character wears one:</p>
              {:else}
                <ul class="choices">
                  {#each picked.rows as { piece: candidate, count }, candidateIndex (candidate.Id)}
                    {@const req = requirementFor(candidate.BaseItemId)}
                    {@const versus = compareCandidate(registry, candidate, worn, pickerSlot)}
                    {@const setNote = setSwapNote(setSources.data ?? [], [...selectedWornBaseIds], worn?.BaseItemId ?? null, candidate.BaseItemId)}
                    {@const affixLine = summarizeAffixes(candidate.Affixes, 2)}
                    {@const fightLine = previewById.get(candidate.Id)}
                    <li>
                      <ItemIcon baseItemId={candidate.BaseItemId} name={prettifyBaseId(candidate.BaseItemId)} qualityTier={candidate.QualityTier} size="sm" />
                      <span class="cname">
                        <span
                          style="color: {rarityColor(candidate.QualityTier)}"
                          class:rarity-glow={shouldGlow(candidate.QualityTier)}
                          class:rarity-prism={isPrism(candidate.QualityTier)}
                        >{prettifyBaseId(candidate.BaseItemId)}</span>
                        <span class="dim tiny">[{rarityName(candidate.QualityTier)}]</span>
                        {#if count > 1}
                          <span class="dim tiny">&times;{formatNumber(count)} identical</span>
                        {/if}
                        {#if req}
                          <span class="req" class:unmet={!req.met}>needs {req.minimum} {req.label}</span>
                        {/if}
                        {#if vaultLocked(candidate)}
                          <span class="req unmet" data-testid="vault-locked">Vault lock: reach region {candidate.VaultLockRegion} this life</span>
                        {/if}
                        {#if regionLock(candidate.BaseItemId)}
                          <span class="req unmet" data-testid="region-locked">{regionLock(candidate.BaseItemId)}</span>
                        {/if}
                        <!-- Task 138 (audit C-3): what wearing it changes, the
                             loot row's own measure - base ATK/DEF by quality and
                             the rarity step - and its first affixes, so two
                             same-named pieces stop looking identical. -->
                        {#if fightLine}
                          <span class="versus" class:better={fightLine.tone === 'better'} class:worse={fightLine.tone === 'worse'} data-testid="candidate-fight" data-tone={fightLine.tone}>Against {registry?.monsters.get(previewMonsterId)?.Name ?? 'the same monster'}: {fightLine.text}</span>
                        {/if}
                        <!-- Its colour is a verdict on base stats alone, so
                             it is dropped once the fight has been compared. -->
                        {#if versus}
                          <span class="versus" class:better={!fightLine && isUpgrade(versus)} data-testid="candidate-versus">{comparisonLine(versus)}</span>
                        {/if}
                        {#if setNote}
                          <span class="versus" class:better={!setNote.loses} class:worse={setNote.loses} data-testid="candidate-set-note">{setNote.text}</span>
                        {/if}
                        {#if affixLine}
                          <span class="affixline dim tiny">{affixLine}</span>
                        {/if}
                      </span>
                      <button
                        class="tiny-btn"
                        data-guide={candidateIndex === 0 ? 'wear-first' : undefined}
                        data-piece-id={candidate.Id}
                        disabled={vaultLocked(candidate) || regionLock(candidate.BaseItemId) !== null}
                        onclick={() => equipInstance(candidate.Id)}
                      >Wear</button>
                    </li>
                  {/each}
                </ul>
                {#if picked.hiddenRows > 0}
                  <p class="dim tiny">
                    +{formatNumber(picked.hiddenPieces)} more -
                    <button class="tiny-btn" onclick={() => requestScreen('chest')}>open the Chest</button>
                    to filter them.
                  </p>
                {/if}
              {/if}
              {#if elsewhere.length > 0}
                <ul class="choices elsewhere" data-testid="equip-elsewhere">
                  {#each elsewhere as piece (piece.Id)}
                    {@const owner = people.find((c) => c.slot - 1 === piece.EquippedByCharacterSlot)}
                    {@const blocked = moveBlock(piece)}
                    <li>
                      <ItemIcon baseItemId={piece.BaseItemId} name={prettifyBaseId(piece.BaseItemId)} qualityTier={piece.QualityTier} size="sm" />
                      <span class="cname">
                        <span style="color: {rarityColor(piece.QualityTier)}">{prettifyBaseId(piece.BaseItemId)}</span>
                        <span class="dim tiny">[{rarityName(piece.QualityTier)}]</span>
                        <span class="dim tiny">worn by {owner ? personName(owner.id, owner.raceId) : 'another character'}</span>
                        {#if blocked}
                          <span class="req unmet" data-testid="move-blocked">{blocked}</span>
                        {/if}
                      </span>
                      <button class="tiny-btn" data-piece-id={piece.Id} disabled={!owner || blocked !== null} onclick={() => moveHere(piece)}>Move here</button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/snippet}


{#if !snap}
  <p class="dim pad">Waiting for the first state snapshot...</p>
{:else}
  <div class="page">
    <!-- The person switcher. Sticky, so whoever the panels below describe is
         never scrolled out of sight. -->
    <section class="switcher" class:folds={people.length > 1} style:--me-h="{meHeight}px" data-testid="person-switcher">
      {#if selected}
        <div class="me" bind:offsetHeight={meHeight} data-testid="person-current" data-character-id={selected.id}>
          <span class="portrait"><RaceIcon raceId={selected.raceId} size="md" /></span>
          <div class="ident">
            <div class="nameline">
              <strong class="name" data-testid="person-name">{personName(selected.id, selected.raceId)}</strong>
              <span class="lv">Lv {formatNumber(Number(snap.CurrentLevel))}</span>
            </div>
            <div class="sub">
              <span>{raceName(selected.raceId)} · {agePhaseName(selected.agePhase)}</span>
              <span class="act" class:idle={selected.activity === 0}>{activityLabel(selected.activity, selected.halt)}</span>
            </div>
          </div>
          <!-- Task 54: the face other players see, and the way to the
               Wardrobe - with a count of waiting chests and new titles. -->
          <button class="face" onclick={() => requestScreen('wardrobe')} aria-label="Open the Wardrobe" data-testid="character-wardrobe">
            <PlayerAvatar playerId={Number(snap.PlayerId)} size="sm" />
            {#if $unopenedChests + $newTitles > 0}<span class="chest-badge">{$unopenedChests + $newTitles}</span>{/if}
          </button>
        </div>
      {:else}
        <p class="dim small">No character in a slot yet.</p>
      {/if}

      {#if people.length > 1}
        <div class="people" role="group" aria-label="Choose a person">
          {#each people as person (person.slot)}
            <button
              class="person"
              class:on={selected?.slot === person.slot}
              aria-pressed={selected?.slot === person.slot}
              data-person-slot={person.slot}
              data-character-id={person.id}
              onclick={() => choosePerson(person.slot)}
            >
              <RaceIcon raceId={person.raceId} />
              <span class="pname">{personName(person.id, person.raceId)}</span>
            </button>
          {/each}
        </div>
      {/if}
    </section>

    {#if goal}
      {@const g = goal.summary}
      {@const hunt = goal.hunt}
      <div class="goal-wrap">
      <button
        class="goal-badge"
        class:complete={g.complete}
        class:joined={hunt !== null}
        data-testid="set-goal-badge"
        data-state={g.complete ? 'complete' : 'goal'}
        data-set-id={goal.setId}
        aria-label={goalAriaLabel(g)}
        onclick={() => openGoal(goal.setId)}
      >
        <span class="g-label">Goal</span>
        <span class="g-name">{g.name}</span>
        <span class="g-pips" aria-hidden="true">
          {#each Array.from({ length: g.total }) as _, i (i)}
            <span class="pip" class:worn={i < g.worn} class:owned={i >= g.worn && i < g.worn + g.owned}></span>
          {/each}
        </span>
        <span class="g-count" data-testid="set-goal-count">{g.worn}/{g.total}</span>
        <span class="g-rest" data-testid="set-goal-rest">{goalRest(g)}</span>
        <span class="g-go" aria-hidden="true">›</span>
      </button>
      {#if hunt}
        {@const tie = huntTieNote(hunt)}
        {#if hunt.place.kind === 'unlisted'}
          <p class="goal-hunt still" data-testid="set-goal-hunt" data-state="unlisted" data-monster-id={hunt.monsterId}>
            <span class="g-label">Hunt next</span>
            <span class="h-why" data-testid="set-goal-hunt-why">{`Its pieces drop in ${locationName(hunt.place.region)}, still locked.`}</span>
          </p>
        {:else}
          <button
            class="goal-hunt"
            data-testid="set-goal-hunt"
            data-state={hunt.place.kind}
            data-monster-id={hunt.monsterId}
            data-tied={hunt.tiedCount}
            aria-label={huntAria(hunt)}
            onclick={() => huntMonster(hunt.monsterId, goal.setId)}
          >
            <span class="g-label">Hunt next</span>
            <span class="h-name">{monsterName(registry, hunt.monsterId)}</span>
            <span class="h-why" data-testid="set-goal-hunt-why">{huntWhy(hunt)}</span>
            <span class="g-go" aria-hidden="true">›</span>
            {#if tie}<span class="h-tie" data-testid="set-goal-hunt-tie">{tie}</span>{/if}
          </button>
        {/if}
      {/if}
      </div>
    {:else if showGoalPrompt}
      <button class="goal-badge none" data-testid="set-goal-badge" data-state="none" onclick={() => openGoal(null)}>
        <span class="g-label">Goal</span>
        <span class="g-rest">No set goal yet · choose one in the set planner</span>
        <span class="g-go" aria-hidden="true">›</span>
      </button>
    {/if}

    {#if trip && trip.bossId > 0}
      <GearTripBar {trip} person={selected ? personName(selected.id, selected.raceId) : ''} />
    {/if}

    <div class="tabs" role="tablist" aria-label="Character">
      <button role="tab" aria-selected={shownTab === 'gear'} class:on={shownTab === 'gear'} data-character-tab="gear" onclick={() => chooseTab('gear')}>Gear</button>
      <button role="tab" aria-selected={shownTab === 'attributes'} class:on={shownTab === 'attributes'} data-character-tab="attributes" onclick={() => chooseTab('attributes')}>
        Attributes{#if attributePoints > 0}<span class="badge" aria-label="{attributePoints} unspent">{formatNumber(attributePoints)}</span>{/if}
      </button>
      <button role="tab" aria-selected={shownTab === 'stats'} class:on={shownTab === 'stats'} data-character-tab="stats" onclick={() => chooseTab('stats')}>Stats</button>
      <button role="tab" aria-selected={shownTab === 'work'} class:on={shownTab === 'work'} data-character-tab="work" onclick={() => chooseTab('work')}>Work &amp; orders</button>
    </div>

    {#if shownTab === 'gear'}
      <section class="panel" data-testid="character-gear">
        {#if !selected}
          <p class="dim small">No character in this slot.</p>
        {:else if inventory.isError && inventory.data === undefined}
          <!-- Modul: the grid is drawn from the inventory, so without it every
               slot reads as empty - a character stripped of gear they still own. -->
          <QueryError query={inventory} what="your equipment" />
        {:else}
          <!-- Modul: health is on the wire for the ACTIVE character only
               (slot 1); slots 2 and 3 have no live health anywhere, so they
               get no bar rather than slot 1's. -->
          {#if selected.slot === 1}
            <div class="hpblock">
              <span class="dim">Health</span>
              <Bar
                value={visual?.PlayerHp ?? snap.PlayerHp}
                max={playerMaxHp}
                color="var(--good)"
                label={`${formatNumber(Math.round(visual?.PlayerHp ?? snap.PlayerHp))} / ${formatNumber(playerMaxHp)}`}
              />
            </div>
          {/if}
          <!-- Modul: the server-COMPUTED values used in combat resolution, not
               a client reconstruction. The active slot falls back to the 10 Hz
               wire while /inventory is loading. -->
          <dl class="stats" data-testid="combat-rating">
            <div>
              <dt>DPS</dt>
              <dd>{dps ? formatNumber(Math.round(dps.value)) : '-'}</dd>
            </div>
            <div>
              <dt>Accuracy</dt>
              <dd title={numberTitle(selectedCombatStats?.Accuracy ?? snap.PlayerAccuracyRating)}>{formatNumber(selectedCombatStats?.Accuracy ?? snap.PlayerAccuracyRating)}</dd>
            </div>
            <div>
              <dt>Armour</dt>
              <dd title={numberTitle(selectedCombatStats?.Armor ?? snap.PlayerArmorRating)}>{formatNumber(selectedCombatStats?.Armor ?? snap.PlayerArmorRating)}</dd>
            </div>
            <div>
              <dt>Block</dt>
              <dd
                >{(selectedCombatStats?.BlockPct ??
                  (typeof snap.PlayerBlockStrengthPct === 'number' ? snap.PlayerBlockStrengthPct : 0)
                ).toFixed(1)}%</dd
              >
            </div>
          </dl>
          <!-- Modul: PLAIN TEXT, NOT A HINT (2026-12-13, owner decision on the
               RC13 report). "DPS" was a Hint trigger, a 22x18 px button inside
               a stat tile on a phone - under the 44 px touch floor, and a
               label is not a control. What the number means is said here,
               under the tiles, where it has a full line. -->
          {#if dps}
            <p class="tiny dim stat-note" data-testid="dps-why">
              DPS: damage a second against {dps.against} - its health over the server's projected time to kill it, with misses, crits and its armour counted.
            </p>
          {/if}

          <!-- Modul: a slot is a thing you tap. One 4-column grid of all eleven
               - it replaced a paper doll whose figure pushed the slots below
               the first screen on a phone. -->
          <div class="slots">
            {#each EQUIPMENT_SLOTS as slot (slot.index)}
              {@const item = wornBy(selected.slot, slot.index)}
              <button
                class="gearslot"
                class:tool={TOOL_INDICES.includes(slot.index)}
                class:filled={item !== null}
                class:open={pickerSlot === slot.index}
                style={item ? `--slot-rarity: ${rarityColor(item.QualityTier)}` : undefined}
                data-guide="slot-{slot.index}"
                data-slot-index={slot.index}
                data-item-id={item ? item.Id : ''}
                aria-label={item ? `${slot.label}: ${prettifyBaseId(item.BaseItemId)}` : `${slot.label}: empty`}
                aria-expanded={pickerSlot === slot.index}
                onclick={() => (pickerSlot = pickerSlot === slot.index ? -1 : slot.index)}
              >
                <span class="slotname">{slot.label}</span>
                {#if item}
                  <ItemIcon baseItemId={item.BaseItemId} name={prettifyBaseId(item.BaseItemId)} qualityTier={item.QualityTier} size="md" />
                  <span class="gearname" style="color: {rarityColor(item.QualityTier)}">{prettifyBaseId(item.BaseItemId)}</span>
                {:else}
                  <span class="empty" aria-hidden="true">+</span>
                  <span class="gearname dim">empty</span>
                {/if}
              </button>
            {/each}
            <button
              class="gearslot"
              class:filled={petOf !== null}
              class:open={pickerSlot === PET_PICKER}
              data-testid="pet-slot"
              data-pet={petOf?.Id ?? ''}
              aria-label={petOf ? `Pet: ${petOf.Name}` : restingPets > 0 ? `Pet: empty, ${restingPets} resting` : 'Pet: empty'}
              aria-expanded={pickerSlot === PET_PICKER}
              onclick={() => (pickerSlot = pickerSlot === PET_PICKER ? -1 : PET_PICKER)}
            >
              <span class="slotname">Pet</span>
              {#if petOf}
                <img class="petart" class:pet-rare-art={isRarePet(petOf)} src={spriteUrl(petOf.Art)} alt="" decoding="async" />
                <span class="gearname" class:pet-rare-name={isRarePet(petOf)}>{petOf.Name}</span>
              {:else}
                <span class="empty" aria-hidden="true">+</span>
                {#if restingPets > 0}
                  <span class="gearname accent" data-testid="pet-slot-resting">{restingPets} resting</span>
                {:else}
                  <span class="gearname dim">empty</span>
                {/if}
              {/if}
            </button>
          </div>

          {#if pickerSlot === PET_PICKER}
            <!-- In a sheet on a phone, like the gear picker below and for the
                 same reason: the Pet tile is the grid's last, so inline the
                 panel opened under the tab bar. -->
            {#if $isNarrow}
              <DetailSheet title="Pet" onClose={() => (pickerSlot = -1)} testid="pet-sheet">
                <PetPanel characterId={selected?.id ?? null} onClose={() => (pickerSlot = -1)} inSheet />
              </DetailSheet>
            {:else}
              <PetPanel characterId={selected?.id ?? null} onClose={() => (pickerSlot = -1)} />
            {/if}
          {:else if pickerSlot >= 0}
            <!-- Modul: A PHONE GETS THE PICKER IN A SHEET (task 138, audit C-2).
                 Inline, it opened BELOW the eleven-slot grid - off the bottom
                 of a 390px screen - so a tap on a slot looked like it did
                 nothing. DetailSheet is portalled and registered with the
                 overlay stack, so back and Escape close it. A wider screen keeps
                 it inline, where it is in view. The markup is one snippet, so the
                 two placements cannot drift. -->
            {#if $isNarrow}
              <DetailSheet
                title={EQUIPMENT_SLOTS.find((sl) => sl.index === pickerSlot)?.label ?? 'Equipment'}
                onClose={() => (pickerSlot = -1)}
                testid="equip-sheet"
              >
                {@render equipPicker(true)}
              </DetailSheet>
            {:else}
              {@render equipPicker(false)}
            {/if}
          {/if}

          <!-- The set line: one row per worn set. Modul: PLAIN TEXT, NOT A
               HINT (2026-12-13, owner decision on the RC13 report). The name
               was a Hint trigger (88x20 px on a phone, under the touch floor);
               what the set does is now a second line of plain text. -->
          {#if activeSets.length > 0}
            <ul class="sets" data-testid="set-line">
              {#each activeSets as set (set.SetId)}
                {@const left = set.NextTierPieces > 0 ? set.NextTierPieces - set.Pieces : 0}
                {@const scaleNote = setScaleNote(set.QualityScale, set.Pieces)}
                {@const missing = splitOwned(missingPieces(setSources.data ?? [], set.SetId, selectedWornBaseIds), looseBaseIds, wornElsewhereBaseIds)}
                <li>
                  <span class="set-name">Set: {set.Family} {set.Pieces}/5</span>
                  {#if set.DamagePct > 0}<span class="good"> · +{set.DamagePct}% damage</span>{/if}
                  {#if set.ArmorPct > 0}<span class="good"> · +{set.ArmorPct}% armour</span>{/if}
                  {#if set.Burn}<span class="accent"> · Burn</span>{/if}
                  {#if set.Thorns}<span class="accent"> · Thorns</span>{/if}
                  {#if set.DamageCap}<span class="accent"> · Bulwark</span>{/if}
                  <!-- Modul: rarity scale against its cap (setScale.ts): fusing the worn
                       pieces raises the set as surely as finding the next one. -->
                  {#if scaleNote.full}
                    <span class="dim tiny" data-testid="set-scale"> · full rarity x{SET_MAX_SCALE.toFixed(1)}</span>
                  {:else}
                    <span class="dim tiny" data-testid="set-scale">
                      · rarity x{set.QualityScale.toFixed(2)} of x{SET_MAX_SCALE.toFixed(1)}{#if scaleNote.stepsLeft}, {scaleNote.stepsLeft} rarity {scaleNote.stepsLeft === 1 ? 'step' : 'steps'} to full{/if}
                    </span>
                  {/if}
                  <!-- Modul: MERGED 2026-12-16 (candidate set-why + signposts). The
                       why line keeps what the set does and the pieces to the next
                       tier; its old "Rarity scales it: xN" sentence is gone because
                       the scale note above says the same against the cap. -->
                  <span class="tiny dim set-why" data-testid="set-why"
                    >{set.Offensive ? 'Offence' : 'Defence'} set. {set.Burn ? 'Burn: each hit adds a quarter again as fire. ' : ''}{set.Thorns ? 'Thorns: a fifth of each hit taken is returned. ' : ''}{set.DamageCap ? 'Bulwark: no single hit takes more than 20% of your health (not from a region boss you have not beaten yet). ' : ''}{left > 0 ? `${left} more piece${left === 1 ? '' : 's'} for the next tier.` : 'Top tier.'}</span
                  >
                  <!-- Modul: the ownership notes sit on their own line under the why
                       line, so the first one carries no leading separator. The
                       exercise reads them with "label: ... up to the next ·". -->
                  {#if missing.inBag.length + missing.wornElsewhere.length + missing.toFind.length > 0}
                    <span class="set-own">
                      {#if missing.inBag.length > 0}
                        <span class="dim tiny set-owned" data-testid="set-owned">
                          in your bag: {missing.inBag.map((p) => prettifyBaseId(p.BaseItemId)).join(', ')}
                        </span>
                      {/if}
                      {#if missing.wornElsewhere.length > 0}
                        <span class="dim tiny set-worn-elsewhere" data-testid="set-worn-elsewhere">
                          {missing.inBag.length > 0 ? '· ' : ''}worn by someone else: {missing.wornElsewhere.map(({ piece, characterSlot }) => {
                            const owner = people.find((c) => c.slot - 1 === characterSlot);
                            return `${prettifyBaseId(piece.BaseItemId)} (${owner ? personName(owner.id, owner.raceId) : 'another character'})`;
                          }).join(', ')}
                        </span>
                      {/if}
                      {#if missing.toFind.length > 0}
                        <span class="dim tiny set-missing" data-testid="set-missing">
                          {missing.inBag.length + missing.wornElsewhere.length > 0 ? '· ' : ''}still to find: {describeMissing(missing.toFind, prettifyBaseId, (id) => monsterName(registry, id))}
                        </span>
                      {/if}
                    </span>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p class="dim tiny sets-none">No armour set yet - two pieces of one family start a set bonus.</p>
          {/if}

          <!-- Modul: the set planner (2026-12-16) - every set, piece by piece, for
               this person, with Wear / Move here on what is already owned. It
               reuses the same set catalogue query, the picker's attribute and
               Vault checks, and the same equip commands, so it cannot disagree
               with the picker above. -->
          {#if selected}
            {@const plannerFor = selected}
            <SetPlanner
              sources={setSources}
              equipment={inventory.data?.Equipment ?? []}
              characterSlot={plannerFor.slot - 1}
              characterId={plannerFor.id}
              ownerName={(slot) => {
                const owner = people.find((c) => c.slot - 1 === slot);
                return owner ? personName(owner.id, owner.raceId) : 'another character';
              }}
              pieceName={prettifyBaseId}
              monsterName={(id) => monsterName(registry, id)}
              {requirementFor}
              {regionLock}
              vaultLocked={(item) => vaultLocked(item as InventoryEquipment)}
              onWear={equipInstance}
              onMoveHere={(item) => moveHere(item as InventoryEquipment)}
            />
          {/if}

          {#if $unopenedChests > 0}
            <button class="tiny-btn chests" onclick={() => requestScreen('wardrobe')}>
              {$unopenedChests} cosmetic chest{$unopenedChests === 1 ? '' : 's'} to open
            </button>
          {/if}
        {/if}
      </section>
    {:else if shownTab === 'attributes'}
      <section class="panel" data-testid="character-attributes">
        <AttributePanel
          values={{ STR: attributeValue('STR'), DEX: attributeValue('DEX'), CON: attributeValue('CON'), LCK: attributeValue('LCK') }}
          unspent={attributePoints}
          onnotice={(message) => pushLocalNotice(message, 'error')}
        />
        <BuildPresetsPanel
          values={{ STR: attributeValue('STR'), DEX: attributeValue('DEX'), CON: attributeValue('CON'), LCK: attributeValue('LCK') }}
          unspent={attributePoints}
          worn={wornByAnyone}
          person={selected ? { id: selected.id, name: personName(selected.id, selected.raceId) } : null}
          nameOf={(id) => personName(id, people.find((c) => c.id === id)?.raceId ?? 0)}
          asked={askedBuild}
          onasked={() => (askedBuild = 0)}
          onnotice={(message, kind) => pushLocalNotice(message, kind ?? 'error')}
        />
      </section>
    {:else if shownTab === 'stats'}
      {#if selected}
        <CharacterStatsPanel slot={Math.max(0, selected.slot - 1)} />
      {:else}
        <section class="panel"><p class="dim small">No character in this slot.</p></section>
      {/if}
    {:else}
      <div class="workgrid">
        <section class="panel" data-testid="character-work">
          <h2>Work</h2>
          {#if selected}
            {@const pick = jobPick[selected.slot] ?? 0}
            {@const taken = occupiedBy(pick, selected.slot)}
            <div class="rostercard">
              <p class="small">
                <span class="dim">Now:</span>
                <span class="nowjob" class:idle={selected.activity === 0}>{activityLabel(selected.activity, selected.halt)}</span>
              </p>
              <div class="assign">
                <select bind:value={jobPick[selected.slot]} aria-label="Job for {personName(selected.id, selected.raceId)}">
                  <option value={0}>Choose a job...</option>
                  <optgroup label="Gathering">
                    {#each gatheringJobs as job (job.id)}
                      <option value={job.id}>{job.label}{occupiedBy(job.id, selected.slot) ? ' (taken)' : ''}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="Combat">
                    {#each combatJobs as job (job.id)}
                      <option value={job.id}>{job.label}{occupiedBy(job.id, selected.slot) ? ' (taken)' : ''}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="Crafting &amp; cooking">
                    {#each craftingJobs as job (job.id)}
                      <option value={job.id}>{job.label}{occupiedBy(job.id, selected.slot) ? ' (taken)' : ''}</option>
                    {/each}
                  </optgroup>
                </select>
                <button class="tiny-btn" disabled={!pick} onclick={() => assign(selected.slot, selected.id)}>Assign</button>
                {#if selected.activity !== 0}
                  <button class="tiny-btn" onclick={() => stopWork(selected.slot, selected.id)}>Stop</button>
                {/if}
              </div>
              <DisabledReason text={taken ? `${taken} already works there - two of your people cannot share a job.` : null} />
            </div>
          {/if}

          {#each idleSlots as character (character.slot)}
            <div class="rostercard" class:locked={!character.unlocked}>
              <span class="dim small">
                Slot {character.slot}:
                {#if !character.unlocked}
                  locked - opens at Town Hall {SLOT_UNLOCK_TOWN_HALL[character.slot - 1]} (you are at {townHall})
                {:else}
                  empty - breed a character to fill it
                {/if}
              </span>
            </div>
          {/each}

          <h3>Village</h3>
          <dl class="stats">
            <div>
              <dt>Household</dt>
              <!-- A count, not a fraction: the housing "cap" beside it was
                   enforced by nothing (see Village.svelte). -->
              <dd data-testid="population">{formatNumber(Number(snap.CurrentPopulationCount))}</dd>
            </div>
            <div><dt>Town Hall</dt><dd>{snap.TownHallLevel}</dd></div>
            <div><dt>Forge</dt><dd>{snap.ForgeLevel}</dd></div>
            <div><dt>Workshop</dt><dd>{snap.CraftingWorkshopLevel}</dd></div>
          </dl>
        </section>

        <!-- Task 85: standing orders, beside the jobs they change - for the
             person the switcher is on. -->
        <AutomationRulesPanel characterId={selected?.id} />
      </div>
    {/if}
  </div>
{/if}

<style>
  .page {
    display: grid;
    gap: 0.75rem;
    padding: 1rem;
    max-width: var(--page-standard);
    margin: 0 auto;
    align-content: start;
  }

  /* Modul: THE SAME EDGES ON EVERY TAB (owner, 2026-10-28: "Work & orders
     shrinks everything"). On a phone app.css pads whatever holds a .panel
     directly (`:has(> .panel)`). Gear, Attributes and Stats put their panel
     straight in .page, so .page got that padding; Work & orders wraps its two
     panels in .workgrid, so .page kept 1rem AND .workgrid added its own - the
     whole tab, tabs included, jumped 6px inwards and 9px down. Stated here
     for both, so it no longer depends on what the open tab contains. */
  @media (max-width: 40rem) {
    .page {
      padding: 0.6rem !important;
      gap: 0.6rem !important;
    }

    .workgrid {
      padding: 0 !important;
    }
  }

  /* ------------------------------------------------------------ switcher */
  /* Modul: --sa-top, not 0: a sticky offset is measured from the scrollport
     edge, which on an edge-to-edge phone is under the status bar (the same
     reason ConnectionNotice uses it). One below that banner's 30, so a
     connection notice still wins when both are pinned. */
  .switcher {
    position: sticky;
    top: calc(var(--sa-top, 0px) + var(--sticky-header-h));
    z-index: 29;
    display: grid;
    gap: 0.45rem;
    padding: 0.55rem 0.7rem;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
  }

  /* Modul: ON A PHONE ONLY THE PEOPLE STAY PINNED (2026-12-23). The card -
     portrait, level, job, Wardrobe - took 57 of the 119px that stood still
     over every tab. A sticky offset that much higher lets the card slide
     under the header with the scroll and stops at the row of names, where the
     chosen one is still marked. No script on scroll, and the box keeps its
     height, so nothing below it moves. With one person there is no such row
     and the card stays. */
  @media (max-width: 40rem) {
    .switcher.folds {
      top: calc(var(--sa-top, 0px) + var(--sticky-header-h) - var(--me-h) - 0.65rem);
    }
  }

  .me {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }

  .portrait {
    flex-shrink: 0;
    display: inline-flex;
  }

  .ident {
    flex: 1 1 auto;
    min-width: 0;
    display: grid;
    gap: 0.1rem;
  }

  /* A 24-character name WRAPS rather than being cut or crushing "Lv": the
     line is allowed to break anywhere, and the level keeps its own width. */
  .nameline {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.5rem;
  }

  .name {
    font-size: 1rem;
    overflow-wrap: anywhere;
    min-width: 0;
  }

  .lv {
    flex-shrink: 0;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--accent);
    white-space: nowrap;
  }

  .sub {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.5rem;
    font-size: 0.75rem;
    color: var(--text-dim);
  }

  .sub .act {
    color: var(--good);
    overflow-wrap: anywhere;
  }

  .sub .act.idle {
    color: var(--text-dim);
  }

  .face {
    position: relative;
    flex-shrink: 0;
    padding: 0;
    border: 0;
    background: transparent;
    min-width: 44px;
    min-height: 44px;
  }

  .chest-badge {
    position: absolute;
    top: -2px;
    right: -4px;
    min-width: 1.1rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: var(--fs-xs);
    line-height: 1.1rem;
  }

  .people {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .person {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 44px;
    min-width: 0;
    padding: 0.25rem 0.45rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--bg);
    color: inherit;
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;
  }

  .person.on {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  /* Ellipsis is the cut that says so (clipping-check allows it); the full
     name is on the card above once the person is chosen. */
  .pname {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ---------------------------------------------------------------- tabs */
  /* Modul: FOUR TABS, FOUR COLOURS, ONE ROW (owner, 2026-10-28: "the tabs
     do not stand apart"). Four buttons in three columns left Work & orders
     alone on a second row. Each tab now carries its own colour as a bar along
     its top; the open one fills with it. */
  /* The set goal badge (2026-12-17): one slim row between the person and the
     tabs. Wraps rather than shrinks, so 320 px keeps every number readable;
     the pips read worn (filled), owned but not worn (outlined in the set
     colour) and still to find (empty). */
  .goal-badge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.5rem;
    width: 100%;
    min-height: 44px;
    padding: 0.35rem 0.7rem;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .goal-badge:hover {
    border-color: var(--accent);
  }
  /* Recommended Hunt (2026-12-19): the badge's second row, joined to it so
     it reads as "this goal: go here next". Its own button (a button cannot
     sit inside the badge button), a full touch target, wrapping at 320 px. */
  .goal-wrap {
    display: grid;
  }
  .goal-badge.joined {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .goal-hunt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1rem 0.5rem;
    width: 100%;
    min-height: 44px;
    /* Shares the badge's bottom border. The two sit in .goal-wrap, one grid
       item of .page, because .page's gap differs on a phone (measured: a
       negative margin sized to the desktop gap overlapped the badge by
       3.4 px at 320-390). */
    margin: -1px 0 0;
    padding: 0.35rem 0.7rem;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-top-style: dashed;
    border-radius: 0 0 var(--radius) var(--radius);
    box-shadow: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  button.goal-hunt:hover {
    border-color: var(--accent);
  }
  button.goal-hunt:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .goal-hunt .g-label {
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .goal-hunt .h-name {
    font-weight: 600;
    color: var(--accent);
  }
  .goal-hunt .h-why {
    font-size: 0.8rem;
  }
  .goal-hunt .h-tie {
    flex-basis: 100%;
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }
  .goal-hunt .g-go {
    margin-left: auto;
    color: var(--accent);
  }
  .goal-hunt.still {
    cursor: default;
    color: var(--text-dim);
  }
  .goal-badge:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .goal-badge .g-label {
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .goal-badge .g-name {
    font-weight: 600;
  }
  .goal-badge .g-pips {
    display: inline-flex;
    gap: 3px;
  }
  .goal-badge .pip {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    border: 1px solid var(--text-dim);
    background: transparent;
  }
  .goal-badge .pip.owned {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .goal-badge .pip.worn {
    border-color: var(--accent);
    background: var(--accent);
  }
  .goal-badge .g-count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .goal-badge .g-rest {
    font-size: 0.8rem;
    color: var(--text-dim);
  }
  .goal-badge .g-go {
    margin-left: auto;
    color: var(--text-dim);
  }
  .goal-badge.complete .g-rest {
    color: var(--good, var(--accent));
  }
  .goal-badge.none {
    min-height: 44px;
    background: none;
    border-style: dashed;
  }

  .tabs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--bg-panel);
  }

  .tabs button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 44px;
    min-width: 0;
    padding: 0.3rem 0.4rem;
    border: 0;
    border-left: 1px solid var(--border);
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.82rem;
    line-height: 1.15;
    text-align: center;
    cursor: pointer;
    box-shadow: inset 0 3px 0 color-mix(in srgb, var(--tab) 70%, transparent);
    background-image: linear-gradient(180deg, color-mix(in srgb, var(--tab) 10%, transparent), transparent 70%);
  }

  .tabs button:first-child {
    border-left: 0;
  }

  /* Task 138 (audit C-11): one family, one colour. The four tabs each wore
     a different hue (gold, hero purple, make blue, gather green) - a fifth
     colour system on one screen, saying nothing. They take the screen's own
     section colour now. */
  .tabs button {
    --tab: var(--section);
  }

  /* The chosen tab the way every tab row marks it (Tabs.svelte, the screen
     tabs, the Forge): a section-tinted fill, the section underline, ink for
     the label. The old white-on-purple label measured about 3:1. */
  .tabs button.on {
    background-color: color-mix(in srgb, var(--tab) 18%, var(--bg-panel));
    background-image: none;
    color: var(--text);
    font-weight: 700;
    box-shadow: inset 0 -3px 0 var(--tab);
  }

  .badge {
    min-width: 1.2rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: var(--fs-xs);
    line-height: 1.2rem;
    font-weight: 700;
  }

  .tabs button.on .badge {
    background: #fff;
    color: #1d1408;
    text-shadow: none;
  }

  /* ---------------------------------------------------------------- gear */
  .hpblock {
    display: grid;
    gap: 0.2rem;
    font-size: 0.78rem;
    margin-bottom: 0.5rem;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.4rem;
    margin-top: 0.7rem;
  }

  .gearslot {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 0.15rem;
    min-width: 0;
    min-height: 4.6rem;
    padding: 0.3rem 0.2rem;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border);
    background: var(--bg);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .gearslot.filled {
    border-style: solid;
    border-color: var(--slot-rarity, var(--border));
  }

  .gearslot.open {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .slotname {
    font-size: var(--fs-xs);
    color: var(--text-dim);
    line-height: 1.1;
  }

  .gearname.accent {
    color: var(--accent);
  }

  .petart {
    width: 2rem;
    height: 2rem;
    object-fit: contain;
  }

  .empty {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    font-size: 1.1rem;
    color: var(--text-dim);
  }

  .gearname {
    max-width: 100%;
    /* 0.66rem was 10.6px, under the client's 11px floor for any label. */
    font-size: var(--fs-xs);
    line-height: 1.15;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .picker {
    margin-top: 0.7rem;
    padding: 0.6rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--bg);
  }

  .picker header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.4rem;
  }

  .picker header button,
  .wornrow button,
  .choices li button {
    flex-shrink: 0;
  }

  .sources-toggle {
    margin-top: 0.4rem;
  }

  .wornrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.85rem;
    margin-bottom: 0.3rem;
  }

  .wornname {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .choices {
    list-style: none;
    margin: 0.4rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    max-height: 16rem;
    overflow-y: auto;
  }

  .choices li {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
  }

  .versus,
  .affixline {
    flex-basis: 100%;
    font-size: var(--fs-meta);
  }

  .versus {
    color: var(--text-dim);
  }

  .versus.worse {
    color: var(--danger-text);
  }

  .versus.better {
    color: var(--good);
  }

  .cname {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.35rem;
    align-items: baseline;
    overflow-wrap: anywhere;
  }

  .choices li button {
    margin-left: auto;
  }

  /* The requirement on a gear row - dim when met, loud when not, because the
     only time it needs attention is when it is the reason Wear will refuse. */
  .req {
    font-size: var(--fs-xs);
    opacity: 0.6;
    white-space: nowrap;
  }
  .req.unmet {
    opacity: 1;
    color: var(--danger-text);
    font-weight: 600;
  }

  .sets {
    list-style: none;
    margin: 0.7rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
    font-size: 0.82rem;
  }
  .set-name {
    font-weight: 600;
    text-transform: capitalize;
  }
  .sets .good {
    color: var(--good);
  }
  .sets .accent {
    color: var(--accent);
  }
  .sets-none {
    margin: 0.7rem 0 0;
  }
  .set-why,
  .set-own {
    display: block;
  }
  .stat-note {
    margin: 0.35rem 0 0;
  }
  .chests {
    margin-top: 0.6rem;
  }

  /* ---------------------------------------------------------------- work */
  /* Modul: THE WORK TAB MADE THE PAGE "ZOOM OUT" on a phone (owner,
     2026-10-02). Gear and Attributes hold the page at the device width; this
     tab alone has selects whose option text is wider than a phone, two panels
     side by side, and a track floor of 19rem. Chrome on Android sizes the page
     to the widest thing in the document even when html/body clip overflow
     (app.css), so a few pixels of overhang in ONE tab rescaled the whole
     screen and only that tab.
     Three guards, because each alone leaves a way back in: the track floor can
     never exceed the container (min(..., 100%)), the grid items may shrink
     below their content (AutomationRulesPanel is another component, so its
     section carries no scoped class from here - :global), and the grid itself
     clips what still escapes inside its own box instead of handing it to the
     document. */
  .workgrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(19rem, 100%), 1fr));
    gap: 0.75rem;
    align-items: start;
    min-width: 0;
    max-width: 100%;
    overflow-x: clip;
  }

  .workgrid > :global(*) {
    min-width: 0;
    max-width: 100%;
  }

  .rostercard {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }

  .rostercard.locked {
    opacity: 0.75;
  }

  .nowjob {
    color: var(--good);
  }
  .nowjob.idle {
    color: var(--text-dim);
  }

  .assign {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin: 0.35rem 0 0.2rem;
  }

  .assign select {
    flex: 1;
    min-width: 0;
  }

  .assign button {
    flex-shrink: 0;
  }

  /* ------------------------------------------------------------ shared */
  .panel {
    padding: 0.9rem;
    min-width: 0;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }

  h3 {
    margin: 1rem 0 0.35rem;
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-dim);
  }

  .small {
    font-size: 0.82rem;
    margin: 0;
  }
  .pad {
    padding: 1rem;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.4rem;
    margin: 0;
  }

  .stats div {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  dt {
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  dd {
    margin: 0;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  /* Wider screens: bigger tiles, the same four columns. */
  @media (min-width: 52rem) {
    .gearslot {
      min-height: 5.6rem;
    }
    .gearname {
      font-size: 0.8rem;
    }
    /* Task 138 (audit C-18): a desktop tile is ~160px wide and drew a 42px
       picture in it. The item is the point of the tile. */
    .gearslot :global(.icon[data-size='md']) {
      width: 3.75rem;
      height: 3.75rem;
    }
  }
</style>
