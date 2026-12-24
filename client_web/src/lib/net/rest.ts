// Modul: the REST surface, typed in one place.
//
// The Unity client grew 24 separate hand-written caches because it had no
// data-fetching library - each one its own timer, its own staleness rule and
// its own invalidation bug. The port plan's answer is TanStack Query, so this
// file is deliberately ONLY the typed fetchers and their query keys; caching,
// deduplication, retry and invalidation all belong to the query client and are
// never reimplemented here.

import { authedGet, authedPost, storedToken, AuthError } from './auth';
import { api } from './config';
import type { ChatHistoryRow } from '../stores/chatHistory';

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

// Centralised so an invalidation cannot miss a cache by spelling its key
// differently at the call site - the exact failure mode 24 hand-rolled caches
// kept producing.
export const queryKeys = {
  inventory: ['player', 'inventory'] as const,
  /** The stackable half only - see `fetchMaterials` for why it is separate. */
  materials: ['player', 'materials'] as const,
  /** The main character's worn pieces - see `fetchWorn`. */
  worn: ['player', 'worn'] as const,
  records: ['player', 'records'] as const,
  chestSettings: ['player', 'chestSettings'] as const,
  /** Task 79: where this player's gold went. */
  goldLedger: ['player', 'goldLedger'] as const,
  statistics: ['player', 'statistics'] as const,
  monsterLoot: (monsterId: number) => ['monsters', 'loot', monsterId] as const,
  /** Task 78: the hunting advisor, per character slot. */
  combatProjection: (slot: number) => ['combat', 'projection', slot] as const,
  fishingErrand: (slot: number) => ['character', 'fishing-errand', slot] as const,
  listingPreview: (slot: number, monsterId: number, orderId: number) =>
    ['combat', 'listingPreview', slot, monsterId, orderId] as const,
  gearPreview: (slot: number, monsterId: number, pieces: readonly number[]) =>
    ['combat', 'gearPreview', slot, monsterId, ...pieces] as const,
  characterStats: (slot: number) => ['character', 'stats', slot] as const,
  friends: ['social', 'friends'] as const,
  conversations: ['social', 'conversations'] as const,
  conversationHistory: (withPlayerId: number) =>
    ['social', 'conversations', withPlayerId] as const,
  onlineStats: ['stats', 'online'] as const,
  achievements: ['meta', 'achievements'] as const,
  villageNewcomers: ['village', 'newcomers'] as const,
  villageQuote: ['village', 'quote'] as const,
  villageBuilds: ['village', 'builds'] as const,
  villageStart: (slot: number) => ['village', 'start', slot] as const,
  villageLayout: ['village', 'layout'] as const,
  villageDecorations: ['village', 'decorations'] as const,
  loginBonus: ['meta', 'loginBonus'] as const,
  missions: ['meta', 'missions'] as const,
  chronicle: ['meta', 'chronicle'] as const,
  leaderboard: ['meta', 'leaderboard'] as const,
  guildLeaderboard: ['meta', 'leaderboard', 'guilds'] as const,
  botStanding: ['meta', 'leaderboard', 'bots'] as const,
  deepestBoard: ['meta', 'leaderboard', 'deepest'] as const,
  lifeRecordBoard: ['meta', 'leaderboard', 'lives'] as const,
  bloodlineWeekBoard: ['meta', 'leaderboard', 'bloodline'] as const,
  journey: ['player', 'journey'] as const,
  expeditions: ['player', 'expeditions'] as const,
  codex: ['meta', 'codex'] as const,
  metadata: ['meta', 'metadata'] as const,
  breedingRoster: ['meta', 'breeding'] as const,
  buildPresets: ['meta', 'buildPresets'] as const,
  /** The viewer's affix families and their tree boosts (phase 5.1). */
  affixFamilies: ['player', 'affix-families'] as const,
  traits: ['meta', 'traits'] as const,
  ancestorsHall: ['meta', 'ancestors'] as const,
  /** F2: the family tree. Read-only, so nothing invalidates it but a birth or a cull. */
  familySummary: ['meta', 'family', 'summary'] as const,
  familyFocus: (id: string, up: number, down: number) => ['meta', 'family', 'focus', id, up, down] as const,
  familyMembers: (filter: string) => ['meta', 'family', 'members', filter] as const,
  /** F3: the Head and the heir. Changed by this screen's own POSTs and by a rebirth. */
  household: ['meta', 'family', 'household'] as const,
  /** F4: one page of the chronicle timeline, by filter and cursor. */
  familyChronicle: (kind: FamilyChronicleFilter, cursor: string) => ['meta', 'family', 'chronicle', kind, cursor] as const,
  /** Task 88: what a rebirth would keep and take, right now. */
  rebirthPreview: ['meta', 'rebirth'] as const,
  /** Task 85: each fielded character's automation rules. */
  automationRules: ['player', 'automationRules'] as const,
  /** Task 83: the Workshop's commissions - catalogue, prices and the running order. */
  workshop: ['crafting', 'workshop'] as const,
  /** Crafted pieces waiting for the Masterwork keystone's choice. */
  masterwork: ['crafting', 'masterwork'] as const,
  /** Loot chests: the shelf of unopened chests and their published odds. */
  lootChests: ['player', 'lootChests'] as const,
  deeds: ['meta', 'deeds'] as const,
  /** Task 57: the collection log. */
  collection: ['player', 'collection'] as const,
  /** Task 56: rates, style and timeline. */
  insights: ['player', 'insights'] as const,
  breedingPreview: (a: string, b: string) => ['meta', 'breeding', 'preview', a, b] as const,
  villagerBreedingPreview: (heroId: string, newcomerId: number) =>
    ['meta', 'breeding', 'preview', 'village', heroId, newcomerId] as const,
  /** Prefix of every breeding advice: a birth, a rest or a new trait goal changes them all. */
  breedingAdviceAll: ['meta', 'breeding', 'advice'] as const,
  breedingAdvice: (purpose: string, traitId: number | null, heroId: string) =>
    ['meta', 'breeding', 'advice', purpose, traitId, heroId] as const,
  storeCatalog: ['shop', 'catalog'] as const,
  raceMastery: ['meta', 'raceMastery'] as const,
  guilds: ['social', 'guilds'] as const,
  guildRoster: ['social', 'guild', 'roster'] as const,
  guildApplications: ['social', 'guild', 'applications'] as const,
  guildLeavePreview: ['social', 'guild', 'leavePreview'] as const,
  playerNames: (ids: number[]) => ['social', 'names', ids.join(',')] as const,
  /** Another player's profile - see `fetchPlayerProfile`. */
  playerProfile: (playerId: number) => ['social', 'profile', playerId] as const,
  /** A guild seen from outside - see `fetchGuildView`. */
  guildView: (guildId: number) => ['social', 'guildView', guildId] as const,
  forge: ['player', 'forge'] as const,
  recipes: ['crafting', 'recipes'] as const,
  market: (baseItemId: string, qualityTier: number, pageIndex: number) =>
    ['market', 'listings', baseItemId, qualityTier, pageIndex] as const,
  /** Task 102: the player's own open orders, both sides. */
  marketMine: ['market', 'mine'] as const,
  mailbox: ['player', 'mailbox'] as const,
  guildLogistics: ['social', 'guild', 'logistics'] as const,
  guildDepot: ['social', 'guild', 'depot'] as const,
  guildShardMatch: ['social', 'guild', 'shardMatch'] as const,
  guildWarUnlock: ['social', 'guild', 'warUnlock'] as const,
  codexRegions: ['meta', 'codex', 'regions'] as const,
  /** What the codex gives now, and what an hour of this character's fights adds. */
  codexPlan: (slot: number) => ['meta', 'codex', 'plan', slot] as const,
  lootOdds: ['player', 'lootOdds'] as const,
  storefront: ['shop', 'storefront'] as const,
};

// ---------------------------------------------------------------------------
// /api/v1/player/inventory
// ---------------------------------------------------------------------------

/** Affix magnitudes are whole points for flat affixes, tenths of a percent otherwise. */
export type AffixMap = Record<string, number>;

export interface InventoryEquipment {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  IsEquipped: boolean;
  /** Which character slot (0-2) wears this, or -1 if it is merely carried. */
  EquippedByCharacterSlot: number;
  /** Which of the seven equipment slots it is worn in, or -1. Sent by the
   *  server rather than re-derived from the BaseItemId: the two disagreed for
   *  four of the seven pieces, so a fully equipped character rendered three
   *  filled slots and four empty ones. */
  EquippedInSlotIndex: number;
  /** Kept through a rebirth: the region this life must kill in before it can be worn. 0/absent = no lock. */
  VaultLockRegion?: number;
  Affixes: AffixMap;
  IsAffixLocked: boolean;
  /** What the chest pays for it - VillageChestEngine.ValueEquipment, the
   *  function the sale itself pays with. Never recompute it here. */
  SellValueGold: number;
}

export interface InventoryStack {
  ItemId: string;
  /** How many the player has. One store - see InventoryStackResponse. */
  Quantity: number;
  /** What ONE sells for, by the server's own sale rule. 0 = the chest pays
   *  nothing for it (gathering slugs with no catalogue entry, gold). */
  UnitSellValueGold: number;
}

/** Combat rating for ONE roster character, computed server-side from that
 *  character's own gear. StateUpdate's PlayerAccuracyRating/PlayerArmorRating/
 *  PlayerBlockStrengthPct are the ACTIVE character's only - this is the only
 *  place slot 2 and slot 3's own numbers exist at all. */
export interface RosterCombatStats {
  SlotIndex: number;
  Accuracy: number;
  Armor: number;
  BlockPct: number;
  /** Every worn armour set with two or more pieces, AS THE SERVER PAYS IT
   *  (task 63). Never recompute these numbers on the client. */
  ActiveSets?: ActiveArmourSet[];
}

export interface ActiveArmourSet {
  SetId: number;
  Family: string;
  /** Light family = damage bonus; heavy family = armour bonus. */
  Offensive: boolean;
  Pieces: number;
  /** 1, 2 or 3 - reached at 2, 3 and 5 pieces. */
  Tier: number;
  /** Pieces needed for the next tier, 0 at the top. */
  NextTierPieces: number;
  /** Average rarity of the pieces against Rare, clamped 0.4..2. */
  QualityScale: number;
  DamagePct: number;
  ArmorPct: number;
  Burn: boolean;
  Thorns: boolean;
  DamageCap: boolean;
}

export interface InventorySnapshot {
  BackpackSlotsUsed: number;
  MaxStackQuantity: number;
  Equipment: InventoryEquipment[];
  Stacks: InventoryStack[];
  RosterCombatStats: RosterCombatStats[];
  /** The highest region this life has killed in - what VaultLockRegion is held against. */
  LifeHighestRegion?: number;
}

export function fetchInventory(): Promise<InventorySnapshot> {
  return authedGet<InventorySnapshot>('/api/v1/player/inventory');
}

export interface WornPiece {
  InstanceId: number;
  BaseItemId: string;
  QualityTier: number;
  /** 0-10: the eight combat slots, then Axe, Pickaxe, Rod. */
  SlotIndex: number;
  /** Each affix's rarity, 1 Common .. 5 Legendary (the boss wall counts them). */
  AffixRarities?: number[];
}

/**
 * What the MAIN character wears - the character a Wear with no target dresses.
 * At most eleven rows; the loot list compares a drop against it without
 * pulling the whole inventory (task 49).
 */
export function fetchWorn(characterId?: unknown): Promise<{ Pieces: WornPiece[] }> {
  // A string names whose gear (the fighter's, for a drop - 2026-10-08); a
  // TanStack query context passed as `queryFn: fetchWorn` is not one.
  const who = typeof characterId === 'string' && characterId ? `?characterId=${encodeURIComponent(characterId)}` : '';
  return authedGet<{ Pieces: WornPiece[] }>(`/api/v1/player/worn${who}`);
}

/** Task 51: the durable personal records (the hit and boss times also ride StateUpdate). */
export interface PersonalRecordsView {
  BestHit: number;
  /** Tenths of a second per region boss, 1-5; 0 = never killed. */
  BossBestKillTenths: number[];
  BestDropTier: number;
  BestDropBaseId: string | null;
  BestDropAtUtc: string | null;
  DelveDeepestFloor: number;
}

export function fetchRecords(): Promise<PersonalRecordsView> {
  return authedGet<PersonalRecordsView>('/api/v1/player/records');
}

/** Just the stackable half of the chest - see `fetchMaterials`. */
export interface MaterialsSnapshot {
  Stacks: InventoryStack[];
  /** Fish that count as more than one in a ration, by BaseId; absent means one. */
  RationMeals?: Record<string, number>;
}

/**
 * The material stacks and nothing else.
 *
 * Modul: THE LARDER WAS DOWNLOADING MEGABYTES TO COUNT FISH.
 *
 * `fetchInventory` answers three questions in one blob - equipment, stacks and
 * per-character combat ratings - and the screens that count stock (the Larder,
 * the guild deposit; Boosts too, until it was deleted) read only `Stacks`,
 * which is 63 rows on the live database. They were
 * pulling the equipment list to get there, and on a long-played account that
 * list is 17,836 rows and 3.2 MB. Every command result invalidates the query,
 * so it was not once per visit either.
 *
 * A separate key as well as a separate route, deliberately: sharing
 * `queryKeys.inventory` would make the two overwrite each other's cache entry
 * with differently-shaped data. Both are invalidated by the same events, which
 * is what `invalidateOwnedItems` (net/queryClient) is for - a screen that invalidates
 * one and reads the other is the drift this centralisation exists to stop.
 */
export function fetchMaterials(): Promise<MaterialsSnapshot> {
  return authedGet<MaterialsSnapshot>('/api/v1/player/materials');
}

// ---------------------------------------------------------------------------
// /api/v1/chest - bulk cleanup and the auto-salvage setting
// ---------------------------------------------------------------------------

export interface ChestBulkResult {
  Success: boolean;
  RemovedCount: number;
  GoldGained: number;
  /** Pieces inside the band that were kept because a character wears them. */
  SkippedWornCount: number;
}

/**
 * Sells or bins every carried piece at or below a rarity, in one call.
 *
 * Modul: the chest had no drain. Loot lands on 15% of kills and the only
 * removal the game offered was a per-item button - so the table grew without
 * bound until the screen that would have cleared it was too slow to open. The
 * per-item endpoint cannot be the remedy: seventeen thousand round trips is
 * not a remedy.
 */
export function bulkClearChest(
  maxQualityTier: number,
  sell: boolean,
  /** Only these regions' gear (1-5); omitted = every region. */
  regions?: number[],
): Promise<ChestBulkResult | null> {
  return authedPost<ChestBulkResult>(
    sell ? '/api/v1/chest/bulk-sell' : '/api/v1/chest/bulk-discard',
    regions && regions.length > 0 ? { maxQualityTier, regions } : { maxQualityTier },
  );
}

/** Sweepable pieces by region and rarity - the big-inventory prompt's numbers, without the rows. */
export interface ChestSummary {
  Total: number;
  Sweepable: { Region: number; QualityTier: number; Count: number }[];
  ApproxInventoryBytes: number;
  MaxSweepableQualityTier: number;
}

export function fetchChestSummary(): Promise<ChestSummary> {
  return authedGet<ChestSummary>('/api/v1/chest/summary');
}

export interface ChestSettings {
  /** 0 is off. A drop at or below this tier is sold on the way in. */
  AutoSalvageBelowTier: number;
  /**
   * One floor per region, region 1 first (task 81). 0 is no rule. A region's
   * floor can only RAISE AutoSalvageBelowTier - the server takes the larger.
   */
  AutoSalvageRegionTiers: number[];
  /** The server's own ceiling, so the dropdown cannot offer what it refuses. */
  MaxSweepableQualityTier: number;
}

export function fetchChestSettings(): Promise<ChestSettings> {
  return authedGet<ChestSettings>('/api/v1/chest/settings');
}

/** Omitting `regionTiers` leaves the stored region rules as they are. */
export function saveChestSettings(
  autoSalvageBelowTier: number,
  regionTiers?: number[],
): Promise<ChestSettings | null> {
  return authedPost<ChestSettings>('/api/v1/chest/settings', {
    AutoSalvageBelowTier: autoSalvageBelowTier,
    ...(regionTiers ? { AutoSalvageRegionTiers: regionTiers } : {}),
  });
}

// ---------------------------------------------------------------------------
// /api/v1/player/email-consent
// ---------------------------------------------------------------------------

/** Whether this player has asked to receive notification email, and whether
 *  the account has an address to send to at all (a guest does not). */
export interface EmailConsent {
  Consented: boolean;
  HasEmailAddress: boolean;
  /** N4: a pure guest, offered "keep your game" in Settings. */
  CanClaimGuest?: boolean;
}

export function fetchEmailConsent(): Promise<EmailConsent> {
  return authedGet<EmailConsent>('/api/v1/player/email-consent');
}

/** Opt in or out. The server refuses consent on an account with no address,
 *  rather than arming a notifier that could never send. */
export function setEmailConsent(consented: boolean): Promise<EmailConsent | null> {
  return authedPost<EmailConsent>('/api/v1/player/email-consent', { Consented: consented });
}

// ---------------------------------------------------------------------------
// /api/v1/player/onboarding-seen
// ---------------------------------------------------------------------------

export interface OnboardingSeenState {
  Seen: string[];
  /**
   * False for an account that has never been baselined on ANY device. Empty
   * and absent are different answers: empty means "teach everything as it
   * arrives", absent means "this player may have been at it for weeks, mark
   * what is already true as read". See stores/tutorialSeen.ts.
   */
  HasRecord: boolean;
}

export function fetchOnboardingSeen(): Promise<OnboardingSeenState> {
  return authedGet<OnboardingSeenState>('/api/v1/player/onboarding-seen');
}

/** Replaces the whole set. The client is the only thing that merges - see the
 *  handler's own note on why there is no append. */
export function saveOnboardingSeen(seen: readonly string[]): Promise<OnboardingSeenState | null> {
  return authedPost<OnboardingSeenState>('/api/v1/player/onboarding-seen', { Seen: [...seen] });
}

// ---------------------------------------------------------------------------
// /api/v1/player/statistics
// ---------------------------------------------------------------------------

export interface PlayerStatistics {
  Level: number;
  Xp: number;
  Gold: number;
  PremiumDiamonds: number;
  LoginStreakDays: number;
  AchievementsClaimedCount: number;
  RegionsCompletedCount: number;
  CharacterCount: number;
  AvailableSkillPoints: number;
  GuildName: string;
  TotalKills: number;
  BossesSlain: number;
  TotalItemsCrafted: number;
  TotalDeaths: number;
  TotalPlayTimeSeconds: number;
}

export function fetchStatistics(): Promise<PlayerStatistics> {
  return authedGet<PlayerStatistics>('/api/v1/player/statistics');
}

export interface OnlineStats {
  OnlineCount: number;
}

// Modul: THROUGH authedGet, LIKE EVERY OTHER CALL. This was a bare relative
// `fetch('/api/v1/stats/online')`, which asks the PAGE's origin - the same
// host as the API behind Caddy on the web, but Vite on a dev box and the
// bundled files inside the phone app, both of which answer with HTML. The
// count therefore read 0 everywhere but the website (found in task 71, when
// the chat handle's "nobody online" state depended on it loading at all).
export function fetchOnlineStats(): Promise<OnlineStats> {
  return authedGet<OnlineStats>('/api/v1/stats/online');
}

// ---------------------------------------------------------------------------
// /api/v1/crafting/recipes
// ---------------------------------------------------------------------------

/**
 * `Mat1CurrentStock` / `Mat2CurrentStock` are the UNIFIED backpack+stash
 * balance - exactly what a craft will actually spend - so an affordable-looking
 * recipe really is affordable. Reporting one tier while spending from two is
 * the bug this shape exists to prevent.
 */
export interface CraftingRecipe {
  ResultItemId: number;
  ResultBaseItemId: string;
  ProfessionType: number;
  RequiredLevel: number;
  CraftingTimeMs: number;
  Mat1Id: number;
  Mat1BaseItemId: string;
  Mat1Count: number;
  Mat1CurrentStock: number;
  Mat2Id: number;
  Mat2BaseItemId: string;
  Mat2Count: number;
  Mat2CurrentStock: number;
}

export interface CraftingRecipeSnapshot {
  PlayerLevel: number;
  Recipes: CraftingRecipe[];
}

export function fetchRecipes(): Promise<CraftingRecipeSnapshot> {
  return authedGet<CraftingRecipeSnapshot>('/api/v1/crafting/recipes');
}

// ---------------------------------------------------------------------------
// /api/v1/chat/recent  (task 110e)
//
// The newest world, News and own-guild lines, oldest first, so a sign-in does
// not open on an empty channel. Merged into the live log by
// stores/chatHistory.ts, which owns the dedupe against live arrivals.
// ---------------------------------------------------------------------------

export function fetchChatHistory(): Promise<ChatHistoryRow[]> {
  return authedGet<ChatHistoryRow[]>('/api/v1/chat/recent');
}

// ---------------------------------------------------------------------------
// /api/v1/conversations/*
//
// Modul: the DURABLE half of private chat. The WebSocket still delivers a
// whisper the moment it is sent; these read what was said, which it never
// could - chat was Redis fan-out with nothing written down, so history did not
// exist and a message to an offline player was dropped outright.
//
// Deliberately REST rather than wire: every packet is demultiplexed by exact
// byte size and the state packet is near its ceiling, so a paged list belongs
// on HTTP beside the friends list and the mailbox.
// ---------------------------------------------------------------------------

export interface ConversationSummary {
  PlayerId: number;
  Username: string;
  LastMessage: string;
  LastMessageAtEpochMs: number;
  LastMessageWasMine: boolean;
  UnreadCount: number;
  IsOnline: boolean;
}

export interface ConversationMessage {
  Id: number;
  SenderPlayerId: number;
  Mine: boolean;
  MessageText: string;
  SentAtEpochMs: number;
  Read: boolean;
}

/** Everyone this player has exchanged messages with, newest thread first. */
export function fetchConversations(): Promise<ConversationSummary[]> {
  return authedGet<ConversationSummary[]>('/api/v1/conversations/list');
}

/** One thread, oldest-first. `before` pages backwards by timestamp. */
export function fetchConversationHistory(
  withPlayerId: number,
  before?: number,
): Promise<ConversationMessage[]> {
  const suffix = before ? `&before=${before}` : '';
  return authedGet<ConversationMessage[]>(
    `/api/v1/conversations/history?withPlayerId=${withPlayerId}${suffix}`,
  );
}

/** Marks everything RECEIVED in one thread as read. Only ever affects your own incoming rows. */
export function markConversationRead(withPlayerId: number): Promise<void> {
  return authedPost<void>('/api/v1/conversations/read', { withPlayerId }).then(() => {});
}

// ---------------------------------------------------------------------------
// /api/v1/forge/inventory
// ---------------------------------------------------------------------------

export interface ForgeEquipment {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  IsAffixLocked: boolean;
  /** Worn by any of the player's characters (task 100). */
  IsEquipped?: boolean;
  /** Which character slot (0-2) wears it, or -1. */
  EquippedByCharacterSlot?: number;
  /** Which of the eleven equipment slots it is worn in, or -1. */
  EquippedInSlotIndex?: number;
  /** What one reroll / one Refine of this piece costs - the engine's own price
   *  (AffixRerollEngine.GoldCostFor: region x item rarity, 2026-11-03). */
  RerollGoldCost?: number;
  RefineGoldCost?: number;
  /** One reroll's price after a fusion raises this piece a rarity; absent when
   *  it is not dearer than now (AffixRerollEngine.DearerGoldCostAfterFusion). */
  RerollGoldCostAfterFusion?: number;
  Affixes: AffixMap;
}

export interface ForgeRecipe {
  RecipeId: number;
  ResultBaseItemId: string;
  TierIndex: number;
  MaterialName: string;
  MaterialCost: number;
  CurrentMaterialStock: number;
}

export interface ForgeSnapshot {
  OwnedEquipment: ForgeEquipment[];
  Recipes: ForgeRecipe[];
}

/** One affix family: which affixes are in it and how much the viewer's tree boosts them (phase 5.1). */
export interface AffixFamilyInfo {
  Key: string;
  Name: string;
  /** The tree column whose Affinity node boosts it. */
  Column: string;
  /** Tenths of a percent: 100 = the affixes are 10% stronger. */
  BoostTenths: number;
  AffixIds: string[];
}

export function fetchAffixFamilies(): Promise<AffixFamilyInfo[]> {
  return authedGet<{ Families: AffixFamilyInfo[] }>('/api/v1/skilltree/families').then((r) => r.Families);
}

export function fetchForge(): Promise<ForgeSnapshot> {
  return authedGet<ForgeSnapshot>('/api/v1/forge/inventory');
}

/**
 * Task 69: what fusing a whole stack up to a rarity would do, computed by the
 * same planner and fee the fusion itself uses (ForgeSplicingEngine.PlanStack),
 * so the screen never quotes one price and the anvil charges another.
 */
export interface ForgeStackPreview {
  BaseItemId: string;
  FromTier: number;
  /** The requested tier clamped to the Forge level and the top of the ladder. */
  CeilingTier: number;
  ForgeLevel: number;
  TotalFusions: number;
  GoldCost: number;
  GoldAvailable: number;
  StoppedByGold: boolean;
  StoppedByCap: boolean;
  /** Pieces per tier afterwards; at the ceiling it counts only what was made. */
  Result: { Tier: number; Count: number }[];
}

export function fetchForgeStackPreview(itemId: number, toTier: number): Promise<ForgeStackPreview> {
  return authedGet<ForgeStackPreview>(`/api/v1/forge/stack-preview?item=${itemId}&to=${toTier}`);
}

// ---------------------------------------------------------------------------
// /api/v1/market/listings
// ---------------------------------------------------------------------------

export interface MarketListing {
  OrderId: number;
  BaseItemId: string;
  QualityTier: number;
  Price: number;
  CreatedAtEpoch: number;
  /** What the piece carries; absent from a server older than 1.157.0. */
  Affixes?: AffixMap;
}

export interface MarketBrowseFilters {
  /** Substring, not an exact id. Empty means every item. */
  baseItemId?: string;
  /** Equipment slot indices to include. Empty or omitted means every slot. */
  slotIndexes?: number[];
  /** Exact items: the pieces a set still needs. */
  baseItemIds?: readonly string[];
  /** Region tiers 1-5 (the LOCATION the gear belongs to, not its rarity). */
  tiers?: number[];
  minQualityTier?: number;
  maxQualityTier?: number;
  sortBy?: 'price' | 'rarity' | 'name';
  descending?: boolean;
  pageIndex?: number;
  pageSize?: number;
}

export interface MarketBrowsePage {
  Listings: MarketListing[];
  TotalCount: number;
  PageIndex: number;
  PageSize: number;
}

/**
 * Every filter is optional. The endpoint used to 400 without an exact
 * BaseItemId AND match QualityTier exactly, so the only question a player could
 * ask was "is this precise item at this precise rarity for sale" - which nobody
 * can ask about a marketplace they have never seen. No filters returns the
 * whole book, paginated.
 */
export function fetchMarketListings(filters: MarketBrowseFilters = {}): Promise<MarketBrowsePage> {
  const query = new URLSearchParams({
    baseItemId: filters.baseItemId ?? '',
    slotIndexes: (filters.slotIndexes ?? []).join(','),
    tiers: (filters.tiers ?? []).join(','),
    minQualityTier: String(filters.minQualityTier ?? 0),
    maxQualityTier: String(filters.maxQualityTier ?? 13),
    sortBy: filters.sortBy ?? 'price',
    descending: filters.descending ? '1' : '0',
    pageIndex: String(filters.pageIndex ?? 0),
    pageSize: String(filters.pageSize ?? 24),
  });
  if (filters.baseItemIds?.length) query.set('baseItemIds', filters.baseItemIds.join(','));
  return authedGet<MarketBrowsePage>(`/api/v1/market/listings?${query}`);
}

/**
 * Task 102: one of the player's own open orders. A "SELL" row is a listing
 * (or a sell limit order) of a piece they own; a "BUY" row is a resting buy
 * order whose gold is in escrow, and QualityTier 0 on it means any quality.
 */
export interface MarketOwnOrder {
  OrderId: number;
  OrderType: 'SELL' | 'BUY';
  BaseItemId: string;
  QualityTier: number;
  Price: number;
  CreatedAtEpoch: number;
}

/** Newest first, at most 200 (MarketOrderBookEngine.MaxOwnOrders). */
export function fetchMyMarketOrders(): Promise<MarketOwnOrder[]> {
  return authedGet<MarketOwnOrder[]>('/api/v1/market/mine');
}

/** MarketCancelResult, by name. */
export type MarketCancelResult = 'Ok' | 'Sold' | 'Gone' | 'NotYours' | 'Unsupported';

export interface MarketCancelResponse {
  Result: MarketCancelResult;
  /** The chest row the piece came back as - a NEW id, the listed copy's is gone. */
  ReturnedEquipmentId: number | null;
  /** A buy order's escrowed gold, returned to the row. */
  RefundedGold: number;
}

/** What the player reads when a cancel is refused. Keyed by the server's own names. */
export const MARKET_CANCEL_SENTENCES: Record<MarketCancelResult, string> = {
  Ok: 'Order cancelled.',
  Sold: 'Too late - that listing has just sold.',
  Gone: 'That order is no longer open. It was already filled or cancelled.',
  NotYours: 'That order is not yours to cancel.',
  Unsupported: 'That order cannot be cancelled here.',
};

/**
 * Takes one of the player's own open orders off the book. A refusal answers
 * 200 with its Result; a SELL comes back to the chest, a BUY's gold to the purse.
 */
export function cancelMyMarketOrder(orderId: number): Promise<MarketCancelResponse | null> {
  return authedPost<MarketCancelResponse>('/api/v1/market/cancel', { OrderId: orderId });
}

export interface MarketPricePoint {
  Epoch: number;
  Price: number;
}

export interface MarketPriceHistory {
  BaseItemId: string;
  QualityTier: number;
  LastPrice: number;
  TradeCount: number;
  AveragePrice: number;
  LowPrice: number;
  HighPrice: number;
  /** Null where nothing traded before that window opened - "unknown", not "unchanged". */
  ChangeDayPct: number | null;
  ChangeWeekPct: number | null;
  ChangeMonthPct: number | null;
  /** Oldest first, ready to plot. */
  Points: MarketPricePoint[];
  /** The seller's own wealth-scaled burn and their guild's cut, both percent. */
  FeePct: number;
  GuildTaxPct: number;
}

/**
 * What this item has actually been selling for, over the last thirty days.
 *
 * Reads the trade archive, which has recorded every completed sale with a
 * timestamp since the market shipped - so the history is real from the first
 * request rather than starting to accumulate from today.
 */
export function fetchMarketPriceHistory(baseItemId: string, qualityTier: number): Promise<MarketPriceHistory> {
  const query = new URLSearchParams({ baseItemId, qualityTier: String(qualityTier) });
  return authedGet<MarketPriceHistory>(`/api/v1/market/history?${query}`);
}

// ---------------------------------------------------------------------------
// Social
// ---------------------------------------------------------------------------

export interface FriendEntry {
  PlayerId: number;
  Username: string;
  Level: number;
  IsBlocked: boolean;
  IsOnline: boolean;
}

export function fetchFriends(): Promise<FriendEntry[]> {
  return authedGet<FriendEntry[]>('/api/v1/friends/list');
}

/** Username to numeric id. The relationship commands take ids, not names. */
export function resolvePlayer(username: string): Promise<{ PlayerId: number }> {
  return authedGet<{ PlayerId: number }>(
    `/api/v1/players/resolve?username=${encodeURIComponent(username)}`,
  );
}

export interface PlayerName {
  PlayerId: number;
  Username: string;
}

/**
 * Batched on purpose. ResponseChatMessagePacket has no room for a name, so
 * every social surface carries a raw numeric SenderPlayerId - a chat log
 * resolves ONE request for every id it is displaying, not one per row.
 */
export function fetchPlayerNames(ids: number[]): Promise<PlayerName[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return authedGet<PlayerName[]>(`/api/v1/players/names?ids=${ids.join(',')}`);
}

export interface GuildDirectoryEntry {
  GuildId: number;
  Name: string;
  CurrentTier: number;
  ActiveMembers: number;
  MaxMembers: number;
  GuildMMR: number;
  TaxRatePct: number;
  /** Server-side JoinType; anything non-zero requires an application. */
  JoinType: number;
  MinApplicationLevel: number;
}

export function fetchGuilds(): Promise<GuildDirectoryEntry[]> {
  return authedGet<GuildDirectoryEntry[]>('/api/v1/guilds/list');
}

// Modul: the roster carries NO USERNAME - only PlayerId, Role,
// ContributionPoints and IsOnline. Names come from /api/v1/players/names, the
// same batched resolver chat uses, because the same constraint applies: this
// wire identifies players numerically and names are looked up separately.
export interface GuildMember {
  PlayerId: number;
  Role: number;
  ContributionPoints: number;
  IsOnline: boolean;
  /** What the VIEWER may do to this member - the server's permission table
   *  (GuildManagementEngine.MayAssign and the caps), so the client never
   *  mirrors it. Absent from an older server: treat as false. */
  CanPromote?: boolean;
  CanDemote?: boolean;
  CanKick?: boolean;
  CanTransfer?: boolean;
}

// ---------------------------------------------------------------------------
// /api/v1/players/profile, /api/v1/guilds/view (2026-10-02)
// ---------------------------------------------------------------------------

// Modul: REST DTOs, mirrored by hand like every other shape in this file - the
// generated protocol covers the WebSocket packets only. The server side is
// Domain/Social/PublicProfiles.cs; nothing private (gold, diamonds, treasury,
// depot, per-member contribution) is on either shape, by design.

export interface ProfilePiece {
  SlotIndex: number;
  InstanceId: number;
  BaseItemId: string;
  QualityTier: number;
  Affixes: AffixMap;
}

export interface ProfileCharacter {
  Name: string;
  SlotIndex: number;
  IsMain: boolean;
  IsFemale: boolean;
  AgePhase: number;
  /** "Fighting", "Woodcutting", "Mining", "Fishing", "Crafting" or "Idle". */
  Activity: string;
  Worn: ProfilePiece[];
  /** The pets following this character, by slot - PetRegistry's names and words. */
  Pets: ProfilePet[];
}

export interface ProfilePet {
  Slot: number;
  PetId: string;
  Name: string;
  Art: string;
  Bonuses: string[];
}

export interface ProfileStats {
  TotalKills: number;
  BossesSlain: number;
  RegionsCompleted: number;
  AchievementsClaimed: number;
  TotalPlayTimeSeconds: number;
  TotalItemsCrafted: number;
  TotalDeaths: number;
  RebirthCount: number;
  DelveDeepestFloor: number;
  BestHit: number;
  BestDropTier: number;
  BestDropBaseId: string | null;
  BestSeasonRank: number;
  SealsEarned: number;
  WoodcuttingMasteryLevel: number;
  MiningMasteryLevel: number;
  FishingMasteryLevel: number;
}

export interface PlayerProfile {
  PlayerId: number;
  Username: string;
  /** The worn title's display name, resolved by the server, or null. */
  ActiveTitle: string | null;
  Level: number;
  LastLogoutTimestamp: number;
  IsOnline: boolean;
  Guild: { GuildId: number; Name: string; Tier: number; Role: number } | null;
  /** The main character first, then up to four others who wear something. */
  Characters: ProfileCharacter[];
  MoreEquippedCharacters: number;
  Stats: ProfileStats;
}

export function fetchPlayerProfile(playerId: number): Promise<PlayerProfile> {
  return authedGet<PlayerProfile>(`/api/v1/players/profile?id=${playerId}`);
}

export interface GuildViewMember {
  PlayerId: number;
  Username: string;
  Level: number;
  Role: number;
  IsOnline: boolean;
}

export interface GuildView {
  GuildId: number;
  Name: string;
  Tier: number;
  ActiveMembers: number;
  MaxMembers: number;
  Rating: number;
  /** Position on the guild board's own order (tier, then rating). */
  Rank: number;
  TaxRatePct: number;
  JoinType: number;
  MinApplicationLevel: number;
  MiningMonolithLevel: number;
  WoodcuttingMonolithLevel: number;
  WeeklyPoints: number;
  ViewerIsMember: boolean;
  ActiveBuffs: { BuffType: string; Tier: number; ExpiresAtEpoch: number }[];
  Members: GuildViewMember[];
}

export function fetchGuildView(guildId: number): Promise<GuildView> {
  return authedGet<GuildView>(`/api/v1/guilds/view?id=${guildId}`);
}

export function fetchGuildRoster(): Promise<GuildMember[]> {
  return authedGet<GuildMember[]>('/api/v1/guild/roster');
}

// ---------------------------------------------------------------------------
// /api/v1/guilds/leave-preview, /api/v1/guilds/leave (task 94)
// ---------------------------------------------------------------------------

/**
 * What leaving would do, from the server's own succession rule - the confirm
 * names the next leader from THIS, never from re-sorting the roster here, so
 * the promise and the outcome cannot disagree.
 */
export interface GuildLeavePreview {
  InGuild: boolean;
  IsLeader: boolean;
  ClosesGuild: boolean;
  /** 0 unless a leader is leaving a guild with others still in it. */
  SuccessorPlayerId: number;
  RemainingMembers: number;
}

export function fetchGuildLeavePreview(): Promise<GuildLeavePreview> {
  return authedGet<GuildLeavePreview>('/api/v1/guilds/leave-preview');
}

export interface GuildLeaveResult {
  Left: boolean;
  ClosedGuild: boolean;
  SuccessorPlayerId: number;
  Reason: string;
}

// Modul: not authedPost - that throws on any non-2xx and drops the body, and a
// refused leave (409) carries the reason the player has to be shown.
export async function leaveGuild(): Promise<GuildLeaveResult> {
  const token = storedToken();
  if (!token) throw new AuthError('not signed in', 401);
  const response = await fetch(api('/api/v1/guilds/leave'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const body = (await response.json().catch(() => null)) as Partial<GuildLeaveResult> | null;
  if (!response.ok && response.status !== 409) {
    throw new AuthError(`POST /api/v1/guilds/leave failed (HTTP ${response.status})`, response.status);
  }
  return {
    Left: response.ok && body?.Left === true,
    ClosedGuild: body?.ClosedGuild === true,
    SuccessorPlayerId: Number(body?.SuccessorPlayerId ?? 0),
    Reason: body?.Reason ?? '',
  };
}

export interface GuildApplication {
  Id: number;
  PlayerId: number;
  Username: string;
  ApplicantLevel: number;
  CreatedAtEpoch: number;
}

/** Leader-only; returns an empty list for anyone else rather than a 403. */
export function fetchGuildApplications(): Promise<GuildApplication[]> {
  return authedGet<GuildApplication[]>('/api/v1/guild/applications/pending');
}

/**
 * Approve or reject a pending application.
 *
 * `Success: false` is a NORMAL answer, not an error - ApproveApplicationAsync
 * returns it when the caller is not the leader, when the guild is full, or
 * when the application was already handled by someone else. The HTTP status is
 * 200 in every one of those cases, so a caller that only checks the status
 * reports a rejection as a success.
 *
 * The request property is `applicationId` in CAMEL CASE while the response
 * DTO is PascalCase, and the two support/billing endpoints nearby use
 * PascalCase for their requests. There is no rule to infer here - each body
 * shape was read off its own handler, and a plausible-looking PascalCase
 * `ApplicationId` gets a 400 with no hint as to why.
 */
export interface GuildApplicationActionResult {
  Success: boolean;
}

export function approveGuildApplication(applicationId: number): Promise<GuildApplicationActionResult | null> {
  return authedPost<GuildApplicationActionResult>('/api/v1/guild/applications/approve', {
    applicationId,
  });
}

export function rejectGuildApplication(applicationId: number): Promise<GuildApplicationActionResult | null> {
  return authedPost<GuildApplicationActionResult>('/api/v1/guild/applications/reject', {
    applicationId,
  });
}

export async function kickGuildMember(targetPlayerId: number): Promise<void> {
  await authedPost('/api/v1/guilds/kick', { targetPlayerId });
}

export async function promoteGuildMember(targetPlayerId: number): Promise<void> {
  await authedPost('/api/v1/guilds/promote', { targetPlayerId });
}

export async function demoteGuildMember(targetPlayerId: number): Promise<void> {
  await authedPost('/api/v1/guilds/demote', { targetPlayerId });
}

/** The Chieftain hands the guild to another member (2026-11-03). */
export async function transferGuildLeadership(targetPlayerId: number): Promise<void> {
  await authedPost('/api/v1/guilds/transfer', { targetPlayerId });
}

// ---------------------------------------------------------------------------
// /api/v1/guild/logistics/snapshot
// ---------------------------------------------------------------------------

/**
 * The guild depot's per-material stock against its requirement.
 *
 * NEVER APPEND A QUERY STRING TO THIS URL. The handler treats ANY query as
 * tampering: it calls ForceDisconnect on the player's live WebSocket session
 * and answers 403. So a harmless-looking cache-buster (`?t=${Date.now()}`) -
 * the reflex fix when a snapshot looks stale - drops the player out of the
 * game. The storefront endpoint below behaves identically, via
 * ValidateStorefrontQuery.
 *
 * A player with no guild gets 200 and an empty list, not an error, so there is
 * nothing to gate on GuildId here.
 */
export interface GuildLogisticsEntry {
  MaterialId: number;
  CurrentStock: number;
  TargetRequirement: number;
}

export function fetchGuildLogistics(): Promise<GuildLogisticsEntry[]> {
  return authedGet<GuildLogisticsEntry[]>('/api/v1/guild/logistics/snapshot');
}

// ---------------------------------------------------------------------------
// /api/v1/guild/shard-match
// ---------------------------------------------------------------------------

/**
 * The cross-shard match this guild is committed to, or null.
 *
 * This exists for one reason: `SubmitShardAttack` is refused - BY
 * DISCONNECTING - when its TargetMatchUuid disagrees with the match the server
 * already has the player committed to, and that id lived only in the server's
 * tick state. Without this endpoint the only way to send the command was to
 * guess, so the web client shipped the screen with the button missing.
 *
 * Null is a NORMAL answer, not an error: no guild, or a guild with no running
 * match, both return 200 with a null body.
 */
export interface GuildShardMatch {
  MatchUuid: string;
  ActiveMatchMmr: number;
  GlobalNodeRemainingHp: number;
  /** False means this guild is defending rather than attacking. */
  IsAttacker: boolean;
}

export function fetchGuildShardMatch(): Promise<GuildShardMatch | null> {
  return authedGet<GuildShardMatch | null>('/api/v1/guild/shard-match');
}

// ---------------------------------------------------------------------------
// /api/v1/guild/war-unlock
// ---------------------------------------------------------------------------

/**
 * How far the game is from unlocking Guild Wars.
 *
 * Wars are locked behind a population floor (server: GuildWarUnlock) - enough
 * players at the leaderboard's level bar AND enough guilds with enough such
 * members. Once crossed the unlock is permanent, so `Unlocked` can be true
 * while the counts sit below the numbers.
 */
export interface GuildWarUnlock {
  Unlocked: boolean;
  QualifyingPlayers: number;
  RequiredPlayers: number;
  QualifyingGuilds: number;
  RequiredGuilds: number;
  RequiredMembersPerGuild: number;
  MinimumLevel: number;
}

export function fetchGuildWarUnlock(): Promise<GuildWarUnlock> {
  return authedGet<GuildWarUnlock>('/api/v1/guild/war-unlock');
}

// ---------------------------------------------------------------------------
// The village chest
// ---------------------------------------------------------------------------

/**
 * Selling or binning from the chest.
 *
 * `Success: false` arrives with HTTP 200 - the item was already gone, or the
 * quantity was nonsense. Reason names which. Same shape as the guild
 * application endpoints, and the same trap: a caller that only checks the
 * status reports a failure as a sale.
 */
export interface ChestActionResult {
  Success: boolean;
  GoldGained: number;
  Reason: string;
}

export function sellFromChest(target: { equipmentId: number } | { itemId: string; quantity: number }) {
  return authedPost<ChestActionResult>('/api/v1/chest/sell', target);
}

export function discardFromChest(target: { equipmentId: number } | { itemId: string; quantity: number }) {
  return authedPost<ChestActionResult>('/api/v1/chest/discard', target);
}

/**
 * The affix lock's result. `Locked` is the state the item ENDED in, not the
 * one that was asked for - the server toggles what it finds, so two clicks
 * racing cannot leave the screen showing whichever one lost.
 */
export interface ChestLockResult {
  Success: boolean;
  Locked: boolean;
  Reason: string;
}

/**
 * Locks or unlocks one item. A locked item cannot be rerolled, fused, sold,
 * binned, or taken by the bulk sweep.
 *
 * Modul: the lock was READ in ten places on the server and set by nothing, so
 * none of that code could ever run. This is the write side. What it protects
 * against is the sweep, which clears a whole rarity band in one call and had
 * no way to express "not that one".
 */
export function toggleChestLock(equipmentId: number) {
  return authedPost<ChestLockResult>('/api/v1/chest/lock', { equipmentId });
}

// ---------------------------------------------------------------------------
// /api/v1/mailbox/list
// ---------------------------------------------------------------------------

/**
 * Unclaimed mail. The server already filters out claimed and pending rows, so
 * everything returned here is actionable - there is no "read" state to model.
 *
 * `Id` is the MAIL ROW id and is what ClaimMailItem takes. BaseItemId is a
 * string identifier, not a numeric definition id, matching the inventory.
 */
export interface MailboxEntry {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  Quantity: number;
  GoldAttachment: number;
  /** Diamonds credited on claim - only the admin mail sends them. */
  DiamondAttachment: number;
  /** The attached title's display name and colour (resolved by the server), worn on claim. */
  TitleAttachment: string | null;
  TitleAttachmentColor: string | null;
  TitleAttachmentEffect?: string | null;
  HasEquipmentAttachment: boolean;
  SenderName: string | null;
  MessageText: string | null;
  /** Unix seconds. */
  ReceivedTimestamp: number;
}

export function fetchMailbox(): Promise<MailboxEntry[]> {
  return authedGet<MailboxEntry[]>('/api/v1/mailbox/list');
}

// ---------------------------------------------------------------------------
// Meta and progression
// ---------------------------------------------------------------------------

export interface AchievementEntry {
  AchievementId: number;
  /** AchievementMilestones.TitleFor - the server names them. */
  Title: string;
  Description: string;
  CurrentProgress: number;
  CompletedTier: number;
  NextTierTarget: number;
  NextTierReward: number;
  IsClaimed: boolean;
}

/**
 * The village gene pool: who lives there, and how many more will fit.
 *
 * The CAP comes from the server rather than being derived here, because
 * "11 / 14" is the number that makes the keep-or-turn-away decision legible
 * and mirroring VillagerArrivalRules.PopulationCapFor into TypeScript for one
 * label would be a tenth copy of a server rule.
 */
export interface VillageNewcomer {
  Id: number;
  /** Derived from the row id on the server (FolkNameRegistry.ForNewcomer) - stable, never stored. */
  Name: string;
  RaceId: number;
  IsFemale: boolean;
  AptitudeStrength: number;
  AptitudeSkill: number;
  AptitudeEndurance: number;
  AptitudeFortune: number;
  ArrivedAtEpoch: number;
  IsElder: boolean;
  TraitMask: number;
}

/** Everything one Inn level decides (VillagerArrivalRules.EffectAt). */
export interface InnEffect {
  Level: number;
  IntervalSeconds: number;
  PopulationCap: number;
  AptitudeMin: number;
  AptitudeMax: number;
  TraitPercent: number;
  LegendaryTraits: boolean;
}

export interface VillageNewcomersSnapshot {
  InnLevel: number;
  PopulationCap: number;
  IntervalSeconds: number;
  /** Missing from an older server; InnNext is null at the highest level. */
  InnNow?: InnEffect;
  InnNext?: InnEffect | null;

  /**
   * What throwing a feast costs right now. Escalates 1.6x per recruitment
   * within a season off a counter only the server has, so this cannot be
   * computed client-side and a button that guessed would eventually quote the
   * wrong number.
   */
  RecruitCostGold: number;

  /** Why a feast is refused, or "" when it is not. Comes from the same
   * function the command itself runs, so a disabled button and a rolled-back
   * command can never disagree about why. */
  RecruitBlockedReason: string;

  /** How many take a place against PopulationCap: everybody but the elders
   * (VillageArrivalEngine.CountRoomTakersAsync). Sent rather than counted
   * here, so the tally and the feast refusal read one number. */
  Residents: number;

  Newcomers: VillageNewcomer[];
}

export function fetchVillageNewcomers(): Promise<VillageNewcomersSnapshot> {
  return authedGet<VillageNewcomersSnapshot>('/api/v1/village/newcomers');
}

/** One thing the next level of a building costs, and how much of it is held. */
export interface VillageQuoteLine {
  ItemId: string;
  Quantity: number;
  /** Backpack plus village stash. For gold, the durable balance - show the live one. */
  Held: number;
}

export interface VillageQuoteBuilding {
  BuildingId: number;
  CurrentLevel: number;
  /** VillageManagementEngine.MaxLevelFor with the player's Town Hall (Village 2). */
  MaxLevel: number;
  AbsoluteMaxLevel: number;
  /** How long the next level takes, in seconds. */
  UpgradeSeconds: number;
  Lines: VillageQuoteLine[];
}

/**
 * Modul: THE SERVER'S PRICE LIST (VillageManagementEngine.QuoteUpgrade), the
 * same lines the upgrade handler charges. The screen used to build its own from
 * a copied tier table, and the copy named ores the server does not charge.
 */
export function fetchVillageQuote(): Promise<{ Buildings: VillageQuoteBuilding[] }> {
  return authedGet<{ Buildings: VillageQuoteBuilding[] }>('/api/v1/village/quote');
}

/** The building to start next (server VillageStart): the first one, or the Warehouse once something is produced. BuildingId 0 for none. */
export interface VillageStartAdvice {
  BuildingId: number;
  Item?: string;
  PerHour?: number;
  RareItem?: string;
  RarePerHour?: number;
  /** The Warehouse only: what level 1 keeps of each material while away, and what it adds to the output. */
  Keeps?: number;
  BonusPercent?: number;
  /** How long this character gathers for what is still missing; 0 when it is held, or is not gathered. */
  Gather?: { ItemId: string; Seconds: number }[];
}

/** 0-based slot. 409 when there is no live session. */
export function fetchVillageStart(slot = 0): Promise<VillageStartAdvice> {
  return authedGet<VillageStartAdvice>(`/api/v1/village/start?slot=${slot}`);
}

/** An upgrade a builder is working on (VillageInfrastructures). */
export interface VillageActiveBuild {
  BuildingId: number;
  TargetLevel: number;
  CompletesAtEpoch: number;
  DurationSeconds: number;
}

/** A planned upgrade waiting for a builder; nothing is paid until one starts it. */
export interface VillageQueuedBuild {
  BuildingId: number;
  TargetLevel: number;
  QueuedAtEpoch: number;
}

export interface VillageBuilds {
  NowEpoch: number;
  Builders: number;
  /** The Town Hall level that adds a builder, or 0. */
  NextBuilderAtTownHall: number;
  QueueEnabled: boolean;
  QueueCapacity: number;
  Active: VillageActiveBuild[];
  Queue: VillageQueuedBuild[];
}

/**
 * Modul: WHAT THE BUILDERS ARE DOING (2026-12-07). Its own endpoint, not the
 * quote: the quote prices the next level of every building, this is what is
 * running and what is planned. The snapshot still carries one pending upgrade
 * for the in-tick completion; with more builders it is only the last of them.
 */
export function fetchVillageBuilds(): Promise<VillageBuilds> {
  return authedGet<VillageBuilds>('/api/v1/village/builds');
}

/** Refusal is null on success, or a reason code (queue_full, already_queued, maxed, upgrading, queue_disabled). */
export interface VillageQueueAnswer {
  Refusal: string | null;
  Builds: VillageBuilds;
}

export async function queueVillageBuild(buildingId: number): Promise<VillageQueueAnswer | null> {
  return authedPost<VillageQueueAnswer>('/api/v1/village/queue', { BuildingId: buildingId });
}

export async function unqueueVillageBuild(buildingId: number): Promise<VillageQueueAnswer | null> {
  return authedPost<VillageQueueAnswer>('/api/v1/village/queue/remove', { BuildingId: buildingId });
}

/** One building on the village map: top-left tile of a Size x Size footprint. */
export interface VillagePlacement {
  BuildingId: number;
  X: number;
  Y: number;
  Size: number;
}

export interface VillageLayoutView {
  GridSize: number;
  Buildings: VillagePlacement[];
}

/**
 * Modul: THE VILLAGE MAP (2026-12-07). Where each building stands is server
 * state (VillageLayout): the grid size and every footprint come from here, so
 * the client never keeps its own copy of either.
 */
export function fetchVillageLayout(): Promise<VillageLayoutView> {
  return authedGet<VillageLayoutView>('/api/v1/village/layout');
}

/** Refusal: null, or out_of_bounds / overlap / incomplete / unknown_building / duplicate. */
export interface VillageLayoutAnswer {
  Refusal: string | null;
  Layout: VillageLayoutView;
}

export async function saveVillageLayout(
  placements: { BuildingId: number; X: number; Y: number }[],
): Promise<VillageLayoutAnswer | null> {
  return authedPost<VillageLayoutAnswer>('/api/v1/village/layout', { Placements: placements });
}

// Modul: VILLAGE DECORATIONS (2026-12-08). The catalog and the player's
// pieces are both the server's (VillageDecorations): prices, Town Hall locks,
// limits and every placement are checked there. A piece with X null is in
// storage. Refusals answer 200 with a code and the view as it stands.
export interface DecorationKindView {
  Id: string;
  Name: string;
  Size: number;
  TownHall: number;
  Gold: number;
  Limit: number;
  Path: boolean;
  Owned: number;
  /** Set on an event decoration: earned or bought with event currency, never gold. */
  Event: DecorationEventView | null;
}
/** VillageDecorations.EventDecoration as the view serves it. Source 1 = event shop, 2 = milestone. */
export interface DecorationEventView {
  Collection: string;
  EventName: string;
  Source: 1 | 2;
  Price: number;
  MilestoneTier: number;
  /** The milestone's boss tier is cleared. */
  Earned: boolean;
  /** The event's shop is open now (live or grace). */
  Open: boolean;
}
export interface DecorationPiece {
  Id: number;
  Kind: string;
  X: number | null;
  Y: number | null;
  Rotation: number;
  Size: number;
}
export interface VillageDecorationsView {
  TownHall: number;
  Catalog: DecorationKindView[];
  Pieces: DecorationPiece[];
}
export interface VillageDecorationsAnswer {
  Refusal: string | null;
  View: VillageDecorationsView;
}

export function fetchVillageDecorations(): Promise<VillageDecorationsView> {
  return authedGet<VillageDecorationsView>('/api/v1/village/decorations');
}
export function buyDecoration(kind: string): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/buy', { Kind: kind });
}
export function placeDecoration(id: number, x: number, y: number, rotation: number): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/place', { Id: id, X: x, Y: y, Rotation: rotation });
}
export function storeDecoration(id: number): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/store', { Id: id });
}
/** Delivers an earned event milestone decoration into storage (once). */
export function claimDecoration(kind: string): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/claim', { Kind: kind });
}
/** One drawn stroke of path tiles: stored tiles are used first, the rest bought; all or nothing. */
export function layPath(kind: string, tiles: { X: number; Y: number }[]): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/path', { Kind: kind, Tiles: tiles });
}
/** The eraser: path tiles on these cells go back to storage. */
export function erasePath(tiles: { X: number; Y: number }[]): Promise<VillageDecorationsAnswer | null> {
  return authedPost<VillageDecorationsAnswer>('/api/v1/village/decorations/path/erase', { Tiles: tiles });
}

export function fetchAchievements(): Promise<AchievementEntry[]> {
  return authedGet<AchievementEntry[]>('/api/v1/achievements/snapshot');
}

// Modul: THE LOGIN WEEK (owner, 2026-11-15). Claimed by hand from a window at
// the first session of the day; a missed day pauses the week instead of
// resetting it. Every figure is the server's - gold is minutes of the
// player's own income, so the client never computes a reward.
export interface LoginWeekDay {
  Day: number;
  /** Today's gold figure for this day, already scaled to the player's income; 0 = no gold. */
  Gold: number;
  GoldMinutes: number;
  Diamonds: number;
  /** "Bronze" | "Silver" | "Gold" | "Ancient", or "" for none. */
  LootChest: string;
  /** "Common" | "Rare" | "Epic" | "Legendary", or "" for none. */
  WardrobeChest: string;
  TicketsPerGate: number;
}

export interface LoginBonusState {
  ClaimableToday: boolean;
  /** The day today's claim pays - or, once claimed, the day just paid. */
  Day: number;
  LastClaimedDay: number;
  WeeksCompleted: number;
  SecondsUntilNextDay: number;
  Days: LoginWeekDay[];
}

export interface LoginBonusClaim {
  Outcome: 'Ok' | 'AlreadyClaimed' | 'PlayerNotFound';
  Day: number;
  Gold: number;
  Diamonds: number;
  LootChest: string;
  WardrobeChest: string;
  TicketsGranted: number;
}

export function fetchLoginBonus(): Promise<LoginBonusState> {
  return authedGet<LoginBonusState>('/api/v1/login-bonus/state');
}

/** Claims today's day. A day already claimed (409) answers as AlreadyClaimed rather than throwing. */
export async function claimLoginBonus(): Promise<LoginBonusClaim> {
  try {
    return (await authedPost<LoginBonusClaim>('/api/v1/login-bonus/claim', {}))!;
  } catch (error) {
    if (error instanceof AuthError && error.status === 409) {
      return { Outcome: 'AlreadyClaimed', Day: 0, Gold: 0, Diamonds: 0, LootChest: '', WardrobeChest: '', TicketsGranted: 0 };
    }
    throw error;
  }
}

// Modul: DAILY MISSIONS (owner, 2026-11-15; docs/design/CHRONICLE_PASS.md
// step 2). The server draws the day, counts the acts and decides what is
// claimable; the client only shows it. Missions pay Chronicle XP, banked for
// the pass.
export interface MissionEntry {
  Slot: number;
  /** MissionAction's name on the server, e.g. "DungeonFight". */
  Action: string;
  Title: string;
  Hint: string;
  Progress: number;
  Target: number;
  Done: boolean;
  Claimed: boolean;
  Fixed: boolean;
  /** The server allows a swap now: a free swap (rotating), or a replacement of a fixed mission that cannot be done. */
  Swappable: boolean;
  Xp: number;
}

export interface MissionDay {
  DayKey: number;
  Missions: MissionEntry[];
  AllDone: boolean;
  BonusClaimed: boolean;
  BonusXp: number;
  RerollsLeft: number;
  XpEarnedToday: number;
  /** Finished, unclaimed missions plus the bonus when it is ready - the bubble's badge. */
  Claimable: number;
  SecondsUntilNextDay: number;
}

export interface MissionClaim {
  Outcome: 'Ok' | 'NothingToClaim' | 'NotFound';
  XpGained: number;
  Day: MissionDay;
}

export interface MissionReroll {
  Outcome: 'Ok' | 'NoRerollsLeft' | 'NotRerollable' | 'NothingElseToOffer' | 'NotFound';
  Day: MissionDay;
}

export function fetchMissions(): Promise<MissionDay> {
  return authedGet<MissionDay>('/api/v1/missions');
}

/** Claims every finished mission of today, and the all-done bonus when it is ready. */
export async function claimMissions(): Promise<MissionClaim> {
  return (await authedPost<MissionClaim>('/api/v1/missions/claim', {}))!;
}

/** Swaps one unfinished rotating mission for another, with the day's free reroll. */
export async function rerollMission(slot: number): Promise<MissionReroll> {
  return (await authedPost<MissionReroll>('/api/v1/missions/reroll', { Slot: slot }))!;
}

// Modul: THE CHRONICLE PASS (owner, 2026-11-15; CHRONICLE_PASS.md step 3).
// Free only, 50 levels of 100 XP a 30-day season, levelled by the daily
// missions' XP. Every figure - gold already scaled to the player's income,
// what is ready - is the server's.
export interface ChronicleReward {
  /** "Gold" | "Diamonds" | "Tickets" | "LootChest" | "WardrobeChest" | "Avatar" | "Frame" | "Pet" */
  Kind: string;
  Amount: number;
  /** Gold only: today's figure for this reward. */
  Gold: number;
  Label: string;
  /** Avatar and Pet: a sprite path. Frame: the frame id (drawn, not painted). */
  Art: string | null;
  /** LootChest: "Gold" | "Ancient" ...; WardrobeChest: the rarity name. */
  Chest: string | null;
}

export interface ChronicleLevel {
  Level: number;
  State: 'Claimed' | 'Ready' | 'Locked';
  Rewards: ChronicleReward[];
}

export interface ChroniclePass {
  Season: number;
  SeasonName: string;
  Xp: number;
  Level: number;
  XpIntoLevel: number;
  XpPerLevel: number;
  Levels: number;
  SecondsLeft: number;
  Track: ChronicleLevel[];
  OverflowReady: number;
  OverflowClaimed: number;
  OverflowProgress: number;
  /** Ready levels plus ready bonus chests - the bubble's badge. */
  Claimable: number;
  PetName: string;
  PetBonus: string;
}

export interface ChronicleClaim {
  Outcome: 'Ok' | 'NothingToClaim' | 'PlayerNotFound';
  LevelsClaimed: number[];
  Gold: number;
  Diamonds: number;
  Tickets: number;
  Chests: string[];
  Keepsakes: string[];
  OverflowChests: number;
  Pass: ChroniclePass;
}

export function fetchChronicle(): Promise<ChroniclePass> {
  return authedGet<ChroniclePass>('/api/v1/chronicle');
}

/** Claims one reached level, or everything ready when `level` is omitted. */
export async function claimChronicle(level?: number): Promise<ChronicleClaim> {
  return (await authedPost<ChronicleClaim>('/api/v1/chronicle/claim', level === undefined ? {} : { Level: level }))!;
}

export interface LeaderboardEntry {
  Rank: number;
  PlayerId: number;
  DisplayName: string;
  Level: number;
  Xp: number;

  // The second and third ranking keys. The board sorts by level, then by the
  // hardest monster a player has ever put down, then by kills of it - so it has
  // to be able to show them.
  HardestMonsterId: number;
  HardestMonsterName: string;
  KillsOfHardest: number;

  // Which rung of LeaderboardTierRegistry this rank sits on, resolved SERVER
  // SIDE. -1 means ranked but below the bottom rung.
  //
  // Modul: the thresholds are deliberately not re-derived here from Rank. They
  // are the same table that decides the payout, and an ordered table written
  // down twice in two languages is exactly how KNOWN_AFFIX_IDS drifted into
  // ten wrong entries out of twelve. Only the COLOUR is the client's business
  // - see lib/ui/leaderboardTiers.ts, whose names are compared against the
  // server's in serverMirrors.test.ts.
  TierId: number;
  TierName: string;

  // What this rank earns per week AT THE CURRENT RANKED POPULATION - so a
  // small server honestly shows 0 rather than advertising a prize the payout's
  // population floor would refuse.
  WeeklyDiamonds: number;
}

/** A playtest bot beside the board (PlaytestBots on the server): no rank and no prize. */
export interface BotStandingRow {
  PlayerId: number;
  Name: string;
  Level: number;
  HardestMonsterId: number;
  HardestMonsterName: string;
  KillsOfHardest: number;
}

export function fetchBotStanding(): Promise<BotStandingRow[]> {
  return authedGet<{ Entries: BotStandingRow[] }>('/api/v1/leaderboard/bots').then((r) => r?.Entries ?? []);
}

export function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  return authedGet<LeaderboardEntry[]>('/api/v1/leaderboard/global');
}

/**
 * Modul: the guild board does NOT reuse the player board's shape, despite the
 * port plan asserting it did ("the player leaderboard shape already exists").
 * It returns { Rank, GuildId, Name, GuildTier, GuildMMR } - no DisplayName, no
 * Xp - and reading it as a player row crashes on undefined.
 *
 * Nobody had ever seen this response: the endpoint is implemented and fixed
 * server-side but NO Unity screen has ever called it, which is exactly why the
 * plan's assumption about its shape went unchallenged. It is one of the nine
 * endpoints listed as capability the old client never used, and wiring it here
 * closes that gap rather than inheriting it.
 */
export interface GuildLeaderboardEntry {
  Rank: number;
  GuildId: number;
  Name: string;
  GuildTier: number;
  GuildMMR: number;
}

export function fetchGuildLeaderboard(): Promise<GuildLeaderboardEntry[]> {
  return authedGet<GuildLeaderboardEntry[]>('/api/v1/leaderboard/guilds');
}

export interface CodexEntry {
  MonsterId: number;
  Level: number;
  Kills: number;
  NextLevelKills: number;
}

export function fetchCodex(): Promise<CodexEntry[]> {
  return authedGet<CodexEntry[]>('/api/v1/codex/snapshot');
}

export interface RaceMasteryEntry {
  RaceId: number;
  Level: number;
  Experience: number;
  NextLevelExperience: number;
}

export function fetchRaceMastery(): Promise<RaceMasteryEntry[]> {
  return authedGet<RaceMasteryEntry[]>('/api/v1/mastery/snapshot');
}

// ---------------------------------------------------------------------------
// Season pass, breeding and the store
// ---------------------------------------------------------------------------

// Modul: ChroniclePassLevel and AccumulatedSeasonalXp used to ride on
// StateUpdatePacket and were moved off it - low-frequency metadata does not
// belong on a 10 Hz packet - so this endpoint is their only home.
export interface PlayerMetadata {
  ChroniclePassLevel: number;
  AccumulatedSeasonalXp: number;
  EventHorizonTransactionCount: number;
}

export function fetchMetadata(): Promise<PlayerMetadata> {
  return authedGet<PlayerMetadata>('/api/v1/player/metadata');
}

/** One line of household news on the return card (ReturnReport.NamedEvent). */
export interface ReturnEvent {
  Name: string;
  /** AgedUp only: the phase reached, AGE_PHASES' index. */
  Phase: number;
  /** ExpeditionsReturned only: the region, 1-5. */
  Region: number;
}

/**
 * GET /api/v1/offline/return (masterplan P1-3): the return card's extra
 * lines. Server-side, ReturnReport.View. Not on the state packet: the best
 * drop is rolled by the loot worker after the summary is built, so the card
 * asks for it a moment later.
 */
export interface OfflineReturn {
  /** False when the server holds no away window (it restarted, or this is a first login). */
  Available: boolean;
  AwaySeconds: number;
  CapSeconds: number;
  LostSeconds: number;
  /** 0 when the away kills dropped no piece. */
  BestTier: number;
  BestBaseItemId: string;
  AgedUp: ReturnEvent[];
  ExpeditionsReturned: ReturnEvent[];
}

export function fetchOfflineReturn(): Promise<OfflineReturn> {
  return authedGet<OfflineReturn>('/api/v1/offline/return');
}

export interface BreedingCandidate {
  /** Away on an expedition - resting for breeding until it returns. Absent on an older server. */
  IsAway?: boolean;
  CharacterId: string;
  /** Modul: a person, not a GUID prefix. See FolkNameRegistry. */
  Name: string;
  AgePhase: number;
  GenerationIndex: number;
  IsBreedingActive: boolean;
  BreedingCooldownEndEpoch: number;
  IsEpicMutation: boolean;
  IsInbred: boolean;
  TraitMask: number;

  // Modul: hero x villager. A pair needs one of each and the same race, and
  // the aptitudes are what the pairing is chosen FOR - all three were missing
  // from this roster, so the village pairing screen could not filter or
  // compare anything.
  IsFemale: boolean;
  AptitudeStrength: number;
  AptitudeSkill: number;
  AptitudeEndurance: number;
  AptitudeFortune: number;

  LocusRaceDominant: number;
  LocusRaceRecessive: number;
}

export function fetchBreedingRoster(): Promise<BreedingCandidate[]> {
  return authedGet<BreedingCandidate[]>('/api/v1/breeding/roster');
}

export type TraitRarity = 'Common' | 'Rare' | 'Legendary' | 'Flaw';

/** One heritable trait, as GET /api/v1/breeding/traits describes it. The client never keeps its own copy. */
export interface TraitDefinition {
  Id: number;
  Key: string;
  Name: string;
  Description: string;
  Rarity: TraitRarity;
  Effect: string;
  Value: number;
}

export function fetchTraits(): Promise<TraitDefinition[]> {
  return authedGet<TraitDefinition[]>('/api/v1/breeding/traits');
}

/** What somebody's blood gives in one work (BloodWorth on the server). Score only ranks; Line is what a player reads. */
export interface WorkWorth {
  Score: number;
  Line: string;
}

/**
 * A member of the Hall of Ancestors: everybody the account owns, and what they
 * carry. The breeding roster answers "who can I pair"; this answers "who
 * carries through the next rebirth, and where do they stand".
 */
export interface HallMember {
  CharacterId: string;
  Name: string;
  AgePhase: number;
  IsFemale: boolean;
  SlotIndex: number;

  /** Which of the three playable slots they occupy, or -1 for benched. */
  PlayableSlot: number;

  RaceId: number;
  GenerationIndex: number;
  IsEpicMutation: boolean;
  IsInbred: boolean;
  TraitMask: number;

  /** Marked by the player to carry through a rebirth. */
  IsKept: boolean;

  /**
   * Whether the cull would keep them if the player were reborn NOW. A cap that
   * only reveals what it did after a rebirth has already deleted somebody is
   * not a decision, it is a surprise.
   */
  WouldCarry: boolean;

  IsMainCharacter: boolean;
  /** F3: the Head of the household / the heir. Both always carry. Absent on an older server. */
  IsHead?: boolean;
  IsHeir?: boolean;
  /** Away on an expedition: cannot be fielded or bred until back. Absent on an older server. */
  IsAway?: boolean;
  AptitudeStrength: number;
  AptitudeSkill: number;
  AptitudeEndurance: number;
  AptitudeFortune: number;

  /** What this blood is good for; null for a member with no lineage row. */
  Fight?: WorkWorth | null;
  Gather?: WorkWorth | null;
  /** What they add to the better chest's chance on an 8 or 12 hour expedition. */
  ExpeditionPct?: number;

  /** "" for an unknown parent - a founder and a villager's child both have
   * one, and neither is an error. */
  ParentPaternalId: string;
  ParentMaternalId: string;

  /** The parents' names. "" when the id is empty OR when that parent is no
   * longer in the Hall - culled at a rollover. */
  ParentPaternalName: string;
  ParentMaternalName: string;
}

export interface HallSnapshot {
  Cap: number;
  /** The diamond ceiling plus any slot the Great Works pay (task 84). */
  MaxCap: number;
  /** Slots from the Great Works, above the diamond ceiling (0 or 1). */
  GreatWorkSlots: number;
  SlotsPurchased: number;
  NextSlotCostDiamonds: number;
  Diamonds: number;
  PlayableSlots: number;
  Members: HallMember[];
}

export function fetchAncestorsHall(): Promise<HallSnapshot> {
  return authedGet<HallSnapshot>('/api/v1/ancestors/hall');
}

// --- F2: the family tree (server: Engine/FamilyTree.cs) ---------------------
// Modul: three kinds of node, and only a member is a person with a profile.
// An 'unknown' ancestor has nothing but its key (the server invents no name,
// sex or race), and a 'newcomer' is the Inn parent as the child's birth
// remembered them - race, sex and aptitudes, never a name. Fields the server
// leaves out are absent, not null.

export type FamilyNodeKind = 'member' | 'unknown' | 'newcomer';
export type FamilyStatus = 'roster' | 'retired' | 'remembered';

export interface FamilyNode {
  Key: string;
  Kind: FamilyNodeKind;
  CharacterId?: string;
  Name?: string;
  IsFemale?: boolean;
  RaceId?: number;
  Generation?: number;
  Status?: FamilyStatus;
  Origin?: number;
  BornAtEpoch?: number;
  AptitudeStrength?: number;
  AptitudeSkill?: number;
  AptitudeEndurance?: number;
  AptitudeFortune?: number;
  TraitMask?: number;
  IsInbred?: boolean;
  IsEpicMutation?: boolean;
  MoreUp: boolean;
  MoreDown: boolean;
}

export interface FamilyEdge {
  Parent: string;
  Child: string;
  Role: 'father' | 'mother' | 'parent';
}

export interface FamilyFocusView {
  Focus: string;
  Up: number;
  Down: number;
  Truncated: boolean;
  Nodes: FamilyNode[];
  Edges: FamilyEdge[];
}

export interface FamilySummary {
  Members: number;
  DeepestGeneration: number;
  UnknownAncestors: number;
  Newcomers: number;
  DefaultFocus?: string;
  ByGeneration: { Generation: number; Count: number }[];
  ByRace: { RaceId: number; Count: number }[];
  Founders: FamilyNode[];
  /**
   * Blood goals (1.154.0): OR of every family member's TraitMask, read with
   * traitBitsOf (never `&`). Absent on an older server: "not known yet",
   * never "none".
   */
  CarriedTraitMask?: number;
  /** Whether any member was born an epic mutation. Absent on an older server. */
  CarriedEpic?: boolean;
  /** Where each trait can come from, as the server's breeding rules say. Absent on an older server. */
  TraitSources?: TraitSource[];
}

/** BreedingTraits.SourcesOf: the routes a trait can arrive by. No percentages by design. */
export interface TraitSource {
  TraitId: number;
  Parent: boolean;
  Mutation: boolean;
  EpicChild: boolean;
  Newcomer: boolean;
  /** 0 when any Inn can bring it; otherwise the Inn level a newcomer needs. */
  NewcomerMinInnLevel: number;
  RelatedPair: boolean;
}

export interface FamilyMembersPage {
  Items: FamilyNode[];
  NextCursor?: string;
  Total: number;
}

export interface FamilyMembersFilter {
  generationFrom?: number;
  generationTo?: number;
  race?: number;
  branch?: string;
  status?: FamilyStatus;
  q?: string;
  cursor?: string;
  limit?: number;
}

export function fetchFamilySummary(): Promise<FamilySummary> {
  return authedGet<FamilySummary>('/api/v1/family/summary');
}

export function fetchFamilyFocus(id: string, up = 3, down = 2): Promise<FamilyFocusView> {
  return authedGet<FamilyFocusView>(`/api/v1/family/focus?id=${encodeURIComponent(id)}&up=${up}&down=${down}`);
}

/** The query string of a members filter, in a fixed order, so it can be a query key too. */
export function familyMembersQueryString(filter: FamilyMembersFilter): string {
  const parts: string[] = [];
  const keys: (keyof FamilyMembersFilter)[] = ['generationFrom', 'generationTo', 'race', 'branch', 'status', 'q', 'cursor', 'limit'];
  for (const key of keys) {
    const value = filter[key];
    if (value === undefined || value === '' || (typeof value === 'number' && !Number.isFinite(value))) continue;
    parts.push(`${key}=${encodeURIComponent(String(value))}`);
  }
  return parts.join('&');
}

export function fetchFamilyMembers(filter: FamilyMembersFilter): Promise<FamilyMembersPage> {
  const qs = familyMembersQueryString(filter);
  return authedGet<FamilyMembersPage>(`/api/v1/family/members${qs ? `?${qs}` : ''}`);
}

// --- F3: the Head of the household and the heir (server: Engine/FamilyHousehold.cs) ---

/** The server's refusal codes (FamilyHousehold). Worded in lib/ui/household.ts. */
export type HouseholdRefusal = 'not-found' | 'child' | 'race-locked' | 'is-head' | 'already-head' | 'already-heir';

/** How a member is related to the Head (Engine/FamilyKinship.cs): structure only. */
export interface Kinship {
  Related: boolean;
  /** Steps from the Head up to the nearest shared ancestor. */
  Up: number;
  /** Steps from that ancestor down to this member. */
  Down: number;
  Half: boolean;
  CoParents: boolean;
}

export interface HouseholdMember {
  CharacterId: string;
  Name: string;
  IsFemale: boolean;
  RaceId: number;
  AgePhase: number;
  AgeHours: number;
  Generation: number;
  /** 0-2 when fielded, -1 in the Hall. */
  PlayableSlot: number;
  IsFounder: boolean;
  IsHead: boolean;
  IsHeir: boolean;
  IsAway: boolean;
  IsKept: boolean;
  AptitudeStrength: number;
  AptitudeSkill: number;
  AptitudeEndurance: number;
  AptitudeFortune: number;
  TraitMask: number;
  IsEpicMutation: boolean;
  IsInbred: boolean;
  Origin: number;
  BornInLife?: number;
  LivesLed: number;
  HeadRefusal?: HouseholdRefusal;
  HeirRefusal?: HouseholdRefusal;
  KinshipToHead?: Kinship;
}

export interface HouseholdHistoryRow {
  Kind: 'head' | 'heir' | 'handover';
  Life?: number;
  At: number;
  CharacterId?: string;
  Name?: string;
  /** HouseholdReason for head and heir (1 named, 2 handover, 3-5 heir cleared); the level reached for a handover. */
  Value?: number;
}

export interface HouseholdView {
  Life: number;
  HeadId: string;
  HeadIsFounderByDefault: boolean;
  HeirId?: string;
  HeirProblem?: HouseholdRefusal;
  Members: HouseholdMember[];
  History: HouseholdHistoryRow[];
}

// ---- F4: the chronicle as one timeline (FamilyChronicleView on the server) ----

export type FamilyChronicleFilter = 'all' | 'births' | 'departures' | 'household' | 'deeds';

export interface FamilyChronicleRow {
  Id: number;
  Kind: 'birth' | 'departure' | 'handover' | 'head' | 'heir' | 'greatwork' | 'newblood';
  /** The life it happened in; absent on rows written before the chronicle began. */
  Life?: number;
  At: number;
  IsBackfill: boolean;
  CharacterId?: string;
  /** From the Birth row, so a member culled long ago keeps its name. */
  Name?: string;
  IsFemale?: boolean;
  /** Handover: the level the life ended at. Head and heir: the HouseholdReason. */
  Value?: number;
  /** Birth only: ChronicleBirthOrigin (1 founder, 2 race grant, 3 bred with kin, 4 bred with a newcomer). */
  Origin?: number;
  RaceId?: number;
  Generation?: number;
  FatherName?: string;
  MotherName?: string;
  NewcomerRaceId?: number;
  NewcomerIsFemale?: boolean;
  /** F5 deeds: Name and CharacterId are the Head who signed. */
  WorkRegion?: number;
  WorkName?: string;
  WorkStage?: number;
  WorkStageName?: string;
  BloodRaceId?: number;
  BloodBossName?: string;
}

export interface FamilyChronicleCounts {
  Births: number;
  Departures: number;
  Handovers: number;
  HouseholdChanges: number;
  /** F5: Great Works stages and new bloods. */
  Deeds: number;
  Recorded: number;
  Backfilled: number;
}

export interface FamilyChroniclePage {
  Life: number;
  Rows: FamilyChronicleRow[];
  NextCursor?: string;
  Counts: FamilyChronicleCounts;
}

export function fetchFamilyChronicle(kind: FamilyChronicleFilter, cursor = '', limit = 50): Promise<FamilyChroniclePage> {
  const q = `kind=${kind}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  return authedGet<FamilyChroniclePage>(`/api/v1/family/chronicle?${q}`);
}

export function fetchHousehold(): Promise<HouseholdView> {
  return authedGet<HouseholdView>('/api/v1/family/household');
}

/** Names the Head. Answers the new household; throws AuthError(409) when the rules refuse. */
export async function setHouseholdHead(characterId: string): Promise<HouseholdView> {
  const answer = await authedPost<HouseholdView>('/api/v1/family/head', { characterId });
  if (!answer) throw new AuthError('POST /api/v1/family/head returned no household', 500);
  return answer;
}

/** Names the heir, or clears it with null. */
export async function setHouseholdHeir(characterId: string | null): Promise<HouseholdView> {
  const answer = await authedPost<HouseholdView>('/api/v1/family/heir', { characterId });
  if (!answer) throw new AuthError('POST /api/v1/family/heir returned no household', 500);
  return answer;
}

/**
 * The Book of Deeds, as the SERVER sees it.
 *
 * The chapter definitions live on the server rather than here, and that is not
 * a preference: completing a chapter awards a Seal, a Seal grants +2 permanent
 * skill points every season forever, and a client that decided when it had
 * earned one could award itself the whole tree. So this renders an answer, it
 * does not compute one.
 */
export interface DeedEntry {
  Id: string;
  Title: string;
  Body: string;
  Screen: string;
  Target: number;
  Current: number;
  Done: boolean;
}

export interface DeedChapterEntry {
  Index: number;
  Title: string;
  Reward: string;
  /**
   * Task 75: chapter I first, then II-IV together, V at two of those three.
   * The rule is the server's (DeedRegistry.IsOpen); read it, do not restate it.
   */
  IsOpen: boolean;
  /** What a closed chapter waits for, in the book's words; empty when open. */
  OpensWhen: string;
  IsComplete: boolean;
  HasSeal: boolean;
  Deeds: DeedEntry[];
}

export interface DeedsSnapshot {
  SealsEarnedMask: number;
  SealCount: number;
  SkillPointsFromSeals: number;
  SkillPointsPerSeal: number;
  /** Chapters sealed by THIS request, so the moment can be celebrated rather
   * than noticed as a number that changed. */
  NewlySealedMask: number;
  Chapters: DeedChapterEntry[];
  /** Task 57: the four lifetime achievements as named tiers, paid automatically. */
  Lifetime?: LifetimeAchievement[];
  /** Diamonds this very read paid (Monster Slayer), so the moment can be announced once. */
  LifetimeDiamondsPaidNow?: number;
  /** Task 57: deeds nobody is told about - "???" and a category until done. */
  Hidden?: HiddenDeedEntry[];
  /** Achievements PR 1: the unfinished goals nearest done (DeedCloseness), nearest first. */
  Closest?: DeedGoal[];
}

export interface DeedGoal {
  /** 'deed' (a chapter deed) or 'lifetime' (a lifetime tier). */
  Kind: 'deed' | 'lifetime';
  Id: string;
  Title: string;
  Screen: string;
  Current: number;
  Target: number;
}

export interface LifetimeTier {
  Name: string;
  Goal: string;
  Diamonds: number;
  Reached: boolean;
}

export interface LifetimeAchievement {
  Id: number;
  Title: string;
  Description: string;
  Progress: number;
  CompletedTier: number;
  Tiers: LifetimeTier[];
}

export interface HiddenDeedEntry {
  Id: string;
  Category: string;
  Title: string;
  Body: string;
  Done: boolean;
}

export function fetchDeeds(): Promise<DeedsSnapshot> {
  return authedGet<DeedsSnapshot>('/api/v1/deeds/snapshot');
}

/** Task 57: every catalogued piece's best rarity ever owned, and the codex, per region. */
export interface CollectionPiece {
  BaseItemId: string;
  /** 0 = never owned. */
  BestTier: number;
}

export interface CollectionRegion {
  Region: number;
  PiecesOwned: number;
  PiecesTotal: number;
  RarityPercent: number;
  MonstersRecorded: number;
  MonstersTotal: number;
  Pieces: CollectionPiece[];
}

export interface CollectionView {
  PiecesOwned: number;
  PiecesTotal: number;
  MonstersRecorded: number;
  MonstersTotal: number;
  Percent: number;
  Regions: CollectionRegion[];
}

export function fetchCollection(): Promise<CollectionView> {
  return authedGet<CollectionView>('/api/v1/player/collection');
}

/** Task 56: from StatSampler's ten-minute samples. */
export interface InsightRate {
  Window: string;
  WindowSeconds: number;
  /** 0 = not enough readings in this window yet. */
  CoveredSeconds: number;
  KillsPerHour: number;
  XpPerHour: number;
  HarvestsPerHour: number;
  CraftsPerHour: number;
  GoldEarnedPerHour: number;
  GoldEarned: number;
  GoldSpent: number;
}

export interface InsightStyle {
  Window: string;
  Samples: number;
  FightingPct: number;
  GatheringPct: number;
  CraftingPct: number;
  IdlePct: number;
}

export interface InsightTimelineEntry {
  AtUtc: string;
  Kind: string;
  Text: string;
}

export interface InsightsView {
  SampleIntervalMinutes: number;
  Rates: InsightRate[];
  Style: InsightStyle[];
  Timeline: InsightTimelineEntry[];
}

export function fetchInsights(): Promise<InsightsView> {
  return authedGet<InsightsView>('/api/v1/player/insights');
}

export interface GeneLocusPreview {
  LocusName: string;
  ParentPaternalDominant: number;
  ParentMaternalDominant: number;
  PredictedMinDominant: number;
  PredictedMaxDominant: number;
  MutationChancePct: number;
}

/**
 * The band a single aptitude can land in. Exact, not sampled - a child takes
 * each aptitude from one parent and mutation moves it by at most one, so the
 * reachable range is bounded. See BreedingAptitudes.PreviewOne.
 *
 * The 5% epic roll's +1 is NOT in these numbers; it would widen every band by
 * one to describe something that almost never happens.
 */
export interface AptitudePreview {
  AptitudeName: string;
  ParentHero: number;
  ParentPartner: number;
  PredictedMin: number;
  PredictedMax: number;
  /** The band's low end when this aptitude is selected on the Grounds (the better parent is taken outright). */
  SelectedMin: number;
  /** The selected band's top (BreedingAptitudes.PreviewSelected). Absent on an older server. */
  SelectedMax?: number;
  /** True when the better parent already stands at the limit - the child cannot climb here. */
  AtCeiling: boolean;
}

export interface TraitOddsEntry {
  TraitId: number;
  ChancePct: number;
  Source: 'hero' | 'partner' | 'both';
}

export interface BreedingPreview {
  IsEligible: boolean;
  IneligibleReason: string;
  IsInbredRisk: boolean;
  BreedingCostGold: number;
  HasSufficientGold: boolean;
  Loci: GeneLocusPreview[];
  Aptitudes: AptitudePreview[];
  TraitOdds: TraitOddsEntry[];
  MutationChancePct: number;
  FlawChancePct: number;
  /** BreedingAptitudes.CeilingFor this account's rebirths: no child is bred above it. */
  BloodlineCeiling: number;
  /** What the next rebirth raises it to (equal at the last one). */
  NextBloodlineCeiling: number;
  /** The races the child can be born as; the first is the default. Absent on an older server. */
  ChildRaceOptions?: number[];
  /** How many aptitudes the Grounds lets you select now. */
  SelectableCount?: number;
}

export function fetchBreedingPreview(paternalId: string, maternalId: string): Promise<BreedingPreview> {
  const query = new URLSearchParams({ paternalId, maternalId });
  return authedGet<BreedingPreview>(`/api/v1/breeding/preview?${query}`);
}

/**
 * The same question for THE standard pair: one of your heroes and somebody
 * from the village. A separate endpoint because the partner is a
 * village_newcomers row rather than a character.
 */
/** One ranked partner for a hero (BreedingMatchmaker on the server, 2026-11-13). */
export interface BreedingSuggestion {
  /** The partner picker's key: 'c:<guid>' or 'v:<id>'. */
  Key: string;
  Name: string;
  IsVillager: boolean;
  IsRelated: boolean;
  RaceId: number;
  /** Expected child aptitude total with the suggested selection. */
  ExpectedTotal: number;
  /** The lowest total the child can come out with. */
  ChildFloorTotal: number;
  /** The aptitudes worth ticking for this pair and purpose. */
  SelectionMask: number;
  CostGold: number;
  /** The hero picker's key: 'c:<guid>'. */
  HeroKey: string;
  /** The chance a parent passes the wanted trait on; -1 when no trait was asked for. */
  TraitChancePct: number;
  /** What the child's aptitudes would give in the asked work, lowest and highest; '' otherwise. */
  WorkLow: string;
  WorkHigh: string;
}

export interface BreedingAdvice {
  /** The best pair in the whole family for the purpose, or null when nobody can marry now. */
  BestPair: BreedingSuggestion | null;
  /** The hero's best partners, best first; empty without a hero. */
  Partners: BreedingSuggestion[];
}

/** Whom to pair for one purpose (BreedingAdvisor): 'blood', 'fight', 'gather', or 'trait' with a trait id. */
export function fetchBreedingAdvice(purpose: string, traitId: number | null, heroId: string): Promise<BreedingAdvice> {
  const query = new URLSearchParams({ purpose });
  if (traitId !== null) query.set('trait', String(traitId));
  if (heroId !== '') query.set('heroId', heroId);
  return authedGet<BreedingAdvice>(`/api/v1/breeding/advice?${query}`);
}

export function fetchVillagerBreedingPreview(
  heroId: string,
  newcomerId: number,
): Promise<BreedingPreview> {
  const query = new URLSearchParams({ heroId, newcomerId: String(newcomerId) });
  return authedGet<BreedingPreview>(`/api/v1/breeding/village-preview?${query}`);
}

// Modul: the catalog carries NO PRICE - only the product id and how many
// diamonds it grants. Real money pricing lives in the storefront below, which
// is a separate, personalised endpoint; nothing built from THIS list may
// present a currency amount.
export interface StoreCatalogEntry {
  ProductId: string;
  DiamondAmount: number;
}

export function fetchStoreCatalog(): Promise<StoreCatalogEntry[]> {
  return authedGet<StoreCatalogEntry[]>('/api/v1/store/catalog');
}

// ---------------------------------------------------------------------------
// /api/v1/storefront/listings
// ---------------------------------------------------------------------------

/**
 * The PERSONALISED storefront. This is not the same list for every player:
 * requesting it runs StorefrontSegmentationEngine, which sorts the player into
 * a cohort by lifetime spend, account age and days since their last purchase,
 * and returns only that cohort's listings.
 *
 * Three consequences the UI has to respect. Fetching this WRITES - it upserts
 * a PlayerSegmentationProfile row - so it must not be polled on a timer or
 * refetched on window focus the way a read-only snapshot can be. Two players
 * comparing screens will legitimately see different prices, so the screen
 * should never describe a listing as "the" price. And as with the guild depot
 * above, ANY query string force-disconnects the player's game session.
 *
 * `PriceInCents` is real money. Nothing in this client can complete such a
 * purchase - that needs a platform store - so prices are shown as information
 * and the buy path stays disabled rather than pretending.
 */
export interface StorefrontListing {
  ListingId: number;
  ProductIdentifier: string;
  DiamondPackageYield: number;
  PriceInCents: number;
}

export function fetchStorefront(): Promise<StorefrontListing[]> {
  return authedGet<StorefrontListing[]>('/api/v1/storefront/listings');
}

// ---------------------------------------------------------------------------
// /api/v1/codex/regions
// ---------------------------------------------------------------------------

/**
 * Per-region kill progress toward completion, and the loot-luck bonus a
 * completed region grants permanently.
 *
 * The server loops regions 1-10 and only emits those that actually exist in
 * the content tables, so the list is shorter than ten - never index it by
 * region number.
 */
export interface RegionProgress {
  RegionId: number;
  CurrentKills: number;
  RequiredKills: number;
  /** The region boss's kills, capped at RequiredBossKills (task 26: 100, not 1,000). */
  BossKills: number;
  RequiredBossKills: number;
  IsCompleted: boolean;
  LootLuckBonusPct: number;
}

export function fetchCodexRegions(): Promise<RegionProgress[]> {
  return authedGet<RegionProgress[]>('/api/v1/codex/regions');
}

/** One monster of CodexPlan; the pace fields are 0 when there is no fight to price. */
export interface CodexPlanMonster {
  MonsterId: number;
  Kills: number;
  /** Kills the region's completion asks of it. */
  RequiredKills: number;
  KillsPerHour: number;
  /** Fighting time to RequiredKills. */
  SecondsToRequired: number;
  /** The codex damage multiplier after an hour here. */
  DamageAfterHour: number;
  YieldAfterHour: number;
}

export interface CodexPlan {
  LevelSum: number;
  KillsPerLevel: number;
  DamageMultiplier: number;
  YieldMultiplier: number;
  MaxYieldMultiplier: number;
  Monsters: CodexPlanMonster[];
}

/** `slot` is 0-based, as for the combat projection whose pace it uses. */
export function fetchCodexPlan(slot = 0): Promise<CodexPlan> {
  return authedGet<CodexPlan>(`/api/v1/codex/plan?slot=${slot}`);
}

// ---------------------------------------------------------------------------
// /api/v1/player/loot-odds
// ---------------------------------------------------------------------------

/**
 * The odds the player's drops are rolling at, computed by the SERVER from the
 * figures its loot worker last rolled with (task 26). Nothing here is derived
 * client-side: the formula has six terms and a client copy would drift.
 * `Known` is false until the first drop request since the server started.
 */
export interface LootOdds {
  Known: boolean;
  LootLuckPct: number;
  RarityElevationPct: number;
  HasGoldenFleece: boolean;
  EquipmentDropChance: number;
  LegendaryPlusPerDrop: number;
  AncientPlusPerDrop: number;
  TierShares: number[];
}

export function fetchLootOdds(): Promise<LootOdds> {
  return authedGet<LootOdds>('/api/v1/player/loot-odds');
}

// ---------------------------------------------------------------------------
// /api/v1/achievements/state
// ---------------------------------------------------------------------------

/**
 * The claim BITMASKS, as opposed to /achievements/snapshot's per-achievement
 * progress rows. Both exist because they answer different questions: the
 * snapshot says how far along each achievement is, this says which rewards
 * have been taken.
 *
 * ClaimedMilestonesBitmask is a C# ulong. Fifty battle-pass milestones exist,
 * so real values stay under 2^50 and survive JSON's double - but it would
 * silently lose precision if the pass ever grew past 53 milestones, which is
 * worth knowing before anyone adds one.
 */
export interface AchievementsState {
  ClaimedAchievementFlags: number;
  TotalAchievementsClaimedCount: number;
  ClaimedMilestonesBitmask: number;
}

export function fetchAchievementsState(): Promise<AchievementsState> {
  return authedGet<AchievementsState>('/api/v1/achievements/state');
}

// ---------------------------------------------------------------------------
// /api/v1/support/tickets/create
// ---------------------------------------------------------------------------

/**
 * Sends a diagnostic trace with a support request.
 *
 * WHAT THIS ACTUALLY DOES TODAY: the handler reads the TraceLog property,
 * writes one line to the server console, and returns 200. It does not store a
 * ticket, does not assign an id, and returns no body. So the UI must not
 * promise a reply or show a reference number - a 200 means "the server
 * received it", nothing more, and saying more would be a lie the player only
 * discovers by waiting for an answer that never comes.
 *
 * Scrubbing is the CLIENT'S job by the server's own design decision, so
 * `scrubTrace` runs before anything leaves the browser.
 */
export function submitSupportTicket(traceLog: string): Promise<null> {
  return authedPost<null>('/api/v1/support/tickets/create', {
    TraceLog: scrubTrace(traceLog),
  }).then(() => null);
}

/**
 * Removes the obvious personal identifiers before a trace leaves the browser.
 *
 * Deliberately conservative and deliberately not clever: it strips bearer
 * tokens, email addresses and anything that looks like a long opaque id. It is
 * a reduction of risk, not a guarantee of anonymity, and the UI says so rather
 * than implying the log is safe.
 */
export function scrubTrace(traceLog: string): string {
  return traceLog
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[uuid]')
    .slice(0, 16000);
}

// ---------------------------------------------------------------------------
// Admin Endpoints
// ---------------------------------------------------------------------------

export interface AdminStatus {
  isAdmin: boolean;
  profanityEnabled: boolean;
}

export function fetchAdminStatus(): Promise<AdminStatus> {
  return authedGet<AdminStatus>('/api/v1/admin/status');
}

export function adminToggleProfanity(enabled: boolean): Promise<null> {
  return authedPost<null>('/api/v1/admin/profanity', { enabled });
}


export function adminAnnounce(text: string): Promise<null> {
  return authedPost<null>('/api/v1/admin/announce', { text });
}

export function adminBan(username: string): Promise<null> {
  return authedPost<null>(`/api/v1/admin/ban?username=${encodeURIComponent(username)}`, {});
}

export function adminUnban(username: string): Promise<null> {
  return authedPost<null>(`/api/v1/admin/unban?username=${encodeURIComponent(username)}`, {});
}

export interface AdminMailRequest {
  TargetUsername: string | null;
  BaseItemId: string | null;
  QualityTier: number;
  Quantity: number;
  Gold: number;
  Diamonds: number;
  /** A TitleRegistry slug, e.g. 'betatester' or 'dev'. Needs named recipients. */
  TitleSlug: string | null;
  SenderName: string | null;
  MessageText: string | null;
  /** Also email MessageText to named recipients that have an address. */
  SendEmail: boolean;
  EmailSubject: string | null;
}

export interface AdminMailResult {
  Mailed: number;
  Emailed: number;
}

/** TargetUsername may list several names, comma-separated; empty = everyone. */
export function adminSendMail(req: AdminMailRequest): Promise<AdminMailResult | null> {
  return authedPost<AdminMailResult>('/api/v1/admin/mail', req);
}

export interface GuildDepotResponse {
  Balances: Record<number, number>;
  DepotByBaseId?: Record<string, number>;
  Leaderboard: GuildMemberInfo[];
  ActiveBuffs: GuildActiveBuffInfo[];
  GuildGold: number;
}

export interface GuildMemberInfo {
  PlayerId: number;
  Name: string;
  WeeklyContributionPoints: number;
}

export interface GuildActiveBuffInfo {
  BuffType: string;
  Tier: number;
  ExpiresAtEpoch: number;
}

export function fetchGuildDepot(): Promise<GuildDepotResponse> {
  return authedGet<GuildDepotResponse>('/api/v1/guilds/depot');
}

export function donateToGuildDepot(materialId: string | number, quantity: number): Promise<void> {
  return authedPost<void>('/api/v1/guilds/depot/donate', { itemId: String(materialId), quantity: quantity }).then(() => {});
}

export function activateGuildBuff(buffType: string, tier: number, path: 'common' | 'rare'): Promise<void> {
  return authedPost<void>('/api/v1/guilds/buffs/activate', { buffType, tier, path }).then(() => {});
}

export interface GuildDepotByBaseId {
  [baseId: string]: number;
}


// ---------------------------------------------------------------------------
// /api/v1/delve  -  The Delve
// ---------------------------------------------------------------------------

/**
 * A run, as the SERVER sees it. Every number here is read; none is ever sent.
 *
 * Modul: the client's whole vocabulary is start / door N / bank. It does not
 * know how deep it is allowed to go, what a floor is worth, or whether a check
 * passed until the server says so - which is the point. Opcode 39 once granted
 * diamonds out of an unsigned client field, and a minigame with a score is the
 * shape that invites that mistake a second time.
 */
export interface DelveRunView {
  Active: boolean;
  CurrentFloor: number;
  FloorsCleared: number;
  ChargesRemaining: number;
  EntryFeePaid: number;
  /** Per door: the attribute id it wants, or -1 where the door has not shown it. */
  DoorDemands: number[];
  /** Per door: odds 0-1, or -1 for a door whose demand is hidden. */
  DoorOdds: number[];
  DiamondsIfBankedNow: number;
  /** What clearing one more floor would make it - the temptation, as a number. */
  DiamondsIfNextFloorCleared: number;
  DiamondsAfterCeiling: number;
  ConsolationGoldIfCapped: number;
  DiamondsEarnedThisWeek: number;
  WeeklyDiamondCeiling: number;
  /** The Deep's own weekly ceiling and what it has paid this week (floors 10-19). */
  DeepWeeklyDiamondCeiling: number;
  DeepDiamondsEarnedThisWeek: number;
  EntryFeeForNextRun: number;
  /** Today's free run is unused: the next start costs nothing (2026-11-20). */
  FreeRunToday: boolean;
  /** Today's first walk to the bottom still pays a Gold chest and a ticket per dungeon gate. */
  BottomRewardToday: boolean;
  HighestRegionReached: number;
  CurrentGold: number;
  Attributes: number[];

  // --- The Deep (task 37). Every number is the server's. ---
  /** FOLKIDLE_DELVE_DEEP is on. False = never offer a descent. */
  DeepEnabled: boolean;
  /** The run descended past floor 8: nothing it does pays diamonds. */
  IsDeep: boolean;
  /** At the bottom of floor 8, or a cleared Deep floor: no doors, walk out or descend. */
  AtLanding: boolean;
  CanDescend: boolean;
  /** Frozen stake in the Deep; at the bottom, the stake a descent would freeze - sent back as QuotedStake. */
  StakeGold: number;
  /** Gold the next descent tolls. */
  DescendQuote: number;
  NextDeepFloor: number;
  LanternsBought: number;
  DeepestFloor: number;
  DeepestThisWeek: number;
  /** Task 61: best Deep floor of the week before - the time to beat on this week's course. */
  DeepestLastWeek: number;
  /** Task 61: the ISO week (year * 100 + week) whose seed lays out the Deep. */
  DeepWeekKey: number;
  /** Task 61: when this week's course is replaced (ISO string, UTC Monday 00:00). */
  DeepWeekEndsUtc: string;
  /** In the Deep with the light out: what the next lantern costs. 0 otherwise. */
  LanternPrice: number;
  LanternRefillsLeft: number;
  /** The next Deep title past the record, by the server's registry, or null. */
  NextTitle: { Slug: string; Name: string; Floor: number } | null;
  /** The worn title's display name as the server sends it - the client keeps no list of titles. */
  ActiveTitle: string | null;
}

export type DelveResultCode =
  | 'Ok'
  | 'RunAlreadyInProgress'
  | 'NotEnoughGold'
  | 'NoRunInProgress'
  | 'InvalidDoor'
  | 'RunLost'
  | 'FloorCleared'
  | 'ChargeLost'
  | 'AtTheBottom'
  | 'PlayerNotFound'
  | 'PriceChanged'
  | 'NoMoreLanterns'
  | 'NotAtTheBottom'
  | 'DeepDisabled'
  | 'ChargesRemain'
  | 'LanternOut';

export interface DelveActionResponse {
  Result: DelveResultCode;
  DiamondsGranted: number;
  GoldReturned: number;
  /** A Deep toll or lantern: exactly what was debited. */
  GoldCharged: number;
  /** The day's first walk to the bottom: the chest tier (3 = Gold) and the dungeon tickets it paid. */
  BottomChestGranted?: number;
  BottomTicketsGranted?: number;
  /** Nav Souls a new weekly-deepest Deep floor paid. */
  SoulsGranted?: number;
  /** An auto run's log, one line per door; null for the hand-played acts. */
  AutoSteps?: string[] | null;
  AutoBanked?: boolean;
  View: DelveRunView;
}

export function fetchDelve(): Promise<DelveRunView> {
  return authedGet<DelveRunView>('/api/v1/delve');
}

/** One run played by the server: best visible door each floor, out at the bottom (2026-11-20). */
export function autoDelve(): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/auto', {});
}

export function startDelve(): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/start', {});
}

/** The only number this feature ever accepts from the client, and the server bounds-checks it. */
export function chooseDelveDoor(door: number): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/door', { Door: door });
}

export function bankDelve(): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/bank', {});
}

/**
 * Descend into the Deep, or one floor deeper. `quotedStake` is the StakeGold the
 * screen SHOWED; the server charges its own number and answers PriceChanged if
 * that has risen - it never charges more than was shown.
 */
export function descendDeep(quotedStake: number): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/deep/descend', { QuotedStake: quotedStake });
}

/**
 * Light another lantern in the Deep. The body is empty on purpose: the client
 * never sends a price, and the server charges stake x 2^bought.
 */
export function buyDeepLantern(): Promise<DelveActionResponse | null> {
  return authedPost<DelveActionResponse>('/api/v1/delve/deep/lantern', {});
}

// ---------------------------------------------------------------------------
// Titles (task 37) - REST, keyed by slug. Names are rendered as the server
// sends them; there is deliberately no client-side list of titles to drift.
// ---------------------------------------------------------------------------

export interface EarnedTitle {
  Slug: string;
  Name: string;
  EarnedAtUtc: string;
  /** The title's colour and animated look (TitleEffects, "" for none), as TitleRegistry has them. */
  Color?: string;
  Effect?: string;
}

export interface WeaponMasteryTitle {
  Slug: string;
  Name: string;
  Color: string;
  Effect: string;
  /** The kills that earn it. */
  Kills: number;
  Earned: boolean;
}

export interface WeaponMasteryTypeView {
  Kind: number;
  Name: string;
  Kills: number;
  Titles: WeaponMasteryTitle[];
}

export interface WeaponMasteryView {
  SavedEveryMinutes: number;
  Types: WeaponMasteryTypeView[];
}

export interface TitlesResponse {
  /** Set by a POST: 'Ok' | 'NotEarned' | 'UnknownTitle' | 'PlayerNotFound'. */
  Result: string | null;
  Titles: EarnedTitle[];
  Active: { Slug: string; Name: string } | null;
  /** One unearned title per animated look, with how it is earned (TitleRegistry.Showcase). */
  Showcase?: { Slug: string; Name: string; Color: string; Effect: string; How: string }[];
  /** Kills per weapon type and the titles they earn, as of the last checkpoint. */
  Mastery?: WeaponMasteryView | null;
}

export function fetchTitles(): Promise<TitlesResponse> {
  return authedGet<TitlesResponse>('/api/v1/player/titles');
}

/** Wear a title by slug, or clear it with null. */
export function setActiveTitle(slug: string | null): Promise<TitlesResponse | null> {
  return authedPost<TitlesResponse>('/api/v1/player/title', { Slug: slug });
}

// ---------------------------------------------------------------------------
// The weekly Deepest board (task 37). Pays nothing.
// ---------------------------------------------------------------------------

export interface DeepestBoardRow {
  Rank: number;
  PlayerId: number;
  Name: string;
  Floor: number;
  ReachedAtUtc: string | null;
  Title: string | null;
}

export function fetchDeepestBoard(): Promise<DeepestBoardRow[]> {
  return authedGet<{ Entries: DeepestBoardRow[] }>('/api/v1/leaderboard/deepest').then((r) => r?.Entries ?? []);
}

/** One row of the Fastest lives board (LifeRecordBoard on the server, 2026-11-13). Pays nothing. */
export interface LifeRecordBoardRow {
  Rank: number;
  PlayerId: number;
  Name: string;
  /** Fastest life to a level-50 rebirth, seconds. */
  BestTo50: number;
  /** Fastest life to a level-100 rebirth, seconds, or 0. */
  BestTo100: number;
  RebirthCount: number;
  Title: string | null;
}

/** One long-term track on the Home "Your road" card (JourneyBoard on the server). */
export interface JourneyRow {
  Key: string;
  Label: string;
  Progress: string;
  Value: number;
  Max: number;
  /** The screen the Go button opens. */
  Screen: string;
  Hint: string;
}

export function fetchJourney(): Promise<JourneyRow[]> {
  return authedGet<{ Rows: JourneyRow[] }>('/api/v1/player/journey').then((r) => r?.Rows ?? []);
}

/** One row of the Bloodline week board (BloodlineWeekBoard on the server). */
export interface BloodlineWeekRow {
  Rank: number;
  PlayerId: number;
  Name: string;
  Title: string | null;
  /** The best child's name; may be empty (name it by race). */
  ChildName: string;
  ChildRaceId: number;
  AptitudeTotal: number;
  LowestAptitude: number;
  ChildrenThisWeek: number;
}

export function fetchBloodlineWeekBoard(): Promise<BloodlineWeekRow[]> {
  return authedGet<{ Entries: BloodlineWeekRow[] }>('/api/v1/leaderboard/bloodline').then((r) => r?.Entries ?? []);
}

export function fetchLifeRecordBoard(): Promise<LifeRecordBoardRow[]> {
  return authedGet<{ Entries: LifeRecordBoardRow[] }>('/api/v1/leaderboard/lives').then((r) => r?.Entries ?? []);
}

// ---------------------------------------------------------------------------
// The world boss shield wheel (task 36). REST DTOs are hand-written by design
// (REST is not the generated protocol); the Result list is pinned against the
// server's enum by tests/worldBossResults.test.ts.
// ---------------------------------------------------------------------------

export type WorldBossStrikeResult =
  | 'Issued'
  | 'Outstanding'
  | 'Disabled'
  | 'NotActive'
  | 'AlreadyDefeated'
  | 'NoAttemptsLeft'
  | 'TooLateInWindow'
  | 'ChallengeOutstanding'
  | 'NoChallenge'
  | 'TooEarly'
  | 'OutOfSpears'
  | 'Landed'
  | 'ResolvedAtFloor'
  | 'Refused'
  | 'Queued'
  | 'Failed'
  | 'PracticeScored'
  | 'NoGameSession';

export interface ShieldWheelChallenge {
  ChallengeId: string;
  Practice: boolean;
  Enraged: boolean;
  CountdownMs: number;
  MaxPlayMs: number;
  Spears: number;
  FlightMs: number;
  MinReloadMs: number;
  ToleranceMs: number;
  PlateDegrees: number;
  SeamDegrees: number;
  RivetDegrees: number;
  StartAngleDeg: number;
  Segments: { StartMs: number; DurationMs: number; DegPerSec: number; Interrupt?: number | null }[];
  Interrupts: {
    Index: number;
    TellAtMs: number;
    Tell: 'Left' | 'Right' | 'Overhead';
    ReactionFloorMs: number;
    ResponseCloseMs: number;
    InterruptMs: number;
  }[];
  BrokenPlateMask: number;
  RevealedWeakPlate: number;
  /** How long the challenge has been open, so a reopened screen resumes the same clock. */
  ElapsedMs: number;
  /** Spears already thrown on this challenge, as the server answered them - a reopened screen restores from these. */
  Throws: {
    Seq: number;
    TapMs: number;
    Plate: number;
    Class: 'None' | 'Glance' | 'Plate' | 'Seam';
    WeakHit: boolean;
    Counter: CounterEntryDto | null;
  }[];
  /** The parries those throws reported. */
  Parries: ParryEntryDto[];
}

export interface ChallengeResponse {
  Result: WorldBossStrikeResult;
  /** 'off' | 'practice' | 'wheel' - FOLKIDLE_BOSS_MINIGAME on the server. */
  Mode: string;
  Challenge: ShieldWheelChallenge | null;
  /** A strike this player left unfinished, resolved at the floor since they last looked. Shown once. */
  Resolved?: StrikeResponse | null;
}

export interface StrikeLandingDto {
  Seq: number;
  Plate: number;
  Class: 'None' | 'Glance' | 'Plate' | 'Seam';
  IsCounter: boolean;
  /** Told to the striker only: this spear struck this attempt's weak plate. */
  WeakHit: boolean;
}

/** The answer to a real strike (task 36 Phase 2). Damage is 0 unless it landed. */
export interface StrikeResponse {
  Result: WorldBossStrikeResult;
  Damage: number;
  Multiplier: number;
  PlateMultiplier: number;
  Played: number;
  /** The plate this strike broke for everyone, or -1. */
  BrokePlate: number;
  SpearsLost: number;
  Landings: StrikeLandingDto[];
}

export interface ParryEntryDto {
  Interrupt: number;
  Choice: 'DodgeLeft' | 'Block' | 'DodgeRight';
  ChoiceMs: number;
}

export interface CounterEntryDto {
  Interrupt: number;
  Seq: number;
  TapMs: number;
  Plate: number;
}

export interface ThrowResponse {
  Result: WorldBossStrikeResult;
  Seq: number;
  /** -1 when the spear was dropped. */
  Plate: number;
  Class: 'None' | 'Glance' | 'Plate' | 'Seam';
  WeakHit: boolean;
}

export interface PracticeScoreResponse {
  Result: WorldBossStrikeResult;
  Verdict: 'Accepted' | 'Refused';
  Landings: { Seq: number; Plate: number; Class: 'None' | 'Glance' | 'Plate' | 'Seam'; IsCounter: boolean; WeakHit: boolean }[];
  SpearsLost: number;
  Score: number;
  Multiplier: number;
  PlateMultiplier: number;
  Played: number;
  NoDamageDealt: boolean;
}

export function fetchBossChallenge(): Promise<ChallengeResponse> {
  return authedGet<ChallengeResponse>('/api/v1/worldboss/challenge');
}

export function issueBossChallenge(practice: boolean): Promise<ChallengeResponse | null> {
  return authedPost<ChallengeResponse>('/api/v1/worldboss/challenge', { Practice: practice });
}

/**
 * One spear. Only times and choices: the server scores them against its own
 * schedule and answers with the plate, the class and - the one thing the round
 * trip exists for - whether it struck the weak plate.
 */
export function throwSpear(body: {
  ChallengeId: string;
  Seq: number;
  TapMs: number;
  Counter?: CounterEntryDto | null;
  Parries: ParryEntryDto[];
}): Promise<ThrowResponse | null> {
  return authedPost<ThrowResponse>('/api/v1/worldboss/throw', body);
}

export function scoreBossPractice(body: {
  ChallengeId: string;
  Taps: { Seq: number; TapMs: number }[];
  Parries: ParryEntryDto[];
  Counters: CounterEntryDto[];
}): Promise<PracticeScoreResponse | null> {
  return authedPost<PracticeScoreResponse>('/api/v1/worldboss/practice/score', body);
}

export interface WorldBossBoardRow {
  Rank: number;
  PlayerId: number;
  Name: string;
  Damage: number;
  Title: string | null;
  /** Registered this week: their damage counts against the boss and earns the kill reward. */
  Registered: boolean;
}

/** One weekly milestone, priced by the server for the asking player (WorldBossBoard). */
export interface WorldBossMilestoneView {
  Damage: number;
  /** Gold it pays THIS player - minutes of their own income, never under the floor. */
  Gold: number;
  Diamonds: number;
  AvatarName: string | null;
  AvatarArt: string | null;
  Title: string | null;
  /** The title's colour and animated look (TitleEffects), so it draws as its chip. */
  TitleColor?: string | null;
  TitleEffect?: string | null;
  PetName: string | null;
  PetArt: string | null;
  /** Paid this week. */
  Reached: boolean;
  /** Its avatar, title or pet is already the player's: crossing it again pays only gold and diamonds. */
  CosmeticOwned: boolean;
}

export interface WorldBossPlaceView {
  Place: number;
  Title: string;
  TitleColor: string | null;
  /** The title's animated look (TitleEffects), or null. */
  TitleEffect?: string | null;
  GoldHours: number;
  /** Who wears it now (last week's holder), or null. */
  Holder: string | null;
}

/**
 * The encounter's board: who dealt what, the phase of Chernobog's week, and
 * every reward priced for the asking player. The screen keeps no table of
 * its own - the milestones, places and kill reward all come from here.
 */
export interface WorldBossBoardView {
  TotalDamage: number;
  /** 0 while the health is hidden (registration) or when nobody registered. */
  BossMaxHp: number;
  BossCurrentHp: number;
  Participants: number;
  Top: WorldBossBoardRow[];
  Me: WorldBossBoardRow | null;
  /** WorldBossIdentity: the boss's name, from monsters.json (task 105). */
  BossName: string;
  BossMonsterId: number;
  /** Sprite paths: the boss, and the Black Serpent form below a quarter of its health. */
  BossArt: string;
  EnragedArt: string;
  Phase: 'Registration' | 'Revealed' | 'Closed';
  RevealEpoch: number;
  EventEndEpoch: number;
  RegisteredCount: number;
  Defeated: boolean;
  DefeatedAtEpoch: number;
  /** Svarog's forge (WorldBossForge.cs): right duel calls this fill, out of ForgeEmbersToFill. */
  ForgeCharge: number;
  ForgeEmbersToFill: number;
  ForgeFills: number;
  ForgeLastFillEpoch: number;
  ForgeDiamonds: number;
  ForgeFedByMe: boolean;
  RegistrationLevel: number;
  Milestones: WorldBossMilestoneView[];
  Places: WorldBossPlaceView[];
  KillGold: number;
  KillGoldHours: number;
}

export function fetchBossBoard(): Promise<WorldBossBoardView | null> {
  return authedGet<WorldBossBoardView>('/api/v1/worldboss/board');
}

/**
 * The real strike: the finished wheel log, or an auto-strike on one plate.
 * Spends today's strike. The HP and the pip arrive on the stream as usual;
 * this answer is only for the result card.
 */
export function strikeBoss(
  body:
    | { Mode: 'Wheel'; ChallengeId: string; Taps: { Seq: number; TapMs: number }[]; Parries: ParryEntryDto[]; Counters: CounterEntryDto[] }
    | { Mode: 'Auto'; Plate?: number },
): Promise<StrikeResponse | null> {
  return authedPost<StrikeResponse>('/api/v1/worldboss/strike', body);
}

// --- the duel (2026-11-14) -------------------------------------------------
// Modul: hand-mirrored REST DTOs of BossDuelService.cs, like the wheel's above.
// The client animates what the server dealt and never computes a number: the
// blows, the hit each call lands and the strike's damage all arrive here.

export type DuelOption = 'None' | 'Guard' | 'Strike' | 'Evade';
export type DuelVerdict = 'Wrong' | 'Fair' | 'Right';
export type DuelStance = 'Balanced' | 'Might' | 'Precision' | 'Guard';
export type DuelMove =
  | 'CrushingBlow'
  | 'BlackFlame'
  | 'SerpentCoil'
  | 'CurseOfNight'
  | 'SummonShade'
  | 'VenomSpit'
  | 'TailSweep'
  | 'DeathCoil';

export interface DuelOmen {
  Name: string;
  Text: string;
  Move: DuelMove;
}

export interface DuelCall {
  Index: number;
  Move: DuelMove;
  Name: string;
  Tell: string;
  Answer: DuelOption | null;
  Verdict: DuelVerdict | null;
  Hit: number | null;
  Explain: string | null;
}

export interface DuelChallenge {
  ChallengeId: string;
  Practice: boolean;
  Enraged: boolean;
  Stance: DuelStance;
  Omen: DuelOmen;
  BaseHit: number;
  Rounds: number[][];
  Calls: DuelCall[];
  FinisherHit: number;
  CallWindowMs: number;
}

export interface DuelStrike {
  Result: WorldBossStrikeResult;
  Damage: number;
  Multiplier: number;
  RightCalls: number;
  NoDamageDealt: boolean;
}

export interface DuelState {
  Result: WorldBossStrikeResult;
  Mode: string;
  Omen: DuelOmen;
  Challenge: DuelChallenge | null;
  Resolved: DuelStrike | null;
}

export interface DuelCallResponse {
  Result: WorldBossStrikeResult;
  Call: DuelCall | null;
  Strike: DuelStrike | null;
}

export function fetchDuel(): Promise<DuelState | null> {
  return authedGet<DuelState>('/api/v1/worldboss/duel');
}

/** Opens today's duel (spends the strike when its last call lands) or a free practice one. */
export function issueDuel(practice: boolean): Promise<DuelState | null> {
  return authedPost<DuelState>('/api/v1/worldboss/duel', { Practice: practice });
}

export function answerDuelCall(challengeId: string, index: number, option: DuelOption): Promise<DuelCallResponse | null> {
  return authedPost<DuelCallResponse>('/api/v1/worldboss/duel/call', { ChallengeId: challengeId, Index: index, Option: option });
}

// ---------------------------------------------------------------------------
// /api/v1/combat/projection (task 78)
// ---------------------------------------------------------------------------

/**
 * What one monster is worth to this character: the SERVER's projection from
 * the live payload (HuntingProjection), checked against the real tick by
 * HuntingProjectionTests. The client formats it and computes nothing.
 */
export interface HuntingEstimate {
  MonsterId: number;
  /** False when no swing can hurt it; the other fields are then 0. */
  CanDamage: boolean;
  SecondsPerKill: number;
  /** An 80% band around SecondsPerKill, from the hit and crit rolls. */
  SecondsPerKillLow: number;
  SecondsPerKillHigh: number;
  XpPerHour: number;
  GoldPerHour: number;
  /** Survives an hour of back-to-back fights on the larder it holds. */
  SurvivesWithFood: boolean;
  SurvivesWithoutFood: boolean;
  KillsBeforeDeathWithoutFood: number;
  FoodPerHour: number;
  /** Seconds until this larder is empty, when that ends the hour; else 0. Absent on an older server. */
  FoodLastsSeconds?: number;
  /** An empty larder sends the character fishing instead of on to its death. */
  FishesWhenFoodRunsOut?: boolean;
  /**
   * The one fight that opens the next region, for an unbeaten region boss;
   * 'None' for everything else. Absent on an older server.
   */
  FirstWin?: 'None' | 'Likely' | 'FoodRunsOut' | 'Unlikely';
  /** How long that fight takes when it runs badly; 0 when it is not won. */
  FirstWinSeconds?: number;
}

export interface CombatProjection {
  Slot: number;
  Monsters: HuntingEstimate[];
}

/** 409 when there is no live session to project from - the caller shows nothing. */
export function fetchCombatProjection(slot = 0): Promise<CombatProjection> {
  return authedGet<CombatProjection>(`/api/v1/combat/projection?slot=${slot}`);
}

/** A fishing trip by order (AutomationRules.DescribeErrand); ReturnTo is 0 when the character is on none. */
export interface FishingErrand {
  ReturnTo: number;
  /** Where the order would go with this larder; 0 while there is no such fight. */
  WouldFight: number;
  SecondsLeft: number;
  /** How long the larder feeds the fight with ReturnTo, an hour at most. */
  FoodSeconds: number;
  /** That fight is lost with food still there. */
  Falls: boolean;
  /** The least food time the order goes back for. */
  WorthSeconds: number;
}

/** 0-based slot. 409 when there is no live session. */
export function fetchFishingErrand(slot = 0): Promise<FishingErrand> {
  return authedGet<FishingErrand>(`/api/v1/character/fishing-errand?slot=${slot}`);
}

/** The server answers for this many pieces at once (GearPreview.MaxPieces). */
export const GEAR_PREVIEW_PIECES = 8;

export interface GearPreview {
  MonsterId: number;
  Now: HuntingEstimate;
  /** Each owned piece asked about, worn by itself in place of that slot's. */
  Pieces: { Id: number; Fight: HuntingEstimate }[];
  /** The fight in the Market piece asked about; null once it is sold. */
  Listing?: HuntingEstimate | null;
}

/** The same fight before and after wearing a piece, projected by the server. 409 without a live session. */
export function fetchGearPreview(slot: number, monsterId: number, pieces: readonly number[]): Promise<GearPreview | null> {
  return authedPost<GearPreview>('/api/v1/combat/gear-preview', {
    Slot: slot,
    MonsterId: monsterId,
    Pieces: pieces.slice(0, GEAR_PREVIEW_PIECES),
  });
}

/** The same question about a piece still on the Market, by its order. */
export function fetchListingPreview(slot: number, monsterId: number, orderId: number): Promise<GearPreview | null> {
  return authedPost<GearPreview>('/api/v1/combat/gear-preview', { Slot: slot, MonsterId: monsterId, Listing: orderId });
}

// ---------------------------------------------------------------------------
// /api/v1/character/stats
// ---------------------------------------------------------------------------

/**
 * One line of the character stat sheet (CharacterStatSheet on the server).
 * Every value is asked of the function the live tick uses, and every cap is
 * the clamp it applies - so the client formats and never computes.
 */
export interface StatSheetRow {
  Key: string;
  Label: string;
  Value: number;
  Unit: 'flat' | 'pct' | 'mult' | 'per_s' | 's';
  /** Null when nothing bounds the stat. */
  Cap: number | null;
  /** True when more of the stat buys nothing. */
  AtCap: boolean;
  Note: string | null;
}

export interface StatSheet {
  Slot: number;
  Sections: { Title: string; Rows: StatSheetRow[] }[];
}

/** 409 when there is no live session to read from. */
export function fetchCharacterStats(slot = 0): Promise<StatSheet> {
  return authedGet<StatSheet>(`/api/v1/character/stats?slot=${slot}`);
}

// ---------------------------------------------------------------------------
// /api/v1/skilltree
// ---------------------------------------------------------------------------

/**
 * The tree as the SERVER defines it (WarTreeRegistry via
 * NetworkBroadcastSystem.SkillTree.cs, since rework slice 2.5): shape, costs
 * and the text of every level. The screen draws this and holds no rule of its
 * own.
 */
export interface SkillTreeNodeDef {
  Id: number;
  Name: string;
  /** Slug into SKILL_ICONS; the rune glyph stands in while no art exists. */
  Icon: string;
  Blurb: string;
  Kind: 'Minor' | 'Notable' | 'Fork' | 'Bridge' | 'Keystone';
  Column: number;
  /** The second column a bridge joins, or -1. */
  BridgeColumn: number;
  Row: number;
  /** Points the column must hold before this node opens; 0 for none. */
  ColumnPointsGate: number;
  /** 0/1 for a pair in one row, 2 for a bridge, -1 for a node alone in its row. */
  Lane: number;
  MaxLevel: number;
  /** The other side of the fork, or -1. */
  Fork: number;
  /** Costs[l] is the price of going from level l to l + 1. */
  Costs: number[];
  /** Effects[l - 1] is what the node does at level l. */
  Effects: string[];
  Pending: boolean;
}

/** Which half of the tree: War is paid with skill points, Hearth with craft points (gathering mastery). */
export type SkillTreeHalf = 'war' | 'hearth';

export interface SkillTreeDefinition {
  /** 'hearth' on the Hearth half's answer; absent on the War half's (an older server). */
  Half?: SkillTreeHalf;
  /** Hearth only: summed gathering mastery levels per craft point. */
  MasteryLevelsPerPoint?: number;
  Columns: { Id: number; Name: string; Icon: string | null }[];
  Nodes: SkillTreeNodeDef[];
  /** Length of every rank array: Levels, drafts and commits. Node ids index it. */
  Slots: number;
  /** Points a column must hold before each row opens. */
  RowGates: number[];
  /** Points a bridge needs in BOTH columns it joins. */
  BridgeGate: number;
}

export interface SkillTreePreview {
  /** Null when the draft is legal. */
  Reason: string | null;
  Cost: number;
  PointsLeft: number;
  /** On top of the draft (or of the current tree, if the draft is illegal). */
  Nodes: { Id: number; Blocked: string | null; NextCost: number }[];
  /** Points in each column on that same basis; a bridge counts for both its columns. */
  ColumnPoints: number[];
  Before: StatSheet | null;
  After: StatSheet | null;
}

export interface SkillTreeCommitResult {
  Reason: string | null;
  Levels: number[];
  AvailableSkillPoints: number;
  Spent: number;
}

const skillTreeDefinitions = new Map<SkillTreeHalf, Promise<SkillTreeDefinition>>();

/** Fetched once per page load and half: the definition is the same for everyone. */
export function fetchSkillTreeDefinition(half: SkillTreeHalf = 'war'): Promise<SkillTreeDefinition> {
  let pending = skillTreeDefinitions.get(half);
  if (!pending) {
    pending = authedGet<SkillTreeDefinition>(half === 'hearth' ? '/api/v1/skilltree?half=hearth' : '/api/v1/skilltree').catch((e) => {
      skillTreeDefinitions.delete(half);
      throw e;
    });
    skillTreeDefinitions.set(half, pending);
  }
  return pending;
}

/** The player's ranks and respec state - off the snapshot since rework slice 2.1b. */
export interface SkillTreeState {
  Levels: number[];
  AvailableSkillPoints: number;
  FreeRespecUsed: boolean;
  PaidRespecGrants: number;
  PointsSpent: number;
  /** What a respec costs in gold when neither the free one nor a grant is left. */
  RespecGoldPrice: number;
  Gold: number;
  /** The Hearth half: craft points are derived from gathering mastery, never stored. */
  CraftPointsAvailable?: number;
  CraftPointsSpent?: number;
  /** A Hearth respec always costs gold, and never spends the War half's free respec. */
  HearthRespecGoldPrice?: number;
}

export function fetchSkillTreeState(): Promise<SkillTreeState> {
  return authedGet<SkillTreeState>('/api/v1/skilltree/state');
}

export async function previewSkillTree(levels: number[], slot = 0, half: SkillTreeHalf = 'war'): Promise<SkillTreePreview> {
  const res = await authedPost<SkillTreePreview>('/api/v1/skilltree/preview', { Levels: levels, Slot: slot, Half: half });
  if (!res) throw new AuthError('POST /api/v1/skilltree/preview answered nothing', 500);
  return res;
}

/** Buys the whole draft or nothing; a refusal still answers 200 with its Reason. */
export async function commitSkillTree(levels: number[], half: SkillTreeHalf = 'war'): Promise<SkillTreeCommitResult> {
  const res = await authedPost<SkillTreeCommitResult>('/api/v1/skilltree/commit', { Levels: levels, Half: half });
  if (!res) throw new AuthError('POST /api/v1/skilltree/commit answered nothing', 500);
  return res;
}

export interface SkillTreeRespecResult {
  Reason: string | null;
  Refunded: number;
  GoldSpent: number;
}

/**
 * Refunds the whole tree: with the free respec or a paid grant, or for gold
 * when `gold` is true. A refusal still answers 200 with its Reason.
 */
export async function respecSkillTreeRest(gold: boolean, half: SkillTreeHalf = 'war'): Promise<SkillTreeRespecResult> {
  const res = await authedPost<SkillTreeRespecResult>('/api/v1/skilltree/respec', { Gold: gold, Half: half });
  if (!res) throw new AuthError('POST /api/v1/skilltree/respec answered nothing', 500);
  return res;
}

// ---------------------------------------------------------------------------
// /api/v1/skilltree/presets (build presets, 2026-11-07)
// ---------------------------------------------------------------------------

export interface BuildPreset {
  Slot: number;
  Name: string;
  STR: number;
  DEX: number;
  CON: number;
  LCK: number;
  /** The War half's ranks, the skill tree's own rank buffer shape. */
  Levels: number[];
  PointsSpent: number;
  UpdatedAtUtc: string;
  /** The tree already is this preset's. */
  TreeMatches: boolean;
  /** Always false since skill tree v3: switching is free. Kept for old servers. */
  NeedsRespec: boolean;
  /** Your whole skill point budget still buys this build (a rebirth can shrink it). */
  Affordable?: boolean;
  /** The build's keystone, or ''. */
  Keystone?: string;
  /** BUILD_ACTIVITY flags: the activities that fight with this build's tree. */
  BoundActivities?: number;
  /** The saved gear and pets as they stand now; null when the build holds none. */
  Gear?: BuildGear | null;
}

/** One saved piece (BuildGearEngine on the server). BaseItemId is '' once it is gone. */
export interface BuildGearPiece {
  Slot: number;
  ItemId: number;
  BaseItemId: string;
  QualityTier: number;
  State: string;
}

export interface BuildGear {
  /** The fielded place it was saved from, 0 is the first. */
  Position: number;
  /** Who stands there now; null when nobody does. */
  CharacterId: string | null;
  Pieces: BuildGearPiece[];
  Pets: { Slot: number; PetId: string; Name: string; State: string }[];
}

/** Activities a build can be bound to (SkillLoadoutEngine.Activity on the server). */
export const BUILD_ACTIVITY = { WorldBoss: 1, Dungeon: 2 } as const;
export type BuildActivityName = 'worldboss' | 'dungeon';

/**
 * A suggested attribute split (masterplan P1-2): percent of the placed points.
 * Server-side BuildTemplates.All, where each row's measurement is recorded.
 */
export interface BuildTemplate {
  Key: string;
  Name: string;
  Why: string;
  MightPct: number;
  FinessePct: number;
  VigourPct: number;
  FortunePct: number;
  /** The regions it was measured for, inclusive. */
  FromRegion: number;
  ToRegion: number;
}

export interface BuildPresetList {
  MaxSlots: number;
  Presets: BuildPreset[];
  /** Absent on an older server. */
  Templates?: BuildTemplate[];
}

export interface BuildPresetTreeResult {
  Reason: string | null;
  Changed: boolean;
  Respecced: boolean;
  GoldSpent: number;
  Spent: number;
}

export function fetchBuildPresets(): Promise<BuildPresetList> {
  return authedGet<BuildPresetList>('/api/v1/skilltree/presets');
}

/** Saves the attributes given and the current skill tree (read by the server) under the slot. */
export async function saveBuildPreset(
  slot: number,
  name: string,
  attributes: Record<'STR' | 'DEX' | 'CON' | 'LCK', number>,
  /** Whose worn gear and pets to save with it; none when left out. */
  gearOf?: string,
): Promise<BuildPreset | null> {
  const res = await authedPost<{ Preset: BuildPreset | null }>('/api/v1/skilltree/presets/save', { Slot: slot, Name: name, ...attributes, CharacterId: gearOf });
  return res?.Preset ?? null;
}

/** Puts the build's saved gear and pets on; Gear says what became of each piece. */
export async function applyBuildPresetGear(slot: number): Promise<{ Reason: string | null; Gear: BuildGear | null }> {
  const res = await authedPost<{ Reason: string | null; Gear: BuildGear | null }>('/api/v1/skilltree/presets/gear', { Slot: slot });
  if (!res) throw new AuthError('POST /api/v1/skilltree/presets/gear answered nothing', 500);
  return res;
}

export async function deleteBuildPreset(slot: number): Promise<boolean> {
  const res = await authedPost<{ Removed: boolean }>('/api/v1/skilltree/presets/delete', { Slot: slot });
  return res?.Removed ?? false;
}

/** Binds (or unbinds) a build to an activity; one build per activity. Null on success. */
export async function bindBuildPreset(slot: number, activity: BuildActivityName, on: boolean): Promise<string | null> {
  const res = await authedPost<{ Reason: string | null }>('/api/v1/skilltree/presets/bind', { Slot: slot, Activity: activity, On: on });
  if (!res) throw new AuthError('POST /api/v1/skilltree/presets/bind answered nothing', 500);
  return res.Reason;
}

/** Makes the War half of the tree the preset's; a refusal answers with its Reason. */
export async function applyBuildPresetTree(slot: number, gold: boolean): Promise<BuildPresetTreeResult> {
  const res = await authedPost<BuildPresetTreeResult>('/api/v1/skilltree/presets/apply', { Slot: slot, Gold: gold });
  if (!res) throw new AuthError('POST /api/v1/skilltree/presets/apply answered nothing', 500);
  return res;
}

// ---------------------------------------------------------------------------
// /api/v1/player/gold-ledger (task 79)
// ---------------------------------------------------------------------------

export interface GoldLedgerCategory {
  /** The server's GoldSpendCategory name, e.g. "Reroll", "Village". */
  Category: string;
  Last7Days: number;
  Last30Days: number;
  SinceRecorded: number;
}

export interface GoldLedger {
  /** Every coin spent since the ledger began - what the Treasury deed pays on. */
  LifetimeSpent: number;
  /** First UTC day with a row (yyyy-mm-dd), or null when nothing is recorded yet. */
  RecordedSince: string | null;
  /** Biggest all-time sink first. */
  Categories: GoldLedgerCategory[];
  /**
   * Phase 2. First UTC day with an income row. Income began recording later
   * than spending, so it has its own date rather than sharing RecordedSince.
   */
  IncomeRecordedSince: string | null;
  /** Gold in, by source. `Category` holds the server's GoldIncomeSource name, e.g. "Combat", "ChestSale". */
  Income: GoldLedgerCategory[];
  MaterialsRecordedSince: string | null;
  /** Biggest all-time flow first. */
  Materials: MaterialFlow[];
}

export interface MaterialFlow {
  /** The CommodityRecords item id - a gathering slug or a catalogued id. */
  ItemId: string;
  /** The server's MaterialFlowDirection name: Gathered, Spent, LostToWarehouseCap, Sold or Discarded. */
  Direction: string;
  Last7Days: number;
  Last30Days: number;
  SinceRecorded: number;
}

export function fetchGoldLedger(): Promise<GoldLedger> {
  return authedGet<GoldLedger>('/api/v1/player/gold-ledger');
}

// ---------------------------------------------------------------------------
// Automation rules, "Orders" (task 85)
// ---------------------------------------------------------------------------

/** Mirrors `AutomationRules` on the server: 0 none, 1 fish when the larder runs dry, 2 step down after a death, 3 fuse stacks up to tier N. */
export const AUTOMATION_RULE = { None: 0, FishWhenLarderDry: 1, StepDownOnDeath: 2, AutoFuseToTier: 3 } as const;

/** One rule as the API speaks it: a fishing rule's Param is the spot's activity id (3001-3005), a fusion rule's is the tier. */
export interface AutomationRule {
  Type: number;
  Param: number;
}

export interface AutomationRulesView {
  /** 'Ok', or why a POST was refused (SlotLocked, DuplicateRule, NotAFishingSpot, TierOutOfRange, NotFielded...). */
  Result: string;
  Level: number;
  /** The level each of the three slots opens at. */
  UnlockLevels: number[];
  MaxFuseTier: number;
  FishingSpots: { ActivityId: number; Location: number }[];
  Characters: { CharacterId: string; Name: string; Slot: number; Rules: AutomationRule[] }[];
}

/**
 * The server's view of every fielded character's rules. The panel renders it
 * and decides nothing: the level gate, which spot is a fishing spot and which
 * tier is allowed are all the server's (`AutomationRules.Validate`).
 */
export function fetchAutomationRules(): Promise<AutomationRulesView> {
  return authedGet<AutomationRulesView>('/api/v1/automation-rules');
}

/** Replaces one character's three rules. A refusal answers 200 with its Result. */
export function saveAutomationRules(characterId: string, rules: AutomationRule[]): Promise<AutomationRulesView | null> {
  return authedPost<AutomationRulesView>('/api/v1/automation-rules', { CharacterId: characterId, Rules: rules });
}

// ---------------------------------------------------------------------------
// Rebirth on demand (task 88)
// ---------------------------------------------------------------------------

/**
 * What a rebirth would do right now, as the SERVER computes it
 * (`RebirthEngine.PreviewAsync`). The client renders it; it decides nothing.
 */
/** One reward on the rebirth roadmap. Kind: skill_points, xp, pet_slot, avatar, pet, title, badge. */
export interface RebirthRoadmapReward {
  Kind: string;
  Name: string;
  Detail: string;
  /** A sprite path for an avatar or a pet. */
  Art: string | null;
}

export interface RebirthRoadmapStep {
  Rebirth: number;
  Rewards: RebirthRoadmapReward[];
}

export interface RebirthPreview {
  RebirthCount: number;
  RenownedRebirths: number;
  Level: number;
  RenownLevel: number;
  /** The lowest level a rebirth can be taken at (RebirthRules.MinimumLevel). */
  MinimumLevel: number;
  /** Whether this rebirth, taken now, raises Renown. */
  Renowned: boolean;
  DamageBonusPctNow: number;
  DamageBonusPctAfter: number;
  /** The asymptote - never reached. */
  DamageBonusPctCap: number;
  ShardsEarned: number;

  // Task 114: what a rebirth pays now (RebirthRules).
  /** RebirthRules.BloodlineRebirths: the count that maxes the bloodline ceiling. NOT a cap since 2026-11-13. */
  MaxRebirths: number;
  /** Always false since 2026-11-13 - rebirth is unlimited. Kept for an older server. */
  Capped: boolean;
  /** The last rebirth that pays more than the bloodline ceiling (10 of 20). */
  RewardedRebirths: number;
  /** The highest value breeding can reach now, and after the next rebirth. */
  BloodlineCeilingNow: number;
  BloodlineCeilingAfter: number;
  SkillPointsFromRebirthsNow: number;
  SkillPointsFromRebirthsAfter: number;
  ReLevelXpBonusPct: number;
  /** The best level after this rebirth: below it, kills pay ReLevelXpBonusPct more XP. */
  PeakLevelAfter: number;
  SecondPetSlotRebirths: number;
  /** Gold to keep one piece, by quality tier 0..13 - the server's price. */
  KeepPriceByTier: number[];
  /** What every rebirth 1..MaxRebirths pays - RebirthRoadmap.Build on the server. */
  Roadmap: RebirthRoadmapStep[];

  // What goes.
  Gold: number;
  MaterialStacks: number;
  EquipmentPieces: number;
  MarketListings: number;
  SkillTreeLevels: number;
  AttributePoints: number;
  VillageNewcomers: number;
  /** Names the Hall's cull would let go - deleted, permanently. */
  HallLetGo: string[];
  /** F3: who leads this life. */
  HeadName?: string;
  /** F3: the heir who takes over at this rebirth, if one is named. */
  HandoverHeir?: string;
  /** F3: set when the heir no longer qualifies: the Head stays and the heir is cleared. */
  HandoverHeirProblem?: HouseholdRefusal;

  // What stays.
  Seals: number;
  SkillPointsFromSeals: number;
  InheritanceLevels: number;
  ShardBalance: number;
  Diamonds: number;
  HallMembersKept: number;
  VillageBuildingLevels: number;
  /** The Ancestral Boons the shards buy. Absent on an older server. */
  Boons?: BoonView[];
  /** The Rebirth Trials, and the one this life is under (0 = none). Absent on an older server. */
  Trials?: TrialView[];
  ActiveTrial?: number;
  /** Life records (RebirthRules.LifeRecord), in seconds; 0 = none / untimed. */
  LifeSeconds?: number;
  BestLifeSecondsTo50?: number;
  BestLifeSecondsTo100?: number;
}

/** One Rebirth Trial (TrialView / RebirthTrials on the server). */
export interface TrialView {
  Id: number;
  Name: string;
  Rule: string;
  Reward: string;
  TitleName: string;
  ForbidsVault: boolean;
  Completed: boolean;
  Active: boolean;
}

/** One Ancestral Boon (BoonView / LegacyPerkResolver on the server). */
export interface BoonView {
  /** The TargetUnlockId purchaseLegacyUnlock sends. */
  UnlockId: number;
  Name: string;
  Effect: string;
  Rank: number;
  MaxRank: number;
  /** Shards for the next rank, or -1 at the cap. */
  NextCost: number;
  /** Ranks the current balance buys at once, and their total cost. Absent on an older server. */
  AffordableRanks?: number;
  AffordableCost?: number;
}

export function fetchRebirthPreview(): Promise<RebirthPreview> {
  return authedGet<RebirthPreview>('/api/v1/rebirth/preview');
}

export type RebirthResultName =
  | 'Ok'
  | 'AlreadyReborn'
  | 'InFlight'
  | 'NotFound'
  | 'Failed'
  | 'ConfirmationRequired'
  | 'Capped'
  | 'NotEnoughGold'
  | 'KeepNotOwned'
  | 'LevelTooLow'
  | 'TrialUnavailable'
  | 'TrialForbidsVault';

export interface RebirthOutcome {
  Result: RebirthResultName;
  RebirthCount: number;
  RenownedRebirths: number;
  DamageBonusPct: number;
  ShardsEarned: number;
  Renowned: boolean;
}

/**
 * Ends the run. `expectedRebirthCount` is the count the preview showed - the
 * server's idempotency token, so a double tap or a stale page is refused
 * (409 AlreadyReborn) instead of rebirthing twice.
 *
 * Not `authedPost`: that throws away the body of a non-2xx answer, and every
 * refusal here carries a Result the panel has to show.
 */
/** The word the player types to rebirth - RebirthRules.ConfirmationWord on the server. */
export const REBIRTH_CONFIRMATION_WORD = 'REBIRTH';

export async function requestRebirth(
  expectedRebirthCount: number,
  confirm: string,
  keepEquipmentIds: number[] = [],
  trialId = 0,
): Promise<RebirthOutcome> {
  const token = storedToken();
  if (!token) throw new AuthError('not signed in', 401);

  const response = await fetch(api('/api/v1/rebirth'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ExpectedRebirthCount: expectedRebirthCount, Confirm: confirm, KeepEquipmentIds: keepEquipmentIds, TrialId: trialId }),
  });
  const text = await response.text();
  if (text) {
    try {
      return JSON.parse(text) as RebirthOutcome;
    } catch {
      // Not JSON - fall through to the status.
    }
  }
  throw new AuthError(`POST /api/v1/rebirth failed (HTTP ${response.status})`, response.status);
}

// ---------------------------------------------------------------------------
// Workshop commissions (task 83)
// ---------------------------------------------------------------------------

/** One material line of a commission's price, with what the player holds (backpack + village stash). */
export interface WorkshopCostLine {
  ItemId: string;
  Quantity: number;
  Held: number;
}

/** A region piece the Workshop can make, and the affixes its slot may carry. */
export interface WorkshopPiece {
  ItemId: number;
  BaseItemId: string;
  /** AffixRegistry ids legal for the slot - sent back unchanged as `AffixId`. */
  Affixes: string[];
}

export interface WorkshopRegion {
  Region: number;
  Unlocked: boolean;
  /** 0 when the Workshop is unbuilt. */
  FloorTier: number;
  FloorName: string;
  DurationSeconds: number;
  Cost: WorkshopCostLine[];
  Affordable: boolean;
  Pieces: WorkshopPiece[];
}

export interface WorkshopCommission {
  ItemId: number;
  BaseItemId: string;
  ChosenAffixId: string;
  FloorTier: number;
  FloorName: string;
  StartedEpoch: number;
  CompletionEpoch: number;
  SecondsRemaining: number;
  Ready: boolean;
}

export interface WorkshopCollected {
  InstanceId: number;
  BaseItemId: string;
  QualityTier: number;
  RarityName: string;
  AffixPayload: string;
}

export type WorkshopResultName =
  | 'Ok'
  | 'WorkshopNotBuilt'
  | 'UnknownPiece'
  | 'RegionLocked'
  | 'IllegalAffix'
  | 'Busy'
  | 'NotEnoughMaterials'
  | 'Restricted'
  | 'NothingToCollect'
  | 'NotReady'
  | 'NotFound';

/**
 * The Workshop as the SERVER sees it (`WorkshopCommissionEngine.ViewAsync`):
 * every floor, duration and price is computed there. The screen renders it and
 * decides nothing - a client copy of the price list is how the Village screen
 * once quoted a price the server did not charge.
 */
export interface WorkshopView {
  /** Set on the answer to a POST: why it did or did not happen. */
  Result: WorkshopResultName | null;
  WorkshopLevel: number;
  WorkshopFloorTier: number;
  MaxWorkshopLevel: number;
  HighestUnlockedRegion: number;
  /** The server's clock when this was read - the countdown runs from it. */
  NowEpoch: number;
  Regions: WorkshopRegion[];
  Commission: WorkshopCommission | null;
  Collected: WorkshopCollected | null;
}

export function fetchWorkshop(): Promise<WorkshopView> {
  return authedGet<WorkshopView>('/api/v1/workshop');
}

/** Places a commission. A refusal still answers 200 with the view and its `Result`. */
export async function placeCommission(itemId: number, affixId: string): Promise<WorkshopView> {
  const view = await authedPost<WorkshopView>('/api/v1/workshop/commission', { ItemId: itemId, AffixId: affixId });
  if (!view) throw new AuthError('POST /api/v1/workshop/commission answered nothing', 500);
  return view;
}

/** Collects a finished commission; `Collected` on the answer is the new piece. */
export async function collectCommission(): Promise<WorkshopView> {
  const view = await authedPost<WorkshopView>('/api/v1/workshop/collect', {});
  if (!view) throw new AuthError('POST /api/v1/workshop/collect answered nothing', 500);
  return view;
}

export interface MasterworkOffer {
  InstanceId: number;
  BaseItemId: string;
  QualityTier: number;
  /** Three affixes; the first is the one on the piece now. */
  Options: { Key: string; Magnitude: number }[];
}

export interface MasterworkView {
  /** Set on a POST: 'Ok' | 'NotFound' | 'NotOffered' | 'Expired' | 'Restricted'. */
  Result: string | null;
  Offers: MasterworkOffer[];
}

export function fetchMasterwork(): Promise<MasterworkView> {
  return authedGet<MasterworkView>('/api/v1/workshop/masterwork');
}

/** Keeps one of the three. A refusal still answers 200 with the offers and its `Result`. */
export async function pickMasterwork(instanceId: number, key: string): Promise<MasterworkView> {
  const view = await authedPost<MasterworkView>('/api/v1/workshop/masterwork', { InstanceId: instanceId, Key: key });
  if (!view) throw new AuthError('POST /api/v1/workshop/masterwork answered nothing', 500);
  return view;
}

// ---------------------------------------------------------------------------
// Loot chests (CHESTS_DUNGEONS_DIAMONDS.md section 1). Shapes mirror
// NetworkBroadcastSystem.LootChests.cs; REST JSON, not a packet struct.

export interface LootChestShelfRow {
  Tier: number;
  Name: string;
  Count: number;
  Odds: string[];
}

export interface LootChestShelf {
  Chests: LootChestShelfRow[];
  MaxDiamondsPerWeek: number;
}

export interface OpenedLootChest {
  Tier: number;
  Region: number;
  Materials: { ItemId: string; Quantity: number }[];
  Gold: number;
  Diamonds: number;
  Piece: { InstanceId: number; BaseItemId: string; QualityTier: number; RarityName: string } | null;
  /** The dungeon a ticket fell for, or empty. */
  DungeonTicket?: string;
  /** The Loot luck 10 inheritance milestone opened it one tier higher (Tier is the tier it paid as). */
  Upgraded?: boolean;
}

export interface LootChestOpenResult {
  Result: 'Ok' | 'NothingToOpen';
  Opened: OpenedLootChest[];
  Chests: LootChestShelfRow[];
}

export function fetchLootChests(): Promise<LootChestShelf> {
  return authedGet<LootChestShelf>('/api/v1/chests');
}

export async function openLootChests(tier: number, count: number): Promise<LootChestOpenResult> {
  const res = await authedPost<LootChestOpenResult>('/api/v1/chests/open', { Tier: tier, Count: count });
  if (!res) throw new AuthError('POST /api/v1/chests/open answered nothing', 500);
  return res;
}

// ---------------------------------------------------------------------------
// Expeditions (2026-11-13): benched ancestors away for a loot chest.
// ExpeditionEngine on the server; REST DTOs are hand-written by design.
// ---------------------------------------------------------------------------

export interface ExpeditionView {
  Id: number;
  Slot: number;
  CharacterId: string;
  Name: string;
  Region: number;
  Hours: number;
  AptitudeTotal: number;
  StartedAtEpoch: number;
  ReturnsAtEpoch: number;
  Returned: boolean;
  /** Gold-bought provisions: a better chance of the better chest. */
  Provisioned?: boolean;
}

export interface ExpeditionCandidate {
  CharacterId: string;
  Name: string;
  RaceId: number;
  AptitudeTotal: number;
  /** Extra percent toward a better chest, from the aptitude total. */
  UpgradePct: number;
}

export interface ExpeditionBoard {
  Slots: number;
  Region: number;
  Durations: number[];
  Active: ExpeditionView[];
  Candidates: ExpeditionCandidate[];
  /** Expeditions claimed ever, and the next title's name and count ('' / 0 when all are earned). */
  Claimed?: number;
  NextTitle?: string;
  NextTitleAt?: number;
  /** Gold-bought slots, and the next one's price (hours of own income); 0 when maxed. */
  SlotsBought?: number;
  NextSlotCost?: number;
  NextSlotHours?: number;
  /** Provisions price per entry of Durations (half the trip in hours of own income), and what they add. */
  ProvisionCosts?: number[];
  ProvisionUpgradePct?: number;
}

export function buyExpeditionSlot(): Promise<{ Result: string; Price: number } | null> {
  return authedPost('/api/v1/expeditions/buy-slot', {});
}

export function fetchExpeditions(): Promise<ExpeditionBoard | null> {
  return authedGet<ExpeditionBoard>('/api/v1/expeditions');
}

export function startExpedition(characterId: string, hours: number, provision = false): Promise<{ Result: string } | null> {
  return authedPost<{ Result: string }>('/api/v1/expeditions/start', { CharacterId: characterId, Hours: hours, Provision: provision });
}

export function claimExpedition(id: number): Promise<{ Ok: boolean; Tier: string; Region: number; Reason: string; Claimed?: number; Title?: string } | null> {
  return authedPost('/api/v1/expeditions/claim', { Id: id });
}
