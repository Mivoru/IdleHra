using System.Collections.Concurrent;
using System.Linq;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Engine
{
    public struct MarketMatchNotification
    {
        public long PlayerId;
        public long GoldDelta;
        // If buyer receives an item, they get the instance ID.
        public long? NewEquipmentInstanceId; 
    }

    // Modul: auto-salvage proceeds, from the loot worker back to the tick.
    //
    // CombatLootEngine drains its request queue on a background poll loop and
    // has no ref access to the live TickStatePayload, so gold it earns on the
    // player's behalf has to come home the same way ForgeUpgradeNotification
    // and MarketMatchNotification do.
    //
    // It carries the COUNT as well as the gold because the client shows
    // "salvaged 14 drops for 2,300g" - the count is what tells the player the
    // setting is doing something, and a sum alone would look like combat gold.
    public struct AutoSalvageNotification
    {
        public long PlayerId;
        public long GoldGained;
        public int ItemsSalvaged;
    }

    // Modul: proceeds of a chest sale, correcting a LIVE session's displayed
    // gold.
    //
    // THE OPPOSITE OF AutoSalvageNotification, and the difference is the whole
    // reason there are two of these rather than one:
    //
    //   AutoSalvage - the loot worker wrote NO row. The tick thread adds the
    //     gold to CurrentGold *and* to RedisPendingGoldDelta, and the next
    //     checkpoint banks it. This is how combat gold has always worked.
    //
    //   ChestSale - VillageChestEngine already wrote CommodityRecords["gold"]
    //     inside its own transaction. The tick thread must move CurrentGold so
    //     the number on screen is true, and must NOT touch
    //     RedisPendingGoldDelta - the checkpoint applies that as an INCREMENT
    //     to the row the engine has already credited, so adding it here pays
    //     the player twice.
    //
    // Getting that backwards is a duplication bug that only shows up one
    // checkpoint later, which is why it is written down rather than inferred.
    public struct ChestSaleGoldNotification
    {
        public long PlayerId;
        public long GoldGained;
    }

    // Modul: a settings change that the tick thread's payload has to learn
    // about immediately.
    //
    // TickStatePayload.AutoSalvageBelowTier is hydrated at login, so a player
    // who changes the setting mid-session would otherwise see it take effect at
    // their next sign-in - i.e. a toggle that appears to do nothing, which is
    // the exact failure mode half this project's bug reports have been.
    public struct ChestSettingsNotification
    {
        public long PlayerId;
        public int AutoSalvageBelowTier;
        /// <summary>Packed per-region floors - see ChestSalvageRules.</summary>
        public int AutoSalvageRegionTiers;
    }

    // Modul: task 85. The REST setter has written characters."AutomationRules";
    // the live register has to hear it too, or a rule set mid-session would
    // not act until the next sign-in - a toggle that does nothing, the same
    // shape ChestSettingsNotification exists for.
    public struct AutomationRulesNotification
    {
        public long PlayerId;
        public Guid CharacterId;
        public long PackedRules;
    }

    public struct AchievementClaimRequest
    {
        public long PlayerId;
        public uint AchievementId;
        public LiveSessionContext LiveSession;
    }

    // Modul 13: ForgeSplicingEngine.ExecuteFusionAsync runs on a background
    // Task.Run thread with only value-type copies (no ref access to the live
    // TickStatePayload), so a successful upgrade is reported back to the tick
    // thread through this queue rather than mutated directly.
    public struct ForgeUpgradeNotification
    {
        public long PlayerId;
        public int ResultingQualityTier;
    }

    // Modul 16/21: EquipmentSlotEngine's equip/unequip handlers run on a
    // background Task.Run thread with no ref access to the live TickStatePayload,
    // so the resulting slot state (plus pre-computed, allocation-free-to-read
    // affix totals for StatsCalculator) is reported back through this queue.
    // Modul: race unlock feedback. One newly granted race for one player.
    // Unmanaged, like every other notification on these queues, so draining it
    // on the tick thread allocates nothing.
    public struct RaceUnlockNotification
    {
        public long PlayerId;
        public byte RaceId;
    }

    public struct EquipmentSlotUpdateNotification
    {
        public long PlayerId;

        // Modul: per-character equipment. WHICH character changed. Equipment
        // used to be account-wide, so the tick thread could apply an update
        // without asking - now it has to route the change to the right slot's
        // register, or equipping a helmet on the miner would re-stat the
        // swordsman.
        public System.Guid CharacterId;

        public long EquippedWeaponId;
        public long EquippedHelmetId;
        public long EquippedChestId;
        public long EquippedGlovesId;
        public long EquippedLeggingsId;
        public long EquippedBootsId;
        public long EquippedAmuletId;
        public long EquippedRingId;

        // Modul: which of the three weapon families, for the hit effect. See
        // EquipmentSlotEngine.ResolveWeaponKind - the client cannot work it out
        // from an instance id without fetching an inventory.
        public byte EquippedWeaponKind;

        // Modul: the tool loadout, resolved with the rest of the gear.
        // The tick needs a tier and three percentages, not three instance ids -
        // and recomputing them from the database on a 10Hz path is exactly what
        // this notification exists to avoid.
        public byte AxeToolTier;
        public byte PickaxeToolTier;
        public byte RodToolTier;
        public ushort ToolAxeSpeedPct;
        public ushort ToolPickaxeSpeedPct;
        public ushort ToolRodSpeedPct;
        // Per tool, so each pays only its own profession (2026-10-29).
        public ushort ToolAxeYieldPct;
        public ushort ToolPickaxeYieldPct;
        public ushort ToolRodYieldPct;
        public ushort ToolAxeRareFindPct;
        public ushort ToolPickaxeRareFindPct;
        public ushort ToolRodRareFindPct;
        /// <summary>The six tool fields above were filled (EquipmentSlotEngine.WithCharacterToolsAsync); otherwise the tick leaves the payload's alone.</summary>
        public bool ToolsResolved;
        // Modul: Affix System Unification. Was four loose ints, which could
        // only carry four of the GDD's twelve affixes - the other eight had
        // nowhere to go and silently contributed nothing.
        public EquippedAffixTotals AffixTotals;

        // Modul: Architecture Overhaul, Part 4. Per-slot SetId, so the
        // tick thread can cache them onto TickStatePayload for
        // SetBonusEngine.Evaluate at recalculation time.
        //
        // Modul: seven-slot set bonuses. Was three loose ints that collapsed
        // four armour slots into one - see EquippedSetIds.
        public EquippedSetIds SetIds;
    }

    // Modul: GuildManagementEngine's create/join/leave/kick handlers run on
    // background threads and commit membership to the database first; this
    // notification is how the tick thread learns a live player's GuildId
    // changed mid-session so it can update the tick-thread-owned
    // _guildMembersIndex and the player's TickStatePayload.GuildId, then
    // push a ReloadState packet. Before this queue existed, GuildId was
    // load-once-at-login and never changed for a session's lifetime.
    public struct GuildMembershipChangeNotification
    {
        public long PlayerId;
        public long OldGuildId;
        public long NewGuildId;
    }

    // Modul: generic client error-feedback channel - the engines that
    // reject a market/forge/reroll/guild-contribution request run on
    // background Task.Run threads (via SafeDispatchAsync) and cannot write
    // TickStatePayload's CommandResultSlot0-3 ring buffer directly (it is
    // a struct field on the tick-thread-owned dictionary, not reachable
    // by reference from another thread); they enqueue this notification
    // instead, and the tick thread drains it into the payload the same
    // way every other cross-thread report in this codebase works (see
    // GuildMembershipChangeNotification for the identical pattern).
    // Modul: larder. LarderEngine does its work on a background dispatch task
    // inside a Serializable transaction, but the live TickStatePayload belongs
    // to the 10Hz tick thread alone. This carries the committed slot contents
    // back to it - the same hand-off shape as ActivityChangeNotification.
    public struct LarderSlotUpdateNotification
    {
        public long PlayerId;
        // 0-based, matching the wire. The tick-thread drain maps it onto the
        // 1-based Food1/Food2/Food3 payload fields.
        public int SlotIndex;
        public int ItemId;
        // How many were taken from the chest for this slot - a DELTA the tick
        // adds, never an absolute count (see LarderTickCoordinator).
        public int Added;
    }

    // Modul: a dungeon run's XP (DungeonEngine) - decided and committed off the
    // tick, applied on it, because the tick owns XP and the level-up loop.
    // Always for the main character (slot 1), the run's champion.
    public struct DungeonXpGrantNotification
    {
        public long PlayerId;
        public long Xp;
    }

    public struct CommandResultNotification
    {
        public long PlayerId;
        public byte ResultCode;
    }

    public struct MailClaimRequest
    {
        public long PlayerId;
        public long MailId;
        public long GoldAttachment;
        public bool HasItem;
    }

    /// <summary>
    /// A recount of how many backpack slots a player occupies, handed to the
    /// tick thread after an operation that changed it.
    ///
    /// THIS EXISTS BECAUSE A FULL BACKPACK WAS UNRECOVERABLE.
    ///
    /// InventorySpaceRemaining was only ever refreshed from two places: the
    /// session load, and a loot drop carrying a census. ProcessSubTick returns
    /// immediately when the value is 0, so no combat ran, so no loot dropped,
    /// so no census arrived - and depositing to the bank, claiming mail or
    /// selling on the market all changed the database without touching the
    /// live payload. The player freed slots, watched the count stay at 0, and
    /// had no way back except reconnecting.
    ///
    /// Every path that adds or removes a backpack item now enqueues one of
    /// these. Same hand-off shape as CombatLootDropQueue: an unmanaged struct
    /// in a lock-free queue, drained by the thread that owns the payload.
    /// </summary>
    public struct InventoryCensusNotification
    {
        public long PlayerId;
        public int OccupiedSlots;
    }

    public struct BirthNotification
    {
        public long PlayerId;
        public System.Guid ChildCharacterId;
        public long GeneticVector;

        /// <summary>
        /// The price BreedingEngine already debited from CommodityRecords["gold"].
        /// The tick moves the session's CurrentGold by this and NOT the pending
        /// delta - the row is already right, and banking it again would charge
        /// twice (CLAUDE.md, "two gold paths"). Without it the header kept
        /// showing the pre-breeding balance for the rest of the session.
        /// </summary>
        public long GoldSpent;
    }

    public struct WorldBossAttemptUpdateNotification
    {
        public long PlayerId;
        public byte AttemptCount;
    }

    public struct MasteryUpdateNotification
    {
        public long PlayerId;
        public int RaceId;
        public int MasteryLevel;
    }

    public struct GuildUpdateNotification
    {
        public long GuildId;
        public bool IsMining;
        public int NewLevel;
    }

    public struct CraftingCompletionNotification
    {
        public long PlayerId;
        public int CraftedItemId;
        // Units produced by this craft. Commodity crafts batch (quantity N in one
        // notification); equipment crafts are always 1.
        public int Quantity;
    }

    public struct InfrastructureUpdateNotification
    {
        public long PlayerId;
        public byte ForgeLevel;
        public byte InnLevel;
        public byte BreedingLevel;
        public byte AcademyLevel;
        public byte CurrentPopulationCount;
        public int MaxPopulationCapacity;
        public int InnMaturationBonus;
        public int CurrentToolTier;

        // Modul 16: passive-production buildings, extended in this pass so an
        // UpgradeBuilding command against Lumberjack/Quarry/Mine/Warehouse
        // replicates immediately instead of only refreshing at next login.
        public byte LumberjackLevel;
        public byte MineLevel;
        public byte WarehouseLevel;

        // Modul: Play Mode audit fix - see StateUpdatePacket's own comment.
        public byte TownHallLevel;
        public byte CraftingWorkshopLevel;
        /// <summary>Village 2's Shrine, copied onto TickStatePayload.ShrineLevel.</summary>
        public byte ShrineLevel;

        // Modul 16: timed upgrade queue - PendingUpgradeBuildingId == 0 means
        // no upgrade is currently in flight for this player's village (only
        // one building may be queued at a time, see
        // VillageManagementEngine.ExecuteUpgradeBuildingAsync).
        public byte PendingUpgradeBuildingId;
        public long PendingUpgradeCompletesAtEpoch;

        /// <summary>
        /// The gold BuildingId's upgrade already debited from
        /// CommodityRecords["gold"], or 0 for a structural building (which
        /// pays in materials only). The tick moves the session's CurrentGold
        /// by this and NOT the pending delta - the row is already right, and
        /// banking it again would charge twice (CLAUDE.md, "two gold paths").
        /// Mirrors BirthNotification.GoldSpent exactly.
        /// </summary>
        public long GoldSpent;
    }

    public struct MentorshipUpdateNotification
    {
        public long PlayerId;
    }

    /// <summary>
    /// The gold ExecuteRecruitVillagerAsync already debited from
    /// CommodityRecords["gold"] for "the feast" - paying gold for an
    /// immediate villager rather than waiting for the Inn's free arrival
    /// clock. Mirrors BirthNotification.GoldSpent; this path previously
    /// enqueued nothing at all, so the live session never learned it had
    /// spent anything until relogin.
    /// </summary>
    public struct VillagerRecruitmentNotification
    {
        public long PlayerId;
        public long GoldSpent;
    }

    // Modul 13.4.3: newly-completed regions from this Codex processing batch
    // only (see CodexEngine.ExecuteAsync) - CompletedRegionFlags is OR'd into
    // TickStatePayload.CompletedAreaFlags on drain, never assigned outright, so
    // regions completed earlier this session are preserved.
    public struct RegionCompletionNotification
    {
        public long PlayerId;
        public int CompletedRegionFlags;
    }

    public struct QuarantineNotification
    {
        public long PlayerId;
        /// <summary>True when a moderator cleared the account; false (the default) quarantines it.</summary>
        public bool Lifted;
    }

    // Modul: cross-shard guild war. Carries the result of a shard attack back
    // to the tick thread. The mesh call is a network round trip and used to run
    // synchronously inside the 10 Hz loop, blocking every player's simulation
    // on one player's request.
    //
    // SecurityViolationStatus is threaded back rather than acted on off-thread:
    // terminating a session is tick-thread work, and the drain is the only place
    // that can safely touch the payload. 0 means the attack was accepted.
    public struct ShardAttackResultNotification
    {
        public long PlayerId;
        public uint ProcessingStatus;
        public System.Guid MatchUuid;
        public long GlobalNodeRemainingHp;
        public int ActiveMatchMmr;
    }

    public struct LegacyStoreUpdateNotification
    {
        public long PlayerId;
        public int LegacyShardBalance;
        public int CitizenMultiSlotsUnlocked;

        // Modul: only the Prestige perk-purchase path (LegacyStoreEngine.
        // ExecutePerkPurchaseAsync) populates LegacyPerks and sets this
        // true - the citizen-slot path leaves both at their default (0/
        // false), so the drain in SimulationEngine must check this flag
        // before overwriting CachedLegacyPerks, or every citizen-slot
        // purchase would silently zero out a player's purchased perk ranks.
        public long LegacyPerks;
        public bool HasLegacyPerksUpdate;
    }

    // Modul: CommandType.SyncBillingStatus's result - the client's live
    // TickStatePayload.PremiumCurrency only ever changes through explicit
    // in-tick mutation (see SetPremiumCurrency call sites), so a purchase
    // verified out-of-band through the REST /api/v1/billing/verify endpoint
    // (which writes PlayerRecords.PremiumDiamonds directly to the database
    // and never touches the in-memory active-player payload) would
    // otherwise stay invisible to an already-connected session until its
    // next full ReloadState. This notification carries the DB-authoritative
    // balance back onto the live payload on demand instead.
    public struct BillingSyncNotification
    {
        public long PlayerId;
        public int PremiumDiamondsBalance;
        /// <summary>What a reward paid, for the header's "+5"; 0 for a purchase or a plain re-read.</summary>
        public int DiamondsGained;
    }

    public struct GuildLogisticsDepotUpdateNotification
    {
        public long GuildId;
        public int MaterialId;
        public long CurrentStock;
        public long TargetRequirement;
        public int Level;
    }

    // Co-op PvE guild raid boss update. Distinct from GuildCombatSimulationUpdateNotification,
    // which is the unrelated PvP guild-vs-guild war turn engine.
    public struct GuildRaidBossUpdateNotification
    {
        public long GuildId;
        public int RaidTier;
        public long RaidBossCurrentHp;
        public long RaidBossMaxHp;
    }

    public struct GuildCombatSimulationUpdateNotification
    {
        public long MatchId;
        public long AttackingGuildId;
        public long DefendingGuildId;
        public int TurnCounter;
        public int DamageDelta;
    }

    public struct MentorshipContractUpdateNotification
    {
        public long PlayerId;
        public long MentorPlayerId;
        public double ExpBonusMultiplier;
        public byte ActiveContractCount;

        // Modul 13.4.3: unix-epoch-seconds until which this player's character
        // XP generation is reduced by 20 percent, set on early contract
        // termination (see MentorshipEngine.ExecuteTerminateMentorshipAsync). 0
        // on the "contract established" path (no penalty).
        public long XpPenaltyExpiresEpoch;
    }

    public struct CodexMultiplierUpdateNotification
    {
        public long PlayerId;
        public float YieldMultiplier;
        public float DamageMultiplier;
    }

    public class PlayerSessionRegistry
    {
        private readonly ConcurrentDictionary<long, bool> _onlinePlayers = new();
        public ConcurrentQueue<MarketMatchNotification> MarketMatchQueue { get; } = new();

        // Modul: the chest's drain, reporting what it earned. See
        // AutoSalvageNotification.
        public ConcurrentQueue<AutoSalvageNotification> AutoSalvageQueue { get; } = new();

        // Modul: a chest sale's proceeds, and a chest settings change. Both
        // originate on an HTTP thread, which owns no payload. Read
        // ChestSaleGoldNotification's comment before touching the drain - it
        // does NOT bank the delta, and AutoSalvageQueue's does.
        public ConcurrentQueue<ChestSaleGoldNotification> ChestSaleGoldQueue { get; } = new();
        public ConcurrentQueue<ChestSettingsNotification> ChestSettingsQueue { get; } = new();

        // Task 85: a character's automation rules, changed over REST - see
        // AutomationRulesNotification.
        public ConcurrentQueue<AutomationRulesNotification> AutomationRulesQueue { get; } = new();

        // Task 78: a REST handler's request for a copy of the live payload -
        // see PayloadSnapshotOrder.
        public ConcurrentQueue<FolkIdle.Server.Domain.Combat.PayloadSnapshotOrder> PayloadSnapshotQueue { get; } = new();
        public ConcurrentQueue<AchievementClaimRequest> AchievementClaimQueue { get; } = new();
        public ConcurrentQueue<ForgeUpgradeNotification> ForgeUpgradeQueue { get; } = new();
        public ConcurrentQueue<EquipmentSlotUpdateNotification> EquipmentSlotUpdateQueue { get; } = new();

        // Modul: race unlock feedback. CodexEngine grants races from a
        // background loop, off the tick thread, so the live payload learns
        // about it the same way it learns about every other off-thread result.
        public ConcurrentQueue<RaceUnlockNotification> RaceUnlockQueue { get; } = new();
        public ConcurrentQueue<MailClaimRequest> MailClaimRequestQueue { get; } = new();
        public ConcurrentQueue<BirthNotification> BirthNotificationQueue { get; } = new();
        public ConcurrentQueue<WorldBossAttemptUpdateNotification> WorldBossAttemptUpdateQueue { get; } = new();

        /// <summary>
        /// Shield-wheel strikes from REST, waiting for the tick to add A x G from
        /// the payload (task 36, spec 5.7). Drained with a budget.
        /// </summary>
        public ConcurrentQueue<FolkIdle.Server.Domain.Combat.WorldBossStrike.WorldBossStrikeOrder> WorldBossStrikeQueue { get; } = new();
        /// <summary>
        /// Duel quotes from REST: the tick answers each with the striker's
        /// base hit and stance from the payload (BossDuelService).
        /// </summary>
        public ConcurrentQueue<FolkIdle.Server.Domain.Combat.WorldBossStrike.DuelQuoteRequest> WorldBossQuoteQueue { get; } = new();
        public ConcurrentQueue<MasteryUpdateNotification> MasteryUpdateQueue { get; } = new();
        public ConcurrentQueue<GuildUpdateNotification> GuildUpdateQueue { get; } = new();
        public ConcurrentQueue<CraftingCompletionNotification> CraftingCompletionQueue { get; } = new();
        public ConcurrentQueue<InfrastructureUpdateNotification> InfrastructureUpdateQueue { get; } = new();
        public ConcurrentQueue<MentorshipUpdateNotification> MentorshipUpdateQueue { get; } = new();
        public ConcurrentQueue<VillagerRecruitmentNotification> VillagerRecruitmentUpdateQueue { get; } = new();
        public ConcurrentQueue<QuarantineNotification> QuarantineNotificationQueue { get; } = new();
        public ConcurrentQueue<ShardAttackResultNotification> ShardAttackResultQueue { get; } = new();
        public ConcurrentQueue<LegacyStoreUpdateNotification> LegacyStoreUpdateQueue { get; } = new();
        public ConcurrentQueue<GuildLogisticsDepotUpdateNotification> GuildLogisticsDepotUpdateQueue { get; } = new();
        public ConcurrentQueue<GuildCombatSimulationUpdateNotification> GuildCombatSimulationUpdateQueue { get; } = new();
        public ConcurrentQueue<GuildRaidBossUpdateNotification> GuildRaidBossUpdateQueue { get; } = new();
        public ConcurrentQueue<MentorshipContractUpdateNotification> MentorshipContractUpdateQueue { get; } = new();
        public ConcurrentQueue<CodexMultiplierUpdateNotification> CodexMultiplierUpdateQueue { get; } = new();
        public ConcurrentQueue<RegionCompletionNotification> RegionCompletionUpdateQueue { get; } = new();
        public ConcurrentQueue<CombatLootDropNotification> CombatLootDropQueue { get; } = new();

        // Modul: see InventoryCensusNotification. A full backpack used to be a
        // dead end, because the only thing that recomputed free space was a
        // loot drop and loot drops need free space.
        public ConcurrentQueue<InventoryCensusNotification> InventoryCensusQueue { get; } = new();

        // Modul: Deploy activation fix. ChangeCharacterActivityAsync runs on
        // a background dispatch task (it does real DB work inside a
        // Serializable transaction), but the live TickStatePayload is owned
        // exclusively by the 10Hz tick thread and must never be mutated from
        // anywhere else. This is the established hand-off for exactly that
        // situation - the same shape as CombatLootDropQueue and
        // RegionCompletionUpdateQueue above. An unmanaged struct in a
        // lock-free queue, so the tick-thread drain allocates nothing.
        public ConcurrentQueue<ActivityChangeNotification> ActivityChangeQueue { get; } = new();

        // Modul: a payload re-read from the database, waiting to be applied by
        // the thread that owns _activePlayers.
        //
        // ReloadState has to go to the database, which the 10Hz tick must not
        // wait on - so the read happens on a task and the RESULT comes back
        // here. Writing the dictionary from that task instead was a data race
        // against the tick iterating it, and it cost a player their fight: the
        // symptom was "deployed to Wild Boar, but nothing is happening".
        public ConcurrentQueue<TickStatePayload> StateReloadQueue { get; } = new();

        // Task 88: a rebirth the REST handler hands to the tick, which owns
        // the live payload - see RebirthTickCoordinator.
        public ConcurrentQueue<FolkIdle.Server.Domain.Progression.RebirthRequest> RebirthRequestQueue { get; } = new();

        // Modul: checkpoints off the tick thread (task 43). CheckpointWriter
        // commits a flush on its own partition and reports back here; the tick
        // drains this ahead of StateReloadQueue - see CheckpointAckTickCoordinator.
        public ConcurrentQueue<FolkIdle.Server.Domain.Shared.FlushAck> FlushAckQueue { get; } = new();

        // Modul: larder - see LarderSlotUpdateNotification.
        public ConcurrentQueue<LarderSlotUpdateNotification> LarderSlotUpdateQueue { get; } = new();

        // Modul: dungeon XP - see DungeonXpGrantNotification.
        public ConcurrentQueue<DungeonXpGrantNotification> DungeonXpGrantQueue { get; } = new();

        // Modul: Guild War scoreboard sync - see
        // GuildWarScoreboardNotification for what was missing.
        public ConcurrentQueue<GuildWarScoreboardNotification> GuildWarScoreboardQueue { get; } = new();

        // Modul: Loot Event Feed. Deliberately a SECOND queue rather than
        // reusing CombatLootDropQueue above. That one is drained by
        // SimulationEngine's tick thread purely to decrement
        // InventorySpaceRemaining; this one is drained by
        // NetworkBroadcastSystem to push a ResponseLootDropPacket to the
        // owning player's socket. A single queue cannot serve both, since
        // whichever consumer dequeued an entry first would consume it.
        public ConcurrentQueue<FolkIdle.Server.Network.ResponseLootDropPacket> OutboundLootDropQueue { get; } = new();
        public ConcurrentQueue<GuildMembershipChangeNotification> GuildMembershipChangeQueue { get; } = new();
        public ConcurrentQueue<CommandResultNotification> CommandResultQueue { get; } = new();
        public ConcurrentQueue<BillingSyncNotification> BillingSyncQueue { get; } = new();

        // Every reward paid into the rows posts here after its commit, and the read
        // of the rows comes back on the second one. See WalletTickCoordinator.
        public ConcurrentQueue<FolkIdle.Server.Domain.Shared.WalletSyncNotification> WalletSyncQueue { get; } = new();
        public ConcurrentQueue<FolkIdle.Server.Domain.Shared.WalletRead> WalletReadQueue { get; } = new();

        /// <summary>Tells the player's live session that a committed reward (or gold fee) moved its balance.</summary>
        public void AnnounceWalletChange(long playerId, long goldChange, int diamondsGained = 0)
            => WalletSyncQueue.Enqueue(new FolkIdle.Server.Domain.Shared.WalletSyncNotification { PlayerId = playerId, GoldChange = goldChange, DiamondsGained = diamondsGained });

        // Modul: inheritance stats - a committed purchase reaching the live payload.
        public ConcurrentQueue<InheritanceSyncNotification> InheritanceSyncQueue { get; } = new();

        // Modul: skill tree. Same pattern and the same reason - the tick thread
        // owns the payload, so a level bought over HTTP arrives here rather
        // than being written across threads.
        public ConcurrentQueue<SkillTreeSyncNotification> SkillTreeSyncQueue { get; } = new();

        // Modul: single shared enqueue point for the generic client
        // error-feedback channel, called from every engine that rejects a
        // market/forge/reroll/guild-contribution request (MarketEscrowEngine,
        // ForgeSplicingEngine, AffixRerollEngine, GuildContributionEngine)
        // instead of each duplicating the same three-line notification
        // construction. Callers holding an optional/nullable
        // PlayerSessionRegistry reference use the null-conditional
        // operator (playerRegistry?.EnqueueCommandResult(...)) so a
        // registry-less construction (some test fixtures) degrades to a
        // safe no-op rather than a null-reference exception.
        //
        // Modul: Full-Stack Production Hardening Phase 3, Part 5. This
        // method still only enqueues - it is called from arbitrary
        // background SafeDispatchAsync threads (market/forge/reroll/guild
        // engines) with no safe ref access to TickStatePayload, so the
        // actual circular 4-slot ring-buffer append (advancing
        // CommandResultRingWriteIndex, overwriting the oldest slot) happens
        // in SimulationEngine's single-threaded tick-loop drain of
        // CommandResultQueue, the only place that legitimately holds a ref
        // into _activePlayers.
        public void EnqueueCommandResult(long playerId, byte resultCode)
        {
            CommandResultQueue.Enqueue(new CommandResultNotification { PlayerId = playerId, ResultCode = resultCode });
        }

        public void RegisterPlayer(long playerId)
        {
            _onlinePlayers[playerId] = true;
        }

        public void UnregisterPlayer(long playerId)
        {
            _onlinePlayers.TryRemove(playerId, out _);
        }

        public bool IsPlayerOnline(long playerId)
        {
            return _onlinePlayers.ContainsKey(playerId);
        }

        public int GetOnlinePlayerCount()
        {
            return _onlinePlayers.Count;
        }

        public long[] GetOnlinePlayerIds()
        {
            return _onlinePlayers.Keys.ToArray();
        }

        public void EnqueueGuildUpdate(GuildUpdateNotification notification)
        {
            GuildUpdateQueue.Enqueue(notification);
        }
    }
}
