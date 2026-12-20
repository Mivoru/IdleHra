using System;
using System.Collections.Generic;
using System.Linq;

namespace FolkIdle.Server.Engine
{
    public readonly record struct TraitOdds(int Bit, int ChancePct, string Source);

    /// <summary>A rarity draw's weights: common, rare, legendary.</summary>
    public readonly record struct RarityWeights(int Common, int Rare, int Legendary)
    {
        public int For(TraitRarity rarity) => rarity switch
        {
            TraitRarity.Common => Common,
            TraitRarity.Rare => Rare,
            TraitRarity.Legendary => Legendary,
            _ => 0,
        };
    }

    /// <summary>
    /// Where one trait can come from, read off the same constants the rolls use.
    /// NewcomerMinInnLevel is 0 when any Inn can bring it, and meaningless when
    /// Newcomer is false.
    /// </summary>
    public sealed record TraitSource(
        int TraitId, bool Parent, bool Mutation, bool EpicChild, bool Newcomer, int NewcomerMinInnLevel, bool RelatedPair);

    /// <summary>
    /// How traits pass from parents to a child, and what a newcomer brings.
    /// See docs/superpowers/specs/2026-09-13-breeding-traits-design.md section 4.
    ///
    /// PURE AND STATIC, and every roll comes from the Random passed in - so each
    /// rule is a millisecond test, and a test can script the dice exactly.
    /// </summary>
    public static class BreedingTraits
    {
        public const int SingleParentPassPercent = 50;
        public const int BothParentsPassPercent = 90;
        public const int RelatedFlawPercent = 60;
        public const int BaseMutationPercent = 4;
        public const int MutationPercentPerGroundsLevel = 1;
        public const int NewcomerBasePercent = 20;
        public const int NewcomerPercentPerInnLevel = 3;
        public const int NewcomerCapPercent = 50;
        public const int NewcomerFlawPercent = 15;
        public const int LegendaryInnLevel = 6;

        // Modul: BLOOD GOALS (2026-12-20). The rarity weights used to be inline
        // literals in Inherit and RollNewcomerTrait. They are named here so that
        // SourcesOf (the "how to get it" line on the Family tab) reads the very
        // numbers the rolls use: a client table saying "a Legendary needs Inn 6"
        // would be a second copy of this file. Values unchanged;
        // BloodGoalsTests pins every roll against the pre-refactor code.
        public static readonly RarityWeights MutationWeights = new(70, 25, 5);
        public static readonly RarityWeights EpicChildWeights = new(0, 80, 20);
        public static readonly RarityWeights NewcomerWeights = new(75, 25, 0);
        public static readonly RarityWeights NewcomerWeightsFromLegendaryInn = new(60, 32, 8);

        public static int MutationPercentFor(int groundsLevel)
            => BaseMutationPercent + Math.Max(0, groundsLevel) * MutationPercentPerGroundsLevel;

        public static int NewcomerTraitPercentFor(int innLevel)
            => Math.Min(NewcomerCapPercent, NewcomerBasePercent + Math.Max(0, innLevel) * NewcomerPercentPerInnLevel);

        public static int FlawPercentFor(bool isRelated) => isRelated ? RelatedFlawPercent : 0;

        /// <summary>
        /// A child's traits: inherit, then a related pair's flaw, then a mutation,
        /// then the epic guarantee, then the cap of three.
        /// </summary>
        public static long Inherit(long fatherMask, long motherMask, bool isRelated, bool isEpic, int groundsLevel, Random rng)
        {
            var candidates = new List<(int Bit, bool IsNew)>();

            foreach (int bit in TraitRegistry.BitsOf(fatherMask | motherMask))
            {
                bool both = TraitRegistry.Has(fatherMask, bit) && TraitRegistry.Has(motherMask, bit);
                if (rng.Next(100) < (both ? BothParentsPassPercent : SingleParentPassPercent))
                {
                    candidates.Add((bit, false));
                }
            }

            if (isRelated && rng.Next(100) < RelatedFlawPercent)
            {
                AddRandom(candidates, TraitRegistry.OfRarity(TraitRarity.Flaw), rng);
            }

            if (rng.Next(100) < MutationPercentFor(groundsLevel))
            {
                AddRandom(candidates, PoolByWeight(rng, MutationWeights), rng);
            }

            if (isEpic)
            {
                AddRandom(candidates, PoolByWeight(rng, EpicChildWeights), rng);
            }

            return Cap(candidates, rng);
        }

        /// <summary>Zero or one trait for somebody arriving at the Inn.</summary>
        public static long RollNewcomerTrait(int innLevel, Random rng)
        {
            if (rng.Next(100) >= NewcomerTraitPercentFor(innLevel)) return 0L;

            IReadOnlyList<TraitDefinition> pool = rng.Next(100) < NewcomerFlawPercent
                ? TraitRegistry.OfRarity(TraitRarity.Flaw)
                : innLevel >= LegendaryInnLevel
                    ? PoolByWeight(rng, NewcomerWeightsFromLegendaryInn)
                    : PoolByWeight(rng, NewcomerWeights);

            return 1L << pool[rng.Next(pool.Count)].Bit;
        }

        /// <summary>What each trait in the pair passes with - exact, not sampled.</summary>
        public static IReadOnlyList<TraitOdds> PreviewOdds(long heroMask, long partnerMask)
        {
            var odds = new List<TraitOdds>();
            foreach (int bit in TraitRegistry.BitsOf(heroMask | partnerMask))
            {
                bool hero = TraitRegistry.Has(heroMask, bit);
                bool partner = TraitRegistry.Has(partnerMask, bit);
                odds.Add(hero && partner
                    ? new TraitOdds(bit, BothParentsPassPercent, "both")
                    : new TraitOdds(bit, SingleParentPassPercent, hero ? "hero" : "partner"));
            }
            return odds;
        }

        /// <summary>
        /// Where a trait can come from. A parent passes any trait they carry
        /// (Inherit walks every bit, flaws included); a mutation, an epic child
        /// and a newcomer draw by rarity, so a rarity with weight 0 never comes
        /// that way; a flaw also comes from a related pair or a newcomer's flaw
        /// roll. No percentages: the exact odds of a chosen pair are
        /// PreviewOdds' answer.
        /// </summary>
        public static TraitSource SourcesOf(TraitDefinition trait)
        {
            bool flaw = trait.Rarity == TraitRarity.Flaw;
            bool newcomerAnyInn = flaw ? NewcomerFlawPercent > 0 : NewcomerWeights.For(trait.Rarity) > 0;
            bool newcomerFromInn = !flaw && NewcomerWeightsFromLegendaryInn.For(trait.Rarity) > 0;
            return new TraitSource(
                TraitId: trait.Bit,
                Parent: true,
                Mutation: !flaw && MutationWeights.For(trait.Rarity) > 0,
                EpicChild: !flaw && EpicChildWeights.For(trait.Rarity) > 0,
                Newcomer: newcomerAnyInn || newcomerFromInn,
                NewcomerMinInnLevel: newcomerAnyInn ? 0 : newcomerFromInn ? LegendaryInnLevel : 0,
                RelatedPair: flaw && RelatedFlawPercent > 0);
        }

        /// <summary>SourcesOf for every trait in the registry, in bit order.</summary>
        public static IReadOnlyList<TraitSource> AllSources()
            => TraitRegistry.All.OrderBy(t => t.Bit).Select(SourcesOf).ToList();

        private static IReadOnlyList<TraitDefinition> PoolByWeight(Random rng, RarityWeights w)
        {
            int roll = rng.Next(w.Common + w.Rare + w.Legendary);
            TraitRarity rarity = roll < w.Common ? TraitRarity.Common
                : roll < w.Common + w.Rare ? TraitRarity.Rare
                : TraitRarity.Legendary;
            return TraitRegistry.OfRarity(rarity);
        }

        private static void AddRandom(List<(int Bit, bool IsNew)> candidates, IReadOnlyList<TraitDefinition> pool, Random rng)
        {
            var open = pool.Where(t => !candidates.Any(c => c.Bit == t.Bit)).ToList();
            if (open.Count == 0) return;
            candidates.Add((open[rng.Next(open.Count)].Bit, true));
        }

        /// <summary>
        /// Flaws always stay - the way out of a flaw is breeding it out, never the
        /// cap. Then rarity; a NEW trait only displaces an inherited one it
        /// outranks, and inherited ties are a coin flip.
        /// </summary>
        private static long Cap(List<(int Bit, bool IsNew)> candidates, Random rng)
        {
            long mask = 0L;
            int count = 0;

            // Modul: every Flaw candidate is added before the cap check below
            // even runs, with no cap of its own on this loop. Safe only because
            // TraitRegistry.OfRarity(Flaw).Count == TraitRegistry.MaxTraitsPerCharacter
            // (3 == 3) - a child can never actually be offered more flaw
            // candidates than the cap allows, since there are only three flaws
            // in existence. Adding a fourth Flaw trait to the registry would
            // silently break that; BreedingTraitsTests/NoChildEverCarriesMoreThanThree
            // would catch the resulting overshoot, but this loop would not.
            foreach (var c in candidates.Where(c => TraitRegistry.IsFlaw(c.Bit)))
            {
                mask |= 1L << c.Bit;
                count++;
            }

            var ranked = candidates
                .Where(c => !TraitRegistry.IsFlaw(c.Bit))
                .Select(c =>
                {
                    TraitRegistry.TryGet(c.Bit, out var def);
                    int key = (int)def.Rarity * 4 + (c.IsNew ? 0 : 2) + rng.Next(2);
                    return (c.Bit, Key: key);
                })
                .ToList()
                .OrderByDescending(c => c.Key);

            foreach (var c in ranked)
            {
                if (count >= TraitRegistry.MaxTraitsPerCharacter) break;
                mask |= 1L << c.Bit;
                count++;
            }

            return mask;
        }
    }
}
