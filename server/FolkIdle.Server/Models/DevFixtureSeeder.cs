using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Models
{
    // Modul: dev fixture. A repeatable, fully-provisioned account for driving
    // the client by hand or through the MCP Play Mode harness.
    //
    // DbSeeder already creates a login-capable dev account, but only on a
    // completely empty database (`if (!await db.PlayerRecords.AnyAsync())`) and
    // with nothing on it: no characters, no equipment, no Town Hall level. So
    // every attempt to verify the things most likely to be broken - multiple
    // character slots, the seven equip slots, region progression - started with
    // hand-writing rows through a throwaway console app, which is not
    // repeatable and not reviewable.
    //
    // This is deliberately NOT wired into normal startup. It runs only from the
    // --seed-dev flag, which additionally refuses to do anything unless
    // FOLKIDLE_ALLOW_DEV_SEED is set - see Program.cs. It writes a known
    // account with a known password, so it must never be reachable in
    // production by accident.
    //
    // Idempotent: re-running it updates the same account in place rather than
    // creating a second one or throwing on the unique Email index.
    public static class DevFixtureSeeder
    {
        /// <summary>
        /// A region 1 piece with an open Masterwork choice, for exercise.mjs:
        /// the keystone itself sits behind thirty points in the Workshop.
        /// </summary>
        public static async System.Threading.Tasks.Task<long> GrantMasterworkPieceAsync(FolkIdleDbContext db, long playerId)
        {
            const string baseItemId = "eq_linen_sandals_boots_armor_slot_base";
            var rolled = new System.Collections.Generic.Dictionary<string, int>();
            FolkIdle.Server.Engine.AffixRegistry.RollAffixes(baseItemId, 1, itemRarityTier: 3, affixCount: 2, destination: rolled);
            var piece = new EquipmentInstance
            {
                PlayerId = playerId,
                BaseItemId = baseItemId,
                QualityTier = 3,
                AffixPayload = System.Text.Json.JsonSerializer.Serialize(rolled),
            };
            db.EquipmentInstances.Add(piece);
            if (FolkIdle.Server.Domain.Economy.MasterworkEngine.BuildOptions(baseItemId, 1, 3, rolled) is { } options)
                FolkIdle.Server.Domain.Economy.MasterworkEngine.Open(db, piece, options);
            await db.SaveChangesAsync();
            return piece.Id;
        }

        public const string Email = "dev@folkidle.local";
        public const string Username = "dev";
        public const string Password = "FolkIdleDev123!";

        // Modul: at least ten region-5 Delve gates (2.5M), because exercise.mjs
        // pays a Deep toll on every run - DevFixtureInvariantTests holds it there.
        private const long Gold = 5_000_000L;
        private const int Diamonds = 5_000;
        /// <summary>Enough for exercise.mjs to spend some and still leave a balance.</summary>
        public const int FixtureUnspentAttributePoints = 25;
        public const int FixtureMasteryLevel = 10;

        private const int PlayerLevel = 40;

        // Town Hall 5 unlocks all three character slots (slot 2 at level 3,
        // slot 3 at level 5 - see CharacterSlotEngine), which is the whole
        // point of the fixture.
        private const int TownHallLevel = 5;
        private const int WorkshopLevel = 5;
        private const int ForgeLevel = 5;

        // Modul: the fixture could not breed, at all.
        //
        // Three things were missing and each one alone was fatal: no Breeding
        // Grounds (the engine refuses without it), no character_lineage_registry
        // rows (the roster endpoint SKIPS a character with no lineage, so the
        // parent list came back empty), and no sexes (every character defaulted
        // to male, and a pair needs one of each). The account that exists
        // specifically for driving the client by hand therefore had a dead
        // Breeding screen.
        //
        // THE FIXTURE USED TO WRITE A CHARACTER LEVEL, and it was the only
        // writer of that column anywhere in the server. Breeding gated on it
        // reaching 50, so the fixture passed and every real account - where the
        // column sat at its default forever - was refused in silence since
        // launch. The column is gone and so is this constant; see
        // CharacterRecord and BreedingGateRules.

        /// <summary>The region-5 piece the dev forge-stack route hands out.
        /// The fixture holds none of it, so the stack is exactly what was
        /// granted and exercise.mjs can predict the fusion.</summary>
        public const string DevStackBaseId = "eq_doom_gorget_amulet_slot_base";

        /// <summary>
        /// Task 69: nine Normal <see cref="DevStackBaseId"/> for the caller -
        /// 9 -> 3 -> 1 through the stack fusion. Lives here, not in the route,
        /// because it is dev-only equipment creation: DropRecord's creation-site
        /// guard already excludes this file for exactly that reason, and a
        /// grant for a test is not a drop worth recording. Only reachable
        /// through /api/v1/dev/*, which 404s without FOLKIDLE_DEV_TOOLS.
        /// </summary>
        public static async Task<long[]> GrantForgeStackAsync(FolkIdleDbContext db, long playerId)
        {
            var pieces = Enumerable.Range(0, 9)
                .Select(_ => new EquipmentInstance { PlayerId = playerId, BaseItemId = DevStackBaseId, QualityTier = 1 })
                .ToList();
            db.EquipmentInstances.AddRange(pieces);
            await db.SaveChangesAsync();
            return pieces.Select(p => p.Id).ToArray();
        }

        /// <summary>
        /// Four pieces of the region 1 linen set, for the Character screen's set
        /// line (Variant A, 2026-12-15): hood and mitts to wear, a shroud to
        /// leave in the bag, trousers for ANOTHER person to wear. The sandals
        /// are never made, so one piece is always genuinely missing.
        /// </summary>
        /// <remarks>
        /// Modul: A SET SHORT OF FIVE THAT THE FIXTURE CAN REACH AND UNDO. The set
        /// line names where a missing piece drops, but the fixture's only worn
        /// set is complete, and taking a Sentry piece off and back is refused on
        /// a fixture that has not beaten region 1's boss (the region gate). These
        /// two are region 1 - no gate - so exercise.mjs can dress a second person,
        /// who wears nothing, in a linen set of two, read the line, and take them
        /// off again: a round trip on any fixture. IDEMPOTENT: a piece is created
        /// only when the fixture holds no loose copy of that base, so repeated
        /// runs do not pile up rows, and the sandals are never created here, so
        /// the line always has something "still to find".
        ///
        /// THE ORDER IS THE CONTRACT with exercise.mjs (2026-12-15, the browser
        /// check of every ownership state): [0] hood and [1] mitts are worn by
        /// the person whose line is read, [2] the shroud stays in the bag, [3]
        /// the trousers are worn by a third person. Equipped, in the bag, worn
        /// elsewhere and missing are then all on one line, with no boss gate.
        /// </remarks>
        public static readonly string[] DevPartialSetBaseIds =
        {
            "eq_linen_hood_helmet_armor_slot_base",
            "eq_linen_mitts_gloves_armor_slot_base",
            "eq_linen_shroud_chest_armor_slot_base",
            "eq_linen_trousers_leggings_armor_slot_base",
        };

        public static async Task<long[]> EnsurePartialSetPiecesAsync(FolkIdleDbContext db, long playerId)
        {
            var wornRows = await db.CharacterRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .Select(c => new long?[] { c.EquippedWeaponId, c.EquippedHelmetId, c.EquippedChestId, c.EquippedGlovesId, c.EquippedLeggingsId,
                    c.EquippedBootsId, c.EquippedAmuletId, c.EquippedRingId, c.EquippedAxeId, c.EquippedPickaxeId, c.EquippedRodId })
                .ToListAsync();
            var worn = wornRows.SelectMany(r => r).Where(id => id.HasValue).Select(id => id!.Value).ToHashSet();

            var ids = new long[DevPartialSetBaseIds.Length];
            for (int i = 0; i < DevPartialSetBaseIds.Length; i++)
            {
                string baseId = DevPartialSetBaseIds[i];
                var owned = await db.EquipmentInstances.AsNoTracking()
                    .Where(e => e.PlayerId == playerId && e.BaseItemId == baseId)
                    .OrderBy(e => e.Id)
                    .Select(e => e.Id)
                    .ToListAsync();
                long loose = owned.FirstOrDefault(id => !worn.Contains(id));
                if (loose == 0)
                {
                    var piece = new EquipmentInstance { PlayerId = playerId, BaseItemId = baseId, QualityTier = 1 };
                    db.EquipmentInstances.Add(piece);
                    await db.SaveChangesAsync();
                    loose = piece.Id;
                }
                ids[i] = loose;
            }
            return ids;
        }

        public static async Task<long> SeedAsync(FolkIdleDbContext db)
        {
            string normalizedEmail = Email.ToLowerInvariant();

            var player = await db.PlayerRecords.FirstOrDefaultAsync(p => p.Email == normalizedEmail);
            if (player == null)
            {
                player = new PlayerRecord
                {
                    PlayerGuid = Guid.NewGuid(),
                    AuthenticatorToken = Guid.NewGuid(),
                    Email = normalizedEmail,
                    Username = Username,
                    SelectedLineageId = 1
                };
                db.PlayerRecords.Add(player);
                await db.SaveChangesAsync();
            }

            player.PasswordHash = PasswordHasher.Hash(Password);
            player.CurrentLevel = PlayerLevel;
            // P0-4: the fixture is a test account, by the trusted path that
            // made it. It stays off the boards and out of the funnel.
            player.IsTest = true;

            // Modul: AND IT HAS NOT BEEN AWAY (TASK_BOARD 120, 2026-10-29).
            //
            // Offline catch-up pays for (now - LastLogoutTimestamp), up to the
            // cap. A fixture left for a day came back with a 707,733-gold
            // CombatAway payout that landed in the middle of exercise.mjs's
            // Delve step, whose check is "the gold went DOWN" - a working
            // build reported red. Re-seeding means "start from a known state",
            // and a known state includes not being owed twelve hours.
            player.LastLogoutTimestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

            // Modul: AND THE ATTRIBUTES THAT LEVEL IMPLIES.
            //
            // Setting CurrentLevel leaves STR/DEX/CON/LCK at zero, because in
            // the real game they are added per level gained - so the fixture
            // was a level-40 account with a 148 HP health bar, roughly a tenth
            // of what a real one carries. It died to a first-clear boss that a
            // genuine player of that level beats, which made the account
            // useless for testing the one thing it is most needed for.
            //
            // Same rule the game uses, asked of the same authority: Human
            // growth per level, applied for the levels this fixture claims to
            // have gained. Recomputed rather than incremented, so re-seeding
            // does not stack it.
            RaceAttributeGrowth.GetGrowthPerLevel(RaceIds.Human, out int str, out int dex, out int con, out int lck);
            player.BaseStrength = str * (PlayerLevel - 1);
            player.BaseDexterity = dex * (PlayerLevel - 1);
            player.BaseConstitution = con * (PlayerLevel - 1);
            player.BaseLuck = lck * (PlayerLevel - 1);
            player.CurrentXp = 0;
            player.PremiumDiamonds = Diamonds;

            // Modul: THE ONBOARDING SEEN-SET IS CLEARED, because seeding means
            // "put this account back in a known state" and this was the one
            // field that survived it.
            //
            // OnboardingSeenIds moved from localStorage to the player row so a
            // second device would not re-teach the whole game. That is right for
            // a player and it quietly broke the fixture: exercise.mjs walks the
            // coach dismissing cues with "Got it", the set is durable now, and
            // the tier-three check could only pass ONCE per fixture lifetime -
            // re-seeding did not help, because nothing here reset it. Observed
            // as "only saw no cue" against 216 characters of dismissed ids.
            //
            // NULL, not "[]", and the difference is load-bearing: absent means
            // "never baselined anywhere", which is the signal to mark what is
            // already true as read rather than queue seventeen explanations.
            // Empty-and-present means the opposite - see the handler for
            // /api/v1/player/onboarding-seen.
            player.OnboardingSeenIds = null;
            player.AvailableSkillPoints = PlayerLevel;

            // Modul: and some UNSPENT attribute points, because attributes are
            // placed by the player now (CommandType.SpendAttributePoint) and a
            // fixture with none cannot exercise that screen at all. Assigned
            // rather than incremented, like everything else here - a re-seed
            // returns this account to a known state.
            player.UnspentAttributePoints = FixtureUnspentAttributePoints;

            // Modul: AND SOME GATHERING MASTERY, because craft points are derived
            // from it (HearthPoints: one per ten summed levels) and never stored.
            // A freshly seeded fixture had none, so the Hearth half of the skill
            // tree had nothing to draft and exercise.mjs's "a drafted Hearth level
            // is priced in craft points" failed on every fresh-database run. It
            // passed only on an old database whose gathering runs had raised the
            // mastery. Ten in each gives four points, and the summed 40 stays well
            // under the gathering deed's 100, so the deed checks still see an
            // unfinished deed. Assigned, like everything here: a re-seed returns
            // the account to a known state.
            player.WoodcuttingMasteryLevel = FixtureMasteryLevel;
            player.MiningMasteryLevel = FixtureMasteryLevel;
            player.FishingMasteryLevel = FixtureMasteryLevel;
            player.HerbalismMasteryLevel = FixtureMasteryLevel;
            player.WoodcuttingMasteryXp = 0;
            player.MiningMasteryXp = 0;
            player.FishingMasteryXp = 0;
            player.HerbalismMasteryXp = 0;

            // Modul: RESET THE INHERITANCE LADDER, 2026-09-01, for the same
            // reason the attributes above are recomputed rather than
            // incremented - a re-seed has to return this account to a known
            // state or it is not a fixture, it is a save file.
            //
            // Inheritance levels persist and each one costs more than the last.
            // exercise.mjs buys one every run, so after enough runs the ladder
            // sat at its cap and the next purchase cost more than the fixed
            // diamond grant above could ever cover - at which point the script
            // did not fail a check, it CRASHED on a disabled button and every
            // check after it went unrun. A verification that cannot be run
            // twice is most of the way to no verification at all.
            var inheritance = await db.PlayerInheritanceStats
                .Where(s => s.PlayerId == player.Id)
                .ToListAsync();
            foreach (var stat in inheritance)
            {
                stat.Level = 0;
            }

            // A fixture account must never arrive quarantined - an automated
            // session that drove the client hard enough to trip the anti-cheat
            // heuristic once would otherwise be unusable forever after.
            player.IsQuarantined = false;
            player.Quarantine_Active = false;

            // Modul: dev fixture. STOCK THE LARDER. Found the hard way: the
            // first version of this seeder produced a character that halted
            // with ActivityHaltReason.OutOfFood about a minute into the first
            // fight, because auto-eat fires the moment HP crosses the threshold
            // and an empty larder stops the activity outright. A fixture whose
            // whole purpose is unattended playtesting must be able to run
            // unattended, so it ships fed.
            //
            // Raw fish from regions 5, 4 and 3 - mid-to-high tier so healing is
            // meaningful without being infinite. (This was the cooked foods
            // 196-198 until those were deleted on 2026-09-25.)
            player.LarderSlot1ItemId = FolkIdle.Server.Engine.FoodRegistry.FirstRawFishOfTier(5);
            player.LarderSlot1Count = 999;
            player.LarderSlot2ItemId = FolkIdle.Server.Engine.FoodRegistry.FirstRawFishOfTier(4);
            player.LarderSlot2Count = 999;
            player.LarderSlot3ItemId = FolkIdle.Server.Engine.FoodRegistry.FirstRawFishOfTier(3);
            player.LarderSlot3Count = 999;

            // Eat at 50% rather than the default 0, which never triggers.
            player.AutoEatThresholdPct = 50;

            await db.SaveChangesAsync();
            long playerId = player.Id;

            await UpsertCommodityAsync(db, playerId, "gold", Gold);

            // Modul: THERE ARE TWO MATERIAL NAMESPACES and the fixture needs
            // both, 2026-08-02.
            //
            //   GetMaterialString(1-6) - the original six gathering slugs
            //     ("copper_ore", "raw_log", ...). Produced by gathering nodes,
            //     consumed by VillageManagementEngine's building upgrades.
            //   GetItemBaseId(id)      - the full items.json catalogue
            //     ("birch_log", "mat_wolf_hide", ... - the old
            //     *_crafting_material examples here were retired 2026-09-24).
            //     Produced by combat loot, consumed by every crafting
            //     recipe.
            //
            // Both are legitimate and both have real producers and consumers,
            // but they are DIFFERENT CommodityRecords rows. The fixture stocked
            // only the first four gathering slugs under a comment claiming it
            // was "enough to actually craft something without gathering first",
            // which was simply untrue: no recipe consumes those slugs, so the
            // fixture could craft exactly none of the 103 recipes. The Crafting
            // screen showed "0 of 103 craftable" on an account with five
            // million gold, which is how this surfaced.
            //
            // Gathering slugs stay, because village upgrades spend them.
            await UpsertCommodityAsync(db, playerId, ContentRegistry.GetMaterialString(1), 5_000L); // copper_ore
            await UpsertCommodityAsync(db, playerId, ContentRegistry.GetMaterialString(2), 5_000L); // raw_log
            await UpsertCommodityAsync(db, playerId, ContentRegistry.GetMaterialString(3), 5_000L); // iron_ore
            await UpsertCommodityAsync(db, playerId, ContentRegistry.GetMaterialString(4), 5_000L); // oak_log

            // Modul: THE VILLAGE'S OWN THREE, which are different commodities
            // from the crafting materials above and were not stocked at all.
            // Village upgrades are priced in wood, stone and iron ore (see
            // VillageManagementEngine), so the fixture could pay for none of
            // them that wanted the first two - on the account that exists
            // specifically for driving the village by hand.
            await UpsertCommodityAsync(db, playerId, VillageManagementEngine.WoodCommodityId, 50_000L);
            await UpsertCommodityAsync(db, playerId, VillageManagementEngine.StoneCommodityId, 50_000L);
            await UpsertCommodityAsync(db, playerId, VillageManagementEngine.IronOreCommodityId, 50_000L);

            // Modul: THE GUILD DEPOT'S OWN MATERIALS, and this is the same
            // two-namespace trap a third time, 2026-09-01.
            //
            // Guild donation is priced and stored by ITEM DEFINITION -
            // GuildDepotBalances is keyed on ItemDefinitionId and the engine
            // bails on TryGetItemDefinitionByBaseId - so it accepts only
            // catalogued region logs and ores. The fixture stocked the four
            // gathering slugs and the village's three, and NONE of those are
            // catalogued, so the entire Donate Materials panel was undrivable
            // on the account that exists for driving things by hand: every
            // material it held answered 400.
            //
            // One common and one rare from each of the first two regions,
            // which is enough to exercise both the buff set and the tier
            // pricing without pretending the fixture has finished the game.
            await UpsertCommodityAsync(db, playerId, "birch_log", 5_000L);
            await UpsertCommodityAsync(db, playerId, "golden_birch_log", 1_000L);
            await UpsertCommodityAsync(db, playerId, "malachite_ore", 5_000L);
            await UpsertCommodityAsync(db, playerId, "willow_log", 5_000L);
            await UpsertCommodityAsync(db, playerId, "hematite_ore", 1_000L);

            // And every material any recipe actually asks for, derived FROM the
            // recipe table rather than listed by hand - a hardcoded slug list
            // is precisely what went stale above, and it would go stale again
            // the first time a recipe changed its inputs.
            await UpsertEveryCraftingMaterialAsync(db, playerId);

            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.TownHallBuildingId, TownHallLevel);
            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.CraftingWorkshopBuildingId, WorkshopLevel);
            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.ForgeBuildingId, ForgeLevel);
            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.InnBuildingId, 5);
            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.MentorshipAcademyBuildingId, 2);
            // Modul: level 4, not 1. The Breeding Grounds level buys APTITUDE
            // SELECTION and the first choice arrives at 4, so a fixture at 1
            // cannot drive the feature at all - the screen would only ever show
            // the "at level 4 you can choose" notice and exercise.mjs could not
            // click a checkbox that is never drawn. The fixture exists to drive
            // the client by hand; a building below its own first threshold is
            // the same kind of gap as the missing building, lineage row and
            // sexes it has silently lacked before.
            await UpsertBuildingAsync(db, playerId, VillageManagementEngine.BreedingGroundsBuildingId, 4);

            await EnsureCharactersAsync(db, playerId);
            await EnsureLineagesAsync(db, playerId);
            await EnsureBirthsAsync(db, playerId);
            await EnsureVillagersAsync(db, playerId);
            await EnsureEquipmentAsync(db, playerId);
            await EnsureRegionOneBossDefeatedAsync(db, playerId);

            await db.SaveChangesAsync();
            return playerId;
        }

        // Modul: THE FIXTURE HAS BEATEN THE BOSS ITS GEAR COMES FROM BEHIND
        // (F9, release sprint 2026-12-10). It is handed the Sentry set, which
        // region 1's boss guards, but on a freshly seeded database it had
        // killed no boss at all - so the equip gate refused to put its own
        // helmet back on ("has not unlocked the region") and exercise.mjs
        // failed a re-equip check on fixture state, not code, everywhere but
        // the long-lived dev database. The unlock is read from the codex
        // (RegionUnlockGate.LoadDefeatedBossesAsync), so the codex gets the
        // one kill a real player would have. No trophy, no first-clear
        // reward: only the fact the gate asks about.
        private static async Task EnsureRegionOneBossDefeatedAsync(FolkIdleDbContext db, long playerId)
        {
            int bossId = RaceUnlockRegistry.GetRegionBossMonsterId(RaceUnlockRegistry.FirstRegion);
            if (bossId == 0)
            {
                return;
            }

            var entry = await db.MonsterCodexEntries.FirstOrDefaultAsync(e => e.PlayerId == playerId && e.MonsterId == bossId);
            if (entry == null)
            {
                db.MonsterCodexEntries.Add(new MonsterCodexEntry { PlayerId = playerId, MonsterId = bossId, KillCount = 1, FirstDrawnRarity = 1 });
            }
            else if (entry.KillCount < 1)
            {
                entry.KillCount = 1;
            }
        }

        public const string FixtureGuildName = "Dev Fixture Guild";

        /// <summary>
        /// Puts the fixture in a guild if it is in none, through the same
        /// engine call as the Found button. Returns the guild id.
        /// </summary>
        /// <remarks>
        /// Modul: F9, release sprint 2026-12-10. --seed-dev made no guild, so
        /// on a fresh database market and cosmetic Sell stayed disabled and
        /// ten guild and whisper checks failed on the fixture. Founding it
        /// from inside exercise.mjs broke the combat section and was
        /// withdrawn; the release harness founded it over HTTP instead. This
        /// is that same founding, done once by the seeder: the guild engine's
        /// own level gate, name check and membership row, nothing written
        /// around it.
        /// </remarks>
        public static async Task<long> EnsureGuildAsync(RetryingDbContextOptions retryingOptions, long playerId)
        {
            await using (var db = new FolkIdleDbContext(retryingOptions.Options))
            {
                long existing = await db.PlayerRecords.AsNoTracking().Where(p => p.Id == playerId).Select(p => p.GuildId).FirstOrDefaultAsync();
                if (existing > 0)
                {
                    return existing;
                }
            }

            var engine = new Domain.Social.GuildManagementEngine(retryingOptions, new PlayerSessionRegistry());
            for (int attempt = 0; attempt < 5; attempt++)
            {
                string name = attempt == 0 ? FixtureGuildName : $"{FixtureGuildName} {attempt + 1}";
                var outcome = await engine.CreateGuildAsync(playerId, name);
                if (outcome.GuildId > 0)
                {
                    return outcome.GuildId;
                }

                if (outcome.Refusal != Domain.Social.GuildManagementEngine.GuildCreateRefusal.NameTaken)
                {
                    Console.WriteLine($"Dev fixture guild not founded: {outcome.Refusal}.");
                    return 0;
                }
            }

            return 0;
        }

        private static async Task UpsertCommodityAsync(FolkIdleDbContext db, long playerId, string itemId, long quantity)
        {
            if (string.IsNullOrEmpty(itemId)) return;

            // Modul: the tracker is checked FIRST. (PlayerId, ItemId) is unique
            // since task 44, and two calls for one id before SaveChanges (a
            // material listed twice across the seed lists) used to add two
            // rows, which the database now refuses and the seed would abort.
            var row = db.CommodityRecords.Local.FirstOrDefault(c => c.PlayerId == playerId && c.ItemId == itemId)
                      ?? await db.CommodityRecords.FirstOrDefaultAsync(c => c.PlayerId == playerId && c.ItemId == itemId);
            if (row == null)
            {
                db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = itemId, Quantity = quantity });
                return;
            }

            // Set rather than add, so re-running does not inflate the balance.
            row.Quantity = quantity;
        }

        private static async Task UpsertBuildingAsync(FolkIdleDbContext db, long playerId, int buildingId, int level)
        {
            var row = await db.VillageInfrastructures
                .FirstOrDefaultAsync(v => v.PlayerId == playerId && v.BuildingId == buildingId);

            if (row == null)
            {
                db.VillageInfrastructures.Add(new VillageInfrastructure
                {
                    PlayerId = playerId,
                    BuildingId = buildingId,
                    CurrentLevel = level,
                    UpgradeTargetLevel = 0,
                    UpgradeCompletesAtEpoch = 0
                });
                return;
            }

            row.CurrentLevel = level;
            row.UpgradeTargetLevel = 0;
            row.UpgradeCompletesAtEpoch = 0;
        }

        // Every distinct material any recipe consumes, stocked deep enough that
        // a few crafts of anything do not exhaust it.
        //
        // Derived from ContentRegistry.Recipes so it cannot drift: a recipe
        // that changes its inputs, or a new one added to the table, is covered
        // without touching this method. Intermediate outputs (a bar that feeds
        // an equipment recipe) are stocked too, because they appear as some
        // other recipe's Mat1Id/Mat2Id - which is exactly what makes deriving
        // this better than listing the "raw" ones by hand.
        //
        // Modul: THESE GO IN THE VILLAGE STASH, NOT THE BACKPACK, and that is
        // the difference between a playable fixture and a bricked one.
        //
        // CountOccupiedBackpackSlotsAsync counts one slot per CommodityRecords
        // ROW - a thousand Iron Ore is one slot, but fifty different materials
        // are fifty slots, against a capacity of 20 (25 with Human mastery).
        // ProcessSubTick returns immediately when no space remains, so seeding
        // every recipe material into the backpack put the fixture at 58/20 and
        // it could never fight or gather again: ChangeActivity was accepted,
        // ActiveActivityId became 91, and CurrentMonsterId never left 0.
        //
        // VillageStashInstances is a separate table that the census does not
        // count, and crafting spends the UNIFIED balance across both. So the
        // stash gives the fixture everything it needs to craft while leaving
        // the backpack empty enough to play with. Found by driving the real UI
        // and then probing the wire, not by reading.
        private static async Task UpsertEveryCraftingMaterialAsync(FolkIdleDbContext db, long playerId)
        {
            foreach (int materialId in CollectRecipeMaterialIds())
            {
                string baseId = ContentRegistry.GetItemBaseId(materialId);
                if (string.IsNullOrEmpty(baseId))
                {
                    continue;
                }

                await UpsertStashAsync(db, playerId, baseId, CraftingMaterialStock);
            }
        }

        private static async Task UpsertStashAsync(FolkIdleDbContext db, long playerId, string itemId, long quantity)
        {
            if (string.IsNullOrEmpty(itemId)) return;

            var row = await db.VillageStashInstances.FirstOrDefaultAsync(s => s.PlayerId == playerId && s.ItemId == itemId);
            if (row == null)
            {
                db.VillageStashInstances.Add(new VillageStashInstance { PlayerId = playerId, ItemId = itemId, Quantity = quantity });
                return;
            }

            // Set rather than add, so re-running does not inflate the balance.
            row.Quantity = quantity;
        }

        private const long CraftingMaterialStock = 2_000L;

        // Split out of the async method above: ContentRegistry.Recipes is a
        // ReadOnlySpan, whose enumerator is a ref struct and therefore cannot
        // live across an await. Collecting first keeps the derivation next to
        // the recipe table rather than pushing it back into a hand-written list.
        private static SortedSet<int> CollectRecipeMaterialIds()
        {
            var materialIds = new SortedSet<int>();
            foreach (ContentRegistry.RecipeDefinition recipe in ContentRegistry.Recipes)
            {
                if (recipe.Mat1Id > 0) materialIds.Add(recipe.Mat1Id);
                if (recipe.Mat2Id > 0) materialIds.Add(recipe.Mat2Id);
            }
            return materialIds;
        }

        // Three adult characters, one per unlocked slot.
        //
        // Modul: THE MAIN CHARACTER'S Id MUST BE THE PLAYER'S PlayerGuid, 2026-08-02.
        //
        // That is a real invariant of this schema, not a coincidence:
        // EquipmentSlotEngine.ResolveCharacterForUpdateAsync resolves
        // Guid.Empty ("the main character", which is what every equip and
        // unequip command sends) by looking up the character whose Id equals
        // PlayerRecords.PlayerGuid, and StateCheckpointManager hydrates the
        // same row into slot 1. Normal account provisioning establishes it.
        //
        // This seeder used Guid.NewGuid() for all three slots, so the fixture
        // had no character matching its own PlayerGuid - and EVERY equip and
        // unequip on it was silently rejected. Silently in the strongest
        // sense: that rejection path logs nothing and, before the companion
        // fix in EquipAttemptOutcome.Rejected, reported no result code either,
        // so the button did nothing and no diagnostic existed anywhere.
        //
        // Worth the emphasis because this is the account that exists
        // specifically for driving the client by hand, so the one thing it
        // must not do is behave differently from a real one.
        private static async Task EnsureCharactersAsync(FolkIdleDbContext db, long playerId)
        {
            var existing = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .ToListAsync();

            Guid playerGuid = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.Id == playerId)
                .Select(p => p.PlayerGuid)
                .FirstAsync();

            // THE ACCOUNT'S OWN CHARACTER COMES TO THE FRONT FIRST, before any
            // gap is filled.
            //
            // Slots move now - AssignCharacterSlot can swap a bred child into
            // slot 0 and bench the PlayerGuid character - so "slot 0 is empty"
            // is no longer the same statement as "the PlayerGuid character does
            // not exist". Filling the gap first minted a second character with
            // that id and EF refused to track two of them, which is how
            // re-seeding this fixture came to fail outright.
            var accountCharacter = existing.FirstOrDefault(c => c.Id == playerGuid);
            if (accountCharacter != null && accountCharacter.SlotIndex != 0)
            {
                var atFront = existing.FirstOrDefault(c => c.SlotIndex == 0);
                if (atFront != null) atFront.SlotIndex = accountCharacter.SlotIndex;
                accountCharacter.SlotIndex = 0;
            }

            for (int slotIndex = 0; slotIndex < CharacterSlotEngine.MaxCharacterSlots; slotIndex++)
            {
                if (existing.Any(c => c.SlotIndex == slotIndex)) continue;

                var fixtureId = slotIndex == 0 ? playerGuid : Guid.NewGuid();
                // One male and two females, so BOTH pairings can be driven by
                // hand: hero x villager, and the roster crossing that needs one
                // of each sex.
                bool fixtureIsFemale = slotIndex != 0;

                db.CharacterRecords.Add(new CharacterRecord
                {
                    Id = fixtureId,
                    PlayerId = playerId,
                    Name = FolkNameRegistry.For(fixtureId, fixtureIsFemale),
                    // Adult, and the AgeTicks agree with it - ProcessAgeSlot
                    // derives the phase from the ticks every tick, so a
                    // character seeded at phase 1 with 0 ticks is a CHILD the
                    // moment it is fielded and cannot breed for an hour.
                    AgePhase = AgePhaseCurve.Adult,
                    AgeTicks = AgePhaseCurve.ChildEndTicks,
                    SlotIndex = slotIndex,
                    IsFemale = fixtureIsFemale
                });
            }

            // The same repair for the level and the sex. A fixture seeded
            // before this existed has three level-40 men on it, so re-running
            // the seeder would leave it exactly as unable to breed as before -
            // and "re-run the seeder" is the documented fix for everything
            // about this account.
            //
            // ONLY THE FIXTURE'S OWN THREE. An earlier version bumped every
            // character on the roster, which after a session of breeding meant
            // re-seeding turned every bred INFANT into a level-50 one - a state
            // no gameplay path can produce, and one that reads as eligible on
            // every screen while BreedingEngine refuses it for AgePhase. The
            // fixture must look like a real account, so it may not manufacture
            // shapes a real account cannot reach.
            foreach (var character in existing)
            {
                if (character.SlotIndex >= CharacterSlotEngine.MaxCharacterSlots) continue;

                character.AgePhase = AgePhaseCurve.Adult;
                // A fixture seeded before this was understood carries 0 ticks
                // against an adult phase, so the tick demotes it to a child and
                // the whole roster stops being able to breed.
                if (character.AgeTicks < AgePhaseCurve.ChildEndTicks)
                {
                    character.AgeTicks = AgePhaseCurve.ChildEndTicks;
                }
                character.IsFemale = character.SlotIndex != 0;
                // Modul: AND OFF ITS BREEDING COOLDOWN (TASK_BOARD 120). Every
                // exercise.mjs run breeds once, so four runs inside the
                // cooldown left no hero the picker would offer and the fifth
                // run died on a disabled button. Waiting the cooldown out is
                // a state a real account reaches; re-seeding means reaching
                // it now.
                character.BreedingCooldownEndEpoch = 0;
                character.IsBreedingActive = false;
                // A fixture seeded before names existed has empty ones, and an
                // empty name is exactly the unreadable roster this replaced.
                if (string.IsNullOrWhiteSpace(character.Name))
                {
                    character.Name = FolkNameRegistry.For(character.Id, character.IsFemale);
                }
            }

            // Repairs a fixture seeded before this was fixed. The seeder is
            // documented as idempotent and re-runnable, so a fixture that
            // predates the fix has to be brought into line rather than left
            // permanently unable to equip anything.
            // Reached only when the PlayerGuid character exists NOWHERE - the
            // swap above has already handled the case where it exists and is
            // merely benched. That is the genuinely broken fixture this repair
            // was written for: seeded before the invariant, with three random
            // ids and no row matching the account.
            var mainSlot = existing.FirstOrDefault(c => c.SlotIndex == 0);
            if (mainSlot != null && mainSlot.Id != playerGuid && accountCharacter == null)
            {
                // The Id is the primary key, so this is a delete-and-reinsert
                // rather than an update. Safe here because the fixture's
                // characters carry no history worth preserving - and an
                // unequippable main character is worth less than none.
                db.CharacterRecords.Remove(mainSlot);
                await db.SaveChangesAsync();

                db.CharacterRecords.Add(new CharacterRecord
                {
                    Id = playerGuid,
                    PlayerId = playerId,
                    Name = FolkNameRegistry.For(playerGuid, isFemale: false),
                    AgePhase = AgePhaseCurve.Adult,
                    AgeTicks = AgePhaseCurve.ChildEndTicks,
                    SlotIndex = 0,
                    IsFemale = false
                });
            }

            await db.SaveChangesAsync();
        }

        /// <summary>
        /// Somebody the fixture's heroes can actually marry.
        ///
        /// The village fills on a 24-48h clock and rolls a race per arrival, so
        /// a fixture that waits for one is a fixture on which hero x villager
        /// cannot be driven by hand for a day or two - and then only if the
        /// dice agree, because breeding refuses a mixed-race pair. Two Humans,
        /// one of each sex, make the standard pair exercisable the moment the
        /// account is seeded.
        ///
        /// Aptitudes of 10 against a starter's 4 on purpose: the whole reason
        /// to marry out is a number the bloodline does not have, and a villager
        /// who matched the hero would demonstrate the mechanism while hiding
        /// the point of it.
        /// </summary>
        private static async Task EnsureVillagersAsync(FolkIdleDbContext db, long playerId)
        {
            var existing = await db.VillageNewcomers
                .Where(v => v.PlayerId == playerId && !v.IsElder && v.RaceId == RaceIds.Human)
                .ToListAsync();

            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

            // SIX OF EACH SEX, not one and not two. Every exercise run marries
            // somebody, and marrying makes them an elder - so a standing pool
            // of one was consumed by the second run and the village pairing
            // step then failed for want of a partner rather than for a defect.
            // A fixture that survives one pass is not re-runnable.
            //
            // Two was still not enough, because this top-up only runs on an
            // explicit --seed-dev and nothing calls it between exercise runs:
            // the pool measured empty with twenty elders standing in it, and
            // three checks had been failing on a working game for long enough
            // that the failure looked like the baseline. A villager is four
            // integers and a row; the pool is sized so one re-seed outlasts a
            // working session rather than two passes of the script.
            const int StandingPoolPerSex = 6;

            foreach (bool isFemale in new[] { false, true })
            {
                int have = existing.Count(v => v.IsFemale == isFemale);
                for (int i = have; i < StandingPoolPerSex; i++)
                {

                var newcomer = new VillageNewcomer
                {
                    PlayerId = playerId,
                    RaceId = RaceIds.Human,
                    IsFemale = isFemale,
                    ArrivedAtEpoch = now,
                    IsElder = false,
                };
                newcomer.SetAptitudeVector(new[] { 10, 10, 10, 10 });
                db.VillageNewcomers.Add(newcomer);
                // Tracked here, before SaveChanges, so the trait pass below
                // can see brand-new rows too - EF fills in .Id once saved.
                existing.Add(newcomer);
                }
            }

            await db.SaveChangesAsync();

            // Modul: AT LEAST ONE NEWCOMER OF EACH SEX CARRIES A REAL TRAIT,
            // 2026-09-16. Every newcomer used to arrive with TraitMask 0 -
            // migration AddBreedingTraits is additive with no backfill, and
            // this seeder never set the column either - so the Village Folk
            // screen and the Wiki's newcomer previews had never once shown a
            // TraitBadge on the account that exists specifically to drive the
            // client by hand. `person.TraitMask > 0` gates the badge in
            // VillageFolk.svelte; a fixture that is traitless by construction
            // cannot exercise the half of the feature that draws on screen.
            //
            // Set unconditionally (not "if zero") on the same two newcomers
            // every time, ordered by Id so a re-seed lands on the same rows -
            // the whole point of this seeder is returning to a known state,
            // not layering more traits on with every run.
            //
            // ONE OF THE TWO SHARES A TRAIT WITH THE HERO ON PURPOSE (Hawk
            // Eye - see EnsureLineagesAsync). Inheritance is 90% per trait when
            // BOTH parents carry it and only 50% when one does, so a hero x
            // newcomer pairing that shares zero traits leaves exercise.mjs's
            // "the bred child shows a trait" check to independent 50% coin
            // flips - passable, but flaky. Overlapping one trait pushes the
            // odds of the child inheriting at least one trait from ~75% to
            // ~95% without touching the inheritance FORMULA itself.
            var firstFemale = existing.Where(v => v.IsFemale).OrderBy(v => v.Id).FirstOrDefault();
            var firstMale = existing.Where(v => !v.IsFemale).OrderBy(v => v.Id).FirstOrDefault();
            if (firstFemale != null) firstFemale.TraitMask = TraitRegistry.MaskOf(TraitRegistry.HawkEye, TraitRegistry.GreenThumb);
            if (firstMale != null) firstMale.TraitMask = TraitRegistry.MaskOf(TraitRegistry.HawkEye, TraitRegistry.QuickHands);

            await db.SaveChangesAsync();
        }

        /// <summary>
        /// A lineage row per character, because without one a character does
        /// not exist to breeding at all.
        ///
        /// HandleBreedingRosterSnapshot `continue`s past any character with no
        /// row in character_lineage_registry and BreedingEngine rolls back on
        /// the same absence, so the fixture's three characters were invisible
        /// to the Breeding screen and unbreedable behind it - which is the
        /// "output side was never wired" shape this project keeps shipping.
        ///
        /// Human, generation 0, starting aptitudes: exactly what
        /// CharacterGrantEngine gives a real account, so the fixture cannot
        /// behave differently from one.
        /// </summary>
        /// <summary>
        /// One Birth row per fixture character, as a founder (F1).
        /// </summary>
        /// <remarks>
        /// Modul: THE FIXTURE IS BORN TOO (2026-12-11). Characters come into
        /// the game through three engines, and each records its Birth in the
        /// same transaction. This seeder is the fourth writer of characters
        /// and recorded none, and the migration's backfill runs before the
        /// seed, so on every fresh database the fixture's three characters
        /// had no Birth row: the F1 exercise check "characters without a birth
        /// row" read 3, all of them the fixture's. Production is not affected
        /// (its characters predate the backfill or come through the engines),
        /// but a fixture without a family cannot show F1 or F2 at all.
        /// Idempotent: a character that already has a Birth row is skipped,
        /// so a re-seed never writes a second one.
        /// </remarks>
        private static async Task EnsureBirthsAsync(FolkIdleDbContext db, long playerId)
        {
            var characters = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .ToListAsync();
            var ids = characters.Select(c => c.Id).ToList();
            var born = await db.FamilyChronicleEvents
                .Where(e => e.PlayerId == playerId && e.Kind == (short)ChronicleEventKind.Birth
                         && e.CharacterId != null && ids.Contains(e.CharacterId.Value))
                .Select(e => e.CharacterId!.Value)
                .ToListAsync();
            var lineages = await db.CharacterLineages
                .Where(l => ids.Contains(l.CharacterId))
                .ToDictionaryAsync(l => l.CharacterId);
            int life = await FamilyChronicle.CurrentLifeAsync(db, playerId);
            long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();

            foreach (var character in characters)
            {
                if (born.Contains(character.Id) || !lineages.TryGetValue(character.Id, out var lineage)) continue;
                FamilyChronicle.RecordBirth(db, character, lineage, ChronicleBirthOrigin.Founder, life, now);
            }

            await db.SaveChangesAsync();
        }

        private static async Task EnsureLineagesAsync(FolkIdleDbContext db, long playerId)
        {
            var characterIds = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .Select(c => c.Id)
                .ToListAsync();

            var existing = await db.CharacterLineages
                .Where(l => characterIds.Contains(l.CharacterId))
                .Select(l => l.CharacterId)
                .ToListAsync();

            var genome = new GeneticVector(0L);
            genome.LocusRace = new Locus { Dominant = RaceIds.Human, Recessive = RaceIds.Human };

            foreach (var characterId in characterIds)
            {
                if (existing.Contains(characterId)) continue;

                var lineage = new CharacterLineageRegistry
                {
                    CharacterId = characterId,
                    GenerationIndex = 0,
                    GeneticVector = genome.RawValue
                };
                lineage.SetAptitudeVector(BreedingAptitudes.Starting());
                db.CharacterLineages.Add(lineage);
            }

            await db.SaveChangesAsync();

            // Modul: THE HERO CARRIES REAL TRAITS, 2026-09-16. Migration
            // AddBreedingTraits is additive with no backfill, so every
            // ancestor this seeder had already written - and every one it
            // writes above - reads as traitless. That made the fixture
            // provably unable to show what round 2 built: no TraitBadge could
            // ever render on Ancestors (gated on `m.TraitMask > 0`), and every
            // Breeding preview involving the fixture's own characters came
            // back with an empty TraitOdds array - satisfied in
            // exercise.mjs's Task 13 assertion by the heading and "Neither
            // parent carries a trait." alone, never by an actual badge.
            //
            // One common and one rare, on the account's own main character
            // (Id == PlayerRecords.PlayerGuid, slot 0) specifically - that
            // character is a parent in EVERY breeding preview the fixture can
            // drive (roster pairing or village pairing), so giving it traits
            // is what makes TraitOdds non-empty everywhere rather than only in
            // one specific pairing. Two different rarities so the preview and
            // the roster both demonstrate the badge's rarity styling, not just
            // its existence.
            Guid playerGuid = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.Id == playerId)
                .Select(p => p.PlayerGuid)
                .FirstAsync();

            var heroLineage = await db.CharacterLineages.FirstOrDefaultAsync(l => l.CharacterId == playerGuid);
            if (heroLineage != null)
            {
                heroLineage.TraitMask = TraitRegistry.MaskOf(TraitRegistry.StoutHeart, TraitRegistry.HawkEye);
            }

            await db.SaveChangesAsync();
        }

        // One item per equip slot, worn by the main character. Tier 2 so the
        // base-power contribution is visibly non-zero without being endgame -
        // a tier-1 set would make it hard to tell "base power reached stats"
        // apart from "base power is still zero".
        private static readonly string[] FixtureLoadout =
        {
            "eq_hunter_dagger_melee_weapon_slot_base",
            "eq_sentry_helm_helmet_armor_slot_base",
            "eq_sentry_cuirass_chest_armor_slot_base",
            "eq_sentry_gauntlets_gloves_armor_slot_base",
            "eq_sentry_leggings_leggings_armor_slot_base",
            "eq_sentry_sabatons_boots_armor_slot_base",
            // Modul: the offhand is gone (see EquipmentSlotEngine); the
            // fixture dresses the jewellery slots instead, which is what the
            // catalogue has actually authored all along.
            "eq_hunter_amulet_amulet_slot_base",
            "eq_iron_signet_ring_1/2_slot_base",
            // Modul: THE THREE TOOL SLOTS, which this fixture has never
            // dressed. They are gear like anything else - the doll draws them,
            // gathering reads them - so an account meant for driving the game
            // by hand needs them filled, and the switch below silently logged
            // "resolved to no equip slot" for a tool even if one appeared here.
            "birch_axe_tool",
            "birch_pickaxe_tool",
            "birch_fishing_rod_tool"
        };

        /// <summary>
        /// Owned but NOT worn: something to swap to.
        ///
        /// Modul: the fixture wore one of everything and owned nothing spare,
        /// so the paper doll's item picker could only ever offer the piece
        /// already in that slot - and "wear the thing you are wearing" is a
        /// no-op with no outcome to observe. exercise.mjs read that as the
        /// equip path being broken. A fixture that cannot exercise a swap
        /// cannot test one.
        ///
        /// Modul: and ONE PIECE FROM A CLOSED REGION (2026-12-16). The fixture
        /// has beaten region 1's boss only (EnsureRegionOneBossDefeatedAsync),
        /// so regions 1-2 are open and a region 3 weapon is not wearable yet.
        /// Without one, the picker's region-lock line ("region 3 locked: beat
        /// region 2's boss", no Wear) was never drawn on the fixture and
        /// exercise.mjs could only log a skip for it. The cleaver is the
        /// lowest-region weapon past the gate; it changes nothing the fixture
        /// can wear.
        /// </summary>
        private static readonly string[] FixtureSpares =
        {
            "eq_moss_staff_magic_weapon_slot_base",
            "eq_obsidian_cleaver_melee_weapon_slot_base",
        };

        private static async Task EnsureEquipmentAsync(FolkIdleDbContext db, long playerId)
        {
            var mainCharacter = await db.CharacterRecords
                .Where(c => c.PlayerId == playerId)
                .OrderBy(c => c.SlotIndex)
                .FirstOrDefaultAsync();

            if (mainCharacter == null) return;

            // Modul: DROP SLOTS THAT POINT AT NOTHING before deciding whether
            // this character is already dressed. A re-seed can delete and
            // recreate EquipmentInstances, and a slot still naming a deleted
            // row leaves the character wearing an item the inventory snapshot
            // cannot return - the Character screen then draws that slot empty
            // for ever, which is indistinguishable from equipping being broken.
            // Observed as EquippedAxeId 126 surviving a re-seed that renumbered
            // every instance from 289 up.
            //
            // All ELEVEN slots, not the eight combat ones. Every list in this
            // codebase that stopped at eight has been a bug.
            var liveInstanceIds = await db.EquipmentInstances
                .AsNoTracking()
                .Where(e => e.PlayerId == playerId)
                .Select(e => e.Id)
                .ToListAsync();
            var liveIds = new HashSet<long>(liveInstanceIds);

            long? KeepIfLive(long? id) => id.HasValue && liveIds.Contains(id.Value) ? id : null;

            mainCharacter.EquippedWeaponId = KeepIfLive(mainCharacter.EquippedWeaponId);
            mainCharacter.EquippedHelmetId = KeepIfLive(mainCharacter.EquippedHelmetId);
            mainCharacter.EquippedChestId = KeepIfLive(mainCharacter.EquippedChestId);
            mainCharacter.EquippedGlovesId = KeepIfLive(mainCharacter.EquippedGlovesId);
            mainCharacter.EquippedLeggingsId = KeepIfLive(mainCharacter.EquippedLeggingsId);
            mainCharacter.EquippedBootsId = KeepIfLive(mainCharacter.EquippedBootsId);
            mainCharacter.EquippedAmuletId = KeepIfLive(mainCharacter.EquippedAmuletId);
            mainCharacter.EquippedRingId = KeepIfLive(mainCharacter.EquippedRingId);
            mainCharacter.EquippedAxeId = KeepIfLive(mainCharacter.EquippedAxeId);
            mainCharacter.EquippedPickaxeId = KeepIfLive(mainCharacter.EquippedPickaxeId);
            mainCharacter.EquippedRodId = KeepIfLive(mainCharacter.EquippedRodId);

            // Already kitted out - leave it alone so a session's own equip
            // changes survive a re-seed. The tool slots are part of the test:
            // a character wearing armour but no tools is not finished, and
            // that is exactly the state every account was left in before the
            // loadout below learned to carry them.
            bool alreadyEquipped = mainCharacter.EquippedWeaponId.HasValue
                && mainCharacter.EquippedAxeId.HasValue;
            if (alreadyEquipped)
            {
                await db.SaveChangesAsync();
                return;
            }

            foreach (string baseItemId in FixtureLoadout.Concat(FixtureSpares))
            {
                // Skip anything not in items.json rather than creating an
                // instance the registry cannot resolve - that would be an item
                // with no stats, which is exactly the failure this fixture
                // exists to make visible.
                if (!ContentRegistry.TryGetItemDefinitionByBaseId(baseItemId, out _))
                {
                    Console.WriteLine($"Dev seed: skipping unknown BaseItemId '{baseItemId}'.");
                    continue;
                }

                // Modul: fixture affixes, 2026-08-01. Was a literal "{}", so
                // every seeded item had NO affixes and the reroll, affix and
                // rarity UI could not be exercised from the fixture at all - a
                // live test had to hand-write a payload into the database first.
                //
                // Rolled through AffixRegistry exactly as a drop would, so the
                // fixture exercises the same code path players do, including
                // slot legality and the per-affix rarity roll.
                // Modul: rarity 9, up from 3, AND a guaranteed health roll
                // below.
                //
                // The fixture is a level-41 character and rarity 3 left it with
                // 156 max HP, because a Warrior gains NO health from levels -
                // the entire pool is affixes. Region 2's first monster hits for
                // 230, so the fixture was two-shot by the weakest thing it is
                // allowed to fight, and exercise.mjs's combat check became a
                // coin toss that failed as "combat is broken" whenever the
                // larder happened to be empty.
                //
                // A fixture is supposed to stand in for a player who has been
                // playing. This one stood in for a level-41 character wearing
                // starter drops, which is not a player, it is a bug report
                // waiting to be misread - and it was misread, twice.
                const int fixtureRarityTier = 9;
                var seededAffixes = new Dictionary<string, int>();
                AffixRegistry.RollAffixes(
                    baseItemId,
                    regionTier: 3,
                    itemRarityTier: fixtureRarityTier,
                    affixCount: RarityTier.GetAffixCount(fixtureRarityTier),
                    destination: seededAffixes);

                // Modul: and one health roll per armour piece, guaranteed.
                //
                // Rolling affixes the way a drop does is right - it exercises
                // the real path - but it means the fixture's HEALTH is left to
                // chance, and health is the one stat with no other source. A
                // run where flat_hp happened not to roll produced a character
                // that dies to everything, which reads as a combat defect.
                if (AffixRegistry.TryGetDefinition("flat_hp", out var fixtureHealth)
                    && EquipmentSlotEngine.ResolveSlotIndex(baseItemId) > 0)
                {
                    string healthKey = AffixRegistry.BuildPayloadKey("flat_hp", 1, AffixRarity.Epic);
                    if (!seededAffixes.ContainsKey(healthKey))
                    {
                        seededAffixes[healthKey] =
                            AffixRegistry.CalculateMagnitude(fixtureHealth, 3, AffixRarity.Epic);
                    }
                }

                var instance = new EquipmentInstance
                {
                    PlayerId = playerId,
                    BaseItemId = baseItemId,
                    QualityTier = fixtureRarityTier,
                    AffixPayload = System.Text.Json.JsonSerializer.Serialize(seededAffixes)
                };
                db.EquipmentInstances.Add(instance);
                await db.SaveChangesAsync();

                // A spare is granted and left in the chest - equipping it would
                // put it in the very slot it exists to be swapped INTO.
                if (FixtureSpares.Contains(baseItemId)) continue;

                int slotIndex = EquipmentSlotEngine.ResolveSlotIndex(baseItemId);
                switch (slotIndex)
                {
                    case EquipmentSlotEngine.SlotWeapon: mainCharacter.EquippedWeaponId = instance.Id; break;
                    case EquipmentSlotEngine.SlotHelmet: mainCharacter.EquippedHelmetId = instance.Id; break;
                    case EquipmentSlotEngine.SlotChest: mainCharacter.EquippedChestId = instance.Id; break;
                    case EquipmentSlotEngine.SlotGloves: mainCharacter.EquippedGlovesId = instance.Id; break;
                    case EquipmentSlotEngine.SlotLeggings: mainCharacter.EquippedLeggingsId = instance.Id; break;
                    case EquipmentSlotEngine.SlotBoots: mainCharacter.EquippedBootsId = instance.Id; break;
                    case EquipmentSlotEngine.SlotAmulet: mainCharacter.EquippedAmuletId = instance.Id; break;
                    case EquipmentSlotEngine.SlotRing: mainCharacter.EquippedRingId = instance.Id; break;
                    case EquipmentSlotEngine.SlotAxe: mainCharacter.EquippedAxeId = instance.Id; break;
                    case EquipmentSlotEngine.SlotPickaxe: mainCharacter.EquippedPickaxeId = instance.Id; break;
                    case EquipmentSlotEngine.SlotRod: mainCharacter.EquippedRodId = instance.Id; break;
                    default:
                        Console.WriteLine($"Dev seed: '{baseItemId}' resolved to no equip slot.");
                        break;
                }
            }

            await db.SaveChangesAsync();
        }
    }
}
