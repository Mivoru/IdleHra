using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F4 (2026-12-11): the chronicle as one timeline
    /// (docs/design/F4_BLOODLINE_SCREEN_DESIGN_2026_12.md). Read only; names
    /// come from the Birth rows, so a culled member keeps its name.
    /// </summary>
    [Collection("Postgres collection")]
    public class FamilyChronicleViewTests
    {
        private readonly PostgresTestFixture _fixture;

        public FamilyChronicleViewTests(PostgresTestFixture fixture)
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

        /// <summary>
        /// Life 1: members 0..n-1 born (member i's father is member i-1).
        /// Then a rebirth's rows in the order RebirthEngine writes them: the
        /// next life's Head first, the Handover that ends life 1 after it.
        /// Member 1 leaves the family in that cull and its character row goes.
        /// One backfilled birth with no life at all.
        /// </summary>
        private async Task<List<Guid>> SeedAsync(long playerId, int members)
        {
            var ids = new List<Guid>();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var founder = Guid.NewGuid();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = founder, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 60, RebirthCount = 1 });
            for (int i = 0; i < members; i++)
            {
                var id = i == 0 ? founder : Guid.NewGuid();
                ids.Add(id);
                var character = new CharacterRecord { Id = id, PlayerId = playerId, Name = $"Member {i}", SlotIndex = i, IsFemale = i % 2 == 1, AgePhase = 1 };
                var lineage = new CharacterLineageRegistry
                {
                    CharacterId = id,
                    GenerationIndex = i,
                    ParentPaternalId = i == 0 ? null : ids[i - 1],
                    GeneticVector = Genome(i == 2 ? RaceIds.Vila : RaceIds.Human),
                };
                lineage.SetAptitudeVector(new[] { 3, 3, 3, 3 });
                if (i != 1) { db.CharacterRecords.Add(character); db.CharacterLineages.Add(lineage); }
                FamilyChronicle.RecordBirth(db, character, lineage, i == 0 ? ChronicleBirthOrigin.Founder : ChronicleBirthOrigin.BredWithKin, 1, 1_000 + i);
            }
            await db.SaveChangesAsync();

            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId, Kind = (short)ChronicleEventKind.HeadNamed, DedupKey = FamilyChronicle.HeadKey(2, 1),
                CharacterId = ids[2], Life = 2, OccurredAtEpoch = 2_000, Value = (int)HouseholdReason.Handover, RecordedAtUtc = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
            FamilyChronicle.RecordRetired(db, playerId, ids[1], 1, 2_000);
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId, Kind = (short)ChronicleEventKind.Handover, DedupKey = "handover:2",
                CharacterId = ids[0], Life = 1, OccurredAtEpoch = 2_000, Value = 60, RecordedAtUtc = DateTime.UtcNow,
            });
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId, Kind = (short)ChronicleEventKind.Birth, DedupKey = $"birth:{Guid.NewGuid()}",
                CharacterId = Guid.NewGuid(), Name = "Old One", IsBackfill = true, RecordedAtUtc = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
            return ids;
        }

        private async Task<FamilyChronicleView.Page> LoadAsync(long playerId, string? kind = null, string? cursor = null, int limit = 50)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return (await FamilyChronicleView.LoadAsync(db, playerId, kind, cursor, limit))!;
        }

        [Fact]
        public async Task TheTimeline_PutsTheNewestLifeFirst_AndTheBackfillLast()
        {
            const long playerId = 972_400_001L;
            var ids = await SeedAsync(playerId, 4);

            var page = await LoadAsync(playerId);

            Assert.Equal(2, page.Life);
            Assert.Null(page.NextCursor);
            // Life 2's Head was written BEFORE life 1's Handover, and still comes first.
            Assert.Equal(new[] { "head", "handover", "departure", "birth", "birth", "birth", "birth", "birth" }, page.Rows.Select(r => r.Kind));
            Assert.Equal(new int?[] { 2, 1, 1, 1, 1, 1, 1, null }, page.Rows.Select(r => r.Life));
            Assert.True(page.Rows[^1].IsBackfill);
            Assert.Equal("Old One", page.Rows[^1].Name);
            Assert.Equal(5, page.Counts.Births);
            Assert.Equal(1, page.Counts.Departures);
            Assert.Equal(1, page.Counts.Handovers);
            Assert.Equal(1, page.Counts.HouseholdChanges);
            Assert.Equal(1, page.Counts.Backfilled);
            Assert.Equal(7, page.Counts.Recorded);
        }

        [Fact]
        public async Task ACulledMember_KeepsItsName_AndBirthsNameTheirParents()
        {
            const long playerId = 972_400_002L;
            var ids = await SeedAsync(playerId, 4);

            var page = await LoadAsync(playerId);

            var departure = Assert.Single(page.Rows, r => r.Kind == "departure");
            Assert.Equal(ids[1].ToString(), departure.CharacterId);
            Assert.Equal("Member 1", departure.Name);
            Assert.True(departure.IsFemale);

            // Member 2's father is member 1, culled: still named.
            var birth2 = Assert.Single(page.Rows, r => r.Kind == "birth" && r.CharacterId == ids[2].ToString());
            Assert.Equal("Member 1", birth2.FatherName);
            Assert.Null(birth2.MotherName);
            Assert.Equal((int)RaceIds.Vila, birth2.RaceId);
            Assert.Equal(2, birth2.Generation);
            Assert.Equal((int)ChronicleBirthOrigin.BredWithKin, birth2.Origin);

            var head = Assert.Single(page.Rows, r => r.Kind == "head");
            Assert.Equal("Member 2", head.Name);
            Assert.Equal((int)HouseholdReason.Handover, head.Value);
        }

        [Fact]
        public async Task PagingWalksEveryRowOnce_WhateverThePageSize()
        {
            const long playerId = 972_400_003L;
            await SeedAsync(playerId, 6);
            var whole = (await LoadAsync(playerId, limit: 200)).Rows.Select(r => r.Id).ToList();

            foreach (int size in new[] { 1, 2, 3, 7 })
            {
                var walked = new List<long>();
                string? cursor = null;
                int pages = 0;
                do
                {
                    var page = await LoadAsync(playerId, cursor: cursor, limit: size);
                    walked.AddRange(page.Rows.Select(r => r.Id));
                    cursor = page.NextCursor;
                    Assert.True(++pages < 50);
                } while (cursor != null);
                Assert.Equal(whole, walked);
            }
        }

        [Fact]
        public async Task TheFilters_SplitTheChronicle_AndCountsStayWhole()
        {
            const long playerId = 972_400_004L;
            await SeedAsync(playerId, 3);

            var births = await LoadAsync(playerId, "births");
            Assert.All(births.Rows, r => Assert.Equal("birth", r.Kind));
            Assert.Equal(4, births.Rows.Count);
            var departures = await LoadAsync(playerId, "departures");
            Assert.Equal(new[] { "departure" }, departures.Rows.Select(r => r.Kind));
            var household = await LoadAsync(playerId, "household");
            Assert.Equal(new[] { "head", "handover" }, household.Rows.Select(r => r.Kind));
            // An unknown filter reads as all; the counts never depend on the filter.
            Assert.Equal(7, (await LoadAsync(playerId, "nonsense")).Rows.Count);
            Assert.Equal(births.Counts.Births, household.Counts.Births);
        }

        [Fact]
        public async Task AnotherAccountsChronicle_NeverAppears_AndABadCursorReadsFromTheTop()
        {
            const long mine = 972_400_005L, theirs = 972_400_006L;
            await SeedAsync(mine, 3);
            await SeedAsync(theirs, 5);

            var page = await LoadAsync(mine, cursor: "garbage");
            Assert.Equal(7, page.Rows.Count);
            Assert.DoesNotContain(page.Rows, r => r.Name != null && r.Name.StartsWith("Member 4", StringComparison.Ordinal));
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var theirIds = await db.FamilyChronicleEvents.Where(e => e.PlayerId == theirs).Select(e => e.Id).ToListAsync();
            Assert.Empty(page.Rows.Select(r => r.Id).Intersect(theirIds));
            Assert.Null(await FamilyChronicleView.LoadAsync(db, 972_400_099L, null, null, 50));
        }
    }
}
