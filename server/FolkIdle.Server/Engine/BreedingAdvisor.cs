using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>What the player wants the next child for.</summary>
    public enum ChildPurpose
    {
        /// <summary>The highest aptitude total: a stronger line in general.</summary>
        Blood = 0,
        Fight = 1,
        Gather = 2,
        /// <summary>One chosen trait, the account's blood goal.</summary>
        Trait = 3,
    }

    /// <summary>
    /// "Whom should I pair, and for what?" - ranks every pair the engine would
    /// accept now by the child they would make for ONE purpose.
    /// </summary>
    /// <remarks>
    /// Modul: WHY A PURPOSE (2026-12-24). Best matches ranked by the aptitude
    /// total alone. A total cannot tell a fighter from a gatherer, it never
    /// looked at traits, so the blood goal a player had set changed nothing in
    /// the list, and once a line stands at its ceiling every partner ties. It
    /// also answered only for a hero already chosen, while the first question is
    /// which two.
    ///
    /// Modul: ADVICE ONLY. The bands are BreedingAptitudes.Preview*, the trait
    /// chances BreedingTraits.PreviewOdds, the gate BreedingGateRules, the
    /// relatedness BreedingRelatedness. No roll, price or chance is decided
    /// here, and nothing here is read when a child is born.
    /// </remarks>
    public static class BreedingAdvisor
    {
        public const int MaxPartners = 5;

        /// <param name="Newcomer">Null for one of the family; otherwise the newcomer's id.</param>
        public sealed record Person(
            Guid CharacterId, long? Newcomer, string Name, bool IsFemale, int RaceId, int Generation,
            int[] Aptitudes, long TraitMask, BreedingGateRules.Parent Gate, IReadOnlySet<Guid> Kin)
        {
            public string Key => Newcomer is { } id ? "v:" + id : "c:" + CharacterId;
        }

        /// <param name="Rank">Higher is better, for this purpose only.</param>
        /// <param name="Low">The child's lowest aptitudes with these picks, and <paramref name="High"/> the highest.</param>
        /// <param name="TraitChancePct">The chance a parent passes the wanted trait on; -1 when the purpose is not a trait.</param>
        public sealed record Pairing(
            Person Hero, Person Partner, bool IsRelated, double Rank, double ExpectedTotal, int ChildFloorTotal,
            int SelectionMask, int[] Low, int[] High, int TraitChancePct);

        public static ChildPurpose ParsePurpose(string? text) => text switch
        {
            "fight" => ChildPurpose.Fight,
            "gather" => ChildPurpose.Gather,
            "trait" => ChildPurpose.Trait,
            _ => ChildPurpose.Blood,
        };

        /// <summary>One pair, scored for one purpose.</summary>
        public static Pairing Assess(Person hero, Person partner, ChildPurpose purpose, int traitId, int ceiling, int selectable)
        {
            bool related = partner.Newcomer is null && hero.Kin.Overlaps(partner.Kin);
            int n = BreedingAptitudes.Count;
            var low = new int[n];
            var high = new int[n];
            var pickedLow = new int[n];
            var pickedHigh = new int[n];
            for (int i = 0; i < n; i++)
            {
                BreedingAptitudes.PreviewOne(hero.Aptitudes[i], partner.Aptitudes[i], out low[i], out high[i], ceiling, related);
                BreedingAptitudes.PreviewSelected(hero.Aptitudes[i], partner.Aptitudes[i], out pickedLow[i], out pickedHigh[i], ceiling, related);
            }

            int mask;
            if (purpose is ChildPurpose.Fight or ChildPurpose.Gather)
            {
                // Tick what the work gains most from, then what raises the total:
                // each aptitude's gain is independent, so greedy is exact.
                mask = 0;
                int picks = Math.Clamp(selectable, 0, n - 1);
                foreach (int i in Enumerable.Range(0, n)
                             .Select(i => (Index: i, Work: PickGain(purpose, i, low, high, pickedLow, pickedHigh), Points: pickedLow[i] + pickedHigh[i] - low[i] - high[i]))
                             .Where(g => g.Points > 0)
                             .OrderByDescending(g => g.Work).ThenByDescending(g => g.Points).ThenBy(g => g.Index)
                             .Take(picks).Select(g => g.Index))
                    mask |= 1 << i;
            }
            else
            {
                mask = BreedingMatchmaker.Score(hero.Aptitudes, partner.Aptitudes, ceiling, related, selectable).SelectionMask;
            }

            for (int i = 0; i < n; i++)
            {
                if ((mask & (1 << i)) == 0) continue;
                low[i] = pickedLow[i];
                high[i] = pickedHigh[i];
            }
            double expectedTotal = (low.Sum() + high.Sum()) / 2.0;
            var odds = BreedingTraits.PreviewOdds(hero.TraitMask, partner.TraitMask);

            double rank;
            int traitChance = -1;
            switch (purpose)
            {
                case ChildPurpose.Fight:
                case ChildPurpose.Gather:
                    rank = (Score(purpose, low, 0L) + Score(purpose, high, 0L)) / 2.0 + ExpectedTraitPoints(purpose, odds, related);
                    break;
                case ChildPurpose.Trait:
                    traitChance = 0;
                    foreach (var o in odds) if (o.Bit == traitId) traitChance = o.ChancePct;
                    // A related pair passes the trait just as often and risks a
                    // flaw, so of equal chances it goes last.
                    rank = traitChance * 1000.0 + (related ? 0 : 500) + expectedTotal;
                    break;
                default:
                    rank = expectedTotal;
                    break;
            }
            return new Pairing(hero, partner, related, rank, expectedTotal, low.Sum(), mask, low, high, traitChance);
        }

        /// <summary>
        /// Every pair the engine would accept now, best first. With a hero, only
        /// that hero's; without one, the whole family's.
        /// </summary>
        public static List<Pairing> Rank(IReadOnlyList<Person> family, IReadOnlyList<Person> newcomers, Guid? heroId,
            ChildPurpose purpose, int traitId, int ceiling, int selectable, long nowEpoch)
        {
            var found = new List<Pairing>();
            foreach (var hero in family)
            {
                if (heroId is { } only && hero.CharacterId != only) continue;
                foreach (var other in family)
                {
                    if (other.IsFemale == hero.IsFemale) continue;
                    // Without a chosen hero each couple is met twice: keep the man's turn.
                    if (heroId is null && hero.IsFemale) continue;
                    var refusal = hero.IsFemale
                        ? BreedingGateRules.CheckPair(other.Gate, hero.Gate, nowEpoch)
                        : BreedingGateRules.CheckPair(hero.Gate, other.Gate, nowEpoch);
                    if (refusal == BreedingRefusal.None) found.Add(Assess(hero, other, purpose, traitId, ceiling, selectable));
                }
                foreach (var person in newcomers)
                {
                    // A married elder is never in this list; the gate still checks sex, age and rest.
                    if (BreedingGateRules.CheckVillagerPair(hero.Gate, person.IsFemale, (byte)person.RaceId, false, nowEpoch) == BreedingRefusal.None)
                        found.Add(Assess(hero, person, purpose, traitId, ceiling, selectable));
                }
            }
            return found
                .OrderByDescending(p => p.Rank)
                .ThenByDescending(p => p.ExpectedTotal)
                .ThenByDescending(p => p.ChildFloorTotal)
                .ThenBy(p => p.IsRelated)
                .ToList();
        }

        public static WorkWorth Work(ChildPurpose purpose, int[] aptitudes, long traitMask)
            => purpose == ChildPurpose.Gather ? BloodWorth.Gather(aptitudes, traitMask) : BloodWorth.Fight(aptitudes, traitMask);

        private static double Score(ChildPurpose purpose, int[] aptitudes, long traitMask)
            => purpose == ChildPurpose.Gather ? BloodWorth.GatherScore(aptitudes, traitMask) : BloodWorth.FightScore(aptitudes, traitMask);

        private static double PickGain(ChildPurpose purpose, int index, int[] low, int[] high, int[] pickedLow, int[] pickedHigh)
        {
            double Of(int[] from, int[] with)
            {
                var v = (int[])from.Clone();
                v[index] = with[index];
                return Score(purpose, v, 0L);
            }
            return Of(low, pickedLow) + Of(high, pickedHigh) - Of(low, low) - Of(high, high);
        }

        private static double ExpectedTraitPoints(ChildPurpose purpose, IReadOnlyList<TraitOdds> odds, bool related)
        {
            var none = new int[BreedingAptitudes.Count];
            double sum = 0;
            foreach (var o in odds) sum += Score(purpose, none, 1L << o.Bit) * o.ChancePct / 100.0;
            if (related)
            {
                var flaws = TraitRegistry.OfRarity(TraitRarity.Flaw);
                sum += flaws.Average(f => Score(purpose, none, 1L << f.Bit)) * BreedingTraits.FlawPercentFor(true) / 100.0;
            }
            return sum;
        }

        /// <summary>The family and the unmarried newcomers, with everything Rank needs.</summary>
        public static async Task<(List<Person> Family, List<Person> Newcomers)> LoadAsync(FolkIdleDbContext db, long playerId)
        {
            var characters = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == playerId).ToListAsync();
            var ids = characters.ConvertAll(c => c.Id);
            var lineages = await db.CharacterLineages.AsNoTracking().Where(l => ids.Contains(l.CharacterId)).ToDictionaryAsync(l => l.CharacterId);
            var parents = await BreedingRelatedness.LoadParentsAsync(db, lineages.Values);

            var family = new List<Person>(characters.Count);
            foreach (var c in characters)
            {
                if (!lineages.TryGetValue(c.Id, out var l)) continue;
                int race = new GeneticVector(l.GeneticVector).LocusRace.Dominant;
                family.Add(new Person(c.Id, null, c.Name, c.IsFemale, race, l.GenerationIndex, l.AptitudeVector(), l.TraitMask,
                    new BreedingGateRules.Parent
                    {
                        AgePhase = c.AgePhase,
                        IsFemale = c.IsFemale,
                        RaceId = (byte)race,
                        IsLockedInEscrow = c.IsLockedInEscrow,
                        IsBreedingActive = c.IsBreedingActive,
                        BreedingCooldownEndEpoch = c.BreedingCooldownEndEpoch,
                    },
                    BreedingRelatedness.KinOf(l, parents)));
            }

            var rows = await db.VillageNewcomers.AsNoTracking().Where(v => v.PlayerId == playerId && !v.IsElder).ToListAsync();
            var newcomers = rows.ConvertAll(v => new Person(Guid.Empty, v.Id, FolkNameRegistry.ForNewcomer(v.Id, v.IsFemale), v.IsFemale,
                v.RaceId, 0, v.AptitudeVector(), v.TraitMask, default, new HashSet<Guid>()));
            return (family, newcomers);
        }
    }
}
