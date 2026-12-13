using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F1 (sprint 1, 2026-12-10): the family chronicle remembers every
    /// character the family ever had, in the same transaction as the operation
    /// that made or released it, exactly once, and goes with the account.
    /// </summary>
    /// <remarks>
    /// Real PostgreSQL on purpose: what is being tested is transaction
    /// behaviour - a rolled-back operation leaves no chronicle row, a unique
    /// key stops a second one - and an in-memory provider has neither.
    /// </remarks>
    [Collection("Postgres collection")]
    public class FamilyChronicleTests
    {
        private readonly PostgresTestFixture _fixture;

        public FamilyChronicleTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private static long Genome(byte race)
        {
            var genome = new GeneticVector(0);
            genome.LocusRace = new Locus { Dominant = race, Recessive = race };
            return genome.RawValue;
        }

        private async Task<List<FamilyChronicleEvent>> ChronicleAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.FamilyChronicleEvents.AsNoTracking().Where(e => e.PlayerId == playerId).OrderBy(e => e.Id).ToListAsync();
        }

        /// <summary>A player with Breeding Grounds, gold, and two adult Humans of opposite sex.</summary>
        private async Task<(Guid Father, Guid Mother)> SeedBreedersAsync(long playerId, long gold = 10_000L)
        {
            var father = Guid.NewGuid();
            var mother = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = father, AuthenticatorToken = Guid.NewGuid(), RebirthCount = 2 });
            db.VillageInfrastructures.Add(new VillageInfrastructure { PlayerId = playerId, BuildingId = VillageManagementEngine.BreedingGroundsBuildingId, CurrentLevel = 1 });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = "gold", Quantity = gold });
            db.CharacterRecords.AddRange(
                new CharacterRecord { Id = father, PlayerId = playerId, Name = "Father", AgePhase = 1, SlotIndex = 0, IsFemale = false },
                new CharacterRecord { Id = mother, PlayerId = playerId, Name = "Mother", AgePhase = 1, SlotIndex = 1, IsFemale = true });
            var fl = new CharacterLineageRegistry { CharacterId = father, GenerationIndex = 3, GeneticVector = Genome(RaceIds.Human) };
            fl.SetAptitudeVector(new[] { 8, 8, 8, 8 });
            var ml = new CharacterLineageRegistry { CharacterId = mother, GenerationIndex = 1, GeneticVector = Genome(RaceIds.Human) };
            ml.SetAptitudeVector(new[] { 6, 6, 6, 6 });
            db.CharacterLineages.AddRange(fl, ml);
            await db.SaveChangesAsync();
            return (father, mother);
        }

        // Test 1: a new account's founders are born exactly once, in life 1.
        [Fact]
        public async Task ANewAccount_RecordsItsTwoFounders_Once()
        {
            string device = "f1_chronicle_guest_" + Guid.NewGuid().ToString("N");
            var guest = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, device);
            // The same device again is a login, not a second provisioning.
            await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, device);

            var events = await ChronicleAsync(guest.PlayerId);
            Assert.Equal(2, events.Count);
            Assert.All(events, e =>
            {
                Assert.Equal((short)ChronicleEventKind.Birth, e.Kind);
                Assert.Equal((short)ChronicleBirthOrigin.Founder, e.Origin);
                Assert.Equal(1, e.Life);
                Assert.False(e.IsBackfill);
                Assert.Equal(0, e.GenerationIndex);
                Assert.Null(e.ParentPaternalId);
                Assert.Null(e.ParentMaternalId);
            });

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var characters = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == guest.PlayerId).ToListAsync();
            Assert.Equal(characters.Select(c => c.Id).OrderBy(i => i), events.Select(e => e.CharacterId!.Value).OrderBy(i => i));
            Assert.Equal(characters.Select(c => c.Name).OrderBy(n => n), events.Select(e => e.Name).OrderBy(n => n));
        }

        // Test 2: a child records both parents, its generation and the
        // aptitudes and traits it was born with, in the life it was born in.
        [Fact]
        public async Task AChildBredFromKin_RecordsBothParentsAndItsBirthIdentity()
        {
            const long playerId = 972_100_002L;
            var (father, mother) = await SeedBreedersAsync(playerId);

            await new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry()).ExecuteBreedingAsync(playerId, father, mother);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var child = await db.CharacterLineages.AsNoTracking().SingleAsync(l => l.ParentPaternalId == father && l.ParentMaternalId == mother);
            var childRow = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == child.CharacterId);
            var birth = Assert.Single(await ChronicleAsync(playerId));

            Assert.Equal(FamilyChronicle.BirthKey(child.CharacterId), birth.DedupKey);
            Assert.Equal((short)ChronicleBirthOrigin.BredWithKin, birth.Origin);
            Assert.Equal(3, birth.Life); // RebirthCount 2 = the third life
            Assert.Equal(father, birth.ParentPaternalId);
            Assert.Equal(mother, birth.ParentMaternalId);
            Assert.Equal(child.GenerationIndex, birth.GenerationIndex);
            Assert.Equal(4, birth.GenerationIndex);
            Assert.Equal(child.GeneticVector, birth.GeneticVector);
            Assert.Equal(child.AptitudeStrength, birth.AptitudeStrength);
            Assert.Equal(child.AptitudeFortune, birth.AptitudeFortune);
            Assert.Equal(child.TraitMask, birth.TraitMask);
            Assert.Equal(childRow.Name, birth.Name);
            Assert.Equal(childRow.IsFemale, birth.IsFemale);
            Assert.Equal(childRow.BornAtEpoch, birth.OccurredAtEpoch);
            Assert.Null(birth.NewcomerRaceId);
        }

        // Test 3: a mixed pairing with a newcomer of another race. The
        // newcomer has no character row and is deleted at the next rebirth,
        // so the birth keeps its race and sex.
        [Fact]
        public async Task AChildWithANewcomerOfAnotherRace_KeepsTheNewcomersWholeBlood_AfterTheNewcomerIsGone()
        {
            const long playerId = 972_100_003L;
            var (father, _) = await SeedBreedersAsync(playerId);
            long newcomerId;
            const long arrivedAt = 1_765_000_000L;
            const long traitMask = 1L;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var newcomer = new VillageNewcomer { PlayerId = playerId, RaceId = RaceIds.Vila, IsFemale = true, ArrivedAtEpoch = arrivedAt, TraitMask = traitMask };
                // Four DIFFERENT values, so a swapped column cannot pass.
                newcomer.SetAptitudeVector(new[] { 11, 7, 13, 5 });
                db.VillageNewcomers.Add(newcomer);
                await db.SaveChangesAsync();
                newcomerId = newcomer.Id;
            }

            await new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry()).ExecuteHeroVillagerBreedingAsync(playerId, father, newcomerId);

            // The rebirth deletes every newcomer (SeasonalRotationEngine). Do
            // the same, then read the birth back from a fresh context: the
            // snapshot must not depend on the newcomer row existing.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync("DELETE FROM \"village_newcomers\" WHERE \"PlayerId\" = {0}", playerId);
                Assert.False(await db.VillageNewcomers.AnyAsync(n => n.PlayerId == playerId));
            }

            var birth = Assert.Single(await ChronicleAsync(playerId));
            Assert.Equal((short)ChronicleBirthOrigin.BredWithNewcomer, birth.Origin);
            Assert.Equal(father, birth.ParentPaternalId);
            Assert.Null(birth.ParentMaternalId);
            Assert.Equal(newcomerId, birth.NewcomerId);
            Assert.Equal(RaceIds.Vila, birth.NewcomerRaceId);
            Assert.True(birth.NewcomerIsFemale);
            Assert.Equal(11, birth.NewcomerAptitudeStrength);
            Assert.Equal(7, birth.NewcomerAptitudeSkill);
            Assert.Equal(13, birth.NewcomerAptitudeEndurance);
            Assert.Equal(5, birth.NewcomerAptitudeFortune);
            Assert.Equal(traitMask, birth.NewcomerTraitMask);
            Assert.Equal(arrivedAt, birth.NewcomerArrivedAtEpoch);
        }

        // A birth between two heroes names no newcomer at all.
        [Fact]
        public async Task AChildOfTwoHeroes_HasNoNewcomerSnapshot()
        {
            const long playerId = 972_100_014L;
            var (father, mother) = await SeedBreedersAsync(playerId);

            await new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry()).ExecuteBreedingAsync(playerId, father, mother);

            var birth = Assert.Single(await ChronicleAsync(playerId));
            Assert.Null(birth.NewcomerId);
            Assert.Null(birth.NewcomerRaceId);
            Assert.Null(birth.NewcomerAptitudeStrength);
            Assert.Null(birth.NewcomerTraitMask);
        }

        // Test 8: a refused breeding (not enough gold) writes no birth.
        [Fact]
        public async Task ARefusedBreeding_LeavesNoBirth()
        {
            const long playerId = 972_100_008L;
            var (father, mother) = await SeedBreedersAsync(playerId, gold: 0L);

            await new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry()).ExecuteBreedingAsync(playerId, father, mother);

            Assert.Empty(await ChronicleAsync(playerId));
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(2, await db.CharacterRecords.CountAsync(c => c.PlayerId == playerId));
        }

        /// <summary>A level-60 player with a Hall over its cap of 10, so a rebirth culls.</summary>
        private async Task<List<Guid>> SeedFullHallAsync(long playerId, int members)
        {
            var ids = new List<Guid>();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var main = Guid.NewGuid();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = main, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 60 });
            for (int i = 0; i < members; i++)
            {
                var id = i == 0 ? main : Guid.NewGuid();
                ids.Add(id);
                db.CharacterRecords.Add(new CharacterRecord { Id = id, PlayerId = playerId, Name = $"Member {i}", SlotIndex = i, IsFemale = i % 2 == 1 });
                var lineage = new CharacterLineageRegistry
                {
                    CharacterId = id,
                    GenerationIndex = i,
                    // Each member's father is the one before it, so a culled
                    // member is a survivor's parent.
                    ParentPaternalId = i == 0 ? null : ids[i - 1],
                    GeneticVector = Genome(RaceIds.Human),
                };
                lineage.SetAptitudeVector(new[] { 2 + i, 3, 3, 3 });
                db.CharacterLineages.Add(lineage);
            }
            await db.SaveChangesAsync();
            return ids;
        }

        // Tests 4, 5, 6 and 11 together: the rows that exist before the
        // chronicle are backfilled honestly; the cull at a rebirth then
        // deletes members but not their history; the life ends once.
        [Fact]
        public async Task ARebirthCull_KeepsEveryMemorial_RecordsEachRetirementAndOneHandover()
        {
            const long playerId = 972_100_004L;
            var ids = await SeedFullHallAsync(playerId, members: 13);

            // The backfill, as the migration runs it, twice: the second run
            // must add nothing.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
            }
            var before = await ChronicleAsync(playerId);
            Assert.Equal(13, before.Count);
            Assert.All(before, e =>
            {
                Assert.True(e.IsBackfill);
                Assert.Null(e.Life);
                Assert.Equal((short)ChronicleBirthOrigin.Unknown, e.Origin);
            });

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(playerId, expectedRebirthCount: 0);
            Assert.Equal(RebirthResult.Ok, outcome.Result);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var alive = await verify.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId).Select(c => c.Id).ToListAsync();
            Assert.Equal(HallOfAncestorsRules.CapFor(0, 0), alive.Count);
            var culled = ids.Except(alive).ToList();
            Assert.Equal(3, culled.Count);

            var after = await ChronicleAsync(playerId);
            // Every member, kept or culled, still has its birth.
            Assert.Equal(ids.OrderBy(i => i), after.Where(e => e.Kind == (short)ChronicleEventKind.Birth).Select(e => e.CharacterId!.Value).OrderBy(i => i));
            // Each culled member left once, in life 1.
            var retired = after.Where(e => e.Kind == (short)ChronicleEventKind.Retired).ToList();
            Assert.Equal(culled.OrderBy(i => i), retired.Select(e => e.CharacterId!.Value).OrderBy(i => i));
            Assert.All(retired, e => Assert.Equal(1, e.Life));
            var handover = Assert.Single(after, e => e.Kind == (short)ChronicleEventKind.Handover);
            Assert.Equal(1, handover.Life);
            Assert.Equal(60, handover.Value);
            Assert.Equal(FamilyChronicle.HandoverKey(1), handover.DedupKey);
        }

        // Tests 7 and 10: a double submit of the same rebirth writes one
        // handover and one set of retirements.
        [Fact]
        public async Task ADoubleSubmittedRebirth_RecordsOneHandover()
        {
            const long playerId = 972_100_007L;
            await SeedFullHallAsync(playerId, members: 12);
            var engine = new RebirthEngine(_fixture.ServiceProvider);

            var results = await Task.WhenAll(engine.RebirthAsync(playerId, 0), engine.RebirthAsync(playerId, 0));
            Assert.Single(results, r => r.Result == RebirthResult.Ok);

            var events = await ChronicleAsync(playerId);
            Assert.Single(events, e => e.Kind == (short)ChronicleEventKind.Handover);
            Assert.Equal(2, events.Count(e => e.Kind == (short)ChronicleEventKind.Retired));
        }

        // Test 9: a refused rebirth (below the level floor) writes nothing.
        [Fact]
        public async Task ARefusedRebirth_LeavesNoChronicleRow()
        {
            const long playerId = 972_100_009L;
            await SeedFullHallAsync(playerId, members: 12);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"CurrentLevel\" = {0} WHERE \"Id\" = {1}", RebirthRules.MinimumLevel - 1, playerId);
            }

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(playerId, 0);
            Assert.Equal(RebirthResult.LevelTooLow, outcome.Result);
            Assert.Empty(await ChronicleAsync(playerId));
        }

        // Test 10: the database itself refuses a second row for one fact, so
        // two writers racing past the engines' own checks still write once.
        [Fact]
        public async Task TheSameFactTwice_IsRefusedByTheDatabase()
        {
            const long playerId = 972_100_010L;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                await db.SaveChangesAsync();
                FamilyChronicle.RecordHandover(db, playerId, 1, 50, 0);
                await db.SaveChangesAsync();
            }

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                FamilyChronicle.RecordHandover(db, playerId, 1, 50, 0);
                await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
            }
            Assert.Single(await ChronicleAsync(playerId));
        }

        // Test 11, the honest part: a parent culled before the chronicle
        // began is not invented. Its id survives in the child's row only.
        [Fact]
        public async Task TheBackfill_DoesNotInventAParentThatIsAlreadyGone()
        {
            const long playerId = 972_100_011L;
            var lostParent = Guid.NewGuid();
            var child = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = child, AuthenticatorToken = Guid.NewGuid() });
                db.CharacterRecords.Add(new CharacterRecord { Id = child, PlayerId = playerId, Name = "Survivor", BornAtEpoch = 1_765_000_000L });
                db.CharacterLineages.Add(new CharacterLineageRegistry { CharacterId = child, ParentPaternalId = lostParent, GenerationIndex = 7 });
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
            }

            var birth = Assert.Single(await ChronicleAsync(playerId));
            Assert.Equal(child, birth.CharacterId);
            Assert.Equal(lostParent, birth.ParentPaternalId);
            Assert.Equal(1_765_000_000L, birth.OccurredAtEpoch);
            Assert.True(birth.IsBackfill);
        }

        // Modul: THE BACK-FILL IS SAFE TO RUN AGAIN (RC13 rollback plan,
        // 2026-12-13). After a rollback to a build without the chronicle,
        // characters born in that window have no birth row, and the release
        // doc says to re-run BackfillSql by hand. That is only safe if a second
        // run adds exactly the missing rows and leaves every existing row -
        // recorded or back-filled - as it was.
        [Fact]
        public async Task TheBackfill_RunAgain_AddsOnlyTheMissingBirths_AndChangesNoRow()
        {
            const long playerId = 972_100_021L;
            var first = Guid.NewGuid();
            var second = Guid.NewGuid();
            var bornInTheWindow = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = first, AuthenticatorToken = Guid.NewGuid() });
                db.CharacterRecords.Add(new CharacterRecord { Id = first, PlayerId = playerId, Name = "First", BornAtEpoch = 1_765_000_000L });
                db.CharacterRecords.Add(new CharacterRecord { Id = second, PlayerId = playerId, Name = "Second", BornAtEpoch = 1_765_000_100L });
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
            }
            var before = await ChronicleAsync(playerId);
            Assert.Equal(2, before.Count);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.CharacterRecords.Add(new CharacterRecord { Id = bornInTheWindow, PlayerId = playerId, Name = "Window", BornAtEpoch = 1_765_000_200L });
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
            }

            var after = await ChronicleAsync(playerId);
            Assert.Equal(3, after.Count);
            foreach (var row in before)
            {
                var same = Assert.Single(after, e => e.Id == row.Id);
                Assert.Equal(row.CharacterId, same.CharacterId);
                Assert.Equal(row.RecordedAtUtc, same.RecordedAtUtc);
                Assert.Equal(row.OccurredAtEpoch, same.OccurredAtEpoch);
            }
            var added = Assert.Single(after, e => e.CharacterId == bornInTheWindow);
            Assert.True(added.IsBackfill);
            Assert.Equal(1_765_000_200L, added.OccurredAtEpoch);
        }

        // Modul: THE BACK-FILL NEVER REWRITES A RECORDED BIRTH (RC13 rollback
        // review, 2026-12-13). A birth RC13 recorded live carries what the
        // back-fill cannot know - its origin, the life it happened in, the
        // name at birth - and the back-fill reads today's character row. Both
        // use FamilyChronicle.BirthKey, so ON CONFLICT DO NOTHING must leave
        // the recorded row exactly as it was, even after a rename, and leave
        // the other kinds of row alone.
        [Fact]
        public async Task TheBackfill_LeavesARecordedBirthAndRetirement_AsTheyWere()
        {
            const long playerId = 972_100_022L;
            var founder = Guid.NewGuid();
            var child = Guid.NewGuid();
            var retired = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = founder, AuthenticatorToken = Guid.NewGuid(), RebirthCount = 1 });
                db.CharacterRecords.Add(new CharacterRecord { Id = founder, PlayerId = playerId, Name = "Founder", BornAtEpoch = 1_765_000_000L });
                var born = new CharacterRecord { Id = child, PlayerId = playerId, Name = "Born", BornAtEpoch = 1_765_000_300L };
                var lineage = new CharacterLineageRegistry
                {
                    CharacterId = child, GeneticVector = 4242L, GenerationIndex = 2,
                    ParentPaternalId = founder, AptitudeStrength = 7, AptitudeSkill = 6, AptitudeEndurance = 5, AptitudeFortune = 4,
                };
                db.CharacterRecords.Add(born);
                db.CharacterLineages.Add(lineage);
                FamilyChronicle.RecordBirth(db, born, lineage, ChronicleBirthOrigin.BredWithKin, life: 2, occurredAtEpoch: 1_765_000_300L);
                FamilyChronicle.RecordRetired(db, playerId, retired, life: 1, occurredAtEpoch: 1_765_000_250L);
                await db.SaveChangesAsync();
            }
            var before = await ChronicleAsync(playerId);
            Assert.Equal(2, before.Count);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                // Renamed and re-rolled since its birth: what the back-fill
                // would copy is no longer what was true at birth.
                await db.Database.ExecuteSqlRawAsync("UPDATE characters SET \"Name\" = 'Renamed' WHERE \"Id\" = {0}", child);
                await db.Database.ExecuteSqlRawAsync("UPDATE character_lineage_registry SET \"GeneticVector\" = 1 WHERE \"CharacterId\" = {0}", child);
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
                await db.Database.ExecuteSqlRawAsync(FamilyChronicle.BackfillSql);
            }

            var after = await ChronicleAsync(playerId);
            Assert.Equal(3, after.Count); // the founder's missing birth, and nothing else
            foreach (var row in before)
            {
                var same = Assert.Single(after, e => e.Id == row.Id);
                Assert.Equal(row.Kind, same.Kind);
                Assert.Equal(row.DedupKey, same.DedupKey);
                Assert.Equal(row.IsBackfill, same.IsBackfill);
                Assert.Equal(row.Origin, same.Origin);
                Assert.Equal(row.Life, same.Life);
                Assert.Equal(row.Name, same.Name);
                Assert.Equal(row.GeneticVector, same.GeneticVector);
                Assert.Equal(row.RecordedAtUtc, same.RecordedAtUtc);
                Assert.Equal(row.OccurredAtEpoch, same.OccurredAtEpoch);
            }
            var recorded = Assert.Single(after, e => e.CharacterId == child && e.Kind == (short)ChronicleEventKind.Birth);
            Assert.False(recorded.IsBackfill);
            Assert.Equal("Born", recorded.Name);
            Assert.Equal(4242L, recorded.GeneticVector);
            Assert.Equal((short)ChronicleBirthOrigin.BredWithKin, recorded.Origin);
            Assert.True(Assert.Single(after, e => e.CharacterId == founder).IsBackfill);
        }

        // Tests 12 and 13: the chronicle goes with the account, and a copy
        // that reappears after the erasure (a restored backup, a late write)
        // is removed by the journal sweep, which uses the same plan.
        [Fact]
        public async Task AnErasure_TakesTheChronicle_AndTheSweepTakesARestoredCopy()
        {
            const long playerId = 972_100_012L;
            const long neighbourId = 972_100_013L;
            string journalPath = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "folkidle-f1-journal-" + Guid.NewGuid().ToString("N") + ".log");
            try
            {
                var (father, mother) = await SeedBreedersAsync(playerId);
                var (nFather, nMother) = await SeedBreedersAsync(neighbourId);
                var breeding = new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry());
                await breeding.ExecuteBreedingAsync(playerId, father, mother);
                await breeding.ExecuteBreedingAsync(neighbourId, nFather, nMother);
                Assert.Single(await ChronicleAsync(playerId));

                var journal = new ErasureJournal(journalPath);
                var purge = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null, journal: journal);
                Assert.True(await purge.PurgeWithRetryAsync(playerId));
                Assert.Empty(await ChronicleAsync(playerId));
                Assert.Single(await ChronicleAsync(neighbourId));

                // The copy comes back without its account row - what a late
                // write or a partial restore leaves behind.
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    FamilyChronicle.RecordHandover(db, playerId, 1, 55, 0);
                    await db.SaveChangesAsync();
                }
                Assert.Single(await ChronicleAsync(playerId));

                var result = await new ErasureJournalSweeper(_fixture.ServiceProvider, null, purge, journal).RunOnceAsync(DateTimeOffset.UtcNow);
                Assert.True(result.LateRows >= 1, $"late rows removed: {result.LateRows}");
                Assert.Empty(await ChronicleAsync(playerId));
                Assert.Single(await ChronicleAsync(neighbourId));
            }
            finally
            {
                System.IO.File.Delete(journalPath);
            }
        }
    }
}
