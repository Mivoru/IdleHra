using System;
using System.Collections.Generic;
using System.Globalization;

namespace FolkIdle.Server.Engine
{
    /// <summary>What somebody's blood is worth in one line of work.</summary>
    /// <param name="Score">Percentage points added together, for ranking only. Never paid out, never shown.</param>
    /// <param name="Line">The figures a player reads, e.g. "+30% damage, +24% health".</param>
    public readonly record struct WorkWorth(double Score, string Line);

    /// <summary>
    /// What a person's aptitudes and traits give in a fight, at a gathering
    /// place and on an expedition: the answer to "what is this child good for?".
    /// </summary>
    /// <remarks>
    /// Modul: READ OFF THE RULES, NOT WRITTEN DOWN AGAIN. The figures come from
    /// BloodlineBonuses, AptitudeMilestones, TraitTotals and ExpeditionRules -
    /// the calls the tick and the claim make - so a change there changes the
    /// screens with it (BloodWorthTests).
    ///
    /// Modul: THE SCORE ADDS UNLIKE THINGS ON PURPOSE. One percent of damage,
    /// one of health and one point of critical chance each count one. It decides
    /// who is listed first and who is called the better fighter, and the line
    /// beside it always shows the parts. It is display only: nothing in combat,
    /// loot or breeding reads it.
    /// </remarks>
    public static class BloodWorth
    {
        private const long Probe = 1_000_000L;

        public static double FightScore(int[] aptitudes, long traitMask)
        {
            var traits = TraitTotals.From(traitMask);
            return Math.Round(Damage(aptitudes, traits) + Health(aptitudes, traits)
                + traits.CritChancePoints + traits.AttackSpeedPct + traits.DodgePoints + traits.LifestealPct, 1);
        }

        public static double GatherScore(int[] aptitudes, long traitMask)
        {
            var traits = TraitTotals.From(traitMask);
            return GatherSpeed(aptitudes, traits) + GatherYield(aptitudes, traits);
        }

        public static WorkWorth Fight(int[] aptitudes, long traitMask)
        {
            var traits = TraitTotals.From(traitMask);
            var parts = new List<string> { Part(Damage(aptitudes, traits), "% damage"), Part(Health(aptitudes, traits), "% health") };
            AddPart(parts, traits.CritChancePoints, " crit chance");
            AddPart(parts, traits.AttackSpeedPct, "% attack speed");
            AddPart(parts, traits.DodgePoints, " dodge");
            AddPart(parts, traits.LifestealPct, "% lifesteal");
            return new WorkWorth(FightScore(aptitudes, traitMask), string.Join(", ", parts));
        }

        public static WorkWorth Gather(int[] aptitudes, long traitMask)
        {
            var traits = TraitTotals.From(traitMask);
            var parts = new List<string> { Part(GatherSpeed(aptitudes, traits), "% gathering speed") };
            AddPart(parts, GatherYield(aptitudes, traits), "% gathering yield");
            return new WorkWorth(GatherScore(aptitudes, traitMask), string.Join(", ", parts));
        }

        /// <summary>What they add to the better chest's chance on an 8 or 12 hour trip.</summary>
        public static int ExpeditionPct(int[] aptitudes)
        {
            int total = 0;
            for (int i = 0; i < BreedingAptitudes.Count; i++) total += aptitudes[i];
            return ExpeditionRules.AptitudeUpgradePct(total);
        }

        private static double Damage(int[] aptitudes, in TraitTotals traits)
            => PercentOver(BloodlineBonuses.ApplyAttack(Probe, aptitudes[BreedingAptitudes.Strength], traits));

        private static double Health(int[] aptitudes, in TraitTotals traits)
            => PercentOver(BloodlineBonuses.ApplyMaxHp(Probe, aptitudes[BreedingAptitudes.Endurance], traits));

        private static int GatherSpeed(int[] aptitudes, in TraitTotals traits)
            => BloodlineBonuses.GatherSpeedBonusPct(aptitudes[BreedingAptitudes.Skill], traits);

        private static int GatherYield(int[] aptitudes, in TraitTotals traits)
            => BloodlineBonuses.GatherYieldBonusPct(traits) + AptitudeMilestones.GatherYieldPct(aptitudes[BreedingAptitudes.Skill]);

        private static double PercentOver(long value) => Math.Round((value - Probe) * 100.0 / Probe, 1);

        private static void AddPart(List<string> parts, double value, string unit)
        {
            if (value != 0) parts.Add(Part(value, unit));
        }

        private static string Part(double value, string unit)
            => (value >= 0 ? "+" : "") + value.ToString("0.#", CultureInfo.InvariantCulture) + unit;
    }
}
