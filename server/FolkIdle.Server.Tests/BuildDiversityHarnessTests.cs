using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Build diversity measurement (phase-2 audit follow-up, 2026-12-09):
    /// attribute splits x War-tree archetypes x gear quality x situation,
    /// fought with the live tick's own code (CombatSimulator).
    /// </summary>
    /// <remarks>
    /// Modul: A MEASUREMENT, NOT A GUARD. It asserts nothing about balance and
    /// runs only when FOLKIDLE_BUILD_HARNESS=1, because a full pass is a few
    /// minutes of CPU. Without the variable every test reports SKIPPED, never
    /// passed (<see cref="BuildHarnessFactAttribute"/>): an early return used
    /// to make an ordinary CI run look like a measurement that had been done. The table is written to FOLKIDLE_BUILD_HARNESS_OUT (or
    /// the test output). BuildSituationMatrixTests holds every character at
    /// the Human growth split (about 29/29/29/14); this varies the split,
    /// which is the dimension a player actually controls level by level.
    /// The attribute budget is the same total Character() gives
    /// (7 a level plus its 175 start), so splits are compared like for like.
    /// </remarks>
    /// <summary>
    /// A fact that is SKIPPED unless FOLKIDLE_BUILD_HARNESS=1, so a normal
    /// test run shows the measurement as not run rather than as passed.
    /// </summary>
    public sealed class BuildHarnessFactAttribute : FactAttribute
    {
        public const string Variable = "FOLKIDLE_BUILD_HARNESS";

        public BuildHarnessFactAttribute()
        {
            if (Environment.GetEnvironmentVariable(Variable) != "1")
                Skip = $"Measurement only: set {Variable}=1 to run it (docs/design/LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md section 2).";
        }
    }

    [Collection("Static loot queues")]
    public class BuildDiversityHarnessTests
    {
        private readonly ITestOutputHelper _output;
        private const long Hour = 36_000;

        public BuildDiversityHarnessTests(ITestOutputHelper output)
        {
            _output = output;
            ContentRegistry.Initialize();
        }

        private static readonly (string Name, double M, double F, double V, double L)[] Splits =
        {
            ("Human growth 29/29/29/14", 2, 2, 2, 1),
            ("All Might", 1, 0, 0, 0),
            ("Might 70 / Fin 30", 0.7, 0.3, 0, 0),
            ("Might 55 / Fin 25 / Vig 20", 0.55, 0.25, 0.20, 0),
            ("Might 40 / Fin 30 / Vig 30", 0.4, 0.3, 0.3, 0),
            ("Finesse 70 / Might 30", 0.3, 0.7, 0, 0),
            ("All Finesse", 0, 1, 0, 0),
            ("Vigour 60 / Might 40", 0.4, 0, 0.6, 0),
            ("All Vigour", 0, 0, 1, 0),
            ("Fortune 50 / Might 30 / Fin 20", 0.3, 0.2, 0, 0.5),
            ("All Fortune", 0, 0, 0, 1),
        };

        private static int Regular(int region, int rank) => ContentRegistry.FirstCanonicalMonsterId + ((region - 1) * 5) + rank;

        private static TickStatePayload Build(int region, int monsterId, (double M, double F, double V, double L) split,
            Dictionary<int, byte> tree, int qualityShift)
        {
            WarTreeRegistry.TestValueScale.Value = 1;
            var p = OfflineCombatParityTests.Character(region, geared: false, monsterId, food: 20_000);
            int level = p.CurrentLevel;
            int budget = 175 + 7 * (level - 1);
            double sum = split.M + split.F + split.V + split.L;
            p.STR = (int)Math.Round(budget * split.M / sum);
            p.DEX = (int)Math.Round(budget * split.F / sum);
            p.CON = (int)Math.Round(budget * split.V / sum);
            p.LCK = Math.Max(0, budget - p.STR - p.DEX - p.CON);
            int quality = Math.Clamp(BossFirstClearRules.RequiredQualityTierFor(region) + qualityShift, 1, 14);
            p.CachedAffixTotals = BossGearBenchmark.BuildEquippedTotals(new ReferenceLoadout(
                level, region, quality, BossFirstClearRules.RequiredAffixRarityFor(region)));
            if (tree.Count > 0) p = TestTree.With(p, tree.Select(kv => (kv.Key, kv.Value)).ToArray());
            var stats = SimulationEngine.LiveCombatStats(in p);
            p.PlayerHp = (int)SimulationEngine.EffectiveMaxMilliHpFor(in p, in stats);
            return p;
        }

        private readonly record struct Result(double Kills, double Xp, double Gold, double DeathShare, double LuckPct, double HitPct);

        private static Result Fight(int region, int monsterId, (double, double, double, double) split,
            Dictionary<int, byte> tree, int qualityShift, int seeds, long ticks, bool bossFarm)
        {
            double kills = 0, xp = 0, gold = 0, deaths = 0, luck = 0, hit = 0;
            for (int seed = 1; seed <= seeds; seed++)
            {
                var p = Build(region, monsterId, split, tree, qualityShift);
                if (bossFarm) p.DefeatedRegionBossMask = BossFirstClearRules.MarkDefeated(p.DefeatedRegionBossMask, monsterId);
                var stats = SimulationEngine.LiveCombatStats(in p);
                luck += stats.LootLuckPct;
                hit += CombatDamageModel.HitChance(in stats, in ContentRegistry.Monsters[monsterId - 1]) * 100.0;
                var start = p;
                long goldBefore = p.CurrentGold;
                var o = CombatSimulator.Run(ref p, ticks, new Random(seed));
                double hours = ticks / (double)Hour;
                kills += o.Tally.Kills / hours;
                gold += (p.CurrentGold - goldBefore) / hours;
                xp += OfflineCombatParityTests.XpBetween(start.CurrentLevel, start.CurrentXp, p.CurrentLevel, p.CurrentXp) / hours;
                if (o.Died) deaths++;
            }
            return new Result(kills / seeds, xp / seeds, gold / seeds, deaths / seeds, luck / seeds, hit / seeds);
        }

        private void Emit(StringBuilder sb)
        {
            string text = sb.ToString();
            _output.WriteLine(text);
            string? path = Environment.GetEnvironmentVariable("FOLKIDLE_BUILD_HARNESS_OUT");
            if (!string.IsNullOrEmpty(path)) File.AppendAllText(path, text + Environment.NewLine);
        }


        [BuildHarnessFact]
        public void A_attribute_splits_by_region_and_situation()
        {
            var none = new Dictionary<int, byte>();
            foreach (int region in new[] { 1, 3, 5 })
            {
                var sb = new StringBuilder();
                int boss = RaceUnlockRegistry.GetRegionBossMonsterId(region);
                sb.AppendLine($"### Region {region} (level {BossGearBenchmark.ReferenceLevelForRegion(region)}), required gear, no tree, per hour, 3 seeds");
                sb.AppendLine("| split | rank-0 xp/h | rank-0 deaths | rank-3 xp/h | rank-3 hit % | rank-3 deaths | boss kills/h | boss deaths | loot luck % |");
                sb.AppendLine("|---|---:|---:|---:|---:|---:|---:|---:|---:|");
                foreach (var s in Splits)
                {
                    var split = (s.M, s.F, s.V, s.L);
                    var r0 = Fight(region, Regular(region, 0), split, none, 0, 3, Hour, false);
                    var r3 = Fight(region, Regular(region, 3), split, none, 0, 3, Hour, false);
                    var b = Fight(region, boss, split, none, 0, 2, 2 * Hour, true);
                    sb.AppendLine($"| {s.Name} | {r0.Xp:F0} | {r0.DeathShare:P0} | {r3.Xp:F0} | {r3.HitPct:F0} | {r3.DeathShare:P0} | {b.Kills:F1} | {b.DeathShare:P0} | {r3.LuckPct:F1} |");
                }
                Emit(sb);
            }
        }

        [BuildHarnessFact]
        public void B_tree_archetypes_by_split_in_region_5()
        {
            const int region = 5;
            int boss = RaceUnlockRegistry.GetRegionBossMonsterId(region);
            var splits = Splits.Where(s => s.Name.StartsWith("Human") || s.Name.StartsWith("Might 55") || s.Name.StartsWith("Might 70") || s.Name.StartsWith("Vigour 60")).ToArray();
            var trees = new List<(string Name, Dictionary<int, byte> Ranks)> { ("No tree", new Dictionary<int, byte>()) };
            trees.AddRange(BuildSituationMatrixTests.Archetypes());
            var sb = new StringBuilder();
            sb.AppendLine("### Region 5, required gear: tree archetype x attribute split, per hour (grind rank 2: 2 seeds; boss farm: 2 seeds x 2 h)");
            sb.AppendLine("| tree | split | grind xp/h | grind gold/h | grind deaths | boss kills/h | boss deaths |");
            sb.AppendLine("|---|---|---:|---:|---:|---:|---:|");
            foreach (var t in trees)
            {
                foreach (var s in splits)
                {
                    var split = (s.M, s.F, s.V, s.L);
                    var g = Fight(region, Regular(region, 2), split, t.Ranks, 0, 2, Hour, false);
                    var b = Fight(region, boss, split, t.Ranks, 0, 2, 2 * Hour, true);
                    sb.AppendLine($"| {t.Name} | {s.Name} | {g.Xp:F0} | {g.Gold:F0} | {g.DeathShare:P0} | {b.Kills:F1} | {b.DeathShare:P0} |");
                }
            }
            Emit(sb);
        }

        /// <summary>
        /// Where Vigour could matter: the first-clear wall (the boss at its
        /// first-clear strength, not marked beaten) and a grind with no food.
        /// </summary>
        [BuildHarnessFact]
        public void D_survival_situations()
        {
            var none = new Dictionary<int, byte>();
            var sb = new StringBuilder();
            sb.AppendLine("### Survival: first-clear wall (2 seeds x 1 h, food 20k) and rank-2 grind with NO food (3 seeds x 1 h), no tree, required gear");
            sb.AppendLine("| region | split | wall kills/h | wall deaths | no-food xp/h | no-food deaths |");
            sb.AppendLine("|---|---|---:|---:|---:|---:|");
            foreach (int region in new[] { 2, 3, 4, 5 })
            {
                int boss = RaceUnlockRegistry.GetRegionBossMonsterId(region);
                foreach (var s in Splits.Where(x => !x.Name.StartsWith("All ")))
                {
                    var split = (s.M, s.F, s.V, s.L);
                    var wall = Fight(region, boss, split, none, 0, 2, Hour, false);
                    double xp = 0, deaths = 0;
                    for (int seed = 1; seed <= 3; seed++)
                    {
                        var p = Build(region, Regular(region, 2), split, none, 0);
                        p.Food1_Count = 0;
                        var start = p;
                        var o = CombatSimulator.Run(ref p, Hour, new Random(seed));
                        xp += OfflineCombatParityTests.XpBetween(start.CurrentLevel, start.CurrentXp, p.CurrentLevel, p.CurrentXp);
                        if (o.Died) deaths++;
                    }
                    sb.AppendLine($"| {region} | {s.Name} | {wall.Kills:F1} | {wall.DeathShare:P0} | {xp / 3:F0} | {deaths / 3:P0} |");
                }
            }
            Emit(sb);
        }

        [BuildHarnessFact]
        public void C_gear_quality_against_attribute_split()
        {
            var none = new Dictionary<int, byte>();
            var sb = new StringBuilder();
            sb.AppendLine("### Gear quality shift against split (region 3 and 5, rank-2 regular, no tree, 3 seeds)");
            sb.AppendLine("| region | quality shift | Human growth xp/h | Might 55/Fin 25/Vig 20 xp/h | All Might xp/h | All Might deaths |");
            sb.AppendLine("|---|---:|---:|---:|---:|---:|");
            foreach (int region in new[] { 3, 5 })
            {
                foreach (int shift in new[] { -3, -1, 0, 2 })
                {
                    var h = Fight(region, Regular(region, 2), (2, 2, 2, 1), none, shift, 3, Hour, false);
                    var m = Fight(region, Regular(region, 2), (0.55, 0.25, 0.20, 0), none, shift, 3, Hour, false);
                    var a = Fight(region, Regular(region, 2), (1, 0, 0, 0), none, shift, 3, Hour, false);
                    sb.AppendLine($"| {region} | {shift:+0;-0;0} | {h.Xp:F0} | {m.Xp:F0} | {a.Xp:F0} | {a.DeathShare:P0} |");
                }
            }
            Emit(sb);
        }
    }
}
