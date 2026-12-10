-- F6 one-time cleanup: rows left behind by accounts deleted BEFORE the
-- complete erasure (proposal/f6-complete-erasure) shipped.
--
-- NOT RUN. Owner decision required (release sprint 2026-12-10). The owner's
-- rule: PART 2 is never run against production until a restored copy of a
-- fresh backup has run it with COMMIT, its counts match PART 1, and a
-- surviving account has been played on that copy.
--
-- How to use, in this order:
--   1. Take a fresh backup (ops/oracle/backup-db.sh) and confirm it restores.
--   2. Run PART 1 only. It changes nothing and prints, per table, how many
--      rows belong to an account that no longer exists.
--   3. Restore the backup into a throwaway database and run PART 2 there
--      first, with COMMIT. Compare the counts it reports with PART 1.
--   4. Only then, with the owner's approval, run PART 2 against
--      production, in a maintenance window, after changing the final
--      ROLLBACK to COMMIT by hand.
--
-- "Orphan" means: PlayerId > 0 and no PlayerRecords row with that Id (for
-- AccountId tables: no PlayerRecords row with that PlayerGuid). It follows
-- the erasure plan as the owner decided it on 2026-12-10: payment records
-- (R1) are kept with PlayerId set to 0; the market archive (R3) is
-- generalised, not deleted. Generated from AccountErasurePlan; regenerate it
-- if that changes.

-- ===================== PART 1: dry run (read only) =====================

SELECT 'VillageResidents' AS table_name, count(*) AS orphan_rows FROM "VillageResidents" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'VillageInfrastructures' AS table_name, count(*) AS orphan_rows FROM "VillageInfrastructures" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'village_build_queue' AS table_name, count(*) AS orphan_rows FROM "village_build_queue" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'village_layout' AS table_name, count(*) AS orphan_rows FROM "village_layout" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'village_decoration' AS table_name, count(*) AS orphan_rows FROM "village_decoration" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerDeviceRegistrations' AS table_name, count(*) AS orphan_rows FROM "PlayerDeviceRegistrations" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerCraftingSlots' AS table_name, count(*) AS orphan_rows FROM "PlayerCraftingSlots" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'gold_spend_daily' AS table_name, count(*) AS orphan_rows FROM "gold_spend_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'diamond_daily' AS table_name, count(*) AS orphan_rows FROM "diamond_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'quest_line_claims' AS table_name, count(*) AS orphan_rows FROM "quest_line_claims" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'password_reset_tokens' AS table_name, count(*) AS orphan_rows FROM "password_reset_tokens" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'CommodityRecords' AS table_name, count(*) AS orphan_rows FROM "CommodityRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'DailyQuestRecords' AS table_name, count(*) AS orphan_rows FROM "DailyQuestRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'DelveRunRecords' AS table_name, count(*) AS orphan_rows FROM "DelveRunRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'DungeonProgress' AS table_name, count(*) AS orphan_rows FROM "DungeonProgress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'EquipmentInstances' AS table_name, count(*) AS orphan_rows FROM "EquipmentInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'Expeditions' AS table_name, count(*) AS orphan_rows FROM "Expeditions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'GuildApplications' AS table_name, count(*) AS orphan_rows FROM "GuildApplications" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'GuildContributionLedgers' AS table_name, count(*) AS orphan_rows FROM "GuildContributionLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'LootChestWeeks' AS table_name, count(*) AS orphan_rows FROM "LootChestWeeks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'LootChests' AS table_name, count(*) AS orphan_rows FROM "LootChests" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'MailboxInstances' AS table_name, count(*) AS orphan_rows FROM "MailboxInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'MarketEquipmentInstances' AS table_name, count(*) AS orphan_rows FROM "MarketEquipmentInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerChroniclePasses' AS table_name, count(*) AS orphan_rows FROM "PlayerChroniclePasses" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerChronicleSeasons' AS table_name, count(*) AS orphan_rows FROM "PlayerChronicleSeasons" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerLegacyLedgers' AS table_name, count(*) AS orphan_rows FROM "PlayerLegacyLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerMissionCounters' AS table_name, count(*) AS orphan_rows FROM "PlayerMissionCounters" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerMissionDays' AS table_name, count(*) AS orphan_rows FROM "PlayerMissionDays" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerProductionRegistries' AS table_name, count(*) AS orphan_rows FROM "PlayerProductionRegistries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerRegionCompletions' AS table_name, count(*) AS orphan_rows FROM "PlayerRegionCompletions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerSegmentationProfiles' AS table_name, count(*) AS orphan_rows FROM "PlayerSegmentationProfiles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerSkillUnlocks' AS table_name, count(*) AS orphan_rows FROM "PlayerSkillUnlocks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerWardrobes' AS table_name, count(*) AS orphan_rows FROM "PlayerWardrobes" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'VillageStashInstances' AS table_name, count(*) AS orphan_rows FROM "VillageStashInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'boss_ascension_progress' AS table_name, count(*) AS orphan_rows FROM "boss_ascension_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'boss_challenge_completions' AS table_name, count(*) AS orphan_rows FROM "boss_challenge_completions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'characters' AS table_name, count(*) AS orphan_rows FROM "characters" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'cosmetic_items' AS table_name, count(*) AS orphan_rows FROM "cosmetic_items" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'gold_income_daily' AS table_name, count(*) AS orphan_rows FROM "gold_income_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'great_works_progress' AS table_name, count(*) AS orphan_rows FROM "great_works_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'loot_tier_daily_counts' AS table_name, count(*) AS orphan_rows FROM "loot_tier_daily_counts" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'material_flow_daily' AS table_name, count(*) AS orphan_rows FROM "material_flow_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'monster_codex_entries' AS table_name, count(*) AS orphan_rows FROM "monster_codex_entries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'nav_progress' AS table_name, count(*) AS orphan_rows FROM "nav_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'notable_item_events' AS table_name, count(*) AS orphan_rows FROM "notable_item_events" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'pending_grants' AS table_name, count(*) AS orphan_rows FROM "pending_grants" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_achievements' AS table_name, count(*) AS orphan_rows FROM "player_achievements" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_build_presets' AS table_name, count(*) AS orphan_rows FROM "player_build_presets" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_collection' AS table_name, count(*) AS orphan_rows FROM "player_collection" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_funnel_events' AS table_name, count(*) AS orphan_rows FROM "player_funnel_events" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_gold_daily_high' AS table_name, count(*) AS orphan_rows FROM "player_gold_daily_high" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_inheritance_stats' AS table_name, count(*) AS orphan_rows FROM "player_inheritance_stats" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_lifetime_achievements' AS table_name, count(*) AS orphan_rows FROM "player_lifetime_achievements" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_pets' AS table_name, count(*) AS orphan_rows FROM "player_pets" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_race_masteries' AS table_name, count(*) AS orphan_rows FROM "player_race_masteries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_race_unlocks' AS table_name, count(*) AS orphan_rows FROM "player_race_unlocks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_skill_tree' AS table_name, count(*) AS orphan_rows FROM "player_skill_tree" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_stat_samples' AS table_name, count(*) AS orphan_rows FROM "player_stat_samples" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_titles' AS table_name, count(*) AS orphan_rows FROM "player_titles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'player_world_boss_attempts' AS table_name, count(*) AS orphan_rows FROM "player_world_boss_attempts" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'seasonal_boss_clears' AS table_name, count(*) AS orphan_rows FROM "seasonal_boss_clears" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'split_brain_incidents' AS table_name, count(*) AS orphan_rows FROM "split_brain_incidents" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'village_newcomers' AS table_name, count(*) AS orphan_rows FROM "village_newcomers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'world_boss_profiles' AS table_name, count(*) AS orphan_rows FROM "world_boss_profiles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'EventHorizonPremiumLedgers' AS table_name, count(*) AS orphan_rows FROM "EventHorizonPremiumLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'account_penalties' AS table_name, count(*) AS orphan_rows FROM "account_penalties" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PrimaryPurchaseLedgers (kept, PlayerId to 0)' AS table_name, count(*) AS orphan_rows FROM "PrimaryPurchaseLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'ProcessedTransactions (kept, PlayerId to 0)' AS table_name, count(*) AS orphan_rows FROM "ProcessedTransactions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'AccountAnalyticsLogs' AS table_name, count(*) AS orphan_rows FROM "AccountAnalyticsLogs" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
SELECT 'AccountSecurityQuotas' AS table_name, count(*) AS orphan_rows FROM "AccountSecurityQuotas" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
SELECT 'PlayerRefreshTokens' AS table_name, count(*) AS orphan_rows FROM "PlayerRefreshTokens" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
SELECT 'MarketOrderRecords' AS table_name, count(*) AS orphan_rows FROM "MarketOrderRecords" t WHERE t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId");
SELECT 'cosmetic_market_listings' AS table_name, count(*) AS orphan_rows FROM cosmetic_market_listings t WHERE t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId");
SELECT 'chat_channel_messages' AS table_name, count(*) AS orphan_rows FROM chat_channel_messages t WHERE t."SenderPlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SenderPlayerId");
SELECT 'conversation_messages (either side)' AS table_name, count(*) AS orphan_rows FROM conversation_messages t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."LowPlayerId") OR NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."HighPlayerId");
SELECT 'historical_market_archives (generalised)' AS table_name, count(*) AS orphan_rows FROM historical_market_archives t WHERE (t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId")) OR (t."BuyerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."BuyerId"));
SELECT 'GuildMembers' AS table_name, count(*) AS orphan_rows FROM "GuildMembers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
SELECT 'PlayerRelationships (either side)' AS table_name, count(*) AS orphan_rows FROM "PlayerRelationships" t
  WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId") OR NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."TargetPlayerId");
SELECT 'character_lineage_registry' AS table_name, count(*) AS orphan_rows FROM character_lineage_registry l
  WHERE NOT EXISTS (SELECT 1 FROM characters c WHERE c."Id" = l."CharacterId" AND EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = c."PlayerId"));
-- Guilds whose leader no longer exists: fix by hand (promote the next member);
-- the script does not choose a successor.
SELECT g."Id", g."Name", m."PlayerId" AS missing_leader FROM "GuildMembers" m JOIN "GuildRecords" g ON g."Id" = m."GuildId"
  WHERE m."Role" = 3 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = m."PlayerId");

-- ===================== PART 2: delete (inside one transaction) =====================
-- Stop here unless steps 1-3 above are done.
BEGIN;
DELETE FROM character_lineage_registry l WHERE NOT EXISTS (SELECT 1 FROM characters c WHERE c."Id" = l."CharacterId" AND EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = c."PlayerId"));
DELETE FROM "GuildTradeListings" WHERE "MarketOrderRecordId" IN (SELECT t."Id" FROM "MarketOrderRecords" t WHERE t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId"))
   OR "MarketEquipmentInstanceId" IN (SELECT t."Id" FROM "MarketEquipmentInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId"));
DELETE FROM "MarketOrderRecords" t WHERE t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId");

DELETE FROM "VillageResidents" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "VillageInfrastructures" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "village_build_queue" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "village_layout" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "village_decoration" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerDeviceRegistrations" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerCraftingSlots" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "gold_spend_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "diamond_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "quest_line_claims" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "password_reset_tokens" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "CommodityRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "DailyQuestRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "DelveRunRecords" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "DungeonProgress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "EquipmentInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "Expeditions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "GuildApplications" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "GuildContributionLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "LootChestWeeks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "LootChests" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "MailboxInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "MarketEquipmentInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerChroniclePasses" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerChronicleSeasons" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerLegacyLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerMissionCounters" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerMissionDays" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerProductionRegistries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerRegionCompletions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerSegmentationProfiles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerSkillUnlocks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "PlayerWardrobes" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "VillageStashInstances" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "boss_ascension_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "boss_challenge_completions" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "characters" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "cosmetic_items" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "gold_income_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "great_works_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "loot_tier_daily_counts" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "material_flow_daily" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "monster_codex_entries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "nav_progress" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "notable_item_events" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "pending_grants" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_achievements" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_build_presets" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_collection" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_funnel_events" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_gold_daily_high" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_inheritance_stats" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_lifetime_achievements" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_pets" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_race_masteries" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_race_unlocks" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_skill_tree" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_stat_samples" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_titles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "player_world_boss_attempts" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "seasonal_boss_clears" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "split_brain_incidents" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "village_newcomers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "world_boss_profiles" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "EventHorizonPremiumLedgers" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "account_penalties" t WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
UPDATE "PrimaryPurchaseLedgers" t SET "PlayerId" = 0 WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
UPDATE "ProcessedTransactions" t SET "PlayerId" = 0 WHERE "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
DELETE FROM "AccountAnalyticsLogs" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
DELETE FROM "AccountSecurityQuotas" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
DELETE FROM "PlayerRefreshTokens" t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."PlayerGuid" = t."AccountId");
DELETE FROM cosmetic_market_listings t WHERE t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId");
DELETE FROM chat_channel_messages t WHERE t."SenderPlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SenderPlayerId");
DELETE FROM conversation_messages t WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."LowPlayerId") OR NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."HighPlayerId");
UPDATE historical_market_archives t SET
  "OriginalOrderId" = CASE WHEN t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId") THEN 0 ELSE t."OriginalOrderId" END,
  "SellerId" = CASE WHEN t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId") THEN 0 ELSE t."SellerId" END,
  "BuyerId" = CASE WHEN t."BuyerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."BuyerId") THEN 0 ELSE t."BuyerId" END,
  "EquipmentInstanceId" = NULL, "CommodityId" = NULL,
  "ExecutionTimestampEpoch" = t."ExecutionTimestampEpoch" - (t."ExecutionTimestampEpoch" % 86400000)
  WHERE (t."SellerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."SellerId")) OR (t."BuyerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."BuyerId"));
DELETE FROM "PlayerRelationships" t
  WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId") OR NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."TargetPlayerId");
-- GuildMembers orphans are deleted only for non-leaders; a leader first gets
-- a successor by hand (see the PART 1 query above).
DELETE FROM "GuildMembers" t WHERE t."Role" <> 3 AND "PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = t."PlayerId");
-- Leave as ROLLBACK until the counts have been checked on a restored copy.
ROLLBACK;
