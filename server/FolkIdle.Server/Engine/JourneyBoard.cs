using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>One long-term track on the Home screen's "Your road" card.</summary>
    public sealed record JourneyRow(string Key, string Label, string Progress, long Value, long Max, string Screen, string Hint);

    /// <summary>One gate's standing, read from its DungeonProgress row (tickets already topped up for today).</summary>
    public readonly record struct DungeonGateStanding(int BestStage, int Tickets);

    /// <summary>
    /// "Your road" (2026-11-13): every long-term track an endgame account has,
    /// with where it stands, on one card.
    /// </summary>
    /// <remarks>
    /// Modul: THE TRACKS EXISTED; NOTHING PUT THEM SIDE BY SIDE. Measured on
    /// production the same night: one 20-rebirth account had never entered the
    /// Delve and both held 2-3 of the Book's six Seals. Every number here is
    /// read from the row that owns it (DeedProgressSource for the Book,
    /// DungeonProgress for the gates, PlayerRecords for the rest), never
    /// re-derived on the client.
    ///
    /// Modul: THE DUNGEON LIVES IN DungeonProgress, ONE ROW PER GATE.
    /// PlayerRecord.DungeonBestStage / DungeonTickets are the pre-rework
    /// columns, kept for a later drop and written by nothing. The first cut of
    /// this card read them, so it told two accounts at stages 5-9 that their
    /// best was 0 - and the "they never played the Dungeon" finding it was
    /// built on came from the same dead columns.
    /// </remarks>
    public static class JourneyBoard
    {
        /// <summary>The level from which the card is worth showing.</summary>
        public const int ShowFromLevel = 40;

        public static List<JourneyRow> Build(in DeedContext deeds, PlayerRecord player, int shardBalance, IReadOnlyList<DungeonGateStanding> gates, int ascensionSteps = 0,
            int expeditionSlots = 0, int expeditionsAway = 0, int expeditionsBack = 0)
        {
            var rows = new List<JourneyRow>();

            // Expeditions (2026-11-13): first, because a returned one is a chest
            // waiting - the one row here that asks for a tap right now.
            if (expeditionSlots > 0)
            {
                string hint = expeditionsBack > 0 ? $"{expeditionsBack} back - claim the chest"
                    : expeditionsAway < expeditionSlots ? $"{expeditionSlots - expeditionsAway} {(expeditionSlots - expeditionsAway == 1 ? "slot" : "slots")} free - send an ancestor"
                    : "everyone is away";
                rows.Add(new JourneyRow("expeditions", "Expeditions", $"{expeditionsAway} of {expeditionSlots} away",
                    expeditionsAway, expeditionSlots, "expeditions", hint));
            }

            if (DungeonEngine.IsOpen((byte)deeds.DefeatedRegionBossMask) && gates.Count > 0)
            {
                // Value is the stages cleared across every gate, so pushing the
                // weakest gate moves the bar as much as the strongest.
                int cleared = gates.Sum(g => Math.Clamp(g.BestStage, 0, DungeonSimulator.StageCount));
                int tickets = gates.Sum(g => g.Tickets);
                string stages = string.Join(" / ", gates.Select(g => g.BestStage));
                rows.Add(new JourneyRow("dungeon", "Dungeon", $"best stages {stages} of {DungeonSimulator.StageCount}",
                    cleared, (long)DungeonSimulator.StageCount * gates.Count, "dungeon",
                    tickets > 0 ? $"{tickets} tickets waiting" : "new tickets at midnight UTC"));
            }

            rows.Add(new JourneyRow("delve", "The Delve", $"deepest floor {player.DelveDeepestFloor}",
                player.DelveDeepestFloor, Math.Max(player.DelveDeepestFloor, 25), "delve",
                player.DelveDeepestThisWeek > 0 ? $"floor {player.DelveDeepestThisWeek} this week" : "not entered this week"));

            // Boss Ascension (2026-11-13): two of the three endgame accounts had
            // not re-climbed it since the 10-30 reset, while its own screen said
            // "cosmetics only" - it pays a chest a step and +2% region damage at 10.
            int ascensionMax = (Domain.Combat.BossAscensionRegistry.LastRegion - Domain.Combat.BossAscensionRegistry.FirstRegion + 1) * Domain.Combat.BossAscensionRegistry.MaxStep;
            rows.Add(new JourneyRow("ascension", "Boss Ascension", $"{ascensionSteps} of {ascensionMax} steps",
                ascensionSteps, ascensionMax, "combat", "every new step pays a loot chest; step 10, +2% damage in that region"));

            int seals = DeedRegistry.SealCount(player.SealsEarnedMask);
            rows.Add(new JourneyRow("deeds", "Book of Deeds", $"{seals} of {DeedRegistry.ChapterCount} Seals",
                seals, DeedRegistry.ChapterCount, "progression", $"+{DeedRegistry.SkillPointsPerSeal} skill points a Seal, for good"));

            int ceiling = BreedingAptitudes.CeilingFor(player.RebirthCount);
            // Modul: in the player's words (audit 2026-12-01). "best lowest
            // aptitude 15 of 50 / ceiling 20 now" was the deed counter's own
            // name and a design term; the number is one heir's weakest
            // aptitude, so the bar says "all four at 15+", and the ceiling is
            // what breeding can reach before the next rebirth raises it.
            rows.Add(new JourneyRow("bloodline", "Bloodline", $"all four aptitudes at {deeds.BestLowestAptitude}+ of {BreedingAptitudes.MaxValue}",
                deeds.BestLowestAptitude, BreedingAptitudes.MaxValue, "breeding",
                ceiling >= BreedingAptitudes.MaxValue ? $"breeding can reach {ceiling}" : $"breeding reaches {ceiling} for now - each rebirth raises it"));

            int trialsDone = RebirthTrials.All.Count(t => RebirthTrials.IsCompleted(player.CompletedRebirthTrials, t.Id));
            var active = RebirthTrials.Find(player.ActiveRebirthTrial);
            rows.Add(new JourneyRow("trials", "Rebirth Trials", $"{trialsDone} of {RebirthTrials.All.Count} finished",
                trialsDone, RebirthTrials.All.Count, "rebirth", active != null ? $"this life: {active.Name}" : "choose one at your next rebirth"));

            int ranks = LegacyPerkResolver.GetXpBonusPct(player.LegacyPerks)
                + LegacyPerkResolver.GetGoldBonusPct(player.LegacyPerks)
                + LegacyPerkResolver.GetCombatSpeedBonusPct(player.LegacyPerks);
            int maxRanks = LegacyPerkResolver.XpMaxRank + LegacyPerkResolver.GoldMaxRank + LegacyPerkResolver.CombatSpeedMaxRank;
            rows.Add(new JourneyRow("boons", "Ancestral Boons", $"{ranks} of {maxRanks} ranks",
                ranks, maxRanks, "rebirth", $"{shardBalance.ToString("N0", System.Globalization.CultureInfo.InvariantCulture)} shards to spend"));

            return rows;
        }

        public static async Task<List<JourneyRow>?> LoadAsync(FolkIdleDbContext db, long playerId)
        {
            var player = await db.PlayerRecords.AsNoTracking().FirstOrDefaultAsync(p => p.Id == playerId);
            if (player == null) return null;
            if (player.CurrentLevel < ShowFromLevel && player.RebirthCount == 0) return new List<JourneyRow>();

            var deeds = await DeedProgressSource.LoadAsync(db, playerId);
            int shards = (int)Math.Min(int.MaxValue, await db.PlayerLegacyLedgers.AsNoTracking()
                .Where(l => l.PlayerId == playerId).SumAsync(l => (long)l.LegacyShardBalance));

            // Read-only: the rows are untracked and topped up in memory only, so
            // the ticket count matches what the Dungeon screen will show without
            // this GET writing anything. A gate with no row yet reads as a new
            // one does (stage 0, a full day's tickets).
            var stored = await db.DungeonProgress.AsNoTracking().Where(d => d.PlayerId == playerId).ToListAsync();
            var now = GameClock.UtcNow;
            var gates = new List<DungeonGateStanding>();
            foreach (var kind in DungeonBoss.All)
            {
                var row = stored.FirstOrDefault(r => r.Kind == (int)kind) ?? new DungeonProgress { PlayerId = playerId, Kind = (int)kind };
                DungeonEngine.TopUpTickets(row, now);
                gates.Add(new DungeonGateStanding(row.BestStage, row.Tickets));
            }
            int ascension = await db.BossAscensionProgress.AsNoTracking()
                .Where(p => p.PlayerId == playerId).SumAsync(p => (int)p.HighestStep);
            var board = await ExpeditionEngine.BoardAsync(db, playerId, new DateTimeOffset(now).ToUnixTimeSeconds());
            return Build(in deeds, player, shards, gates, ascension,
                board.Slots, board.Active.Count, board.Active.Count(e => e.Returned));
        }
    }
}
