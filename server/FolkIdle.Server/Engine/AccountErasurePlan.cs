using System.Collections.Generic;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// What an account deletion does to every table that names a player.
    /// </summary>
    /// <remarks>
    /// Modul: F6, release sprint 2026-12-10. PROPOSAL - THE RETENTION LIST
    /// IS THE OWNER'S DECISION. The purge used to delete 13 tables by name.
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
            "gold_spend_daily",
            "diamond_daily",
            "quest_line_claims",
            "password_reset_tokens",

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
            ["GuildMembers"] = "left through GuildManagementEngine.LeaveAsync first: a leader hands the guild on, the last member closes it",
            ["PlayerRelationships"] = "deleted in both directions: \"PlayerId\" and \"TargetPlayerId\"",
            ["character_lineage_registry"] = "deleted by \"CharacterId\" for the player's characters, before the characters",
            ["MarketOrderRecords"] = "the player's own listings, deleted by \"SellerId\"",
            ["GuildTradeListings"] = "guild listings of the player's orders or escrowed items, deleted before them",
            ["cosmetic_market_listings"] = "the player's own listings, deleted by \"SellerId\"",
            ["chat_channel_messages"] = "messages the player wrote, deleted by \"SenderPlayerId\"",
            ["conversation_messages"] = "every private message to or from the player, deleted by \"LowPlayerId\" / \"HighPlayerId\"",
            ["historical_market_archives"] = "KEPT, ANONYMISED: \"BuyerId\" / \"SellerId\" set to 0, so the price history stays and names no one",
        };

        /// <summary>
        /// The allow-list: tables kept on purpose, and why. PROPOSAL - each
        /// line needs the owner's yes before this ships.
        /// </summary>
        internal static readonly IReadOnlyDictionary<string, string> Retained = new Dictionary<string, string>
        {
            ["PrimaryPurchaseLedgers"] = "payment record: store order, amount and date, kept for accounting and refunds",
            ["ProcessedTransactions"] = "payment record: replay protection for store receipts, kept so a receipt cannot be redeemed twice",
            ["EventHorizonPremiumLedgers"] = "payment record: the premium balance movements a purchase caused, kept with the purchase",
            ["account_penalties"] = "anti-cheat history: kept so an appeal or a repeat offence can be judged",
        };
    }
}
