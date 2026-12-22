using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Social
{
    public sealed class BotStandingRow
    {
        public long PlayerId { get; set; }
        public string Name { get; set; } = string.Empty;
        public int Level { get; set; }
        public int HardestMonsterId { get; set; }
        public string HardestMonsterName { get; set; } = string.Empty;
        public int KillsOfHardest { get; set; }
    }

    /// <summary>
    /// The playtest bots, shown for what they are (owner, 2026-12-22): on the
    /// standing board and in News, always named "Bot ...".
    ///
    /// Modul: SEEN, NEVER RANKED. A bot is a test account that never chose a
    /// name - a guest marked by the server's own allowlist. Every ranked board
    /// and the diamond payout leave IsTest out, and this list is a separate
    /// query that no payout reads, so a bot takes no place and no prize from a
    /// player. It is not counted in the ranked population either.
    /// </summary>
    public static class PlaytestBots
    {
        public const int Size = 20;

        private static readonly string[] Names =
        {
            "Alva", "Bran", "Ciara", "Dagny", "Eirik", "Fenna", "Gorm", "Hilda", "Ivar", "Jorun", "Kai", "Liv",
            "Maeve", "Njal", "Oona", "Piran", "Runa", "Sten", "Tove", "Ulf", "Vesna", "Wyn", "Yrsa", "Zoran",
        };

        /// <summary>One name per account id: neighbours, which the bots are, never share one.</summary>
        public static string NameFor(long playerId) => $"Bot {Names[(int)(Math.Abs(playerId) % Names.Length)]}";

        public static bool IsBot(bool isTest, string? username) => isTest && string.IsNullOrWhiteSpace(username);

        public static async Task<List<BotStandingRow>> TopAsync(FolkIdleDbContext db)
        {
            var bots = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.IsTest && (p.Username == null || p.Username == "")
                            && p.CurrentLevel >= LeaderboardTierRegistry.MinimumRankedLevel
                            && !p.IsQuarantined && !p.Quarantine_Active)
                .OrderByDescending(p => p.CurrentLevel).ThenBy(p => p.Id)
                .Take(Size)
                .Select(p => new { p.Id, p.CurrentLevel })
                .ToListAsync();
            var ids = bots.Select(b => b.Id).ToList();
            var hardest = (await db.MonsterCodexEntries.AsNoTracking()
                    .Where(c => ids.Contains(c.PlayerId) && c.KillCount >= 1)
                    .Select(c => new { c.PlayerId, c.MonsterId, c.KillCount })
                    .ToListAsync())
                .GroupBy(c => c.PlayerId)
                .ToDictionary(g => g.Key, g => g.OrderByDescending(c => c.MonsterId).First());

            return bots.Select(b =>
            {
                hardest.TryGetValue(b.Id, out var top);
                return new BotStandingRow
                {
                    PlayerId = b.Id,
                    Name = NameFor(b.Id),
                    Level = b.CurrentLevel,
                    HardestMonsterId = top == null ? 0 : (int)top.MonsterId,
                    HardestMonsterName = top == null ? string.Empty : ContentRegistry.GetMonsterName((int)top.MonsterId),
                    KillsOfHardest = top == null ? 0 : (int)top.KillCount,
                };
            }).ToList();
        }

        // ------------------------------------------------------------------
        // News
        // ------------------------------------------------------------------

        /// <summary>
        /// A bot's drop is news from Epic up. Players' drops start at Ancient,
        /// which a bot in region 2 will not see for weeks.
        /// </summary>
        public const int AnnounceableRarityTier = RarityTier.Epic;

        /// <summary>
        /// One drop a bot every four hours at most: the owner trimmed News twice
        /// because common finds flooded it, and players' lines come first.
        /// </summary>
        public static readonly TimeSpan DropNewsEvery = TimeSpan.FromHours(4);

        private static readonly ConcurrentDictionary<long, DateTime> _lastDropNews = new();

        /// <summary>Whether this drop of a bot goes to News, and if so, starts its quiet hours. Tick-safe.</summary>
        public static bool ClaimDropNews(long playerId, int tier, DateTime utcNow)
        {
            if (tier < AnnounceableRarityTier) return false;
            if (_lastDropNews.TryGetValue(playerId, out var last) && utcNow - last < DropNewsEvery) return false;
            _lastDropNews[playerId] = utcNow;
            return true;
        }
    }
}
