using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F5 (2026-12-11): Great Works stages and new bloods signed in the family
    /// chronicle with the Head of the life (docs/design/F5_SIGNED_DEEDS_DESIGN_2026_12.md).
    /// Written in the engine that decides the event, in its own transaction,
    /// once per stage or race. Nothing here pays anything.
    /// </summary>
    [Collection("Postgres collection")]
    public class FamilyDeedsTests
    {
        private readonly PostgresTestFixture _fixture;

        public FamilyDeedsTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        /// <summary>A life-3 account whose named Head is "Áed", known from a Birth row.</summary>
        private async Task<Guid> SeedWithHeadAsync(long playerId, string item, long quantity)
        {
            var head = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(),
                Username = $"deed{playerId}", RebirthCount = 2, HeadCharacterId = head,
            });
            db.FamilyChronicleEvents.Add(new FamilyChronicleEvent
            {
                PlayerId = playerId, Kind = (short)ChronicleEventKind.Birth, DedupKey = FamilyChronicle.BirthKey(head),
                CharacterId = head, Name = "Áed", IsFemale = false, Life = 1, RecordedAtUtc = DateTime.UtcNow,
            });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = item, Quantity = quantity });
            await db.SaveChangesAsync();
            return head;
        }

        private async Task<FamilyChronicleEvent[]> DeedsAsync(long playerId, ChronicleEventKind kind)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.Kind == (short)kind)
                .OrderBy(e => e.Id).ToArrayAsync();
        }

        [Fact]
        public async Task ABuiltStage_IsSignedOnceWithTheHead_AndAPartialDepositSignsNothing()
        {
            const long playerId = 972_500_001L;
            string log = GreatWorksRegistry.MaterialFor(2, GreatWorksRegistry.MaterialLog);
            var head = await SeedWithHeadAsync(playerId, log, 400_000);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var part = await GreatWorksEngine.DepositCoreAsync(db, playerId, 2, GreatWorksRegistry.MaterialLog, 10_000, DateTime.UtcNow);
                Assert.Equal(CommandResultCode.GreatWorkDeposited, part.Result);
            }
            Assert.Empty(await DeedsAsync(playerId, ChronicleEventKind.GreatWorkStage));

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var built = await GreatWorksEngine.DepositCoreAsync(db, playerId, 2, GreatWorksRegistry.MaterialLog, 0, DateTime.UtcNow);
                Assert.Equal(CommandResultCode.GreatWorkStageBuilt, built.Result);
            }
            var row = Assert.Single(await DeedsAsync(playerId, ChronicleEventKind.GreatWorkStage));
            Assert.Equal(head, row.CharacterId);
            Assert.Equal(3, row.Life);
            Assert.Equal(FamilyChronicle.GreatWorkValue(2, 1), row.Value);
            Assert.Equal(FamilyChronicle.GreatWorkKey(2, 1), row.DedupKey);

            // A dev restore takes the stage back and a player builds it again:
            // the deposit still succeeds, and the stage is not signed twice.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await GreatWorksEngine.DevRestoreAsync(db, playerId, 2, 0, 0, GreatWorksRegistry.MaterialLog, 0);
                var again = await GreatWorksEngine.DepositCoreAsync(db, playerId, 2, GreatWorksRegistry.MaterialLog, 0, DateTime.UtcNow);
                Assert.Equal(CommandResultCode.GreatWorkStageBuilt, again.Result);
            }
            Assert.Single(await DeedsAsync(playerId, ChronicleEventKind.GreatWorkStage));

            // The monument panel names who raised the stage; the unbuilt ones name nobody.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var work = (await GreatWorksEngine.ViewAsync(db, playerId)).Works.Single(w => w.Region == 2);
                Assert.Equal("Áed", work.Stages[0].BuiltUnder);
                Assert.Equal(3, work.Stages[0].BuiltInLife);
                Assert.All(work.Stages.Skip(1), s => Assert.Null(s.BuiltUnder));

                var deeds = await FamilyChronicleView.LoadAsync(db, playerId, "deeds", null, 50);
                var r = Assert.Single(deeds!.Rows);
                Assert.Equal("greatwork", r.Kind);
                Assert.Equal("Áed", r.Name);
                Assert.Equal(2, r.WorkRegion);
                Assert.Equal(GreatWorksRegistry.MonumentOf(2).Name, r.WorkName);
                Assert.Equal(1, r.WorkStage);
                Assert.Equal(GreatWorksRegistry.StageNames[0], r.WorkStageName);
                Assert.Null(r.Value);
                Assert.Equal(1, deeds.Counts.Deeds);
            }
        }

        [Fact]
        public async Task AStageBuiltBeforeTheChronicle_NamesNobody()
        {
            const long playerId = 972_500_002L;
            string log = GreatWorksRegistry.MaterialFor(1, GreatWorksRegistry.MaterialLog);
            await SeedWithHeadAsync(playerId, log, 0);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await GreatWorksEngine.DevRestoreAsync(db, playerId, 1, 2, 0, GreatWorksRegistry.MaterialLog, 0);
            var work = (await GreatWorksEngine.ViewAsync(db, playerId)).Works.Single(w => w.Region == 1);
            Assert.True(work.Stages[0].Built);
            Assert.Null(work.Stages[0].BuiltUnder);
            Assert.Null(work.Stages[0].BuiltInLife);
        }

        [Fact]
        public async Task ANewBlood_IsSignedByTheFounder_WhenNoHeadIsNamed_AndARepeatKillSignsNothing()
        {
            const long playerId = 972_500_003L;
            const int alphaWolf = 95;
            byte race = RaceUnlockRegistry.GetRaceUnlockedByBoss(alphaWolf);
            var founder = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = founder, AuthenticatorToken = Guid.NewGuid() });
                await db.SaveChangesAsync();
            }

            var codex = new CodexEngine(_fixture.ServiceProvider, _fixture.PlayerRegistry);
            CodexEngine.KillEventQueue.Enqueue(new KillEvent { PlayerId = playerId, MonsterId = alphaWolf, RaceId = RaceIds.Human, GainedXp = 100 });
            await DrainCodexQueueAsync(codex);

            var row = Assert.Single(await DeedsAsync(playerId, ChronicleEventKind.NewBlood));
            Assert.Equal(founder, row.CharacterId);
            Assert.Equal(1, row.Life);
            Assert.Equal(race, row.Value);
            Assert.Equal(FamilyChronicle.NewBloodKey(race), row.DedupKey);

            CodexEngine.KillEventQueue.Enqueue(new KillEvent { PlayerId = playerId, MonsterId = alphaWolf, RaceId = RaceIds.Human, GainedXp = 100 });
            await DrainCodexQueueAsync(codex);
            Assert.Single(await DeedsAsync(playerId, ChronicleEventKind.NewBlood));

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var deeds = await FamilyChronicleView.LoadAsync(db, playerId, "deeds", null, 50);
                var r = Assert.Single(deeds!.Rows);
                Assert.Equal("newblood", r.Kind);
                Assert.Equal(race, r.BloodRaceId);
                Assert.Equal(ContentRegistry.GetMonsterName(alphaWolf), r.BloodBossName);
            }
        }

        private static async Task DrainCodexQueueAsync(CodexEngine engine)
        {
            var method = typeof(CodexEngine).GetMethod("ExecuteAsync", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
            Assert.NotNull(method);
            using var cts = new CancellationTokenSource();
            var task = (Task)method!.Invoke(engine, new object[] { cts.Token })!;
            // The loop delays 5 s, processes, then delays again: one full pass.
            await Task.WhenAny(task, Task.Delay(9000));
            cts.Cancel();
            try { await task; } catch (OperationCanceledException) { }
        }
    }
}
