using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// A gold reward sized to the player's own income: "an hour of what you earn".
    /// </summary>
    /// <remarks>
    /// Modul: A FLAT REWARD IS WORTH NOTHING AT THE TOP (owner, 2026-10-13). The
    /// world boss paid 10k-250k gold, and the owner's account earns 8M an hour -
    /// a milestone was not worth aiming at. So a reward is now a number of
    /// minutes of the player's own income, read from the ledger task 79 already
    /// keeps (GoldIncomeDaily), with a floor so a brand-new account with no
    /// income still gets something.
    ///
    /// ONLY EARNED GOLD COUNTS. Trades (Market) and every reward source - the
    /// login reward, mail (which is where these rewards themselves land), the
    /// guild payout, the Delve, the quest line, the starter purse - are left
    /// out, so a reward can never raise its own base week after week.
    ///
    /// The window is the last seven whole UTC days plus today so far: an idle
    /// game earns while the player is away, so a calendar hour is the honest
    /// unit, not an hour of play.
    ///
    /// Modul: DIVIDE BY THE HOURS THE ROWS COVER (audit 2026-12-09). The ledger
    /// is written as gold arrives, under the CURRENT UTC date (GoldLedger), so
    /// today's row grows all day. `Day >= today - 7` therefore reads seven whole
    /// days plus today's elapsed hours - 168 + h hours of income - and the sum
    /// used to be divided by a flat 168. At 23:00 UTC that overstated income
    /// by 23/168, about 14%, and every "minutes of your income" reward and
    /// price moved with the clock. <see cref="WindowHours"/> is the divisor
    /// now, and LootChestEngine.GoldPerMinuteAsync reads the same window so
    /// the two measures of one income cannot drift apart again.
    /// </remarks>
    public static class GoldRewardScale
    {
        /// <summary>The least any scaled reward pays, in gold.</summary>
        public const long FloorGold = 20_000;

        public const int WindowDays = 7;

        public static readonly IReadOnlyList<GoldIncomeSource> EarnedSources = new[]
        {
            GoldIncomeSource.Combat,
            GoldIncomeSource.CombatAway,
            GoldIncomeSource.TownHall,
            GoldIncomeSource.AutoSalvage,
            GoldIncomeSource.ChestSale,
        };

        /// <summary>Gold for <paramref name="minutes"/> of a <paramref name="hourlyIncome"/>, never under the floor.</summary>
        public static long ForMinutes(long hourlyIncome, int minutes)
        {
            if (minutes <= 0) return 0;
            long scaled = (long)Math.Min(long.MaxValue / 2, (double)Math.Max(0, hourlyIncome) * minutes / 60.0);
            return Math.Max(FloorGold, scaled);
        }

        /// <summary>The first ledger day inside the window: seven whole UTC days before today's date. Inclusive.</summary>
        public static DateOnly WindowStart(DateTime utcNow) => DateOnly.FromDateTime(utcNow).AddDays(-WindowDays);

        /// <summary>
        /// The hours the window's rows cover at <paramref name="utcNow"/>: the
        /// seven whole days from <see cref="WindowStart"/>, plus today up to now.
        /// 168 at 00:00 UTC, approaching 192 just before midnight.
        /// </summary>
        public static double WindowHours(DateTime utcNow) => WindowDays * 24.0 + utcNow.TimeOfDay.TotalHours;

        /// <summary>Gold per hour from the gold earned inside the window, truncated like the old integer division.</summary>
        public static long HourlyFrom(long earnedInWindow, DateTime utcNow)
            => (long)(Math.Max(0L, earnedInWindow) / WindowHours(utcNow));

        /// <summary>Average earned gold per hour over the window, per player. A player with no rows reads 0.</summary>
        public static async Task<Dictionary<long, long>> HourlyIncomeAsync(FolkIdleDbContext db, IReadOnlyCollection<long> playerIds, DateTime utcNow)
        {
            var result = playerIds.Distinct().ToDictionary(id => id, _ => 0L);
            if (result.Count == 0) return result;

            var since = WindowStart(utcNow);
            var sources = EarnedSources.Select(s => (short)s).ToArray();
            var ids = result.Keys.ToArray();
            var sums = await db.GoldIncomeDaily.AsNoTracking()
                .Where(r => ids.Contains(r.PlayerId) && r.Day >= since && sources.Contains(r.Source))
                .GroupBy(r => r.PlayerId)
                .Select(g => new { PlayerId = g.Key, Total = g.Sum(r => r.Amount) })
                .ToListAsync();

            foreach (var row in sums)
            {
                result[row.PlayerId] = HourlyFrom(row.Total, utcNow);
            }
            return result;
        }

        public static async Task<long> HourlyIncomeAsync(FolkIdleDbContext db, long playerId, DateTime utcNow)
            => (await HourlyIncomeAsync(db, new[] { playerId }, utcNow))[playerId];
    }
}
