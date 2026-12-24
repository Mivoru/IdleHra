using System;
using System.Collections.Generic;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// What the codex is worth to a player now, and what an hour against each
    /// monster would add: the read behind the Codex screen's advice. Pure, so a
    /// test can hold it to the engine that pays the levels.
    /// </summary>
    /// <remarks>
    /// Modul: THE BIGGEST DAMAGE LEVER IN THE GAME HAD NO NUMBER ON ITS OWN
    /// SCREEN (2026-12-24). The codex multiplies every hit and the first two
    /// hundred levels double every harvest, and a level is ten kills of ANY
    /// monster - so which one is hunted decides how fast both grow. The screen
    /// said "every level adds to your damage" and drew a bar toward the next ten
    /// kills, which is nearly full for anybody past the first hundred.
    ///
    /// Every rule is asked of its owner (CodexEngine for levels and the two
    /// multipliers, RegionCompletionRules for the goal) and the pace is
    /// HuntingProjection's, handed in. The hour is priced at today's pace, so a
    /// character that grows during it does a little better.
    /// </remarks>
    public static class CodexPlan
    {
        public sealed class MonsterPlan
        {
            public int MonsterId { get; set; }
            public int Kills { get; set; }
            /// <summary>Kills the region's completion asks of this monster.</summary>
            public int RequiredKills { get; set; }
            /// <summary>0 when the character cannot hurt it or nothing was projected.</summary>
            public int KillsPerHour { get; set; }
            /// <summary>Fighting time to the required kills; 0 when they are done or there is no pace.</summary>
            public int SecondsToRequired { get; set; }
            public double DamageAfterHour { get; set; }
            public double YieldAfterHour { get; set; }
        }

        public sealed class Response
        {
            public int LevelSum { get; set; }
            public int KillsPerLevel { get; set; }
            public double DamageMultiplier { get; set; }
            public double YieldMultiplier { get; set; }
            public double MaxYieldMultiplier { get; set; }
            public List<MonsterPlan> Monsters { get; set; } = new();
        }

        /// <param name="entries">Every codex row the player has: monster, level, kills.</param>
        /// <param name="secondsPerKill">The projection's pace per monster, 0 for "cannot" or "unknown".</param>
        public static Response Build(
            IReadOnlyCollection<(int MonsterId, int Level, int Kills)> entries, Func<int, double> secondsPerKill)
        {
            var known = new Dictionary<int, (int Level, int Kills)>();
            int levelSum = 0;
            foreach (var (monsterId, level, kills) in entries)
            {
                known[monsterId] = (level, kills);
                levelSum += level;
            }

            var response = new Response
            {
                LevelSum = levelSum,
                KillsPerLevel = CodexEngine.KillsPerLevel,
                DamageMultiplier = CodexEngine.DamageMultiplierFor(levelSum),
                YieldMultiplier = CodexEngine.YieldMultiplierFor(levelSum),
                MaxYieldMultiplier = CodexEngine.MaxYieldMultiplier,
            };

            int first = ContentRegistry.FirstCanonicalMonsterId;
            int count = ContentRegistry.LocationCount * ContentRegistry.MonstersPerRegion;
            for (int id = first; id < first + count; id++)
            {
                var (level, kills) = known.GetValueOrDefault(id);
                double pace = secondsPerKill(id);
                int perHour = pace > 0 ? (int)(3600.0 / pace) : 0;
                int required = RegionCompletionRules.RequiredKills(id);
                int left = Math.Max(0, required - kills);
                // The engine only ever raises a stored level.
                int after = levelSum + Math.Max(0, CodexEngine.CalculateLevelFromKillCount(kills + perHour) - level);

                response.Monsters.Add(new MonsterPlan
                {
                    MonsterId = id,
                    Kills = kills,
                    RequiredKills = required,
                    KillsPerHour = perHour,
                    SecondsToRequired = pace > 0 ? (int)Math.Min(int.MaxValue, Math.Ceiling(left * pace)) : 0,
                    DamageAfterHour = CodexEngine.DamageMultiplierFor(after),
                    YieldAfterHour = CodexEngine.YieldMultiplierFor(after),
                });
            }
            return response;
        }
    }
}
