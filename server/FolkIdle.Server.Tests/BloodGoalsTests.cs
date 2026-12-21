using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Blood goals (2026-12-20): the family summary's carried traits and the
    /// per-trait sources, plus a golden pin proving the refactor of
    /// BreedingTraits' weights into named constants changed no roll.
    /// </summary>
    public class BloodGoalsTests
    {
        /// <summary>
        /// Every roll of Inherit and RollNewcomerTrait for fixed seeds, folded
        /// into one string. Pinned from the code BEFORE the weights became named
        /// constants: if this moves, a breeding outcome moved.
        /// </summary>
        private static string RollFingerprint()
        {
            var sb = new StringBuilder();
            long[] masks = { 0L, 1L << 0, (1L << 1) | (1L << 4), (1L << 8) | (1L << 9), (1L << 16), (1L << 2) | (1L << 5) | (1L << 9) };
            for (int seed = 0; seed < 120; seed++)
            {
                var rng = new Random(seed);
                foreach (long father in masks)
                foreach (long mother in masks)
                {
                    sb.Append(BreedingTraits.Inherit(father, mother, seed % 3 == 0, seed % 5 == 0, seed % 11, rng)).Append(',');
                }
                for (int inn = 0; inn <= 12; inn++) sb.Append(BreedingTraits.RollNewcomerTrait(inn, rng)).Append(';');
            }
            // A short, stable digest of the long string.
            ulong h = 1469598103934665603UL;
            foreach (char c in sb.ToString()) { h ^= c; h *= 1099511628211UL; }
            return h.ToString("x16");
        }

        [Fact]
        public void BreedingRollsAreUnchangedByTheSourcesRefactor()
        {
            Assert.Equal(GoldenFingerprint, RollFingerprint());
        }

        private const string GoldenFingerprint = "55dce1ccc5f34373";

        private static TraitDefinition First(TraitRarity rarity) => TraitRegistry.OfRarity(rarity)[0];

        [Fact]
        public void EveryRarityNamesItsSources()
        {
            var common = BreedingTraits.SourcesOf(First(TraitRarity.Common));
            Assert.True(common.Parent && common.Mutation && !common.EpicChild && common.Newcomer && !common.RelatedPair);
            Assert.Equal(0, common.NewcomerMinInnLevel);

            var rare = BreedingTraits.SourcesOf(First(TraitRarity.Rare));
            Assert.True(rare.Parent && rare.Mutation && rare.EpicChild && rare.Newcomer && !rare.RelatedPair);
            Assert.Equal(0, rare.NewcomerMinInnLevel);

            var legendary = BreedingTraits.SourcesOf(First(TraitRarity.Legendary));
            Assert.True(legendary.Parent && legendary.Mutation && legendary.EpicChild && legendary.Newcomer && !legendary.RelatedPair);
            Assert.Equal(BreedingTraits.LegendaryInnLevel, legendary.NewcomerMinInnLevel);
            Assert.Equal(6, legendary.NewcomerMinInnLevel);

            var flaw = BreedingTraits.SourcesOf(First(TraitRarity.Flaw));
            Assert.True(flaw.Parent && !flaw.Mutation && !flaw.EpicChild && flaw.Newcomer && flaw.RelatedPair);
        }

        [Fact]
        public void AllSourcesCoversTheFourteenTraitsInBitOrder()
        {
            var all = BreedingTraits.AllSources();
            Assert.Equal(14, all.Count);
            Assert.Equal(TraitRegistry.All.Select(t => t.Bit).OrderBy(b => b), all.Select(s => s.TraitId));
        }

        /// <summary>
        /// The guard against drift: what the dice actually produce must match
        /// what SourcesOf claims. A mutation at 100 % (Grounds 96) yields exactly
        /// the traits marked Mutation; a newcomer yields exactly those marked
        /// Newcomer at that Inn level.
        /// </summary>
        [Fact]
        public void TheRollsProduceExactlyTheClaimedSources()
        {
            var rng = new Random(20261220);
            var mutated = new HashSet<int>();
            for (int i = 0; i < 20000; i++)
                foreach (int bit in TraitRegistry.BitsOf(BreedingTraits.Inherit(0L, 0L, false, false, 96, rng))) mutated.Add(bit);
            var claimedMutation = BreedingTraits.AllSources().Where(s => s.Mutation).Select(s => s.TraitId).ToHashSet();
            Assert.True(claimedMutation.SetEquals(mutated), $"mutation claims {string.Join(",", claimedMutation.OrderBy(b => b))} rolls {string.Join(",", mutated.OrderBy(b => b))}");

            foreach (int inn in new[] { 0, BreedingTraits.LegendaryInnLevel - 1, BreedingTraits.LegendaryInnLevel, 10 })
            {
                var arrived = new HashSet<int>();
                for (int i = 0; i < 40000; i++)
                    foreach (int bit in TraitRegistry.BitsOf(BreedingTraits.RollNewcomerTrait(inn, rng))) arrived.Add(bit);
                var claimed = BreedingTraits.AllSources().Where(s => s.Newcomer && s.NewcomerMinInnLevel <= inn).Select(s => s.TraitId).ToHashSet();
                Assert.True(claimed.SetEquals(arrived), $"inn {inn}: claims {string.Join(",", claimed.OrderBy(b => b))} rolls {string.Join(",", arrived.OrderBy(b => b))}");
            }
        }

        private static FamilyTree.FamilyNode Member(long? mask, bool? epic = null) => new()
        {
            Key = FamilyTree.MemberKey(Guid.NewGuid()),
            Kind = FamilyTree.KindMember,
            Status = FamilyTree.StatusRemembered,
            TraitMask = mask,
            IsEpicMutation = epic,
        };

        private static FamilyTree.Graph GraphOf(params FamilyTree.FamilyNode[] nodes)
        {
            var graph = new FamilyTree.Graph();
            foreach (var n in nodes)
            {
                graph.Nodes[n.Key] = n;
                if (n.Kind == FamilyTree.KindMember) graph.Members.Add(n);
            }
            return graph;
        }

        [Fact]
        public void TheSummaryFoldsEveryMembersTraitsAndTheEpicForm()
        {
            int flawBit = TraitRegistry.OfRarity(TraitRarity.Flaw)[0].Bit;
            var newcomer = new FamilyTree.FamilyNode { Key = FamilyTree.NewcomerKey(7), Kind = FamilyTree.KindNewcomer, TraitMask = 1L << 3 };
            var summary = FamilyTree.Summary(GraphOf(
                Member(1L << 0),
                Member((1L << 1) | (1L << flawBit)),
                Member(null),
                Member(1L << 0, epic: true),
                newcomer));

            Assert.Equal((1L << 0) | (1L << 1) | (1L << flawBit), summary.CarriedTraitMask);
            Assert.True(flawBit >= 16, "flaws sit at bit 16 and up, past what a 16-bit assumption would keep");
            Assert.True(summary.CarriedEpic);
            Assert.Equal(14, summary.TraitSources.Count);
        }

        [Fact]
        public void ANewcomersTraitIsNotTheFamilysAndAnEmptyFamilyCarriesNothing()
        {
            var newcomer = new FamilyTree.FamilyNode { Key = FamilyTree.NewcomerKey(9), Kind = FamilyTree.KindNewcomer, TraitMask = 1L << 3, IsEpicMutation = true };
            var withNewcomerOnly = FamilyTree.Summary(GraphOf(Member(0L), newcomer));
            Assert.Equal(0L, withNewcomerOnly.CarriedTraitMask);
            Assert.False(withNewcomerOnly.CarriedEpic);

            var empty = FamilyTree.Summary(new FamilyTree.Graph());
            Assert.Equal(0L, empty.CarriedTraitMask);
            Assert.False(empty.CarriedEpic);
            Assert.Equal(14, empty.TraitSources.Count);
        }

        [Fact]
        public void TheSummaryJsonCarriesTheNewFieldsByName()
        {
            var json = System.Text.Json.JsonSerializer.Serialize(FamilyTree.Summary(GraphOf(Member(1L << 2, epic: true))));
            Assert.Contains("\"CarriedTraitMask\":4", json);
            Assert.Contains("\"CarriedEpic\":true", json);
            Assert.Contains("\"TraitSources\":[{\"TraitId\":0,", json);
            Assert.Contains("\"NewcomerMinInnLevel\":6", json);
        }

        /// <summary>
        /// A veteran family: thousands of members, one summary. The fold is a
        /// single pass, so it answers in well under the request budget and sees
        /// a trait carried by one member in the middle of the pile.
        /// </summary>
        [Fact]
        public void AVeryLargeFamilyFoldsInOnePass()
        {
            var nodes = new List<FamilyTree.FamilyNode>();
            for (int i = 0; i < 20000; i++) nodes.Add(Member(i % 2 == 0 ? 1L << (i % 4) : 0L));
            nodes[12345] = Member(1L << 10, epic: true);
            var graph = GraphOf(nodes.ToArray());
            var watch = System.Diagnostics.Stopwatch.StartNew();
            var summary = FamilyTree.Summary(graph);
            watch.Stop();
            Assert.Equal((1L << 0) | (1L << 2) | (1L << 10), summary.CarriedTraitMask);
            Assert.True(summary.CarriedEpic);
            Assert.True(watch.ElapsedMilliseconds < 2000, $"{watch.ElapsedMilliseconds} ms for 20000 members");
        }
    }
}
