// Modul: the guarded command layer.
//
// THE SERVER'S ANSWER TO AN INVALID ECONOMY COMMAND IS TO DISCONNECT YOU.
//
// Not a rejection code, not a toast - `TerminateSessionForSecurity` followed
// by `ForceDisconnect`, which the player sees as close code 1008 "Violent
// termination" with no explanation anywhere. That is a reasonable posture for
// a server treating malformed input as tampering, and a terrible thing to
// expose an honest player's mis-click to.
//
// So every Phase 3 command goes through a function here that checks the
// server's own precondition FIRST and refuses to send rather than letting the
// session die. Screens never call `connection.send` for these directly.
//
// The preconditions below are transcribed from ClientCommandValidator, and
// each one names the validator it mirrors. If one of these ever disagrees with
// the server, the symptom is a disconnected player, so they are worth keeping
// boring and explicit.
//
// A second hazard this layer contains: `LimitPrice` is overloaded THREE ways
// on this wire - a market price, the auto-eat threshold, and the reroll's
// affix index. Naming the parameters here means no screen has to remember
// which meaning applies to it.

import { connection } from './connection';
import { CommandType } from './protocol.generated';
import { computeGdprConfirmationHash } from './antiCheat';
import { formatNumber } from '../ui/format';
import { formatWhen } from '../ui/when';
import { APTITUDE_LABELS } from '../ui/aptitudes';

export interface CommandRefusal {
  ok: false;
  /** Shown to the player. Explains what to change, not what the server does. */
  reason: string;
}

export interface CommandAccepted {
  ok: true;
}

export type CommandOutcome = CommandAccepted | CommandRefusal;

const OK: CommandAccepted = { ok: true };

function refuse(reason: string): CommandRefusal {
  return { ok: false, reason };
}

// ---------------------------------------------------------------------------
// Market
// ---------------------------------------------------------------------------

/**
 * Modul: the one price ceiling for equipment listings and limit orders - the
 * owner removed the price corridor (2026-10-07), so this is the only fence.
 * Mirrors MarketEscrowEngine.MaxListingPrice.
 */
export const MAX_MARKET_PRICE = 1_000_000_000;

/**
 * Mirrors ValidateMarketCommands: a listing needs a positive price and every
 * market command needs a positive target. Either violation disconnects.
 */
export function listItemOnMarket(equipmentInstanceId: number, price: number): CommandOutcome {
  if (!Number.isInteger(equipmentInstanceId) || equipmentInstanceId <= 0) {
    return refuse('Pick an item to list.');
  }
  if (!Number.isInteger(price) || price <= 0) {
    return refuse('Set a price above zero.');
  }
  if (price > MAX_MARKET_PRICE) {
    return refuse('The highest price is 1,000,000,000 gold.');
  }

  connection.send({
    Command: CommandType.MarketListItem,
    TargetId: equipmentInstanceId,
    LimitPrice: price,
  });
  return OK;
}

/** Buying carries no price - the listing's own price applies. */
export function buyMarketListing(orderId: number): CommandOutcome {
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return refuse('Pick a listing to buy.');
  }

  connection.send({ Command: CommandType.MarketBuyItem, TargetId: orderId });
  return OK;
}

/**
 * Standing limit order - the resting side of the book, as opposed to the
 * instant list/buy above.
 *
 * The two directions address COMPLETELY DIFFERENT THINGS through the same
 * TargetId, and the dispatcher decides which by reading `IsBuy`:
 *
 *   sell (IsBuy 0) - TargetId is an equipment INSTANCE id you own
 *   buy  (IsBuy 1) - TargetId is an item DEFINITION id, resolved server-side
 *                    through ContentRegistry.GetItemBaseId, and QualityTier
 *                    then narrows which quality the order will fill against
 *
 * So a buy order built by copying the sell path sends an instance id where a
 * definition id belongs. That does not disconnect - it silently posts an order
 * for whatever item happens to share that number, which is worse.
 *
 * ValidatePlaceLimitOrderRequest disconnects on a non-positive price, a
 * negative quality tier, a non-positive target, and - for BUY orders only - a
 * target above ContentRegistry.ItemDefinitions.Length. That last bound is the
 * one this client cannot check from first principles, so the caller passes the
 * definition count it loaded from /gamedata; passing 0 skips the check rather
 * than refusing every order, because a missing content table is the screen's
 * problem to report, not a reason to claim the player picked a bad item.
 */
export function placeLimitOrder(options: {
  isBuy: boolean;
  /** Instance id when selling, item definition id when buying. */
  targetId: number;
  price: number;
  /** Buy orders only. 0 means "any quality". */
  qualityTier?: number;
  /** ContentRegistry.ItemDefinitions.Length. Buy orders above it disconnect. */
  itemDefinitionCount?: number;
}): CommandOutcome {
  const { isBuy, targetId, price } = options;

  if (!Number.isInteger(targetId) || targetId <= 0) {
    return refuse(isBuy ? 'Pick an item to bid on.' : 'Pick an item to sell.');
  }
  const definitionCount = options.itemDefinitionCount ?? 0;
  if (isBuy && definitionCount > 0 && targetId > definitionCount) {
    return refuse('That item does not exist.');
  }
  if (!Number.isInteger(price) || price <= 0) {
    return refuse('Set a price above zero.');
  }
  if (price > MAX_MARKET_PRICE) {
    return refuse('The highest price is 1,000,000,000 gold.');
  }

  const qualityTier = Math.max(0, Math.trunc(options.qualityTier ?? 0));
  if (!isBuy && qualityTier !== 0) {
    // A sell order's quality comes from the instance itself; sending one here
    // would be ignored, and ignoring it silently hides a caller's confusion
    // about which side it is building.
    return refuse('A sell order takes its quality from the item itself.');
  }

  connection.send({
    Command: CommandType.PlaceLimitOrder,
    TargetId: targetId,
    LimitPrice: price,
    IsBuy: isBuy ? 1 : 0,
    QualityTier: qualityTier,
  });
  return OK;
}

// Modul: THE BANK VAULT IS RETIRED, and depositToBank/withdrawFromBank are
// gone with it. It was a hundred-slot store that relieved a backpack cap this
// game no longer has, and an item inside it could not be worn, upgraded,
// rerolled or sold - every one of those reads EquipmentInstances. Its rows were
// moved there and the table dropped; see the RetireTheBank migration. Neither
// function had a caller in this client.

// ---------------------------------------------------------------------------
// Mailbox
// ---------------------------------------------------------------------------

/**
 * Mirrors ValidateMailCommands, which disconnects on a non-positive mail id.
 *
 * `mailId` is the MAIL ROW id from /api/v1/mailbox/list, not an item id - the
 * same distinction the bank draws between a row and an instance, and the same
 * way to get it wrong.
 */
export function claimMailItem(mailId: number): CommandOutcome {
  if (!Number.isInteger(mailId) || mailId <= 0) {
    return refuse('Pick a message to claim.');
  }
  connection.send({ Command: CommandType.ClaimMailItem, TargetId: mailId });
  return OK;
}

// ---------------------------------------------------------------------------
// World boss
// ---------------------------------------------------------------------------

/** WorldBossEngine.ActiveBossInstanceId. One boss exists; the id is a constant. */
export const ACTIVE_BOSS_INSTANCE_ID = 1;

/**
 * How long a village upgrade of a building AT THIS LEVEL takes, mirroring
 * `VillageManagementEngine.CalculateUpgradeDurationSeconds`.
 *
 * Modul: MIRRORED SO THE SCREEN CAN DRAW A PROGRESS BAR. The wire carries only
 * the COMPLETION epoch, and a bar needs a start - which is
 * `completesAt - duration`. Putting a second timestamp on StateUpdatePacket
 * would be the honest alternative, but that struct is fixed-layout and close
 * to its documented ceiling, and this is a pure function of a number the
 * client already has.
 *
 * serverMirrors.test.ts compares the constants against the C# so the bar
 * cannot quietly start describing a different curve from the one being waited
 * on.
 */
/**
 * The village's two level ceilings, mirroring VillageManagementEngine.
 *
 * Modul: MIRRORED SO THE BUTTON CAN REFUSE BEFORE THE SERVER DOES.
 *
 * Clicking Upgrade on a capped building sent a command the server rolled back
 * with `MaxTierReached` or `TownHallCeilingReached` - and the player saw
 * NOTHING. The button was enabled, the click did nothing, no message appeared.
 * That is the shape this repository calls its favourite way to lie: when a
 * handler rolls back, ask what the player sees, and if the answer is nothing
 * then that is the defect rather than the rollback.
 *
 * Reproduced on the dev fixture, whose Town Hall and Crafting Workshop both
 * sit at the hard structural cap of 5 - every click on either was silently
 * discarded.
 *
 * The server still enforces both; this only lets the screen say so first.
 */
export const TOWN_HALL_BUILDING_ID = 9;
export const WAREHOUSE_BUILDING_ID = 8;
export const CRAFTING_WORKSHOP_BUILDING_ID = 10;
export const FORGE_BUILDING_ID = 1;
/** VillageManagementEngine.MaxStructuralBuildingLevel (Village 2: 10). */
export const MAX_STRUCTURAL_BUILDING_LEVEL = 10;
/** VillageManagementEngine.MaxBuildingLevel - every other building, at Town Hall 9+. */
export const MAX_BUILDING_LEVEL = 20;
/** VillageManagementEngine.MaxForgeLevel - fusion rarity stops at 14. */
export const MAX_FORGE_LEVEL = 14;
/** VillageManagementEngine.ShrineBuildingId and its rules (Village 2's new building). */
export const SHRINE_BUILDING_ID = 11;
export const SHRINE_TOWN_HALL_LEVEL = 10;
export const SHRINE_PCT_PER_LEVEL = 2;
export const MAX_SHRINE_LEVEL = 250;
export const SHRINE_MATERIAL_PER_LEVEL = 5_000;

/** VillageManagementEngine.ShrineGoldCost - 1 billion x 1.5^level. */
export function shrineGoldCost(currentLevel: number): number {
  return Math.ceil(1_000_000_000 * Math.pow(1.5, Math.max(0, currentLevel)));
}
/** The structural cap before Village 2; DurationLevelFor counts from it. */
export const LEGACY_STRUCTURAL_CAP = 5;
export const LEGACY_BUILDING_CAP = 12;

/** `min(20, 2 + townHallLevel * 2)` - the ceiling every non-structural building shares. */
export function maxBuildingLevelCeiling(townHallLevel: number): number {
  return Math.min(MAX_BUILDING_LEVEL, 2 + Math.max(0, Math.floor(townHallLevel)) * 2);
}

function isStructuralBuilding(buildingId: number): boolean {
  return buildingId === TOWN_HALL_BUILDING_ID || buildingId === CRAFTING_WORKSHOP_BUILDING_ID;
}

/** VillageManagementEngine.AbsoluteMaxLevelFor - the last level, whatever the Town Hall. */
export function absoluteMaxLevelFor(buildingId: number): number {
  if (isStructuralBuilding(buildingId)) return MAX_STRUCTURAL_BUILDING_LEVEL;
  if (buildingId === SHRINE_BUILDING_ID) return MAX_SHRINE_LEVEL;
  return buildingId === FORGE_BUILDING_ID ? MAX_FORGE_LEVEL : MAX_BUILDING_LEVEL;
}

/** VillageManagementEngine.MaxLevelFor - the level this building can reach with this Town Hall. */
export function maxLevelFor(buildingId: number, townHallLevel: number): number {
  if (isStructuralBuilding(buildingId)) return MAX_STRUCTURAL_BUILDING_LEVEL;
  if (buildingId === SHRINE_BUILDING_ID) return townHallLevel >= SHRINE_TOWN_HALL_LEVEL ? MAX_SHRINE_LEVEL : 0;
  const ceiling = maxBuildingLevelCeiling(townHallLevel);
  return buildingId === FORGE_BUILDING_ID ? Math.min(MAX_FORGE_LEVEL, ceiling) : ceiling;
}

/** VillageManagementEngine.DurationLevelFor - a structural level past 5 times like a building past 12. */
export function villageDurationLevelFor(buildingId: number, currentLevel: number): number {
  if (buildingId === SHRINE_BUILDING_ID) return MAX_BUILDING_LEVEL;
  return isStructuralBuilding(buildingId) && currentLevel >= LEGACY_STRUCTURAL_CAP
    ? LEGACY_BUILDING_CAP + (currentLevel - LEGACY_STRUCTURAL_CAP)
    : currentLevel;
}

/**
 * Why this building cannot be upgraded right now, or null if it can.
 *
 * Returned as a SENTENCE because it goes straight onto the disabled button's
 * tooltip - a reason a player can act on beats a code they cannot.
 */
export function villageUpgradeBlockedReason(
  buildingId: number,
  currentLevel: number,
  townHallLevel: number,
): string | null {
  const last = absoluteMaxLevelFor(buildingId);
  if (currentLevel >= last) return `Level ${last} is as high as this one goes.`;
  if (isStructuralBuilding(buildingId)) return null;

  const ceiling = maxLevelFor(buildingId, townHallLevel);
  if (buildingId === SHRINE_BUILDING_ID && ceiling === 0) {
    return `The Shrine opens at Town Hall ${SHRINE_TOWN_HALL_LEVEL}.`;
  }
  return currentLevel + 1 > ceiling
    ? `The Town Hall caps this at level ${ceiling}. Raise the Town Hall first.`
    : null;
}

export const VILLAGE_UPGRADE_BASE_SECONDS = 45;
export const VILLAGE_UPGRADE_GROWTH = 1.6;
export const VILLAGE_UPGRADE_MAX_SECONDS = 6 * 60 * 60;

export function villageUpgradeDurationSeconds(currentLevel: number): number {
  const level = Math.max(0, Math.floor(currentLevel));
  const scaled = VILLAGE_UPGRADE_BASE_SECONDS * Math.pow(VILLAGE_UPGRADE_GROWTH, level);
  if (scaled >= VILLAGE_UPGRADE_MAX_SECONDS) return VILLAGE_UPGRADE_MAX_SECONDS;
  return Math.max(VILLAGE_UPGRADE_BASE_SECONDS, Math.ceil(scaled));
}

/** "3h31", "12m35", "45s" - a duration a player reads at a glance. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  if (hours > 0) return `${hours}h${String(minutes).padStart(2, '0')}`;
  if (minutes > 0) return `${minutes}m${String(seconds).padStart(2, '0')}`;
  return `${seconds}s`;
}

/**
 * Strikes per player per UTC day - `WorldBossCalendar.StrikesPerDay`.
 *
 * Modul: ONE A DAY, ONE BOSS A WEEK (owner, 2026-09-25). This was 3 per
 * encounter, with encounters on the 1st-7th and 15th-22nd; a player spent the
 * three in an hour and then had nothing to do for a week or more. The boss is
 * now always there - a new one every Monday - and the strike refills at UTC
 * midnight. serverMirrors.test.ts pins both numbers to the server.
 */
export const MAX_BOSS_ATTEMPTS = 1;

/**
 * Monday 00:00 UTC after `now`: when the next boss arrives if this week's has
 * already fallen. Mirrors `WorldBossCalendar.WeekStart` (Monday-based, UTC),
 * which serverMirrors.test.ts pins.
 *
 * Modul: MIRRORED SO THE SCREEN CAN SAY *WHEN*. It exists because of a real
 * report ("attempts are always 0 and I didn't fight him yet") that was a
 * correct number the screen could not explain.
 */
export function nextBossMonday(now: Date): Date {
  const sinceMonday = (now.getUTCDay() + 6) % 7; // Monday = 0 ... Sunday = 6
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - sinceMonday + 7));
}

/** Next UTC midnight after `now`: when today's strike comes back. */
export function nextStrikeRefill(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}
/** StateUpdatePacket.WorldBossEventState. */
export const BossEventState = { Dormant: 0, Active: 1, Concluded: 2 } as const;

/** WorldBossEngine.PlateCount. */
export const BOSS_PLATE_COUNT = 5;

/** WorldBossEngine.WeakPlateHidden - nobody has found the weak point yet. */
export const BOSS_WEAK_PLATE_HIDDEN = 255;

/** WorldBossEngine.WeakPlateDamageMultiplier. */
export const BOSS_WEAK_PLATE_MULTIPLIER = 3;

/**
 * Mirrors ValidateWorldBossAttackRequest's protocol rules, and says the state
 * rules out loud before sending.
 *
 * The validator still DISCONNECTS a client that is stale or trying: a plate
 * index outside 0-4, a boss id other than the active one, or any of twenty
 * unrelated fields being non-zero - INCLUDING ClientPredictedDamage, which this
 * command stopped carrying on 2026-09-05. The server takes the damage from the
 * player's own attack power; there is no number here to get wrong.
 *
 * Every STATE refusal is answered now rather than swallowed (task 25): a closed
 * window, a dead boss and a spent strike each come back as a command result
 * (codes 38-40), and a strike that failed on the server as 42. Code 41 was the
 * 300-second battle session, dropped by the owner and never sent now. They used to be a disconnect (the first two) or a silent
 * rollback (the rest). They are still refused HERE first, with a reason, so a
 * player does not have to spend a round trip to learn what the screen knows.
 *
 * The larder rule is GONE (owner decision 2026-09-24). An empty larder used to
 * discard the strike in silence, which locked every brand-new account out of
 * the world boss; a strike eats nothing.
 */
export function attackWorldBoss(options: {
  /** Which armour plate to strike, 0-4. A choice, not a quantity. */
  plateIndex: number;
  eventState: number;
  bossCurrentHp: number;
  attemptCount: number;
}): CommandOutcome {
  // bossCurrentHp is not a refusal any more: a fallen boss is still struck for
  // milestones and rank until Sunday (owner, 2026-10-13).
  const { plateIndex, eventState, attemptCount } = options;

  if (eventState !== BossEventState.Active) {
    return refuse('No world boss is active right now.');
  }
  if (attemptCount >= MAX_BOSS_ATTEMPTS) {
    return refuse(`You have used today's strike. It comes back ${formatWhen(nextStrikeRefill(new Date()))}.`);
  }

  if (!Number.isInteger(plateIndex) || plateIndex < 0 || plateIndex >= BOSS_PLATE_COUNT) {
    return refuse('Pick a plate to strike.');
  }

  connection.send({
    Command: CommandType.AttackWorldBoss,
    TargetedBossId: ACTIVE_BOSS_INSTANCE_ID,
    TargetedPlateIndex: plateIndex,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Consumables
// ---------------------------------------------------------------------------

/** ValidateConsumableRequest's saturation cap, in 10 Hz ticks - two hours. */
export const MAX_BUFF_TICKS = 72000;

/**
 * Mirrors ValidateConsumableRequest, which disconnects when the item is not a
 * registered consumable OR when the player is already saturated with buff
 * duration. The saturation case is the one an honest player reaches by simply
 * drinking two potions in a row, so it is refused here with the remaining wait
 * rather than allowed to kill the session.
 *
 * The item id rides on `ConsumableItemId`, not TargetId - one of the few
 * commands on this wire with a field of its own for its subject.
 */
export function consumeConsumable(
  consumableItemId: number,
  remainingBuffTicks: number,
  slotTarget = 0,
): CommandOutcome {
  if (!Number.isInteger(consumableItemId) || consumableItemId <= 0) {
    return refuse('Pick something to use.');
  }
  if (remainingBuffTicks > MAX_BUFF_TICKS) {
    const waitSeconds = Math.ceil((remainingBuffTicks - MAX_BUFF_TICKS) / 10);
    return refuse(`Already saturated - wait about ${Math.ceil(waitSeconds / 60)} more minutes.`);
  }

  connection.send({
    Command: CommandType.ConsumeConsumableAsset,
    ConsumableItemId: consumableItemId,
    ConsumableSlotTarget: Math.max(0, Math.trunc(slotTarget)),
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Crafting - TWO SEPARATE SYSTEMS WITH CONFUSABLE NAMES
// ---------------------------------------------------------------------------

// Modul: there are two recipe tables and two commands, and the names point the
// opposite way from what you would guess:
//
//   ContentRegistry.Recipes  (103 entries, /api/v1/crafting/recipes)
//     -> CommandType.InitializeCrafting (18), RESULT ITEM ID on TargetId
//   CraftingReceptuary       (the Forge's own, /api/v1/forge/inventory)
//     -> CommandType.CraftItem (42), RECIPE ID on TargetRecipeId
//
// So `CraftItem` does NOT craft from the crafting tree, despite the name.
// Wiring the tree to it is not merely broken, it is dangerous:
// ValidateCraftingRequest DISCONNECTS when TargetRecipeId is not a
// CraftingReceptuary recipe, and where the two id spaces happen to overlap the
// request silently addresses a completely different recipe instead. Both
// failure modes were reachable from one wrong line, and neither says anything.

/** The largest batch the server will honour - see CraftingEngine.MaxCraftBatchSize. */
export const MAX_CRAFT_BATCH = 10;

/**
 * Crafting tree. `resultItemId` is ContentRegistry's ResultItemId.
 *
 * Modul: this produces `batchSize` units NOW for `batchSize` times the
 * materials, and is a different act from putting a character to work. Assigning
 * a character to a recipe crafts one unit per interval FOREVER while materials
 * last, which is the right shape for idling and the wrong shape for "I want a
 * pickaxe" - the screen offered only the second, so making one tool meant
 * assigning a worker and then remembering to stop them.
 *
 * The batch rides DepositQuantity, an existing field the crafting opcode does
 * not otherwise read, so this needs no wire change. The server clamps it
 * regardless of what is sent here: batch multiplies cost AND output.
 */
export function startTreeCraft(resultItemId: number, batchSize = 1): CommandOutcome {
  if (!Number.isInteger(resultItemId) || resultItemId <= 0) {
    return refuse('Pick a recipe.');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_CRAFT_BATCH) {
    return refuse(`Craft between 1 and ${MAX_CRAFT_BATCH} at a time.`);
  }

  connection.send({
    Command: CommandType.InitializeCrafting,
    TargetId: resultItemId,
    DepositQuantity: batchSize,
  });
  return OK;
}

// Modul: craftForgeRecipe is gone, with the equipment recipes it sent.
// EQUIPMENT IS MONSTER LOOT AND TOOLS ARE CRAFTED, and nothing is both - see
// CraftingEngine on why a second crafting system that made armour out of ore
// was removed rather than rebalanced. `initializeCrafting` above is the one
// that remains: it drives the real 31-recipe tool tree.

// ---------------------------------------------------------------------------
// Forge fusion
// ---------------------------------------------------------------------------

/**
 * Mirrors ValidateFusionCommand, which is the most dangerous validator on this
 * wire: it disconnects if any id is non-positive, if ANY TWO OF THE THREE ARE
 * EQUAL, or if the player's Forge level is 0.
 *
 * The duplicate check is the one a UI is most likely to violate by accident -
 * two dropdowns defaulting to the same item is the obvious way to build this
 * screen, and it would disconnect the player on first use.
 */
export function executeForgeFusion(
  targetId: number,
  sacrificeOneId: number,
  sacrificeTwoId: number,
  forgeLevel: number,
  match?: { sameBase: boolean; sameRarity: boolean; resultTier: number },
): CommandOutcome {
  if (forgeLevel <= 0) {
    return refuse('Build a Forge in your village first.');
  }
  // Modul: THE FORGE'S LEVEL IS THE RARITY CEILING, and the screen never said
  // so. ClientCommandValidator refuses a fusion whose RESULT would exceed
  // ForgeLevel - so a level-2 Forge can produce rarity 2 and no higher - and
  // that refusal used to tear down the session, which a player reads as "fuse
  // is broken". Caught here, in words, before it is sent.
  if (match && match.resultTier > forgeLevel) {
    return refuse(
      `Your Forge is level ${forgeLevel} and this fusion produces rarity ${match.resultTier}. Upgrade the Forge in your village first.`,
    );
  }
  if (targetId <= 0 || sacrificeOneId <= 0 || sacrificeTwoId <= 0) {
    return refuse('Choose a target item and two different items to sacrifice.');
  }
  if (targetId === sacrificeOneId || targetId === sacrificeTwoId || sacrificeOneId === sacrificeTwoId) {
    return refuse('The target and both sacrifices must be three different items.');
  }
  // ForgeSplicingEngine requires all three to share a BaseItemId AND a
  // QualityTier. The rarity rule is new; before it, any two sacrifices of any
  // rarity would do, which let a player climb a Legendary on Normal fodder.
  if (match && (!match.sameBase || !match.sameRarity)) {
    return refuse(
      match.sameBase
        ? 'All three items must be the same rarity.'
        : 'All three items must be the same item.',
    );
  }

  connection.send({
    Command: CommandType.ExecuteForgeFusion,
    TargetId: targetId,
    SecondaryId: sacrificeOneId,
    TertiaryId: sacrificeTwoId,
  });
  return OK;
}

/**
 * Task 69: fuse every eligible piece of one stack up to `toTier`, in one
 * command. `sampleId` is any piece of the stack - its item and rarity say
 * which stack and where to start. The server picks the pieces (never a locked
 * or worn one), clamps to the Forge level and charges each step's fee.
 */
export function fuseStack(sampleId: number, fromTier: number, toTier: number, forgeLevel: number): CommandOutcome {
  if (forgeLevel <= 0) {
    return refuse('Build a Forge in your village first.');
  }
  if (sampleId <= 0) {
    return refuse('Pick the stack to fuse.');
  }
  if (toTier <= fromTier) {
    return refuse('Pick a rarity above the one the stack is at.');
  }
  if (fromTier + 1 > forgeLevel) {
    return refuse(
      `Your Forge is level ${forgeLevel} and the first fusion produces rarity ${fromTier + 1}. Upgrade the Forge in your village first.`,
    );
  }

  connection.send({
    Command: CommandType.FuseStack,
    TargetId: sampleId,
    QualityTier: toTier,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Character assignment
// ---------------------------------------------------------------------------

/** Guid.Empty. A ChangeActivity carrying this applies to the live session
 *  payload (the legacy single-character path) rather than to a named slot. */
export const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

/**
 * Puts one specific character on one specific activity.
 *
 * SimulationEngine routes ChangeActivity by TargetGuid: empty means "whoever
 * is in slot 1", a real character id means that character. The server has
 * supported this since the multi-slot overhaul and no screen ever sent it, so
 * characters 2 and 3 could be bred, housed and aged but never given a job.
 *
 * ValidateChangeActivityRequest DISCONNECTS on an activity id it does not
 * recognise, and CharacterSlotEngine refuses a node another of your own
 * characters already works (NodeOccupied) - the caller is expected to have
 * offered only legal choices, and this refuses the rest rather than letting
 * the session die.
 */
export function assignCharacterActivity(
  characterId: string,
  activityId: number,
  options?: { unlocked?: boolean; takenBy?: string | null },
): CommandOutcome {
  if (!characterId || characterId === EMPTY_GUID) {
    return refuse('That slot has no character in it.');
  }
  if (options?.unlocked === false) {
    return refuse('That character slot is still locked.');
  }
  if (!Number.isInteger(activityId) || activityId < 0) {
    return refuse('Pick something for this character to do.');
  }
  if (activityId > 0 && options?.takenBy) {
    return refuse(`${options.takenBy} is already doing that kind of work. One character per kind of work - stop them first.`);
  }

  connection.send({
    Command: CommandType.ChangeActivity,
    TargetId: activityId,
    TargetGuid: characterId,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Affix reroll
// ---------------------------------------------------------------------------

/** RerollOperation. One member: the reroll, priced in gold. */
// Modul: ONE REROLL, AND IT COSTS GOLD.
//
// There were three - value, stat and rarity - which split one decision across
// three purchases with two currencies, and made the player pick an axis before
// they could ask for anything. The rarity step was the one most people wanted
// and it was the one priced in Diamonds.
//
// Kept as a list of one rather than collapsed into a bare number so the UI
// keeps its label and hint in the same place it always read them, and so
// bringing a second operation back later is a data change.
export const REROLL_OPERATIONS = [
  {
    kind: 0,
    label: 'Reroll affix',
    currency: 'gold',
    hint: 'Rolls a new stat, a new rarity and a new value, all at once. It can come out worse - that is the gamble. The other affixes on the item are untouched.',
  },
] as const;

export interface AutoRerollOptions {
  /** 0 runs a single reroll. Anything higher is a REQUEST - the server clamps it. */
  maxAttempts?: number;
  /** Stop at or above this affix rarity, 1-5. 1 means "any". */
  stopMinRarity?: number;
  /** 1-based index into AffixRegistry.Definitions. 0 means "any stat". */
  stopAffixIndex?: number;
}

/**
 * Mirrors ValidateAffixReroll: a non-positive item id or a negative affix
 * index disconnects.
 *
 * `affixIndex` rides on LimitPrice - the same field that carries a market
 * price elsewhere. It is a 0-based index into the item's own affix list.
 */
/** RerollOperation.Refine on the server: keep the type and rarity, move the value within 20%. */
export const REFINE_OPERATION = 3;

/** Refine's price: a quarter of the reroll's, rounded up - AffixRerollEngine.RefineCost. */
export function refineCost(rerollCost: number): number {
  return Math.max(1, Math.floor((rerollCost + 3) / 4));
}

export function rerollAffix(
  equipmentInstanceId: number,
  affixIndex: number,
  operationKind: number,
  options: AutoRerollOptions = {},
): CommandOutcome {
  if (!Number.isInteger(equipmentInstanceId) || equipmentInstanceId <= 0) {
    return refuse('Pick an item to reroll.');
  }
  if (!Number.isInteger(affixIndex) || affixIndex < 0) {
    return refuse('Pick an affix to reroll.');
  }
  // 3 = Refine (roadmap 3.4): manual only, the server refuses an auto run.
  if (![0, 1, 2, 3].includes(operationKind)) {
    return refuse('Pick a reroll operation.');
  }

  const maxAttempts = Math.max(0, Math.trunc(options.maxAttempts ?? 0));
  // Rarity is a FLOOR, 1-5, and 1 means "any". Sending 0 would be read as
  // rarity 1 anyway (the server clamps `stopMinRarity < 1` up to 1), but
  // sending it deliberately keeps the client's intent legible.
  const stopMinRarity = Math.min(5, Math.max(1, Math.trunc(options.stopMinRarity ?? 1)));
  const stopAffixIndex = Math.max(0, Math.trunc(options.stopAffixIndex ?? 0));

  if (operationKind === REFINE_OPERATION && Math.trunc(options.maxAttempts ?? 0) > 0) {
    return refuse('Refine is one roll at a time.');
  }

  connection.send({
    Command: CommandType.RerollItemAffix,
    TargetId: equipmentInstanceId,
    LimitPrice: affixIndex,
    RerollOperationKind: operationKind,
    RerollAutoMaxAttempts: maxAttempts,
    RerollStopMinRarity: stopMinRarity,
    RerollStopAffixIndex: stopAffixIndex,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Relationships
// ---------------------------------------------------------------------------

// Modul: all four relationship commands resolve their target through
// TargetPlayerId - never TargetId, which several neighbouring commands use for
// their own purposes. The field is a uint on the wire, so a player id above
// 2^32 would silently wrap; ids are sequential and nowhere near that, but the
// bound is checked rather than assumed.
const MAX_UINT32 = 0xffffffff;

function relationshipCommand(command: number, targetPlayerId: number, verb: string): CommandOutcome {
  if (!Number.isInteger(targetPlayerId) || targetPlayerId <= 0 || targetPlayerId > MAX_UINT32) {
    return refuse(`Pick a player to ${verb}.`);
  }
  connection.send({ Command: command, TargetPlayerId: targetPlayerId });
  return OK;
}

export function addFriend(targetPlayerId: number): CommandOutcome {
  return relationshipCommand(CommandType.AddFriend, targetPlayerId, 'add');
}

export function removeFriend(targetPlayerId: number): CommandOutcome {
  return relationshipCommand(CommandType.RemoveFriend, targetPlayerId, 'remove');
}

export function blockPlayer(targetPlayerId: number): CommandOutcome {
  return relationshipCommand(CommandType.BlockPlayer, targetPlayerId, 'block');
}

export function unblockPlayer(targetPlayerId: number): CommandOutcome {
  return relationshipCommand(CommandType.UnblockPlayer, targetPlayerId, 'unblock');
}

// ---------------------------------------------------------------------------
// Guild war, raids and treasury
// ---------------------------------------------------------------------------

/**
 * War supply contribution. Unusually for this wire it carries no TargetId at
 * all: the commodity rides on SecondaryId and the amount on TertiaryId, and
 * the dispatcher simply ignores the command unless the player is in a guild
 * WITH an active war. No validator, so nothing disconnects - but nothing
 * reports either, which is why the screen checks the same preconditions.
 */
export function contributeToWarSupply(
  commodityId: number,
  quantity: number,
  guildWarId: number,
): CommandOutcome {
  if (guildWarId <= 0) return refuse('Your guild is not in a war right now.');
  if (!Number.isInteger(commodityId) || commodityId <= 0) return refuse('Pick a commodity.');
  if (!Number.isInteger(quantity) || quantity <= 0) return refuse('Contribute at least one.');

  connection.send({
    Command: CommandType.ContributeToWarSupply,
    SecondaryId: commodityId,
    TertiaryId: quantity,
  });
  return OK;
}

/**
 * Raids carry NO payload - the guild is read from the requesting player's own
 * state, and leader-only enforcement happens server-side against the locked
 * GuildMembers row. A non-leader's request rolls back with no effect and no
 * message, so the screen says as much rather than implying it worked.
 */
export function launchGuildRaid(hasGuild: boolean): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  connection.send({ Command: CommandType.LaunchGuildRaid });
  return OK;
}

/**
 * Mirrors ValidateGuildTreasuryContribution, which DISCONNECTS when the player
 * has no guild, or when a gold contribution carries a non-positive amount.
 *
 * TargetId == 0 means "this is gold, the amount is on LimitPrice"; anything
 * else is an equipment instance id. Two different meanings for one field
 * again, distinguished only by whether it is zero.
 */
export function contributeGuildGold(amount: number, hasGuild: boolean): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  if (!Number.isInteger(amount) || amount <= 0) return refuse('Contribute at least one gold.');

  connection.send({
    Command: CommandType.ContributeGuildTreasury,
    TargetId: 0,
    LimitPrice: amount,
  });
  return OK;
}

/**
 * Guild depot deposit. Mirrors ValidateGuildDepositRequest, which DISCONNECTS
 * when the player has no guild, on a zero quantity, on a material id above
 * ContentRegistry.ItemDefinitions.Length, or when any of FOURTEEN unrelated
 * fields is non-zero - so this sends exactly two.
 *
 * Note this is a different command from `contributeToGuildStock` below despite
 * both putting materials into a guild: this one addresses the depot through
 * MaterialId/DepositQuantity, that one the logistics chain through
 * TargetId/LimitPrice. They are validated by different code with different
 * rules and reach different engines.
 */
export function depositGuildMaterial(
  materialId: number,
  quantity: number,
  hasGuild: boolean,
  itemDefinitionCount = 0,
): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  if (!Number.isInteger(materialId) || materialId <= 0) return refuse('Pick a material.');
  if (itemDefinitionCount > 0 && materialId > itemDefinitionCount) {
    return refuse('That material does not exist.');
  }
  if (!Number.isInteger(quantity) || quantity <= 0) return refuse('Deposit at least one.');

  connection.send({
    Command: CommandType.DepositGuildMaterial,
    MaterialId: materialId,
    DepositQuantity: quantity,
  });
  return OK;
}

/**
 * Guild logistics contribution. Mirrors ValidateGuildContributions, which only
 * checks the quantity - but the dispatcher additionally ignores the command
 * outright unless the player is in a guild, saying nothing, so that is checked
 * here too rather than letting the click do nothing.
 */
export function contributeToGuildStock(
  itemDefinitionId: number,
  quantity: number,
  hasGuild: boolean,
): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  if (!Number.isInteger(itemDefinitionId) || itemDefinitionId <= 0) return refuse('Pick an item.');
  if (!Number.isInteger(quantity) || quantity <= 0) return refuse('Contribute at least one.');

  connection.send({
    Command: CommandType.ContributeToGuild,
    TargetId: itemDefinitionId,
    LimitPrice: quantity,
  });
  return OK;
}

/**
 * Volunteers this player's roster as the guild's war defence. Mirrors
 * ValidateGuildWarAction's defence branch, which disconnects on no guild, a
 * quarantined account, or any of TargetMatchUuid/ClientPredictedDamage/IsBuy
 * being set - the three fields that belong to its sibling below. So this
 * deliberately sends a bare command.
 */
export function registerGuildDefense(hasGuild: boolean, quarantined: boolean): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  if (quarantined) return refuse('Your account is restricted.');

  connection.send({ Command: CommandType.RegisterGuildDefense });
  return OK;
}

/** ValidateGuildWarAction's own damage ceiling for a shard attack. */
export const MAX_SHARD_ATTACK_DAMAGE = 100_000_000;

/**
 * Cross-shard war attack. Mirrors ValidateGuildWarAction's attack branch: an
 * empty match uuid, zero or excessive damage, or a uuid that disagrees with
 * the player's own ActiveCrossShardMatchId all disconnect.
 *
 * That last check is the subtle one - once you are IN a match you may only
 * attack THAT match, so a stale match id left in a screen's state after the
 * war rolls over kills the session on the next click.
 */
export function submitShardAttack(options: {
  matchUuid: string;
  predictedDamage: number;
  hasGuild: boolean;
  quarantined: boolean;
  /** payload.ActiveCrossShardMatchId. All-zero uuid means "not in a match yet". */
  activeMatchUuid: string;
}): CommandOutcome {
  const { matchUuid, hasGuild, quarantined, activeMatchUuid } = options;
  const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

  if (!hasGuild) return refuse('Join a guild first.');
  if (quarantined) return refuse('Your account is restricted.');
  if (!matchUuid || matchUuid === EMPTY_UUID) return refuse('Pick a war target.');
  if (activeMatchUuid && activeMatchUuid !== EMPTY_UUID && activeMatchUuid !== matchUuid) {
    return refuse('You are already committed to a different match.');
  }

  const damage = Math.trunc(options.predictedDamage);
  if (!Number.isFinite(damage) || damage <= 0 || damage > MAX_SHARD_ATTACK_DAMAGE) {
    return refuse('Cannot estimate your damage right now.');
  }

  connection.send({
    Command: CommandType.SubmitShardAttack,
    TargetMatchUuid: matchUuid,
    ClientPredictedDamage: damage,
  });
  return OK;
}

/**
 * One turn of a guild-versus-guild simulated battle. Mirrors
 * ValidateCombatTurnRequest: no guild, a zero MatchId, or any of fourteen
 * unrelated fields being non-zero disconnects - and unusually, so does the
 * SERVER'S OWN RESULT: if ExecuteCombatTurnAsync returns InvalidRequest or
 * NotFound it force-disconnects after the fact. A turn submitted against a
 * match that has already ended therefore kills the session even though nothing
 * about the packet was malformed, which is why the screen must stop sending
 * the moment a match leaves the state snapshot.
 */
export function executeCombatTurn(
  matchId: number,
  predictedTurnCounter: number,
  hasGuild: boolean,
): CommandOutcome {
  if (!hasGuild) return refuse('Join a guild first.');
  if (!Number.isInteger(matchId) || matchId <= 0) return refuse('No battle is running.');

  const turn = Math.max(0, Math.trunc(predictedTurnCounter));
  if (turn > 0x7fffffff) return refuse('Battle state is out of date - reopen the screen.');

  connection.send({
    Command: CommandType.ExecuteCombatTurn,
    MatchId: matchId,
    ClientPredictedTurnCounter: turn,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Mentorship
// ---------------------------------------------------------------------------

/**
 * Mirrors ValidateMentorshipRequest, which DISCONNECTS on four separate
 * conditions - and three of them are about fields the screen never sets:
 * a zero target, targeting YOURSELF, a non-zero MentorshipRole, or either Guid
 * field being non-empty. The last two exist to reject a tampered packet, so
 * this function deliberately sends nothing but the target.
 */
function mentorshipCommand(command: number, counterpartyPlayerId: number): CommandOutcome {
  if (!Number.isInteger(counterpartyPlayerId) || counterpartyPlayerId <= 0) {
    return refuse('Pick a player.');
  }
  if (counterpartyPlayerId === connection.currentPlayerId) {
    return refuse('You cannot mentor yourself.');
  }

  connection.send({ Command: command, TargetPlayerId: counterpartyPlayerId });
  return OK;
}

export function establishMentorship(counterpartyPlayerId: number): CommandOutcome {
  return mentorshipCommand(CommandType.EstablishMentorship, counterpartyPlayerId);
}

export function terminateMentorship(counterpartyPlayerId: number): CommandOutcome {
  return mentorshipCommand(CommandType.TerminateMentorship, counterpartyPlayerId);
}

/** ValidateMentorshipAssignment's hard slot ceiling, independent of Academy level. */
export const MAX_MENTOR_SLOTS = 5;

/**
 * Seats one of your own characters in an Academy mentor slot. A different
 * command from establishMentorship above, which pairs you with another PLAYER
 * - this one places a CHARACTER, and the two are easy to confuse by name.
 *
 * Mirrors ValidateMentorshipAssignment, which disconnects on an empty
 * character guid, a slot outside 0-4, an Academy level of 0, or a slot index
 * at or above the Academy level. The last rule is the interesting one: the
 * Academy's level IS the number of slots it has, so a level 2 Academy has
 * slots 0 and 1 and clicking slot 2 ends the session.
 *
 * The slot rides on LimitPrice - the market-price field again, a fourth
 * meaning for it.
 */
export function assignMentor(
  characterId: string,
  slotIndex: number,
  academyLevel: number,
): CommandOutcome {
  if (!characterId) return refuse('Pick a character.');
  if (academyLevel <= 0) return refuse('Build a Mentorship Academy in your village first.');
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= MAX_MENTOR_SLOTS) {
    return refuse(`Slot must be 0-${MAX_MENTOR_SLOTS - 1}.`);
  }
  if (slotIndex >= academyLevel) {
    return refuse(`Your Academy is level ${academyLevel}, so it has ${academyLevel} slot(s).`);
  }

  connection.send({
    Command: CommandType.AssignMentor,
    TargetGuid: characterId,
    LimitPrice: slotIndex,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Gathering tools
// ---------------------------------------------------------------------------

/* Modul: upgradeTool() removed - it had no callers and no effect.
   The village screen's tool panel is gone (tools are ordinary equipment now)
   and the server's handler was an empty stub, so this helper sent an opcode
   that validated, routed, and accomplished nothing. Kept as a note rather than
   silently deleted, because the opcode still exists on the wire. */

// ---------------------------------------------------------------------------
// Account erasure
// ---------------------------------------------------------------------------

/**
 * Permanently erases the account. THIS IS NOT REVERSIBLE.
 *
 * Two things about it are worth knowing before wiring a button to it:
 *
 * 1. It is interlocked by a hash of the player id and the CURRENT server epoch
 *    (ComputeGdprConfirmationHash), so a purge cannot be replayed from a
 *    captured packet. The client can only compute it from a live StateUpdate.
 *
 * 2. THE HASH MUST MATCH EXACTLY while the surrounding epoch check tolerates
 *    +-5 of drift. So if a checkpoint flush lands between the StateUpdate this
 *    hash was built from and the command arriving, the hash is stale and the
 *    request is refused - by disconnecting.
 *
 * And the disconnect is indistinguishable from success, because the SUCCESS
 * path also calls TerminateSessionForSecurity. The player sees the same closed
 * socket either way. There is no result code to wait for and no way to make
 * one appear from the client side, so the screen must say plainly that signing
 * back in is the only way to learn which happened.
 */
export function triggerGdprPurge(playerId: number, logicEpochCounter: number): CommandOutcome {
  if (!Number.isInteger(playerId) || playerId <= 0) {
    return refuse('Not signed in.');
  }
  if (!Number.isInteger(logicEpochCounter) || logicEpochCounter < 0) {
    return refuse('Waiting for a fresh state update - try again in a moment.');
  }

  connection.send({
    Command: CommandType.TriggerGdprPurge,
    ConfirmationHash: computeGdprConfirmationHash(playerId, logicEpochCounter),
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Progression
// ---------------------------------------------------------------------------

/** Mirrors ValidateAchievementClaimRequest: a quarantined account cannot claim. */
export function claimAchievement(achievementId: number, quarantined: boolean): CommandOutcome {
  if (quarantined) return refuse('Your account is restricted.');
  if (!Number.isInteger(achievementId) || achievementId <= 0) return refuse('Pick an achievement.');

  connection.send({ Command: CommandType.ClaimAchievementReward, TargetAchievementId: achievementId });
  return OK;
}

/** Mirrors ValidateBattlePassClaimRequest: milestone index must be under 50. */
export function claimBattlePassMilestone(milestoneIndex: number, quarantined: boolean): CommandOutcome {
  if (quarantined) return refuse('Your account is restricted.');
  if (!Number.isInteger(milestoneIndex) || milestoneIndex < 0 || milestoneIndex >= 50) {
    return refuse('That milestone does not exist.');
  }

  connection.send({ Command: CommandType.ClaimBattlePassReward, TargetMilestoneIndex: milestoneIndex });
  return OK;
}

// ---------------------------------------------------------------------------
// Skill tree
// ---------------------------------------------------------------------------

// Modul: the old tree's client mirror (SKILL_TREE_NODES and its rules) was
// deleted with that tree (rework slice 2.5). The Skill Tree screen and the
// Wiki read the War half from GET /api/v1/skilltree, so there is no second
// copy of the tree to drift.

/**
 * Why a respec cannot happen, or null if it can. Mirrors
 * SkillTreeEngine.RespecBlockedReason.
 *
 * A respec exists because a fork locks its other side - far too long to live
 * with a misclick. The free one and the paid grants are limited because an
 * unlimited free respec would delete that exclusivity; past them, the server
 * sells a respec for gold (POST /api/v1/skilltree/respec).
 */
export function respecBlockedReason(freeRespecUsed: boolean, paidGrants: number): string | null {
  if (!freeRespecUsed) return null;
  if (paidGrants > 0) return null;
  return 'You have used this run’s free respec - a rebirth brings it back.';
}

// ---------------------------------------------------------------------------
// Attribute points
// ---------------------------------------------------------------------------

/**
 * The four attributes, in the order the server switches on
 * (SimulationEngine's SpendAttributePoint handler: 0 STR, 1 DEX, 2 CON, 3 LCK).
 *
 * `effect` is what StatsCalculator actually does with a point, quoted so the
 * screen can say it. A player asked to allocate a stat has to be told what it
 * buys, and until this existed the four attributes had never once been
 * explained anywhere in the game.
 */
export const ATTRIBUTES: readonly {
  id: number;
  key: 'STR' | 'DEX' | 'CON' | 'LCK';
  label: string;
  tagline: string;
  /** Per-point effects, for the card. */
  effects: readonly string[];
  /** A colour identity, so the four are distinguishable at a glance. */
  accent: string;
  start: number;
}[] = [
  {
    id: 0,
    key: 'STR',
    label: 'Might',
    tagline: 'Hits hard, and through armour.',
    effects: ['+2 attack power', '+1 armour penetration'],
    accent: '#d9694a',
    start: 0,
  },
  {
    id: 1,
    key: 'DEX',
    label: 'Finesse',
    tagline: 'Hits often, and precisely.',
    effects: ['+1 accuracy', 'crit chance', 'attack speed'],
    accent: '#4aa3d9',
    start: 0,
  },
  {
    id: 2,
    key: 'CON',
    label: 'Vigour',
    tagline: 'Survives being hit.',
    effects: ['+15 max health', '+1 armour', 'block strength', 'health regen'],
    accent: '#5fbf6a',
    start: 0,
  },
  {
    id: 3,
    key: 'LCK',
    label: 'Fortune',
    tagline: 'Takes more from the world.',
    effects: ['loot luck', 'rarity elevation'],
    accent: '#c9a227',
    start: 0,
  },
];

/**
 * AttributeRegistry.Thresholds and .Milestones, mirrored.
 *
 * A mirror rather than a wire field because it is a static table the server
 * never changes at runtime, and StateUpdatePacket is a fixed-layout struct with
 * a size guard - twenty rows of names and magnitudes do not belong on it.
 * serverMirrors.test.ts parses the C# and compares both, element by element.
 */
export const ATTRIBUTE_THRESHOLDS: readonly number[] = [25, 60, 120, 200, 300];

export const ATTRIBUTE_MILESTONES: readonly {
  attribute: number;
  threshold: number;
  name: string;
  effect: string;
}[] = [
  { attribute: 0, threshold: 25, name: 'Strong Arm', effect: '+5% attack power' },
  { attribute: 0, threshold: 60, name: 'Armour Biter', effect: '+40 armour penetration' },
  { attribute: 0, threshold: 120, name: "Bogatyr's Arm", effect: '+8% attack power' },
  { attribute: 0, threshold: 200, name: 'Mailrender', effect: '+80 armour penetration' },
  { attribute: 0, threshold: 300, name: 'Worldbreaker', effect: '+12% attack power' },

  { attribute: 1, threshold: 25, name: 'Quick Step', effect: '+3% attack speed' },
  { attribute: 1, threshold: 60, name: 'True Aim', effect: '+25 accuracy' },
  { attribute: 1, threshold: 120, name: 'Deadly Precision', effect: '+15% crit damage' },
  { attribute: 1, threshold: 200, name: 'Swift Hands', effect: '+4% attack speed' },
  { attribute: 1, threshold: 300, name: 'Perfect Form', effect: '+25% crit damage' },

  { attribute: 2, threshold: 25, name: 'Hardy', effect: '+5% max health' },
  { attribute: 2, threshold: 60, name: 'Thick Skin', effect: '+10% armour' },
  { attribute: 2, threshold: 120, name: 'Second Wind', effect: '+2.0 health regen a second' },
  { attribute: 2, threshold: 200, name: 'Oak Heart', effect: '+8% max health' },
  { attribute: 2, threshold: 300, name: 'Unbreakable', effect: '+25% crit mitigation' },

  { attribute: 3, threshold: 25, name: 'Lucky Find', effect: '+8% loot luck' },
  { attribute: 3, threshold: 60, name: 'Bountiful Hands', effect: '+5% gathering yield' },
  { attribute: 3, threshold: 120, name: 'Lucky Strike', effect: '+2% crit chance' },
  { attribute: 3, threshold: 200, name: 'Gilded Purse', effect: '+8% gold' },
  { attribute: 3, threshold: 300, name: "Smith's Favour", effect: '8% off fusion fees' },
];

/**
 * AttributeRegistry's curves, mirrored so a card can preview what the next
 * point buys. Square root, matching the server exactly.
 */
export const ATTRIBUTE_CURVES = {
  critChancePerRootPoint: 1.5,
  attackSpeedPerRootPoint: 0.8,
  blockStrengthPerRootPoint: 0.6,
  lootLuckPerRootPoint: 1.2,
  forgeSuccessPerRootPoint: 0.6,
  rarityElevationPerRootPoint: 0.35,
} as const;

export function diminishedPercent(perRootPoint: number, value: number): number {
  return value <= 0 ? 0 : perRootPoint * Math.sqrt(value);
}

/**
 * EquipmentAttributeGate, mirrored - what a piece asks of the character wearing
 * it.
 *
 * Derived on both sides from the same two facts (the slot and the region tier)
 * rather than authored per item, so this mirror is a rule rather than a table.
 * serverMirrors.test.ts pins the constant and the slot mapping.
 *
 * Shown BEFORE the player presses Wear. The server refuses correctly either
 * way, but a refusal that arrives with no way to see it coming is the failure
 * this codebase keeps finding at the bottom of "the button does nothing".
 */
export const EQUIP_REQUIREMENT_PER_REGION_TIER = 25;

/** Slot index -> attribute id, matching EquipmentAttributeGate.AttributeForSlot. */
const REQUIREMENT_BY_SLOT_INDEX: Record<number, number> = {
  0: 0, // weapon   -> Might
  1: 2, // helmet   -> Vigour
  2: 2, // chest    -> Vigour
  3: 1, // gloves   -> Finesse
  4: 2, // leggings -> Vigour
  5: 1, // boots    -> Finesse
  6: 3, // amulet   -> Fortune
  7: 3, // ring     -> Fortune
  // 8/9/10 are the tools, which ask for nothing - gathering is not gated by a
  // combat stat.
};

export function equipRequirement(
  slotIndex: number,
  regionTier: number,
): { attribute: number; minimum: number } | null {
  const attribute = REQUIREMENT_BY_SLOT_INDEX[slotIndex];
  // Modul: REGION 1 ASKS FOR NOTHING, as EquipmentAttributeGate.RequirementFor
  // says. This computed 20 x tier, so every region-1 weapon showed a red,
  // unmet "20 Might" to a brand-new player whose attributes all start at zero -
  // for gear the server lets them wear. Mirrored: 20 x (tier - 1) from tier 2.
  if (attribute === undefined || !regionTier || regionTier < 2) return null;
  return { attribute, minimum: EQUIP_REQUIREMENT_PER_REGION_TIER * (regionTier - 1) };
}

/**
 * Wear one equipment instance on the MAIN character (no TargetGuid - the
 * server resolves Guid.Empty to the character standing in slot 1). The loot
 * list and the reveal card both compare against /player/worn, which is that
 * same character, so the comparison and the press agree about who is dressed.
 */
export function wearOnMain(instanceId: number): void {
  connection.send({ Command: CommandType.EquipItem, TargetId: instanceId });
}

/** Wear a piece on one named character - the one a drop is compared against. */
export function wearOn(instanceId: number, characterId: string | null | undefined): void {
  if (!characterId || characterId === EMPTY_GUID) return wearOnMain(instanceId);
  connection.send({ Command: CommandType.EquipItem, TargetId: instanceId, TargetGuid: characterId });
}

/** Refund every placed point. Free - see the server handler for why. */
export function respecAttributes(): CommandOutcome {
  connection.send({ Command: CommandType.RespecAttributes });
  return OK;
}

/**
 * Task 87: fight a region boss again at one step of its Ascension ladder.
 * Region rides on TargetId and the step on SecondaryId - two general-purpose
 * fields, so no fixed-layout packet grew. The server owns every rule (the boss
 * beaten once, the step at most one above the highest cleared) and answers a
 * refusal with a result code (46 / 47), so this only declines what could never
 * be a real button.
 */
export function startBossAscension(region: number, step: number): CommandOutcome {
  if (!Number.isInteger(region) || region < 1 || !Number.isInteger(step) || step < 1) {
    return refuse('Pick a boss and a step.');
  }
  connection.send({ Command: CommandType.StartBossAscension, TargetId: region, SecondaryId: step });
  return OK;
}

/**
 * Task 84: put materials into a Great Work. `material` is 0 for the region's
 * common log and 1 for its common ore - the server names the item, and clamps
 * the amount to what the current stage still needs. `quantity` 0 means "all I
 * hold, up to that". Every answer, good or bad, arrives as a command result.
 */
export function depositGreatWork(region: number, material: 0 | 1, quantity = 0): CommandOutcome {
  if (!Number.isInteger(region) || region < 1 || region > 5) return refuse('Pick a monument.');
  if (!Number.isInteger(quantity) || quantity < 0) return refuse('Pick how much to deposit.');
  connection.send({
    Command: CommandType.DepositGreatWork,
    TargetId: region,
    SecondaryId: material,
    DepositQuantity: quantity,
  });
  return OK;
}

/**
 * Buy one entry of the seasonal event shop. `index` is the entry's `Index` in
 * the GET /api/v1/event answer and `eventId` that answer's event - the server
 * re-reads both, owns the price and the balance, and answers with a command
 * result (63 bought, 64 closed, 65 short, 66 already owned).
 */
export function buyEventShopItem(index: number, eventId: number): CommandOutcome {
  if (!Number.isInteger(index) || index < 0) return refuse('Pick something to buy.');
  if (!Number.isInteger(eventId) || eventId < 1) return refuse('The event is over.');
  connection.send({ Command: CommandType.BuyEventShopItem, TargetId: index, SecondaryId: eventId });
  return OK;
}

/**
 * Fight one tier of the seasonal boss (The Cailleach). The server checks the
 * event, that the tier's region boss has fallen and the tier below is cleared,
 * deploys the main character and answers with a command result (70 started,
 * 46 / 47 locked, 64 closed).
 */
export function startSeasonalBoss(tier: number, eventId: number): CommandOutcome {
  if (!Number.isInteger(tier) || tier < 1) return refuse('Pick a tier.');
  if (!Number.isInteger(eventId) || eventId < 1) return refuse('The event is over.');
  connection.send({ Command: CommandType.StartSeasonalBoss, TargetId: tier, SecondaryId: eventId });
  return OK;
}

/**
 * Spend attribute points earned by levelling.
 *
 * The server owns the balance: it re-checks the amount against its own copy and
 * refuses what it cannot pay, so this validation is for the player's benefit
 * rather than the server's protection.
 */
export function spendAttributePoint(attributeId: number, amount: number, available: number): CommandOutcome {
  if (!ATTRIBUTES.some((a) => a.id === attributeId)) return refuse('Unknown attribute.');
  if (!Number.isInteger(amount) || amount <= 0) return refuse('Pick how many points to spend.');
  if (amount > available) {
    return refuse(`You have ${formatNumber(available)} point${available === 1 ? '' : 's'} to spend.`);
  }

  // Which attribute rides on TargetId and the amount on LimitPrice - the same
  // two general-purpose fields RerollItemAffix reuses, rather than growing a
  // fixed-layout packet for four bytes.
  connection.send({ Command: CommandType.SpendAttributePoint, TargetId: attributeId, LimitPrice: amount });
  return OK;
}

// ---------------------------------------------------------------------------
// Breeding aptitudes
// ---------------------------------------------------------------------------

/**
 * Mirrors BreedingAptitudes. Four values a bloodline carries across seasons -
 * the only axis in this game that a rollover does not wipe.
 */
export const APTITUDE_MAX = 50;
export const APTITUDE_VILLAGE_CEILING = 20;

export const APTITUDES: readonly {
  field: string;
  name: string;
  blurb: string;
}[] = [
  // Names from aptitudes.ts, the one place an aptitude is named on screen
  // (audit 2026-12-09: the fourth was "Fortune", the fourth attribute's name).
  { field: 'Aptitude_Strength', name: APTITUDE_LABELS[0].name, blurb: 'Every blow lands harder' },
  { field: 'Aptitude_Skill', name: APTITUDE_LABELS[1].name, blurb: 'Gathering and crafting finish sooner' },
  { field: 'Aptitude_Endurance', name: APTITUDE_LABELS[2].name, blurb: 'A deeper health pool' },
  { field: 'Aptitude_Fortune', name: APTITUDE_LABELS[3].name, blurb: 'The luck you are born with: better rarity on what drops' },
];

/**
 * AptitudeMilestones (owner 2026-11-13): at 30, 40 and 50 points each aptitude
 * unlocks a second bonus. MIRRORED BY HAND and pinned to the server's strings
 * in serverMirrors.test.ts - the server applies them; this only draws them.
 */
export const APTITUDE_MILESTONE_AT = [30, 40, 50] as const;

/**
 * Expedition slots (ExpeditionRules): two with the Breeding Grounds, a third
 * from this Grounds level, and up to EXPEDITION_MAX_BOUGHT_SLOTS more bought
 * with gold. Pinned to the server in serverMirrors.test.ts.
 */
export const EXPEDITION_THIRD_SLOT_GROUNDS = 8;
export const EXPEDITION_MAX_BOUGHT_SLOTS = 2;

/**
 * The chest odds (ExpeditionRules.ChestFor): an 8 h trip pays Silver at this
 * percent, a 12 h one Gold, plus up to EXPEDITION_APTITUDE_BONUS_MAX for the
 * party's aptitudes and EXPEDITION_PROVISION_PCT for provisions. Pinned in
 * serverMirrors.test.ts; the Expeditions screen's sentence and the Wiki read them.
 */
export const EXPEDITION_SILVER_AT_8H_PCT = 25;
export const EXPEDITION_GOLD_AT_12H_PCT = 15;
export const EXPEDITION_APTITUDE_BONUS_MAX = 30;
export const EXPEDITION_PROVISION_PCT = 25;
export const APTITUDE_MILESTONES: Readonly<Record<string, { name: string; effects: readonly string[] }>> = {
  Aptitude_Strength: { name: 'Keen Edge', effects: ['+0.10x crit damage', '+0.20x crit damage', '+0.30x crit damage'] },
  Aptitude_Skill: { name: 'Deft Hands', effects: ['+5% gathering yield', '+10% gathering yield', '+15% gathering yield'] },
  Aptitude_Endurance: { name: 'Stout Frame', effects: ['+3% block', '+6% block', '+10% block'] },
  Aptitude_Fortune: { name: 'Lucky Purse', effects: ['+5% gold from kills', '+10% gold from kills', '+15% gold from kills'] },
};

/**
 * BreedingAptitudes.SelectableCount - how many aptitudes the Breeding Grounds
 * lets you breed FOR, by its level.
 *
 * A selected aptitude takes the better parent's value outright instead of the
 * weighted coin, where a 4 against a 6 takes the 6 only 60% of the time. Never
 * all four: selecting everything would delete inheritance and make the choice
 * of partner irrelevant.
 *
 * MIRRORED BY HAND, and pinned to the server element by element in
 * serverMirrors.test.ts. The screen has to draw the right number of checkboxes
 * before the command is sent, so the table exists twice - and the server
 * CLAMPS rather than refuses, so a drifted copy costs a player a checkbox
 * rather than their gold.
 */
export function selectableAptitudeCount(groundsLevel: number): number {
  if (groundsLevel >= 7) return 3;
  if (groundsLevel >= 4) return 2;
  if (groundsLevel >= 1) return 1;
  return 0;
}

/** The Grounds level at which each extra selection arrives, for the UI to quote. */
export const SELECTION_UNLOCK_LEVELS: readonly number[] = [1, 4, 7];

/**
 * BreedingAptitudes.GuaranteedGrowth / CatchUpGap - a SELECTED aptitude gains
 * +1 over the better parent, +2 while CatchUpGap or more below the limit.
 */
export const GUARANTEED_GROWTH = 1;
export const CATCH_UP_GAP = 10;

/**
 * The child's race rides in the HIGH nibble of BreedingSelectionMask
 * (BreedingGateRules.RequestedRaceFromMask); 0 means the server's default
 * (the father, or the hero). The low nibble is the clamped aptitude selection.
 */
export function packBreedingMask(selectionMask: number, groundsLevel: number, childRace = 0): number {
  const race = Number.isInteger(childRace) && childRace > 0 && childRace < 16 ? childRace : 0;
  return (race << 4) | clampSelectionMask(selectionMask, groundsLevel);
}

/**
 * BreedingAptitudes.ClampSelection - keep the lowest set bits, up to what the
 * Grounds permits, and drop anything that is not one of the four aptitudes.
 */
export function clampSelectionMask(selectionMask: number, groundsLevel: number): number {
  const allowed = selectableAptitudeCount(groundsLevel);
  if (allowed <= 0) return 0;

  let kept = 0;
  let taken = 0;
  for (let i = 0; i < APTITUDES.length && taken < allowed; i++) {
    if ((selectionMask & (1 << i)) === 0) continue;
    kept |= 1 << i;
    taken++;
  }
  return kept;
}

/**
 * BreedingAptitudes.UpMutationPercentFor - the Grounds also raises the chance
 * of a +1 on every aptitude, selected or not.
 */
export function upMutationPercent(groundsLevel: number): number {
  return 25 + Math.max(0, groundsLevel);
}

/**
 * BreedingAptitudes.RollVillager's reach. A villager rolls
 * `2 + random(0..InnLevel * 3/2)`, capped at the village ceiling - so this is
 * the best aptitude an Inn of a given level can produce, which is the number
 * that decides whether marrying out is still worth doing.
 */
export function bestVillagerAptitudeFor(innLevel: number): number {
  return Math.min(APTITUDE_VILLAGE_CEILING, 2 + Math.floor(Math.max(0, innLevel) * 3 / 2));
}

/**
 * BreedingAptitudes.BonusPercentFor - three diminishing bands.
 *
 * Flat 1.5% to a cap of 50 would be +75% in one domain, which would make a
 * shared seasonal leaderboard a function of account age rather than of how the
 * season was played. The bands land at +30% / +40.5% / +45%.
 */
export function aptitudeBonusPercent(points: number): number {
  if (points <= 0) return 0;
  const p = Math.min(points, APTITUDE_MAX);

  let total = Math.min(p, 20) * 1.5;
  if (p > 20) total += (Math.min(p, 35) - 20) * 0.7;
  if (p > 35) total += (p - 35) * 0.3;
  return total;
}

// ---------------------------------------------------------------------------
// Inheritance
// ---------------------------------------------------------------------------

/**
 * The permanent bonuses diamonds buy — see InheritanceRegistry, which this
 * mirrors. Ids and the cost curve are the server's; this restates only the
 * labels and the shape so the screen can price a level without a round trip.
 */
// `milestones` are the extra effects at levels 5 and 10, word for word
// InheritanceMilestones.Describe (serverMirrors.test.ts checks every line).
export const INHERITANCE_STATS: readonly { id: number; name: string; blurb: string; milestones: readonly [string, string] }[] = [
  { id: 0, name: 'Damage',          blurb: 'Every hit lands harder, in every region.',
    milestones: ['+5% critical chance', '+25% critical damage'] },
  { id: 1, name: 'Max health',      blurb: 'A deeper pool before auto-eat has to reach for food.',
    milestones: ['Food heals 15% more', '+10% armour'] },
  { id: 2, name: 'Experience',      blurb: 'Levels arrive sooner, which is the slowest part of a run.',
    milestones: ['+5% XP while away', "+25% XP from Koschei's gate"] },
  { id: 3, name: 'Gold',            blurb: 'More from every kill, online and away.',
    milestones: ["+25% gold from Zmey's gate", '+20 Delve diamonds a week'] },
  { id: 4, name: 'Gathering yield', blurb: 'More material from the same swing.',
    milestones: ['+10% gathering speed', 'Rare finds twice as likely'] },
  { id: 5, name: 'Loot luck',       blurb: 'Better rarity on what drops.',
    milestones: ['+5% chance a drop is one rarity higher', '10% chance a chest opens one tier higher'] },
];

/** InheritanceMilestones.FirstLevel and SecondLevel. */
export const INHERITANCE_MILESTONE_LEVELS: readonly [number, number] = [5, 10];

/** InheritanceRegistry.MaxLevel and PercentPerLevel. */
// Option B (2026-10-31): ten levels of +4% at 100 x 1.25^level. Pinned to
// InheritanceRegistry.cs by tests/serverMirrors.test.ts.
export const INHERITANCE_MAX_LEVEL = 10;
export const INHERITANCE_PCT_PER_LEVEL = 4;
export const INHERITANCE_COST_BASE = 100;
export const INHERITANCE_COST_GROWTH = 1.25;

/** InheritanceRegistry.GetUpgradeCost — 100 diamonds, x1.25 per level. */
export function inheritanceUpgradeCost(currentLevel: number): number {
  if (currentLevel >= INHERITANCE_MAX_LEVEL) return 0;
  return Math.floor(INHERITANCE_COST_BASE * Math.pow(INHERITANCE_COST_GROWTH, Math.max(0, currentLevel)));
}

export function purchaseInheritanceLevel(statId: number, currentLevel: number, diamonds: number): CommandOutcome {
  if (!INHERITANCE_STATS.some((s) => s.id === statId)) return refuse('Unknown inheritance stat.');
  if (currentLevel >= INHERITANCE_MAX_LEVEL) return refuse('That bonus is already at its maximum.');

  const cost = inheritanceUpgradeCost(currentLevel);
  if (diamonds < cost) return refuse(`Needs ${formatNumber(cost)} diamonds; you have ${formatNumber(diamonds)}.`);

  connection.send({ Command: CommandType.PurchaseInheritanceLevel, TargetId: statId });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Village
// ---------------------------------------------------------------------------

// Modul: VillageManagementEngine's building ids. Not contiguous by theme -
// 1-4 are the specialist buildings, 5-8 the resource producers, 9-10 the two
// added later - so the list is authored rather than generated from a range.
/**
 * Modul: WHAT EACH BUILDING DOES AND WHAT IT COSTS, in the table the screen
 * already reads.
 *
 * Reported from play: "the village does not say what any upgrade costs, or
 * what the building does" - and it did not, so raising something was a
 * gamble with an invisible price. Both are server rules, mirrored here
 * because the wire carries levels and not explanations:
 *
 *   - service buildings (Forge/Inn/Breeding) cost GOLD on 100 * 1.5^level,
 *     plus logs and ore on 100 * 1.5^level - VillageManagementEngine
 *   - production buildings (Lumberjack/Quarry/Mine/Warehouse) cost wood and
 *     stone on the same curve
 *   - structural buildings (Town Hall / Crafting Workshop) cost logs and ore,
 *     and the Workshop additionally a rare log
 *
 * The Mentorship Academy is NOT in this list any more: the feature was
 * removed and the server refuses the building id.
 */
export type CostKind = 'service' | 'production' | 'structural' | 'shrine';

export const BUILDINGS: readonly {
  id: number;
  name: string;
  stateField: string;
  costKind: CostKind;
  what: string;
}[] = [
  {
    id: 9,
    name: 'Town Hall',
    stateField: 'TownHallLevel',
    costKind: 'structural',
    what: 'Raises the level ceiling every other building is allowed to reach, and unlocks character slots.',
  },
  {
    id: 10,
    name: 'Crafting Workshop',
    stateField: 'CraftingWorkshopLevel',
    costKind: 'structural',
    what: 'Unlocks higher crafting recipe tiers.',
  },
  {
    id: 1,
    name: 'Forge',
    stateField: 'ForgeLevel',
    costKind: 'service',
    what: 'Its level is the rarity ceiling for fusion: a level 5 Forge can fuse up to rarity 5 and no further. At level 1 it cannot fuse anything yet - the smallest fusion makes rarity 2, so it needs level 2.',
  },
  {
    id: 2,
    name: 'Inn',
    stateField: 'InnLevel',
    costKind: 'service',
    // Modul: THIS SAID THE WRONG THING ENTIRELY. "Houses villagers, who work
    // the production buildings" describes the old identity-less work-slot
    // table, not the gene pool. The Inn is the single lever behind breeding:
    // it sets the arrival interval (48h - 2h a level, floor 24h), the village's
    // capacity (6 + level, cap 16) AND how good a newcomer's aptitudes roll
    // (2 + random up to the level, ceiling 20). See VillagerArrivalRules and
    // BreedingAptitudes.RollVillager.
    // The figures of the level follow it on the Village screen (innNote).
    what: 'Brings the newcomers who marry into your line - the whole of your gene pool.',
  },
  {
    id: 3,
    name: 'Breeding Grounds',
    stateField: 'BreedingLevel',
    costKind: 'service',
    // Breeding refuses a mixed-race pair outright, so it cannot make a race
    // rarer - the old blurb promised something the engine forbids.
    // From SELECTION_UNLOCK_LEVELS, not written out: the literal "one at 4,
    // two at 7, three at 10" outlived the 2026-11-13 change to 1/4/7 here.
    what: `Required to breed at all. Its level decides how many aptitudes you may breed FOR - one from level ${SELECTION_UNLOCK_LEVELS[0]}, two from ${SELECTION_UNLOCK_LEVELS[1]}, three from ${SELECTION_UNLOCK_LEVELS[2]} - and opens a third expedition slot at ${EXPEDITION_THIRD_SLOT_GROUNDS} (up to ${EXPEDITION_MAX_BOUGHT_SLOTS} more can be bought with gold on the Expeditions screen).`,
  },
  {
    id: 5,
    name: 'Lumberjack',
    stateField: 'LumberjackLevel',
    costKind: 'production',
    what: 'Produces logs on its own, and speeds up your own woodcutting by 5% a level.',
  },
  {
    id: 7,
    name: 'Mine',
    stateField: 'MineLevel',
    costKind: 'production',
    what: 'Produces ore on its own, and speeds up your own mining by 5% a level.',
  },
  {
    id: 8,
    name: 'Warehouse',
    stateField: 'WarehouseLevel',
    costKind: 'production',
    what: 'Stores what the Lumberjack and Mine make while you are away (1,000 per level of each material) and adds 5% to their output a level.',
  },
  {
    id: SHRINE_BUILDING_ID,
    name: 'Shrine',
    // Not on the snapshot: the Village screen reads this level off the quote.
    stateField: 'ShrineLevel',
    costKind: 'shrine',
    what: `+${SHRINE_PCT_PER_LEVEL}% damage and max health a level for every character. Opens at Town Hall ${SHRINE_TOWN_HALL_LEVEL}; costs billions of gold.`,
  },
];

/** Mirrors VillageManagementEngine.CalculateUpgradeCost - gold. */
export function villageGoldCost(currentLevel: number): number {
  // Modul: 500 and 1.4, softened with the server. A level-10 building was
  // 57,665 gold on the old curve - over two hours of region-2 income for one
  // level, on top of the logs and ore it also costs now.
  return Math.ceil(500 * Math.pow(1.4, Math.max(0, currentLevel)));
}

/** Mirrors VillageManagementEngine.CalculateProductionUpgradeCost - materials. */
export function villageMaterialCost(currentLevel: number): number {
  const levelInTier = currentLevel % 5;
  return Math.ceil(100 * Math.pow(1.5, Math.max(0, levelInTier)));
}

/** Mirrors VillageManagementEngine.EndgameGoldCost - Village 2's levels: 20 M, doubling. */
export function villageEndgameGoldCost(step: number): number {
  return step < 0 ? 0 : 20_000_000 * Math.pow(2, Math.min(step, 20));
}

/** Mirrors VillageManagementEngine.EndgameMaterialCost - 1,000, x1.5 a level. */
export function villageEndgameMaterialCost(step: number): number {
  return step < 0 ? 0 : Math.ceil(1000 * Math.pow(1.5, step));
}

/**
 * Modul: ValidateVillageManagementRequest is the strictest validator on this
 * wire. It DISCONNECTS unless SIXTEEN unrelated fields are all zero, and it
 * additionally requires that an upgrade carries TargetVillagerSlot == 0 while
 * an eviction carries TargetBuildingId == 0.
 *
 * That is an anti-tamper check, so the only safe way to satisfy it is to send
 * exactly one field and nothing else - which is why these two functions build
 * their payload from scratch rather than sharing a helper that might carry a
 * stray default along.
 */
export function upgradeBuilding(buildingId: number): CommandOutcome {
  if (!BUILDINGS.some((b) => b.id === buildingId)) {
    return refuse('Unknown building.');
  }
  connection.send({ Command: CommandType.UpgradeBuilding, TargetBuildingId: buildingId });
  return OK;
}

export function evictVillager(villagerSlot: number): CommandOutcome {
  if (!Number.isInteger(villagerSlot) || villagerSlot < 0) {
    return refuse('Pick a villager.');
  }
  connection.send({ Command: CommandType.EvictVillager, TargetVillagerSlot: villagerSlot });
  return OK;
}

/**
 * Throws a feast and attracts somebody now.
 *
 * Carries NO fields: the price escalates off a counter only the server has,
 * so there is nothing honest a packet could say beyond "somebody, now" -
 * and ValidateVillageRosterRequest disconnects on a non-zero TargetId.
 *
 * Whether it is affordable is the newcomers endpoint's answer
 * (RecruitBlockedReason), not this function's: the server checks gold and the
 * population cap inside the same transaction that spends them, and a second
 * opinion here could only be a stale one.
 */
export function recruitVillager(): CommandOutcome {
  connection.send({ Command: CommandType.RecruitVillager });
  return OK;
}

/** Turns somebody away, freeing a slot. Elders are refused server-side - they
 * married into the line and are a record of it, not a resident. */
export function dismissNewcomer(newcomerId: number): CommandOutcome {
  if (!Number.isInteger(newcomerId) || newcomerId <= 0) {
    return refuse('Pick somebody to send on their way.');
  }
  connection.send({ Command: CommandType.DismissNewcomer, TargetId: newcomerId });
  return OK;
}

// ---------------------------------------------------------------------------
// The Hall of Ancestors
// ---------------------------------------------------------------------------

/** Buys one of the four extra roster slots with diamonds. Carries no fields;
 * ValidateHallOfAncestorsRequest disconnects on a target. */
export function purchaseAncestorSlot(): CommandOutcome {
  connection.send({ Command: CommandType.PurchaseAncestorSlot });
  return OK;
}

/**
 * Marks a member as one to carry through the rollover, or unmarks them.
 *
 * Two commands rather than a toggle, following AddFriend/RemoveFriend: a
 * toggle that arrives twice undoes itself, and a dropped acknowledgement is
 * not a reason to lose a bloodline.
 */
export function setAncestorKept(characterId: string, kept: boolean): CommandOutcome {
  if (!characterId) return refuse('Pick somebody.');
  connection.send({
    Command: kept ? CommandType.KeepAncestor : CommandType.ReleaseAncestor,
    TargetGuid: characterId,
  });
  return OK;
}

/**
 * Puts a member into one of the three playable slots, swapping out whoever was
 * there.
 *
 * Nothing in the server could change a SlotIndex before this existed, so every
 * child bred past the third slot was unplayable. The Town Hall gate on slots 2
 * and 3 is checked server-side; sending a locked slot is refused, not punished.
 */
export function assignCharacterSlot(characterId: string, slotIndex: number): CommandOutcome {
  if (!characterId) return refuse('Pick somebody.');
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= 3) {
    return refuse('There are three slots.');
  }
  connection.send({
    Command: CommandType.AssignCharacterSlot,
    TargetGuid: characterId,
    RequestedSlotIndex: slotIndex,
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Breeding
// ---------------------------------------------------------------------------

/**
 * Mirrors ValidateBreedingRequest, which disconnects when BreedingLevel is 0,
 * when either parent Guid is empty, when THE TWO PARENTS ARE THE SAME, or when
 * any of sixteen unrelated fields is non-zero.
 *
 * Same-parent is the one a UI produces by accident, exactly as with fusion -
 * so the screen excludes each parent from the other's list AND this refuses.
 */
export function executeBreeding(
  paternalId: string,
  maternalId: string,
  breedingLevel: number,
  selectionMask = 0,
  childRace = 0,
): CommandOutcome {
  if (breedingLevel <= 0) return refuse('Build Breeding Grounds in your village first.');
  if (!paternalId || !maternalId) return refuse('Choose two parents.');
  if (paternalId === maternalId) return refuse('The two parents must be different characters.');

  connection.send({
    Command: CommandType.ExecuteBreeding,
    TargetGuid: paternalId,
    SecondaryGuid: maternalId,
    BreedingSelectionMask: packBreedingMask(selectionMask, breedingLevel, childRace),
  });
  return OK;
}

/**
 * THE STANDARD PAIR: one of your heroes and somebody from the village.
 *
 * Mirrors ValidateVillagerBreedingRequest, which disconnects on a zero
 * BreedingLevel, an empty hero Guid or a non-positive newcomer id. Everything
 * else it checks - the level 50 gate, the elder flag, the sexes and the race -
 * lives in the database and is the server's to refuse, so the screen shows the
 * preview's reason rather than guessing here.
 */
export function executeVillagerBreeding(
  heroId: string,
  newcomerId: number,
  breedingLevel: number,
  selectionMask = 0,
  childRace = 0,
): CommandOutcome {
  if (breedingLevel <= 0) return refuse('Build Breeding Grounds in your village first.');
  if (!heroId) return refuse('Choose one of your characters.');
  if (!Number.isInteger(newcomerId) || newcomerId <= 0) return refuse('Choose somebody from the village.');

  connection.send({
    Command: CommandType.ExecuteVillagerBreeding,
    TargetGuid: heroId,
    TargetId: newcomerId,
    BreedingSelectionMask: packBreedingMask(selectionMask, breedingLevel, childRace),
  });
  return OK;
}

// ---------------------------------------------------------------------------
// Monetisation
// ---------------------------------------------------------------------------

/** Spends PremiumDiamonds server-side; no cash IAP hook is involved. */
export function purchaseBattlePass(): CommandOutcome {
  connection.send({ Command: CommandType.PurchaseBattlePass });
  return OK;
}

/**
 * Mirrors ValidateLegacyStoreRequest: fourteen fields must be zero, so this
 * sends TargetUnlockId alone.
 */
export function purchaseLegacyUnlock(unlockId: number, ranks = 1): CommandOutcome {
  if (!Number.isInteger(unlockId) || unlockId <= 0) return refuse('Pick an unlock.');
  // A Boon (perk) purchase reads RequestedSlotIndex as how many ranks to buy,
  // as many as the shards cover (LegacyStoreEngine.RanksAffordable); 1 = one.
  const count = Math.max(1, Math.min(25, Math.floor(ranks)));
  connection.send({ Command: CommandType.PurchaseLegacyUnlocks, TargetUnlockId: unlockId, RequestedSlotIndex: count > 1 ? count : 0 });
  return OK;
}

// ---------------------------------------------------------------------------

// MAX_FORGE_LEVEL (the highest rarity fusion can ever produce) lives with the
// other village caps near the top: Village 2 made it its own cap, 14.

// ---------------------------------------------------------------------------
// Potion shelves (herbs and potions, 2026-10-31)
// ---------------------------------------------------------------------------

// Modul: three shelves, one per potion slot (0 rewards, 1 combat, 2
// gathering), on TargetSlotIndex - see PotionShelfTickCoordinator. The shelf
// is the potion's inventory once stocked: drinking takes from it on the tick,
// so nothing here can drink a potion that is still in the chest. The old
// ConsumeConsumableAsset path set the buff and took nothing; potions never use
// it.

/** Moves `quantity` of a potion from the chest onto its shelf. */
export function stockPotionShelf(slot: number, potionItemId: number, quantity: number): CommandOutcome {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return refuse('Pick a shelf.');
  if (!Number.isInteger(potionItemId) || potionItemId <= 0) return refuse('Pick a potion.');
  if (!Number.isInteger(quantity) || quantity <= 0) return refuse('Pick how many.');
  connection.send({
    Command: CommandType.StockPotionShelf,
    TargetSlotIndex: slot,
    ConsumableItemId: potionItemId,
    DepositQuantity: quantity,
  });
  return OK;
}

/** Takes the whole shelf back to the chest. */
export function unloadPotionShelf(slot: number): CommandOutcome {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return refuse('Pick a shelf.');
  connection.send({ Command: CommandType.StockPotionShelf, TargetSlotIndex: slot, DepositQuantity: 0 });
  return OK;
}

/**
 * Puts a different potion on a shelf that holds one: the held potions go back
 * to the chest, then `quantity` of the new one comes onto the shelf.
 *
 * Modul: A SWAP IS UNLOAD + STOCK, IN ORDER (2026-11-22). The server keeps one
 * kind of potion per shelf and refuses to stock a second kind on top
 * (PotionShelfTickCoordinator.HandleStock), and the screen used to hide every
 * other potion of the slot until the shelf was emptied by a quiet "Unload"
 * button - a player with Hunt elixirs shelved and Fortune draughts in the
 * chest reported that potions "could not be swapped". Both commands go down
 * one socket into the server's single FIFO command queue and both run on the
 * tick, so the unload has emptied the shelf when the stock is checked.
 */
export function swapPotionShelf(slot: number, potionItemId: number, quantity: number): CommandOutcome {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return refuse('Pick a shelf.');
  if (!Number.isInteger(potionItemId) || potionItemId <= 0) return refuse('Pick a potion.');
  if (!Number.isInteger(quantity) || quantity <= 0) return refuse('Pick how many.');
  connection.send({ Command: CommandType.StockPotionShelf, TargetSlotIndex: slot, DepositQuantity: 0 });
  return stockPotionShelf(slot, potionItemId, quantity);
}

/** Drinks the shelf's next potion; a running one in that slot is replaced. */
export function drinkPotion(slot: number): CommandOutcome {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return refuse('Pick a shelf.');
  connection.send({ Command: CommandType.DrinkPotion, TargetSlotIndex: slot });
  return OK;
}

/** Auto-drink: the next potion the tick the running one ends. */
export function setPotionAutoDrink(slot: number, on: boolean): CommandOutcome {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return refuse('Pick a shelf.');
  connection.send({ Command: CommandType.SetPotionAutoDrink, TargetSlotIndex: slot, IsBuy: on ? 1 : 0 });
  return OK;
}
