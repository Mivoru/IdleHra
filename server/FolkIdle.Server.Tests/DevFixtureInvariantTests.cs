using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Domain.Combat;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    // Modul: dev fixture invariants, 2026-08-02.
    //
    // THE MAIN CHARACTER'S Id MUST EQUAL THE PLAYER'S PlayerGuid. That is a
    // real schema invariant, established by normal account provisioning and
    // relied on by EquipmentSlotEngine.ResolveCharacterForUpdateAsync, which
    // resolves Guid.Empty - what every equip and unequip command sends - by
    // looking up exactly that row. StateCheckpointManager hydrates the same
    // row into slot 1.
    //
    // DevFixtureSeeder used Guid.NewGuid() for all three slots, so the fixture
    // had no character matching its own PlayerGuid and EVERY equip and unequip
    // on it was rejected. Silently: that path logs nothing, and it reported no
    // result code either. The account that exists specifically for driving the
    // client by hand was the one account on which equipment did not work.
    //
    // These tests exist because the failure was invisible from both ends - the
    // client looked broken, the server said nothing - and cost a full
    // debugging session to trace.
    // Runs against its OWN database on the shared container. DevFixtureSeeder
    // keys off dev@folkidle.local, and DbSeeder assigns that same email to
    // PlayerLowId - so seeding into the shared database rewrites that player's
    // gold and level and breaks whichever market tax-bracket test runs next.
    // That is an order-dependent failure, which is strictly worse than an
    // outright one, so these tests take an isolated database instead.
    [Collection("Postgres collection")]
    public class DevFixtureInvariantTests : IAsyncLifetime
    {
        private readonly PostgresTestFixture _fixture;
        private string _databaseName = string.Empty;
        private DbContextOptions<FolkIdleDbContext> _options = null!;

        public DevFixtureInvariantTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        public async Task InitializeAsync()
        {
            _databaseName = $"devfixture_{Guid.NewGuid():N}";

            var builder = new Npgsql.NpgsqlConnectionStringBuilder(_fixture.ConnectionString);
            await using (var admin = new Npgsql.NpgsqlConnection(_fixture.ConnectionString))
            {
                await admin.OpenAsync();
                await using var create = admin.CreateCommand();
                create.CommandText = $"CREATE DATABASE \"{_databaseName}\"";
                await create.ExecuteNonQueryAsync();
            }

            builder.Database = _databaseName;
            _options = new DbContextOptionsBuilder<FolkIdleDbContext>()
                .UseNpgsql(builder.ConnectionString)
                .Options;

            await using var db = new FolkIdleDbContext(_options);
            await db.Database.MigrateAsync();
        }

        public async Task DisposeAsync()
        {
            Npgsql.NpgsqlConnection.ClearAllPools();
            await using var admin = new Npgsql.NpgsqlConnection(_fixture.ConnectionString);
            await admin.OpenAsync();
            await using var drop = admin.CreateCommand();
            drop.CommandText = $"DROP DATABASE IF EXISTS \"{_databaseName}\" WITH (FORCE)";
            await drop.ExecuteNonQueryAsync();
        }

        private FolkIdleDbContext NewContext() => new(_options);

        // Modul: F9 (release sprint 2026-12-10). THE FIXTURE MAY WEAR WHAT IT
        // IS GIVEN. Its Sentry set sits behind region 1's boss, and on a
        // fresh database it had beaten none, so it could not put its own
        // helmet back on once something took it off. Asked of every worn
        // piece, so a stronger loadout later needs the matching boss too.
        [Fact]
        public async Task Seeder_HasBeatenTheBossesItsGearIsBehind()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            var defeated = await RegionUnlockGate.LoadDefeatedBossesAsync(db, playerId);
            Assert.True(RegionUnlockGate.HighestUnlockedRegion(defeated) >= 2, "region 1's boss is not down, so region 2 is closed");

            var worn = await db.EquipmentInstances.AsNoTracking()
                .Where(e => e.PlayerId == playerId)
                .Select(e => e.BaseItemId)
                .ToListAsync();
            Assert.NotEmpty(worn);
            // Exactly one piece is refused, on purpose: the region 3 spare
            // weapon that lets the picker's region-lock line be seen
            // (2026-12-16, DevFixtureSeeder.FixtureSpares). Anything else the
            // gate refuses is the F9 bug back.
            var refused = worn.Where(id => !RegionUnlockGate.CanWearItem(id, defeated)).Distinct().ToArray();
            Assert.True(refused.SequenceEqual(new[] { "eq_obsidian_cleaver_melee_weapon_slot_base" }),
                "the fixture owns gear the region gate refuses it, other than its one closed-region spare: " + string.Join(", ", refused));

            // And running the seeder again does not count a second kill.
            await DevFixtureSeeder.SeedAsync(db);
            int bossId = RaceUnlockRegistry.GetRegionBossMonsterId(RaceUnlockRegistry.FirstRegion);
            Assert.Equal(1, await db.MonsterCodexEntries.AsNoTracking().Where(e => e.PlayerId == playerId && e.MonsterId == bossId).Select(e => e.KillCount).SingleAsync());
        }

        // Modul: F9. THE FIXTURE IS IN A GUILD, founded by the guild engine
        // itself, once.
        [Fact]
        public async Task Seeder_FoundsTheFixtureGuildOnce()
        {
            long playerId;
            await using (var db = NewContext())
            {
                playerId = await DevFixtureSeeder.SeedAsync(db);
            }

            var retrying = new RetryingDbContextOptions(_options);
            long first = await DevFixtureSeeder.EnsureGuildAsync(retrying, playerId);
            long second = await DevFixtureSeeder.EnsureGuildAsync(retrying, playerId);

            Assert.True(first > 0, "no guild was founded");
            Assert.Equal(first, second);

            await using var verify = NewContext();
            var member = await verify.GuildMembers.AsNoTracking().SingleAsync(m => m.PlayerId == playerId);
            Assert.Equal(first, member.GuildId);
            Assert.Equal(Domain.Social.GuildManagementEngine.RoleChieftain, member.Role);
            Assert.Equal(first, (await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId)).GuildId);
            Assert.Equal(1, await verify.GuildRecords.AsNoTracking().CountAsync());
        }

        [Fact]
        public async Task Seeder_GivesTheMainCharacterThePlayersGuid()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            var player = await db.PlayerRecords.AsNoTracking().FirstAsync(p => p.Id == playerId);
            var characters = await db.CharacterRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .OrderBy(c => c.SlotIndex)
                .ToListAsync();

            Assert.Equal(3, characters.Count);
            Assert.Equal(player.PlayerGuid, characters[0].Id);

            // The other two must NOT collide with it, or two slots would
            // resolve to the same row.
            Assert.All(characters.Skip(1), c => Assert.NotEqual(player.PlayerGuid, c.Id));
            Assert.Equal(3, characters.Select(c => c.Id).Distinct().Count());
        }

        // Modul: the set-panel pieces (Variant A, 2026-12-15) are created once
        // and then found again: exercise.mjs asks on every run, and a grant that
        // added two rows each time would pile them up. The other three linen
        // pieces must stay unowned, or the set line would have nothing "still
        // to find" and the check would read a full set.
        [Fact]
        public async Task PartialSetPieces_AreCreatedOnce_AndLeaveOneLinenPieceUnowned()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            long[] first = await DevFixtureSeeder.EnsurePartialSetPiecesAsync(db, playerId);
            long[] second = await DevFixtureSeeder.EnsurePartialSetPiecesAsync(db, playerId);

            Assert.Equal(4, first.Length);
            Assert.Equal(first, second);
            var linen = await db.EquipmentInstances.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.BaseItemId.StartsWith("eq_linen_"))
                .Select(e => e.BaseItemId)
                .ToListAsync();
            Assert.Equal(DevFixtureSeeder.DevPartialSetBaseIds.OrderBy(x => x), linen.OrderBy(x => x));
            Assert.All(DevFixtureSeeder.DevPartialSetBaseIds,
                b => Assert.Equal("linen", FolkIdle.Server.Engine.ArmourSetRegistry.FamilyOf(b)));
            // One linen ARMOUR piece is never handed out, so "still to find" is never empty.
            var armour = FolkIdle.Server.Engine.SetSourceCatalog.All.Single(s => s.Family == "linen").Pieces.Select(p => p.BaseItemId).ToList();
            Assert.Single(armour.Except(linen));
            Assert.Equal("eq_linen_sandals_boots_armor_slot_base", armour.Except(linen).Single());
        }

        [Fact]
        public async Task PartialSetPieces_WornByACharacter_AreNotHandedOutAgain_ANewLooseOneIsMade()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);
            long[] first = await DevFixtureSeeder.EnsurePartialSetPiecesAsync(db, playerId);

            var second = await db.CharacterRecords.Where(c => c.PlayerId == playerId).OrderBy(c => c.SlotIndex).Skip(1).FirstAsync();
            second.EquippedHelmetId = first[0];
            await db.SaveChangesAsync();

            long[] again = await DevFixtureSeeder.EnsurePartialSetPiecesAsync(db, playerId);
            Assert.NotEqual(first[0], again[0]);
            Assert.Equal(first[1], again[1]);
        }

        // Modul: THE FIXTURE MUST BE ABLE TO PAY INTO THE DEEP, AND KEEP PAYING.
        //
        // exercise.mjs descends and walks out on every run. The Deep's first
        // toll is at least the region-5 gate, so a fixture holding less than
        // ten of those would run dry after a handful of exercises and report a
        // working feature as NotEnoughGold - the "check that spends fixture
        // state passes once" trap. The stake is a share of holdings, so ten
        // gates of headroom is ten runs at the very least.
        [Fact]
        public async Task Seeder_HoldsTenTimesTheTopDelveGateInGold()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            long gold = await db.CommodityRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId && c.ItemId == "gold")
                .Select(c => c.Quantity)
                .FirstAsync();

            Assert.True(gold >= 10 * DelveRegistry.EntryFeeForRegion(5),
                $"the fixture holds {gold:N0} gold, under ten region-5 gates ({10 * DelveRegistry.EntryFeeForRegion(5):N0})");
        }

        // Modul: THE FIXTURE MUST BE ABLE TO DRAFT A HEARTH LEVEL. Craft points
        // are derived from gathering mastery and never stored, so a fixture
        // seeded with none had zero and the Hearth half was inert on every
        // fresh database - a screen that looks empty because of the fixture.
        [Fact]
        public async Task Seeder_MarksTheFixtureAsATestAccount()
        {
            // P0-4: --seed-dev is one of the trusted paths that set IsTest.
            // The fixture is level 40 and would otherwise top every board on a
            // dev box and sit in the funnel cohort.
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);
            var player = await db.PlayerRecords.AsNoTracking().FirstAsync(p => p.Id == playerId);
            Assert.True(player.IsTest);
        }

        [Fact]
        public async Task Seeder_HasCraftPointsForTheHearthHalf()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);
            var player = await db.PlayerRecords.AsNoTracking().FirstAsync(p => p.Id == playerId);

            int earned = HearthPoints.Earned(player.WoodcuttingMasteryLevel, player.MiningMasteryLevel,
                player.FishingMasteryLevel, player.HerbalismMasteryLevel);
            Assert.True(earned >= 1, $"the fixture earns {earned} craft points");
            int summed = player.WoodcuttingMasteryLevel + player.MiningMasteryLevel
                       + player.FishingMasteryLevel + player.HerbalismMasteryLevel;
            Assert.True(summed < 100, $"summed mastery {summed} would finish the gathering deed the deed checks expect open");
        }

        // Modul: EVERY FIXTURE CHARACTER HAS EXACTLY ONE BIRTH (F1). The
        // seeder writes characters directly, so it must record their births
        // itself; and a re-seed must not record them twice.
        [Fact]
        public async Task Seeder_RecordsExactlyOneBirthPerCharacter_AcrossReseeds()
        {
            long playerId;
            await using (var db = NewContext()) playerId = await DevFixtureSeeder.SeedAsync(db);
            await using (var db = NewContext()) await DevFixtureSeeder.SeedAsync(db);

            await using var check = NewContext();
            var ids = await check.CharacterRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId).Select(c => c.Id).ToListAsync();
            Assert.NotEmpty(ids);
            foreach (var id in ids)
            {
                int births = await check.FamilyChronicleEvents.AsNoTracking()
                    .CountAsync(e => e.PlayerId == playerId && e.Kind == (short)ChronicleEventKind.Birth && e.CharacterId == id);
                Assert.True(births == 1, $"character {id} has {births} birth rows");
            }
        }

        // Modul: THE FIXTURE MUST BE ABLE TO BREED.
        //
        // Three separate absences each made the Breeding screen dead on the one
        // account that exists for driving the client by hand, and every one of
        // them fails silently: no Breeding Grounds (the engine rolls back), no
        // character_lineage_registry rows (the roster endpoint SKIPS a
        // character that has none, so the parent list came back empty and
        // looked like a loading state), and no sexes (every character defaulted
        // to male, and a pair needs one of each).
        [Fact]
        public async Task Seeder_CanActuallyBreed()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            var characters = await db.CharacterRecords.AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .OrderBy(c => c.SlotIndex)
                .ToListAsync();

            // The hero gate for the standard pair. It used to be "level 50",
            // against a column only this seeder ever wrote - so the fixture was
            // the one account in the world that could pass it. Adulthood is the
            // gate now, and the fixture has to look like a real account rather
            // than manufacture a shape no gameplay path can reach.
            Assert.All(characters, c => Assert.True(c.AgePhase >= 1, $"slot {c.SlotIndex} is age phase {c.AgePhase}, not an adult"));
            Assert.Contains(characters, c => !c.IsFemale);
            Assert.Contains(characters, c => c.IsFemale);

            var lineageIds = await db.CharacterLineages.AsNoTracking()
                .Where(l => characters.Select(c => c.Id).Contains(l.CharacterId))
                .Select(l => l.CharacterId)
                .ToListAsync();
            Assert.Equal(characters.Count, lineageIds.Count);

            int breedingLevel = await db.VillageInfrastructures.AsNoTracking()
                .Where(v => v.PlayerId == playerId
                         && v.BuildingId == Domain.Progression.VillageManagementEngine.BreedingGroundsBuildingId)
                .Select(v => v.CurrentLevel)
                .FirstOrDefaultAsync();
            Assert.True(breedingLevel > 0, "the fixture has no Breeding Grounds, so every pairing is refused");
        }

        /// <summary>
        /// SLOTS MOVE NOW. AssignCharacterSlot can swap a bred child into slot
        /// 0 and push the account's own character down the roster, and the
        /// repair above read "slot 0 is not the PlayerGuid character" as "the
        /// PlayerGuid character is missing" - then threw on the primary key
        /// re-inserting one that already existed. Re-seeding the fixture failed
        /// outright, on an account whose documented fix for everything is
        /// "re-run the seeder".
        /// </summary>
        [Fact]
        public async Task Seeder_SurvivesTheAccountCharacterHavingBeenSwappedOutOfSlotZero()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();

            var player = await db.PlayerRecords.AsNoTracking().FirstAsync(p => p.Id == playerId);

            // Exactly what a swap leaves behind: the account's own character
            // benched, somebody else at the front.
            var accountCharacter = await db.CharacterRecords.FirstAsync(c => c.Id == player.PlayerGuid);
            var other = await db.CharacterRecords.FirstAsync(c => c.PlayerId == playerId && c.Id != player.PlayerGuid);
            accountCharacter.SlotIndex = other.SlotIndex;
            other.SlotIndex = 0;
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();

            var front = await db.CharacterRecords.AsNoTracking()
                .FirstAsync(c => c.PlayerId == playerId && c.SlotIndex == 0);
            Assert.Equal(player.PlayerGuid, front.Id);

            // And nobody was duplicated or lost putting it back.
            var roster = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId).ToListAsync();
            Assert.Equal(roster.Count, roster.Select(c => c.Id).Distinct().Count());
            Assert.Equal(roster.Count, roster.Select(c => c.SlotIndex).Distinct().Count());
        }

        [Fact]
        public async Task Seeder_RepairsAFixtureSeededBeforeTheInvariantWasEnforced()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);

            var player = await db.PlayerRecords.AsNoTracking().FirstAsync(p => p.Id == playerId);

            // Recreate the broken shape: a main character with a random id.
            var main = await db.CharacterRecords.FirstAsync(c => c.PlayerId == playerId && c.SlotIndex == 0);
            db.CharacterRecords.Remove(main);
            await db.SaveChangesAsync();
            db.CharacterRecords.Add(new CharacterRecord
            {
                Id = Guid.NewGuid(),
                PlayerId = playerId,
                AgePhase = 1,
                SlotIndex = 0,
            });
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            // The seeder is documented as idempotent and re-runnable, so it
            // has to bring an already-broken fixture back into line rather
            // than leaving it permanently unable to equip anything.
            await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();

            var repaired = await db.CharacterRecords.AsNoTracking()
                .FirstAsync(c => c.PlayerId == playerId && c.SlotIndex == 0);
            Assert.Equal(player.PlayerGuid, repaired.Id);
        }

        [Fact]
        public async Task Seeder_StaysIdempotentAcrossRepeatedRuns()
        {
            await using var db = NewContext();

            long first = await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();
            long second = await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();

            Assert.Equal(first, second);

            int characterCount = await db.CharacterRecords.CountAsync(c => c.PlayerId == first);
            Assert.Equal(3, characterCount);
        }

        /// <summary>
        /// THE FIXTURE MUST BE ABLE TO PLAY.
        ///
        /// It could not. Stocking every recipe material put 46 rows in
        /// CommodityRecords, and CountOccupiedBackpackSlotsAsync counts one
        /// backpack slot per ROW - so the fixture sat at 58 occupied against a
        /// capacity of 20. ProcessSubTick returns immediately when no space
        /// remains, so ChangeActivity was accepted, ActiveActivityId became 91,
        /// and CurrentMonsterId never left 0: the fixture could never fight or
        /// gather, and no amount of depositing could dig it out.
        ///
        /// The materials now go to VillageStashInstances, which the census does
        /// not count and which crafting still spends from. This test pins that,
        /// because "seed everything the recipes need" is a reasonable-sounding
        /// change to make again and it silently bricks the account.
        /// </summary>
        [Fact]
        public async Task Seeder_LeavesTheBackpackUnderCapacitySoTheFixtureCanActuallyPlay()
        {
            await using var db = NewContext();
            long playerId = await DevFixtureSeeder.SeedAsync(db);
            db.ChangeTracker.Clear();

            int occupied = await CombatLootEngine.CountOccupiedBackpackSlotsAsync(db, playerId);

            // The default capacity, without any race-mastery bonus - the
            // fixture must fit in a plain backpack, not a lucky one.
            Assert.True(
                occupied < SimulationEngine.DefaultBackpackCapacity,
                $"fixture occupies {occupied} of {SimulationEngine.DefaultBackpackCapacity} backpack slots, " +
                "so ProcessSubTick will return before combat or gathering can run");

            // And it must still be able to craft, which is the whole reason the
            // materials are seeded at all. Stash + backpack is what a recipe
            // spends from.
            // Modul: asserted as what it MEANS - every distinct recipe input is
            // stocked - rather than as a row count. The count was "> 20", and
            // the recipe table now has exactly twenty distinct inputs (ten logs
            // and ten ores), so a correct fixture failed on an off-by-one in
            // the test rather than on anything about the fixture.
            var required = new System.Collections.Generic.HashSet<int>();
            foreach (var recipe in ContentRegistry.Recipes.ToArray())
            {
                if (recipe.Mat1Id > 0) required.Add(recipe.Mat1Id);
                if (recipe.Mat2Id > 0) required.Add(recipe.Mat2Id);
            }

            var stashed = (await db.VillageStashInstances
                .Where(s => s.PlayerId == playerId)
                .Select(s => s.ItemId)
                .ToListAsync()).ToHashSet();

            foreach (int materialId in required)
            {
                string baseId = ContentRegistry.GetItemBaseId(materialId);
                Assert.True(stashed.Contains(baseId), $"recipe material {baseId} is not stocked");
            }
        }
    }
}
