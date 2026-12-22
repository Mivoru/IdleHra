using System.Collections.Generic;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// What an account deletion does to every table that names a player.
    /// </summary>
    /// <remarks>
    /// Modul: F6, release sprint 2026-12-10. The owner decided R1-R7 on
    /// 2026-12-10 (docs/release/F6_ACCOUNT_ERASURE_PROPOSAL_2026_12.md) and
    /// kept F6 in RC13 on 2026-12-13. The purge used to delete 13 tables by name.
    /// The schema has no foreign key to PlayerRecords, so nothing cascaded,
    /// and 59 tables with a PlayerId column were never touched: in the
    /// 2026-12-09 backup, 66 deleted accounts still had characters, gear,
    /// larders and income history. This list is the single answer to "what
    /// happens to table X when its player asks to be erased", and
    /// AccountErasurePlanGuardTests fails when a table that names a player
    /// is in none of its sections - so the next new table cannot be
    /// forgotten the same way.
    /// </remarks>
    internal static class AccountErasurePlan
    {
        /// <summary>
        /// The player's own game state and history: deleted by "PlayerId".
        /// </summary>
        internal static readonly string[] DeletedByPlayerId =
        {
            // The 11 the purge already deleted by player id.
            "VillageResidents",
            "VillageInfrastructures",
            "village_build_queue",
            "village_layout",
            "village_decoration",
            "PlayerDeviceRegistrations",
            "PlayerCraftingSlots",
            "masterwork_offers",
            "gold_spend_daily",
            "diamond_daily",
            "quest_line_claims",
            "password_reset_tokens",
            // N4: a pending guest claim holds an address and a password hash.
            "guest_account_claims",

            // F6: the ones it never reached.
            "CommodityRecords",
            "DailyQuestRecords",
            "DelveRunRecords",
            "DungeonProgress",
            "EquipmentInstances",
            "Expeditions",
            "GuildApplications",
            "GuildContributionLedgers",
            "LootChestWeeks",
            "LootChests",
            "MailboxInstances",
            "MarketEquipmentInstances",
            "PlayerChroniclePasses",
            "PlayerChronicleSeasons",
            "PlayerLegacyLedgers",
            "PlayerMissionCounters",
            "PlayerMissionDays",
            "PlayerProductionRegistries",
            "PlayerRegionCompletions",
            "PlayerSegmentationProfiles",
            "PlayerSkillUnlocks",
            "PlayerWardrobes",
            "VillageStashInstances",
            "boss_ascension_progress",
            "boss_challenge_completions",
            "characters",
            "cosmetic_items",
            // F1: the family chronicle. Kept for ever in play, erased with
            // the account like everything else the player owns.
            "family_chronicle_events",
            "gold_income_daily",
            "great_works_progress",
            "loot_tier_daily_counts",
            "material_flow_daily",
            "monster_codex_entries",
            "nav_progress",
            "notable_item_events",
            "pending_grants",
            "player_achievements",
            "player_build_presets",
            "player_collection",
            "player_funnel_events",
            "player_gold_daily_high",
            "player_inheritance_stats",
            "player_lifetime_achievements",
            "player_pets",
            "player_race_masteries",
            "player_race_unlocks",
            "player_skill_tree",
            "player_stat_samples",
            "player_titles",
            "player_world_boss_attempts",
            "seasonal_boss_clears",
            "split_brain_incidents",
            "village_newcomers",
            "world_boss_profiles",

            // R1 (owner, 2026-12-10): the premium balance movements are not
            // accounting records - the store's own order is - so they go.
            "EventHorizonPremiumLedgers",

            // R2 (owner, 2026-12-10): no penalty kept without a documented
            // purpose. Both purposes it had - judging an appeal and spotting a
            // repeat offence - need the account, and the account is what is
            // being erased: nothing kept would link a new account to this one.
            // An active appeal or legal claim would need a hold that stops the
            // erasure; none exists today (see the proposal document).
            "account_penalties",
        };

        /// <summary>
        /// Tables the purge handles with a statement of their own, because the
        /// player is named by another column or another player is involved.
        /// </summary>
        internal static readonly IReadOnlyDictionary<string, string> HandledSeparately = new Dictionary<string, string>
        {
            ["PlayerRecords"] = "the account row itself, deleted last by \"Id\"",
            ["PlayerRefreshTokens"] = "deleted by \"AccountId\" (the account's PlayerGuid)",
            ["AccountAnalyticsLogs"] = "deleted by \"AccountId\"",
            ["AccountSecurityQuotas"] = "deleted by \"AccountId\"",
            ["GuildMembers"] = "left through GuildManagementEngine.LeaveAsync first (a leader hands the guild on, the last member closes it); the erasure refuses to run while a membership row remains",
            ["PlayerRelationships"] = "deleted in both directions: \"PlayerId\" and \"TargetPlayerId\"",
            ["character_lineage_registry"] = "deleted by \"CharacterId\" for the player's characters, before the characters",
            ["MarketOrderRecords"] = "the player's own listings, deleted by \"SellerId\"",
            ["GuildTradeListings"] = "guild listings of the player's orders or escrowed items, deleted before them",
            ["cosmetic_market_listings"] = "the player's own listings, deleted by \"SellerId\"",
            ["chat_channel_messages"] = "messages the player wrote, deleted by \"SenderPlayerId\"",
            ["conversation_messages"] = "every private message to or from the player, deleted by \"LowPlayerId\" / \"HighPlayerId\"",
            ["historical_market_archives"] = "R3: KEPT GENERALISED - the erased side's id and order id set to 0, the item and commodity row ids cleared, the time cut to the UTC day; what is left is what the public price chart shows",
        };

        /// <summary>
        /// R1, the allow-list: payment records kept for accounting, refunds
        /// and receipt replay protection, with "PlayerId" set to 0 so they no
        /// longer lead to the game account.
        /// </summary>
        /// <remarks>
        /// Modul: R1 (owner, 2026-12-10): "do not assume an orphaned numeric
        /// PlayerId is anonymous" - a backup or a log still maps it to the
        /// person, so the id goes. The rest of the row is the purchase itself
        /// (store order id, product, time, refund state, diamonds granted).
        /// HandleRefundAlertAsync finds a purchase by its order id and treats
        /// a missing player as nothing to claw back, so a refund after the
        /// erasure still marks the purchase refunded. Retention period: for
        /// the owner's accountant to confirm (the proposal document).
        /// </remarks>
        internal static readonly IReadOnlyDictionary<string, string> KeptWithoutThePlayer = new Dictionary<string, string>
        {
            ["PrimaryPurchaseLedgers"] = "store order id, product, time, refund state: accounting and refunds",
            ["ProcessedTransactions"] = "store transaction id, product, diamonds granted, time: a receipt cannot be redeemed twice",
        };

        /// <summary>
        /// What Redis holds about a player, and what the erasure does to it.
        /// AccountErasureTests writes one of each and checks it is gone.
        /// </summary>
        /// <remarks>
        /// Modul: owner blocker 3, 2026-12-10. Found by listing every Redis
        /// write in the server. Pub/sub channels (chat, session eviction)
        /// store nothing; "migration:{token}" lives 30 seconds; everything
        /// else that names a player is here. Guild-level keys (guild board,
        /// locks, world firsts) name no player.
        /// </remarks>
        internal static readonly string[] RedisKeys =
        {
            "player:{id}:session_state - deleted",
            "player:{id}:gold_buffer, wood_buffer, stone_buffer, iron_ore_buffer - deleted",
            "player:{id}:push_tokens - deleted",
            "lock:player:{id} and lock:player:{id}:gen - deleted",
            "telemetry:last_event:{id} - deleted",
            "telemetry:hot_counts, fields {id}:* - deleted",
            "players:dirty_session_state, member {id} - removed",
            "global:delayed_push_triggers, members {id}|* - removed",
            "leaderboard:mastery, member {id} - removed (the next rebuild reads the database, where the player is gone)",
            "boss:*:contributions, field {id} - removed",
        };
    }
}
