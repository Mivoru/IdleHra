using System;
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
    /// Masterplan P1-3: the return card's facts - the time lost past the cap,
    /// who came of age, the expeditions that came back, and the best away
    /// drop - and the view GET /api/v1/offline/return serves.
    /// </summary>
    [Collection("Postgres collection")]
    public class ReturnReportTests
    {
        private readonly PostgresTestFixture _fixture;

        public ReturnReportTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public void TheLossIsOnlyWhatThePlayerWasAwayPastTheCap()
        {
            var inside = ReturnReport.Begin(983_120_001L, 1_000L, 4_600L, 3_600L, 43_200L);
            Assert.Equal(0L, inside.LostSeconds);

            var past = ReturnReport.Begin(983_120_001L, 1_000L, 51_400L, 50_400L, 43_200L);
            Assert.Equal(7_200L, past.LostSeconds);
            Assert.Same(past, ReturnReport.Get(983_120_001L));
        }

        [Fact]
        public void TheBestDropIsTheHighestTierAndNeedsAWindow()
        {
            ReturnReport.NoteOfflineDrop(983_120_002L, 6, "eq_nobody");
            Assert.Null(ReturnReport.Get(983_120_002L));

            var entry = ReturnReport.Begin(983_120_002L, 1_000L, 2_000L, 1_000L, 43_200L);
            ReturnReport.NoteOfflineDrop(983_120_002L, 3, "eq_low");
            ReturnReport.NoteOfflineDrop(983_120_002L, 7, "eq_high");
            ReturnReport.NoteOfflineDrop(983_120_002L, 5, "eq_mid");
            Assert.Equal(7, entry.BestTier);
            Assert.Equal("eq_high", entry.BestBaseItemId);
        }

        // The offline simulation appends on the login thread while the card's
        // GET may already be reading on an HTTP thread. Before the entry took
        // a lock, enumerating the list during an append could throw
        // "Collection was modified" and the card's request answered 500.
        [Fact]
        public async Task ReadingTheEntryWhileTheSimulationWritesItIsSafe()
        {
            var entry = ReturnReport.Begin(983_120_009L, 1_000L, 2_000L, 1_000L, 43_200L);
            var writer = Task.Run(() =>
            {
                for (int i = 0; i < 20_000; i++)
                {
                    entry.NoteAgedUp(new ReturnReport.AgedUp(1, Guid.NewGuid(), 0, 1));
                    ReturnReport.NoteOfflineDrop(983_120_009L, i % 9 + 1, $"eq_{i % 9 + 1}");
                }
            });
            int reads = 0;
            while (!writer.IsCompleted)
            {
                _ = entry.AgedUpSnapshot().Count(a => a.ToPhase == 1);
                var best = entry.Best();
                Assert.Equal($"eq_{best.Tier}", best.Tier == 0 ? "eq_0" : best.BaseItemId);
                reads++;
            }
            await writer;
            Assert.Equal(20_000, entry.AgedUpSnapshot().Count);
            Assert.True(reads > 0);
        }

        [Fact]
        public async Task FourteenHoursAwayReportsTwoHoursLostAChildGrownAndAnExpeditionBack()
        {
            const long playerId = 983_120_003L;
            ContentRegistry.Initialize();
            Guid founder = Guid.NewGuid();
            Guid traveller = Guid.NewGuid();
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            long logout = now - 14L * 3600L;

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Expeditions.Where(e => e.PlayerId == playerId).ExecuteDeleteAsync();
                await db.CharacterRecords.Where(c => c.PlayerId == playerId).ExecuteDeleteAsync();
                await db.PlayerRecords.Where(p => p.Id == playerId).ExecuteDeleteAsync();
                db.PlayerRecords.Add(new PlayerRecord
                {
                    Id = playerId,
                    PlayerGuid = Guid.NewGuid(),
                    AuthenticatorToken = Guid.NewGuid(),
                    LogicEpochCounter = 1,
                    BaseStrength = 50,
                    BaseDexterity = 50,
                    BaseConstitution = 50,
                    BaseLuck = 25,
                });
                db.CharacterRecords.AddRange(
                    new CharacterRecord { Id = founder, PlayerId = playerId, Name = "Brigid", AgePhase = AgePhaseCurve.Child, SlotIndex = 0 },
                    new CharacterRecord { Id = traveller, PlayerId = playerId, Name = "Oisin", AgePhase = AgePhaseCurve.Adult, SlotIndex = -1 });
                db.Expeditions.Add(new Expedition
                {
                    PlayerId = playerId, CharacterId = traveller, Slot = 0, Region = 2, Hours = 4,
                    StartedAtEpoch = logout - 3600L, ReturnsAtEpoch = logout + 3L * 3600L,
                });
                await db.SaveChangesAsync();
            }

            var payload = new TickStatePayload
            {
                PlayerId = playerId,
                LogicEpochCounter = 1,
                LastLogoutTimestamp = logout,
                ActiveActivityId = ContentRegistry.FirstCanonicalMonsterId,
                Slot1_CharacterId = founder,
                Slot1_AgeTicks = AgePhaseCurve.ChildEndTicks - 100L,
                Slot1_AgePhase = AgePhaseCurve.Child,
                CurrentLevel = 10,
                SelectedLineageId = 1,
                InventorySpaceRemaining = 1000,
                Food1_ItemId = ContentRegistry.RawFishItemIds.First(),
                Food1_Count = 100000,
                STR = 50, DEX = 50, CON = 50, LCK = 25,
            };

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                payload = await OfflineSimulationEngine.ExtrapolateOfflineProgressAsync(db, payload, now);
            }

            // The loot worker reports the away drops after the commit; stand in for it.
            ReturnReport.NoteOfflineDrop(playerId, 4, "eq_test_piece");

            ReturnReport.View view;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                view = await ReturnReport.BuildViewAsync(db, playerId);
            }

            Assert.True(view.Available);
            Assert.Equal(14L * 3600L, view.AwaySeconds);
            Assert.Equal(OfflineSimulationEngine.MaxOfflineSeconds, view.CapSeconds);
            Assert.Equal(14L * 3600L - OfflineSimulationEngine.MaxOfflineSeconds, view.LostSeconds);
            var grown = Assert.Single(view.AgedUp);
            Assert.Equal("Brigid", grown.Name);
            Assert.Equal(AgePhaseCurve.Adult, grown.Phase);
            var back = Assert.Single(view.ExpeditionsReturned);
            Assert.Equal("Oisin", back.Name);
            Assert.Equal(2, back.Region);
            Assert.Equal(4, view.BestTier);
            Assert.Equal("eq_test_piece", view.BestBaseItemId);
        }

        [Fact]
        public async Task APlayerWithNoWindowGetsAnEmptyView()
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var view = await ReturnReport.BuildViewAsync(db, 983_120_999L);
            Assert.False(view.Available);
        }
    }
}
