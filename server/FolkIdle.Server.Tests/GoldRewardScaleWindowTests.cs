using System;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The income window's exact boundaries and divisor (audit 2026-12-09).
    /// </summary>
    /// <remarks>
    /// Modul: THE LEDGER IS WRITTEN UNDER TODAY'S DATE AS GOLD ARRIVES
    /// (GoldLedger), so the rows `Day >= today - 7` cover seven whole days plus
    /// today so far. These tests pin both halves of that: which rows count, and
    /// that the sum is divided by the hours those rows cover - 168 at midnight,
    /// 180 at noon - rather than a flat 168. The old divisor would read the
    /// noon case below as 10,714,285/h instead of 10,000,000/h (+7.1%).
    /// </remarks>
    [Collection("Postgres collection")]
    public class GoldRewardScaleWindowTests
    {
        private readonly PostgresTestFixture _fixture;

        public GoldRewardScaleWindowTests(PostgresTestFixture fixture) => _fixture = fixture;

        private static readonly DateTime Midnight = new DateTime(2026, 12, 9, 0, 0, 0, DateTimeKind.Utc);
        private static readonly DateTime Noon = new DateTime(2026, 12, 9, 12, 0, 0, DateTimeKind.Utc);

        [Fact]
        public void TheWindowStartsSevenWholeDaysBeforeToday()
        {
            Assert.Equal(new DateOnly(2026, 12, 2), GoldRewardScale.WindowStart(Midnight));
            Assert.Equal(new DateOnly(2026, 12, 2), GoldRewardScale.WindowStart(Noon));
            Assert.Equal(new DateOnly(2026, 12, 2), GoldRewardScale.WindowStart(new DateTime(2026, 12, 9, 23, 59, 59, DateTimeKind.Utc)));
        }

        [Theory]
        [InlineData(0, 0, 168.0)]
        [InlineData(12, 0, 180.0)]
        [InlineData(23, 0, 191.0)]
        [InlineData(23, 30, 191.5)]
        public void TheWindowCoversSevenDaysPlusTodaySoFar(int hour, int minute, double hours)
        {
            var at = new DateTime(2026, 12, 9, hour, minute, 0, DateTimeKind.Utc);
            Assert.Equal(hours, GoldRewardScale.WindowHours(at), 9);
        }

        /// <summary>
        /// The last second of a UTC day is 7 days plus almost 24 hours, and the
        /// next second starts a new window at exactly 168 hours: the window
        /// start moves forward by one day at the same instant.
        /// </summary>
        [Fact]
        public void TheWindowResetsAtUtcMidnightAndNotBefore()
        {
            var lastSecond = new DateTime(2026, 12, 9, 23, 59, 59, DateTimeKind.Utc);
            var nextDay = lastSecond.AddSeconds(1);
            Assert.Equal(168.0 + 23.0 + 59.0 / 60.0 + 59.0 / 3600.0, GoldRewardScale.WindowHours(lastSecond), 9);
            Assert.Equal(168.0, GoldRewardScale.WindowHours(nextDay), 9);
            Assert.Equal(new DateOnly(2026, 12, 2), GoldRewardScale.WindowStart(lastSecond));
            Assert.Equal(new DateOnly(2026, 12, 3), GoldRewardScale.WindowStart(nextDay));
        }

        /// <summary>
        /// Modul: PINNED CURRENT BEHAVIOUR, not a design statement. An account
        /// younger than the window is measured over the whole window, so its
        /// hourly rate reads low, and <see cref="GoldRewardScale.FloorGold"/> is
        /// what carries a new player's rewards. Changing either is an economy
        /// decision; this test makes such a change deliberate.
        /// </summary>
        [Fact]
        public void AYoungAccountIsMeasuredOverTheWholeWindowAndTheFloorCarriesIt()
        {
            // Two days of play, 1.8M earned, read at noon: 1.8M / 180 h.
            Assert.Equal(10_000L, GoldRewardScale.HourlyFrom(1_800_000L, Noon));
            // No income at all reads 0, and any reward sized from it is the floor.
            Assert.Equal(0L, GoldRewardScale.HourlyFrom(0L, Noon));
            Assert.Equal(GoldRewardScale.FloorGold, GoldRewardScale.ForMinutes(0L, 120));
            Assert.Equal(GoldRewardScale.FloorGold, GoldRewardScale.ForMinutes(10_000L, 60));
            // Above the floor, minutes scale linearly.
            Assert.Equal(40_000L, GoldRewardScale.ForMinutes(10_000L, 240));
        }

        [Fact]
        public void HourlyIncomeDividesByTheHoursTheRowsCover()
        {
            // The same 10,000/h, read at two times of day.
            Assert.Equal(10_000L, GoldRewardScale.HourlyFrom(1_680_000L, Midnight));
            Assert.Equal(10_000L, GoldRewardScale.HourlyFrom(1_800_000L, Noon));
            // Truncated like the integer division it replaced, never negative.
            Assert.Equal(10_000L, GoldRewardScale.HourlyFrom(1_800_179L, Noon));
            Assert.Equal(0L, GoldRewardScale.HourlyFrom(-5L, Noon));
        }

        [Fact]
        public async Task AKnownLedgerReadsItsExactHourlyRate()
        {
            const long playerId = 960_120_901L;
            var today = DateOnly.FromDateTime(Noon);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                // Outside: one day before the window opens.
                Add(db, playerId, today.AddDays(-8), GoldIncomeSource.Combat, 999_999_999_999L);
                // Inside, inclusive first day, a middle day and today so far:
                // 840M + 600M + 360M = 1.8B over 180 hours = 10M an hour.
                Add(db, playerId, today.AddDays(-7), GoldIncomeSource.Combat, 840_000_000L);
                Add(db, playerId, today.AddDays(-3), GoldIncomeSource.CombatAway, 600_000_000L);
                Add(db, playerId, today, GoldIncomeSource.AutoSalvage, 360_000_000L);
                // A reward source inside the window must not count.
                Add(db, playerId, today, GoldIncomeSource.Mail, 5_000_000_000L);
                await db.SaveChangesAsync();
            }

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                long hourly = await GoldRewardScale.HourlyIncomeAsync(db, playerId, Noon);
                Assert.Equal(10_000_000L, hourly);

                // The chest and expedition measure reads the same window:
                // 1.8B over 10,800 minutes, far above region 1's floor.
                double perMinute = await LootChestEngine.GoldPerMinuteAsync(db, playerId, 1, Noon);
                Assert.Equal(10_000_000d / 60d, perMinute, 6);

                // "Two hours of income" is exactly two hours of that rate.
                Assert.Equal(20_000_000L, GoldRewardScale.ForMinutes(hourly, 120));
            }
        }

        private static void Add(FolkIdleDbContext db, long playerId, DateOnly day, GoldIncomeSource source, long amount)
            => db.GoldIncomeDaily.Add(new GoldIncomeDaily { PlayerId = playerId, Day = day, Source = (short)source, Amount = amount });
    }
}
