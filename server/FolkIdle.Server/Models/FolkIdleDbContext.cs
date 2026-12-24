using Microsoft.EntityFrameworkCore;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Models
{
    public class FolkIdleDbContext : DbContext
    {
        public DbSet<CommodityRecord> CommodityRecords { get; set; }
        public DbSet<MarketEquipmentInstance> MarketEquipmentInstances { get; set; }
        public DbSet<EquipmentInstance> EquipmentInstances { get; set; }
        public DbSet<MailboxInstance> MailboxInstances { get; set; }
        public DbSet<PasswordResetToken> PasswordResetTokens { get; set; }
        public DbSet<GuestAccountClaim> GuestAccountClaims { get; set; }
        public DbSet<MarketOrderRecord> MarketOrderRecords { get; set; }
        public DbSet<HistoricalMarketArchive> HistoricalMarketArchives { get; set; }
        public DbSet<GuildRecord> GuildRecords { get; set; }
        public DbSet<GuildDepotBalance> GuildDepotBalances { get; set; }
        public DbSet<GuildActiveBuff> GuildActiveBuffs { get; set; }
        public DbSet<GuildMaterialSinkLedger> GuildMaterialSinkLedgers { get; set; }
        public DbSet<GuildLogisticsDepot> GuildLogisticsDepots { get; set; }
        public DbSet<GuildContributionLedger> GuildContributionLedgers { get; set; }
        public DbSet<GuildRaidState> GuildRaidStates { get; set; }
        public DbSet<GuildMember> GuildMembers { get; set; }
        public DbSet<GuildApplication> GuildApplications { get; set; }
        public DbSet<VillageStashInstance> VillageStashInstances { get; set; }
        public DbSet<PlayerRecord> PlayerRecords { get; set; }
        public DbSet<CharacterRecord> CharacterRecords { get; set; }
        public DbSet<CharacterLineageRegistry> CharacterLineages { get; set; }
        public DbSet<VillageInfrastructure> VillageInfrastructures { get; set; }
        public DbSet<VillageResident> VillageResidents { get; set; }
        public DbSet<MonsterCodexEntry> MonsterCodexEntries { get; set; }
        public DbSet<PlayerRegionCompletion> PlayerRegionCompletions { get; set; }
        public DbSet<PlayerRaceMastery> PlayerRaceMasteries { get; set; }

        // Modul: race unlocks - see PlayerRaceUnlock and RaceUnlockRegistry.
        public DbSet<PlayerRaceUnlock> PlayerRaceUnlocks { get; set; }
        public DbSet<PlayerAchievement> PlayerAchievements { get; set; }
        public DbSet<GuildWarMatch> GuildWarMatches { get; set; }
        public DbSet<GuildWarActiveMatch> GuildWarActiveMatches { get; set; }
        public DbSet<GuildWarCombatHistory> GuildWarCombatHistory { get; set; }
        public DbSet<GuildWarDefensiveSnapshot> GuildWarDefensiveSnapshots { get; set; }
        public DbSet<GuildTradeListing> GuildTradeListings { get; set; }
        public DbSet<PrimaryPurchaseLedger> PrimaryPurchaseLedgers { get; set; }
        public DbSet<ProcessedTransaction> ProcessedTransactions { get; set; }
        public DbSet<EventHorizonPremiumLedger> EventHorizonPremiumLedgers { get; set; }
        public DbSet<EcoTelemetryLedger> EcoTelemetryLedgers { get; set; }
        public DbSet<SeasonalEraRecord> SeasonalEraRecords { get; set; }
        public DbSet<PlayerLegacyLedger> PlayerLegacyLedgers { get; set; }
        public DbSet<PlayerSegmentationProfile> PlayerSegmentationProfiles { get; set; }
        public DbSet<SegmentedStorefrontListing> SegmentedStorefrontListings { get; set; }
        public DbSet<DailyQuestRecord> DailyQuestRecords { get; set; }
        public DbSet<WorldBossSnapshot> WorldBossSnapshots { get; set; }
        public DbSet<PlayerWorldBossAttempt> PlayerWorldBossAttempts { get; set; }
        public DbSet<WorldBossProfile> WorldBossProfiles { get; set; }
        public DbSet<LiveOpsEventRotation> LiveOpsEventRotations { get; set; }
        public DbSet<PlayerDeviceRegistration> PlayerDeviceRegistrations { get; set; }
        public DbSet<PlayerRefreshToken> PlayerRefreshTokens { get; set; }
        public DbSet<EquipmentAffixMatrix> EquipmentAffixMatrices { get; set; }
        public DbSet<PlayerCraftingSlot> PlayerCraftingSlots { get; set; }
        public DbSet<MasterworkOffer> MasterworkOffers { get; set; }
        public DbSet<LootChest> LootChests { get; set; }
        public DbSet<LootChestWeek> LootChestWeeks { get; set; }
        public DbSet<BuildPreset> BuildPresets { get; set; }
        public DbSet<DungeonProgress> DungeonProgress { get; set; }
        public DbSet<PlayerMissionDay> PlayerMissionDays { get; set; }
        public DbSet<PlayerMissionCounter> PlayerMissionCounters { get; set; }
        public DbSet<PlayerChronicleSeason> PlayerChronicleSeasons { get; set; }
        public DbSet<PlayerWardrobe> PlayerWardrobes { get; set; }
        public DbSet<Expedition> Expeditions { get; set; }
        public DbSet<NavProgress> NavProgress { get; set; }
        public DbSet<VillageBuildQueueEntry> VillageBuildQueue { get; set; }
        public DbSet<VillageLayoutPlacement> VillageLayout { get; set; }
        public DbSet<VillageDecoration> VillageDecorations { get; set; }
        public DbSet<PlayerLifetimeAchievement> PlayerLifetimeAchievements { get; set; }
        public DbSet<PlayerProductionRegistry> PlayerProductionRegistries { get; set; }
        public DbSet<PlayerChroniclePass> PlayerChroniclePasses { get; set; }
        public DbSet<GuildMatchmakingSnapshot> GuildMatchmakingSnapshots { get; set; }
        public DbSet<GuildDefenseRoster> GuildDefenseRosters { get; set; }
        public DbSet<AccountAnalyticsLog> AccountAnalyticsLogs { get; set; }
        public DbSet<AccountSecurityQuota> AccountSecurityQuotas { get; set; }
        public DbSet<PlayerSkillUnlock> PlayerSkillUnlocks { get; set; }
        public DbSet<PlayerRelationship> PlayerRelationships { get; set; }

        // Modul: WHY an account is restricted - see AccountPenalty. The two
        // booleans on PlayerRecords say only THAT it is.
        public DbSet<AccountPenalty> AccountPenalties { get; set; }

        // Modul: private messages are durable now - see ConversationMessage.
        // Chat used to be Redis fan-out with nothing written down, which cost
        // both history and any whisper sent to an offline player.
        public DbSet<ConversationMessage> ConversationMessages { get; set; }

        // Modul: world, guild and announcement history - see ChatChannelMessage.
        public DbSet<ChatChannelMessage> ChatChannelMessages { get; set; }

        // Modul: what a season leaves behind - see PlayerInheritanceStat.
        public DbSet<PlayerInheritanceStat> PlayerInheritanceStats { get; set; }

        // Modul: the skill tree - what a level is worth, spent by the player.
        // Replaces the four active skills; see SkillTreeRegistry for why they
        // were removed by measurement rather than taste.
        public DbSet<PlayerSkillTreeNode> PlayerSkillTreeNodes { get; set; }

        // Modul: the village gene pool - people with genes, as opposed to
        // VillageResidents, which is an older table of work slots with no
        // identity. Seasonal: wiped at the rollover with the village itself,
        // because only born children carry forward.
        public DbSet<VillageNewcomer> VillageNewcomers { get; set; }

        // The Delve: one live run per player. See DelveRunRecord.
        public DbSet<DelveRunRecord> DelveRunRecords { get; set; }

        // The Deep (task 37): the 7-day gold high-water mark its stake reads,
        // and the titles it grants. See PlayerGoldDailyHigh and PlayerTitle.
        public DbSet<PlayerGoldDailyHigh> PlayerGoldDailyHighs { get; set; }
        public DbSet<PlayerTitle> PlayerTitles { get; set; }

        // Task 54: owned chests, avatars and frames. See CosmeticItem.
        public DbSet<CosmeticItem> CosmeticItems { get; set; }

        // Seasonal event pets - see PlayerPet.
        public DbSet<PlayerPet> PlayerPets { get; set; }

        // The seasonal boss's first clears - see SeasonalBossClear.
        public DbSet<SeasonalBossClear> SeasonalBossClears { get; set; }
        public DbSet<CosmeticListing> CosmeticListings { get; set; }

        // Task 55: boss challenges met, once each. See BossChallengeCompletion.
        public DbSet<BossChallengeCompletion> BossChallengeCompletions { get; set; }

        // Task 87: the highest Boss Ascension step cleared per player per boss.
        public DbSet<BossAscensionProgress> BossAscensionProgress { get; set; }
        public DbSet<GreatWorkProgress> GreatWorkProgress { get; set; }

        // The quest line: what a player has done and what they have claimed.
        public DbSet<QuestLineClaim> QuestLineClaims { get; set; }

        // The new-player funnel (task 39): the first time each player reached
        // each step. See PlayerFunnelEvent and FunnelRecorder.
        public DbSet<PlayerFunnelEvent> PlayerFunnelEvents { get; set; }

        // Task 57: the collection log - see PlayerCollectionEntry.
        public DbSet<PlayerCollectionEntry> PlayerCollectionEntries { get; set; }

        // Task 56: ten-minute samples of the lifetime counters - see StatSampler.
        public DbSet<PlayerStatSample> PlayerStatSamples { get; set; }

        // Task 42: one row per split-brain compensation, so it pays once.
        // See SplitBrainIncident.
        public DbSet<SplitBrainIncident> SplitBrainIncidents { get; set; }

        // The durable retry outbox. See PendingGrant.
        public DbSet<PendingGrant> PendingGrants { get; set; }

        // One-way population unlocks (Guild Wars first). See FeatureUnlock.
        public DbSet<FeatureUnlock> FeatureUnlocks { get; set; }

        // The drop record (task 26). See LootTierDailyCount and NotableItemEvent;
        // both are written only through Engine.DropRecord.
        public DbSet<LootTierDailyCount> LootTierDailyCounts { get; set; }
        public DbSet<NotableItemEvent> NotableItemEvents { get; set; }

        // F1: the family chronicle, append-only. Written only through
        // Engine.FamilyChronicle, inside the transaction of the operation it
        // records.
        public DbSet<FamilyChronicleEvent> FamilyChronicleEvents { get; set; }

        // Task 79: where the gold went. Written only through Engine.GoldLedger.
        public DbSet<GoldSpendDaily> GoldSpendDaily { get; set; }
        // Task 79, phase 2: where it came from (GoldLedger), and the material
        // flow (MaterialLedger). Written only through those two.
        public DbSet<GoldIncomeDaily> GoldIncomeDaily { get; set; }

        // 2026-11-20: written only by the PlayerRecords trigger (Models.DiamondDaily).
        public DbSet<DiamondDaily> DiamondDaily { get; set; }
        public DbSet<MaterialFlowDaily> MaterialFlowDaily { get; set; }

        public FolkIdleDbContext(DbContextOptions<FolkIdleDbContext> options) : base(options)
        {
        }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);
            
            modelBuilder.Entity<GuildMatchmakingSnapshot>()
                .HasIndex(g => g.TournamentGroupIndex);

            // Modul: unique login identity for AuthenticationEngine.
            // LoginOrProvisionAsync. Postgres unique indexes treat NULL as
            // distinct from every other NULL, so rows without a DeviceId
            // (every row created before this existed) never collide with
            // each other.
            modelBuilder.Entity<PlayerRecord>()
                .HasIndex(p => p.DeviceId)
                .IsUnique();

            // Modul: OAuth account binding - see PlayerRecord.ExternalProviderId.
            // Composite so the same raw external ID cannot collide across two
            // different providers (a Google user ID string and an Apple user
            // ID string are never guaranteed disjoint on their own).
            modelBuilder.Entity<PlayerRecord>()
                .HasIndex(p => new { p.ProviderType, p.ExternalProviderId })
                .IsUnique();

            // Modul: Email/Password Auth - see PlayerRecord.Email/Username.
            // Same NULL-is-distinct reasoning as DeviceId above: rows never
            // registered with email+password (device-only/OAuth-only
            // accounts) leave both columns null and never collide with each
            // other. AuthenticationEngine always normalizes Email to
            // lowercase before writing/querying, so this index is
            // effectively case-insensitive in practice.
            modelBuilder.Entity<PlayerRecord>()
                .HasIndex(p => p.Email)
                .IsUnique();

            modelBuilder.Entity<PlayerRecord>()
                .HasIndex(p => p.Username)
                .IsUnique();

            modelBuilder.Entity<GuildWarDefensiveSnapshot>()
                .Property(g => g.RosterPayloadJson)
                .HasColumnType("jsonb");

            // Modul: the thread index is (pair, time) because every history
            // read is "this conversation, newest first, paged"; the unread
            // index is on the RECIPIENT, because the badge asks "what is
            // waiting for ME" and never scans a thread to answer it.
            // "Why is this player restricted" is answered by the newest row
            // for them, so the index is by player and time.
            modelBuilder.Entity<AccountPenalty>()
                .HasIndex(a => new { a.PlayerId, a.AppliedAtEpochMs });

            modelBuilder.Entity<ConversationMessage>()
                .HasIndex(c => new { c.LowPlayerId, c.HighPlayerId, c.SentAtEpochMs });

            modelBuilder.Entity<ConversationMessage>()
                .HasIndex(c => new { c.RecipientPlayerId, c.ReadAtEpochMs });

            // Every history read is "the newest N of one channel" (and of one
            // guild for the guild channel), so the index leads with exactly
            // those and ends on the time it orders by.
            modelBuilder.Entity<ChatChannelMessage>()
                .HasIndex(c => new { c.ChannelType, c.GuildId, c.SentAtEpochMs });

            modelBuilder.Entity<PrimaryPurchaseLedger>()
                .HasIndex(p => p.PlayerId);

            modelBuilder.Entity<ProcessedTransaction>()
                .HasIndex(p => p.PlayerId);

            modelBuilder.Entity<EventHorizonPremiumLedger>()
                .HasIndex(p => p.PlayerId);

            // Modul: every mailbox read is "this player's mail" - the screen,
            // the market escrow's FOR UPDATE count, the world boss payout's
            // duplicate check - and the table had only its primary key, so
            // each one was a sequential scan of every player's mail (task 47).
            modelBuilder.Entity<MailboxInstance>()
                .HasIndex(m => m.PlayerId);

            modelBuilder.Entity<PlayerProductionRegistry>()
                .HasKey(p => p.PlayerId);

            modelBuilder.Entity<PlayerProductionRegistry>()
                .HasIndex(p => new { p.PlayerId, p.CookingMasteryLevel, p.AlchemyMasteryLevel });

            modelBuilder.Entity<PlayerChroniclePass>()
                .HasKey(p => p.PlayerId);
            modelBuilder.Entity<PlayerChroniclePass>()
                .HasIndex(p => p.PassLevel);
            modelBuilder.Entity<PlayerChroniclePass>()
                .Property(p => p.ClaimedMilestonesBitmask)
                .HasConversion<long>()
                .HasColumnType("bigint");

            modelBuilder.Entity<GuildMatchmakingSnapshot>()
                .HasKey(m => m.MatchUuid);
            modelBuilder.Entity<GuildMatchmakingSnapshot>()
                .HasIndex(m => new { m.TournamentGroupIndex, m.ActiveMatchMmr });
            modelBuilder.Entity<GuildMatchmakingSnapshot>()
                .HasIndex(m => new { m.AttackerGuildId, m.DefenderGuildId });

            modelBuilder.Entity<GuildDefenseRoster>()
                .HasKey(r => r.GuildId);
            modelBuilder.Entity<GuildDefenseRoster>()
                .HasIndex(r => new { r.RegionShardId, r.GuildId });
            modelBuilder.Entity<GuildDefenseRoster>()
                .Property(r => r.DefensiveStatsJson)
                .HasColumnType("jsonb");

            modelBuilder.Entity<AccountAnalyticsLog>()
                .HasKey(l => l.LogId);
            modelBuilder.Entity<AccountAnalyticsLog>()
                .Property(l => l.EventTypeHash)
                .HasConversion<long>()
                .HasColumnType("bigint");
            modelBuilder.Entity<AccountAnalyticsLog>()
                .HasIndex(l => new { l.AccountId, l.TimestampEpoch })
                .HasDatabaseName("IX_AccountAnalyticsLogs_AccountId_TimestampEpoch")
                .HasMethod("btree");

            modelBuilder.Entity<AccountSecurityQuota>()
                .ToTable("AccountSecurityQuotas", table =>
                {
                    table.HasCheckConstraint("CK_AccountSecurityQuotas_TotalFloodInfractionsCount", "\"TotalFloodInfractionsCount\" >= 0");
                });
            modelBuilder.Entity<AccountSecurityQuota>()
                .HasKey(q => q.AccountId);
            modelBuilder.Entity<AccountSecurityQuota>()
                .HasIndex(q => new { q.IsPermanentlyBlacklisted, q.LastInfractionEpoch })
                .HasDatabaseName("IX_AccountSecurityQuotas_Blacklist_LastInfraction");

            modelBuilder.Entity<AccountSecurityQuota>()
                .HasIndex(q => new { q.AccountId, q.IsPermanentlyBlacklisted })
                .HasDatabaseName("IX_AccountSecurityQuotas_SecurityIndex");

            modelBuilder.Entity<VillageInfrastructure>()
                .HasKey(v => new { v.PlayerId, v.BuildingId });

            modelBuilder.Entity<PlayerGoldDailyHigh>()
                .HasKey(h => new { h.PlayerId, h.DayUtc });

            modelBuilder.Entity<SplitBrainIncident>()
                .HasKey(i => new { i.PlayerId, i.DbEpoch });

            modelBuilder.Entity<PlayerTitle>()
                .HasKey(t => new { t.PlayerId, t.TitleSlug });

            modelBuilder.Entity<CosmeticItem>()
                .HasIndex(c => new { c.PlayerId, c.Kind, c.Rarity });

            // Each pet once per account, and one pet per character - both by
            // the database, so a double-tapped purchase or two racing assigns
            // cannot break either rule.
            modelBuilder.Entity<PlayerPet>()
                .HasIndex(p => new { p.PlayerId, p.PetId })
                .IsUnique();
            modelBuilder.Entity<SeasonalBossClear>()
                .HasKey(c => new { c.PlayerId, c.EventId, c.Tier });

            // Task 114: one pet per SLOT - a second slot opens at five rebirths.
            modelBuilder.Entity<PlayerPet>()
                .HasIndex(p => new { p.CharacterId, p.Slot })
                .IsUnique()
                .HasFilter("\"CharacterId\" IS NOT NULL");

            // One listing per item, enforced by the database rather than by
            // hoping two concurrent list requests serialise.
            modelBuilder.Entity<BossChallengeCompletion>()
                .HasKey(b => new { b.PlayerId, b.Region, b.Challenge });

            modelBuilder.Entity<BossAscensionProgress>()
                .HasKey(b => new { b.PlayerId, b.Region });

            modelBuilder.Entity<QuestLineClaim>()
                .HasKey(q => new { q.PlayerId, q.StepId });

            modelBuilder.Entity<GreatWorkProgress>()
                .HasKey(g => new { g.PlayerId, g.Region });

            modelBuilder.Entity<CosmeticListing>()
                .HasIndex(l => l.CosmeticItemId)
                .IsUnique();

            modelBuilder.Entity<PlayerFunnelEvent>()
                .HasKey(f => new { f.PlayerId, f.Step });

            modelBuilder.Entity<PlayerCollectionEntry>()
                .HasKey(c => new { c.PlayerId, c.BaseItemId });

            modelBuilder.Entity<PlayerStatSample>()
                .HasKey(s => new { s.PlayerId, s.AtUtc });

            modelBuilder.Entity<VillageResident>()
                .HasKey(v => new { v.PlayerId, v.SlotIndex });

            modelBuilder.Entity<GuildDepotBalance>()
                .HasKey(gdb => new { gdb.GuildId, gdb.ItemDefinitionId });

            modelBuilder.Entity<GuildWarActiveMatch>()
                .Property(m => m.CurrentStateBitmask)
                .HasConversion<long>()
                .HasColumnType("bigint");

            modelBuilder.Entity<GuildLogisticsDepot>()
                .HasKey(g => new { g.GuildId, g.MaterialId });

            modelBuilder.Entity<GuildContributionLedger>()
                .HasKey(g => new { g.PlayerId, g.GuildId, g.MaterialId });

            modelBuilder.Entity<GuildMember>()
                .HasIndex(m => m.GuildId);

            modelBuilder.Entity<DailyQuestRecord>()
                .HasKey(q => new { q.PlayerId, q.QuestSlot });

            // Modul: `json`, NOT `jsonb`, AND THE DIFFERENCE IS A BUG THIS
            // COLUMN SHIPPED WITH.
            //
            // jsonb is the better default for almost everything - it indexes,
            // it deduplicates keys, it parses once. It also DOES NOT PRESERVE
            // KEY ORDER: it stores object keys sorted by length and then by
            // bytes, and hands them back in that canonical order however they
            // went in.
            //
            // This payload is addressed BY POSITION. The reroll command names
            // an affix by its index, and AffixRerollEngine rebuilds the object
            // with the new key substituted at the old key's place precisely so
            // that index still means the same affix afterwards. jsonb threw
            // that away on every write. Rerolling changed the affix's key,
            // which changed its LENGTH, which teleported it to a different
            // position - and a short new key landed it in the first slot.
            // Reported as "the affixes jump to the first slot, or another one".
            //
            // Seen directly in the live data: every stored payload came back
            // ordered `flat_hp@3`(9), `flat_armor@3`(12),
            // `attack_speed_pct#2@4`(20) - ascending key length, never the
            // order anything wrote them in.
            //
            // `json` stores the text exactly as given. Nothing here queries
            // inside the payload in SQL, so the indexing jsonb buys is worth
            // nothing to us, and the ordering it costs is load-bearing.
            modelBuilder.Entity<MarketEquipmentInstance>()
                .Property(e => e.AffixPayload)
                .HasColumnType("json");

            modelBuilder.Entity<EquipmentInstance>()
                .Property(e => e.AffixPayload)
                .HasColumnType("json");

            // The token hash is the only lookup key this table ever has -
            // CompleteResetAsync probes it once per attempt - and it must be
            // unique: two rows with one hash would make "single use"
            // ambiguous.
            modelBuilder.Entity<PasswordResetToken>()
                .HasIndex(t => t.TokenHash)
                .IsUnique();

            // Modul: N4 guest claim. The token hash is the confirm's only
            // lookup key and must be unique; rows whose mail carried no link
            // hold an empty hash, so the index skips them.
            modelBuilder.Entity<GuestAccountClaim>()
                .HasIndex(c => c.TokenHash)
                .IsUnique()
                .HasFilter("\"TokenHash\" <> ''");

            modelBuilder.Entity<MonsterCodexEntry>()
                .HasKey(m => new { m.PlayerId, m.MonsterId });
            modelBuilder.Entity<MonsterCodexEntry>()
                .HasIndex(m => m.PlayerId);

            modelBuilder.Entity<PlayerRaceMastery>()
                .HasKey(m => new { m.PlayerId, m.RaceId });
            modelBuilder.Entity<PlayerRaceMastery>()
                .HasIndex(m => m.PlayerId);

            modelBuilder.Entity<PlayerRaceUnlock>()
                .HasKey(u => new { u.PlayerId, u.RaceId });
            modelBuilder.Entity<PlayerRaceUnlock>()
                .HasIndex(u => u.PlayerId);

            modelBuilder.Entity<PlayerRegionCompletion>()
                .HasKey(r => new { r.PlayerId, r.RegionId });
            modelBuilder.Entity<PlayerRegionCompletion>()
                .HasIndex(r => r.PlayerId);

            modelBuilder.Entity<PlayerLegacyLedger>()
                .HasKey(l => new { l.PlayerId, l.EraId });
            modelBuilder.Entity<PlayerLegacyLedger>()
                .HasOne(l => l.Era)
                .WithMany()
                .HasForeignKey(l => l.EraId);

            modelBuilder.Entity<PlayerSegmentationProfile>()
                .HasKey(p => p.PlayerId);

            modelBuilder.Entity<SegmentedStorefrontListing>()
                .HasIndex(l => l.TargetCohort)
                .HasDatabaseName("IX_SegmentedStorefrontListings_TargetCohort")
                .HasMethod("btree");

            modelBuilder.Entity<WorldBossSnapshot>()
                .HasKey(w => w.BossInstanceId);

            modelBuilder.Entity<PlayerWorldBossAttempt>()
                .HasKey(a => new { a.PlayerId, a.BossInstanceId });

            modelBuilder.Entity<LiveOpsEventRotation>()
                .HasKey(l => l.EventId);
            modelBuilder.Entity<LiveOpsEventRotation>()
                .Property(l => l.ModifierBitmask)
                .HasConversion<long>()
                .HasColumnType("bigint");

            modelBuilder.Entity<PlayerDeviceRegistration>()
                .HasKey(d => new { d.PlayerId, d.DeviceTokenRaw });
            // Modul: 64 WAS THE WIDTH OF A WIRE FIELD, NOT OF A DEVICE TOKEN.
            // An FCM registration token is around 160 characters and Google has
            // lengthened it before. The bound is the engine's own
            // MaxDeviceTokenBytes so the two cannot drift; bytea ignores a
            // length in Postgres, so this is the model telling the truth rather
            // than a constraint doing work.
            modelBuilder.Entity<PlayerDeviceRegistration>()
                .Property(d => d.DeviceTokenRaw)
                .HasMaxLength(FolkIdle.Server.Engine.PushNotificationTriggerEngine.MaxDeviceTokenBytes);
            modelBuilder.Entity<PlayerDeviceRegistration>()
                .HasIndex(d => d.PlayerId);

            // Modul: the HASH is the lookup key and it is unique - a refresh
            // token is found by presenting it, never by knowing whose it is.
            // The AccountId index exists for the other direction only: revoking
            // a whole family when one token is replayed, and signing out.
            modelBuilder.Entity<PlayerRefreshToken>()
                .HasKey(r => r.Id);
            modelBuilder.Entity<PlayerRefreshToken>()
                .Property(r => r.TokenHash)
                .HasMaxLength(32);
            modelBuilder.Entity<PlayerRefreshToken>()
                .HasIndex(r => r.TokenHash)
                .IsUnique();
            modelBuilder.Entity<PlayerRefreshToken>()
                .HasIndex(r => r.AccountId);

            modelBuilder.Entity<PlayerCraftingSlot>()
                .HasKey(p => new { p.PlayerId, p.SlotIndex });

            modelBuilder.Entity<MasterworkOffer>(b =>
            {
                b.HasOne(o => o.Piece).WithOne().HasForeignKey<MasterworkOffer>(o => o.EquipmentInstanceId).OnDelete(DeleteBehavior.Cascade);
                b.HasIndex(o => o.PlayerId);
            });

            modelBuilder.Entity<LootChest>()
                .HasIndex(c => c.PlayerId);

            modelBuilder.Entity<LootChestWeek>()
                .HasKey(w => w.PlayerId);

            modelBuilder.Entity<BuildPreset>(b =>
            {
                b.ToTable("player_build_presets");
                b.HasKey(p => new { p.PlayerId, p.Slot });
                b.Property(p => p.Name).HasMaxLength(24);
                b.Property(p => p.WarRanks).HasMaxLength(1024);
                b.Property(p => p.GearItems).HasMaxLength(256);
                b.Property(p => p.PetIds).HasMaxLength(128);
            });

            modelBuilder.Entity<DungeonProgress>()
                .HasKey(d => new { d.PlayerId, d.Kind });

            // Daily missions (docs/design/CHRONICLE_PASS.md, step 2).
            modelBuilder.Entity<PlayerMissionDay>(b =>
            {
                b.HasKey(d => new { d.PlayerId, d.DayKey });
                b.Property(d => d.Actions).HasMaxLength(64);
            });
            modelBuilder.Entity<PlayerChronicleSeason>()
                .HasKey(c => new { c.PlayerId, c.Season });
            modelBuilder.Entity<PlayerWardrobe>()
                .HasKey(w => w.PlayerId);
            modelBuilder.Entity<PlayerMissionCounter>(b =>
            {
                b.HasKey(c => new { c.PlayerId, c.DayKey, c.Action, c.Detail });
                // The pruning delete walks by day.
                b.HasIndex(c => c.DayKey);
            });

            modelBuilder.Entity<VillageBuildQueueEntry>(b =>
            {
                b.ToTable("village_build_queue");
                b.HasKey(q => q.Id);
                b.HasIndex(q => new { q.PlayerId, q.BuildingId }).IsUnique();
            });

            modelBuilder.Entity<VillageLayoutPlacement>(b =>
            {
                b.ToTable("village_layout");
                b.HasKey(p => new { p.PlayerId, p.BuildingId });
            });

            modelBuilder.Entity<VillageDecoration>(b =>
            {
                b.ToTable("village_decoration");
                b.HasKey(d => d.Id);
                b.HasIndex(d => d.PlayerId);
                b.Property(d => d.Kind).HasMaxLength(32).IsRequired();
            });

            modelBuilder.Entity<NavProgress>(b =>
            {
                b.ToTable("nav_progress");
                b.HasKey(n => n.PlayerId);
                b.Property(n => n.PlayerId).ValueGeneratedNever();
                b.Property(n => n.BestDepths).HasMaxLength(512);
                b.Property(n => n.Workshop).HasMaxLength(512);
                b.Property(n => n.Research).HasMaxLength(256);
                b.Property(n => n.ResearchActive).HasMaxLength(32);
            });

            modelBuilder.Entity<Expedition>(b =>
            {
                b.HasKey(e => e.Id);
                b.HasIndex(e => new { e.PlayerId, e.Slot }).IsUnique();
                b.HasIndex(e => e.CharacterId).IsUnique();
            });

            modelBuilder.Entity<PlayerLifetimeAchievement>()
                .HasKey(p => new { p.PlayerId, p.AchievementId });

            modelBuilder.Entity<PlayerSkillUnlock>()
                .HasKey(s => new { s.PlayerId, s.SkillId });
            modelBuilder.Entity<PlayerSkillUnlock>()
                .HasIndex(s => s.PlayerId);

            // Modul: Full-Stack Expansion, Part 1. One stash stack per
            // (player, item) - the deposit path relies on this for its
            // upsert semantics.
            modelBuilder.Entity<VillageStashInstance>()
                .HasIndex(s => new { s.PlayerId, s.ItemId })
                .IsUnique();

            // Modul: Full-Stack Social Layer, Part 2. At most one
            // relationship row per directed (PlayerId, TargetPlayerId)
            // pair - AddFriend/BlockPlayer's transactions rely on this to
            // detect an existing row (update RelationType) versus a fresh
            // insert, and a duplicate insert attempt against an existing
            // pair fails at the database level as the documented safe
            // roll-back condition.
            modelBuilder.Entity<PlayerRelationship>()
                .HasIndex(r => new { r.PlayerId, r.TargetPlayerId })
                .IsUnique();

            // Modul: Full-Stack Social Layer, Part 4. B-Tree indices on the
            // text columns market search and village production updates
            // filter by most heavily, preventing sequential scans across
            // these tables as their row counts grow.
            modelBuilder.Entity<EquipmentInstance>()
                .HasIndex(e => e.BaseItemId);

            modelBuilder.Entity<MarketOrderRecord>()
                .HasIndex(m => m.BaseItemId);

            modelBuilder.Entity<CommodityRecord>()
                .HasIndex(c => c.ItemId);

            // Modul: hot-path indexes. The three indexes above are all on the
            // low-selectivity column, and every real query on these tables
            // filters by PlayerId FIRST.
            //
            // CommodityRecords is the clearest case: indexed on ItemId, where
            // ItemId = 'gold' matches exactly one row per player in the game.
            // Reading a single player's gold balance - which happens on every
            // login, kill reward, craft and purchase - had to walk that entire
            // index. CharacterRecords had no secondary index at all despite
            // being read on every login, equip and inventory snapshot.
            //
            // These are additive: the BaseItemId/ItemId indexes above still
            // serve the market's cross-player searches, which genuinely do lead
            // with the item.
            //
            // Tables keyed on a composite (PlayerId, X) primary key - codex
            // entries, race masteries, region completions, quests, village
            // infrastructure - already get this for free from the PK index and
            // are deliberately not repeated here.
            // Modul: UNIQUE since task 44 (2026-09-27). It was a plain index,
            // so a check-then-insert race could leave a player with two gold
            // rows and half a balance on every FirstOrDefault. It is also the
            // conflict target of CommodityLedger's upsert, which cannot exist
            // without it. Migration MakeCommodityRecordsPlayerItemUnique
            // merges any duplicates first.
            modelBuilder.Entity<CommodityRecord>()
                .HasIndex(c => new { c.PlayerId, c.ItemId })
                .IsUnique();

            modelBuilder.Entity<EquipmentInstance>()
                .HasIndex(e => e.PlayerId);

            modelBuilder.Entity<CharacterRecord>()
                .HasIndex(c => c.PlayerId);

            // Ordered to match the order-book's own lookup: narrow by item,
            // then quality, then open/filled status.
            modelBuilder.Entity<MarketOrderRecord>()
                .HasIndex(m => new { m.BaseItemId, m.QualityTier, m.Status });

            // The drop record (task 26). The composite key IS the upsert's
            // ON CONFLICT target in Engine.DropRecord - change them together.
            modelBuilder.Entity<LootTierDailyCount>()
                .HasKey(c => new { c.PlayerId, c.Day, c.Source, c.RegionTier, c.QualityTier });

            modelBuilder.Entity<NotableItemEvent>()
                .HasIndex(e => new { e.PlayerId, e.CreatedAtUtc });

            // F1. The unique key is what makes every chronicle event happen
            // once, and the backfill's ON CONFLICT target.
            modelBuilder.Entity<FamilyChronicleEvent>()
                .HasIndex(e => new { e.PlayerId, e.DedupKey })
                .IsUnique();
            modelBuilder.Entity<FamilyChronicleEvent>()
                .HasIndex(e => new { e.PlayerId, e.Kind });

            // Task 79. The key IS GoldLedger's ON CONFLICT target.
            modelBuilder.Entity<GoldSpendDaily>()
                .HasKey(g => new { g.PlayerId, g.Day, g.Category });

            // Task 79, phase 2. Each key IS its ledger's ON CONFLICT target.
            modelBuilder.Entity<GoldIncomeDaily>()
                .HasKey(g => new { g.PlayerId, g.Day, g.Source });
            modelBuilder.Entity<MaterialFlowDaily>()
                .HasKey(m => new { m.PlayerId, m.Day, m.ItemId, m.Direction });
            // The key IS the diamond trigger's ON CONFLICT target.
            modelBuilder.Entity<DiamondDaily>()
                .HasKey(d => new { d.PlayerId, d.Day, d.Reason });
        }
    }
}
