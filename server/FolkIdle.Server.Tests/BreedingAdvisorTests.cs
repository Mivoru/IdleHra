using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// "Whom should I pair, and for what?" (2026-12-24): the ranking per purpose,
    /// and what a person's blood is said to be worth.
    /// </summary>
    public class BreedingAdvisorTests
    {
        private const long Now = 1_900_000_000L;

        private static BreedingAdvisor.Person Kinsman(bool female, int[] aptitudes, long traits = 0, int agePhase = 1, long restingUntil = 0, params Guid[] kin)
        {
            var id = Guid.NewGuid();
            return new BreedingAdvisor.Person(id, null, id.ToString("N")[..4], female, 1, 1, aptitudes, traits,
                new BreedingGateRules.Parent { AgePhase = agePhase, IsFemale = female, RaceId = 1, IsBreedingActive = restingUntil > 0, BreedingCooldownEndEpoch = restingUntil },
                new HashSet<Guid>(kin) { id });
        }

        private static BreedingAdvisor.Person Newcomer(long id, bool female, int[] aptitudes, long traits = 0)
            => new(Guid.Empty, id, "N" + id, female, 1, 0, aptitudes, traits, default, new HashSet<Guid>());

        private static List<BreedingAdvisor.Pairing> Rank(BreedingAdvisor.Person[] family, BreedingAdvisor.Person[] newcomers,
            ChildPurpose purpose, int trait = -1, Guid? hero = null, int selectable = 1)
            => BreedingAdvisor.Rank(family, newcomers, hero, purpose, trait, 35, selectable, Now);

        [Fact]
        public void EachPurposePicksItsOwnPartner()
        {
            var hero = Kinsman(false, new[] { 10, 10, 10, 10 });
            var fighter = Newcomer(1, true, new[] { 20, 2, 18, 2 });
            var gatherer = Newcomer(2, true, new[] { 2, 20, 2, 2 });
            var allRound = Newcomer(3, true, new[] { 12, 12, 12, 19 });
            var carrier = Newcomer(4, true, new[] { 2, 2, 2, 2 }, TraitRegistry.MaskOf(TraitRegistry.HawkEye));
            var people = new[] { fighter, gatherer, allRound, carrier };

            Assert.Equal("v:3", Rank(new[] { hero }, people, ChildPurpose.Blood)[0].Partner.Key);
            Assert.Equal("v:1", Rank(new[] { hero }, people, ChildPurpose.Fight)[0].Partner.Key);
            var gather = Rank(new[] { hero }, people, ChildPurpose.Gather)[0];
            Assert.Equal("v:2", gather.Partner.Key);
            Assert.Equal(1 << BreedingAptitudes.Skill, gather.SelectionMask);

            var trait = Rank(new[] { hero }, people, ChildPurpose.Trait, TraitRegistry.HawkEye)[0];
            Assert.Equal("v:4", trait.Partner.Key);
            Assert.Equal(BreedingTraits.SingleParentPassPercent, trait.TraitChancePct);
        }

        [Fact]
        public void TheBloodPurposeIsStillTheMatchmakersOwnAnswer()
        {
            int[] hero = { 20, 18, 12, 9 }, partner = { 15, 22, 12, 30 };
            var match = BreedingMatchmaker.Score(hero, partner, 35, false, 2);
            var pair = BreedingAdvisor.Assess(Kinsman(false, hero), Newcomer(1, true, partner), ChildPurpose.Blood, -1, 35, 2);
            Assert.Equal(match.Score / 10.0, pair.ExpectedTotal);
            Assert.Equal(match.ChildFloorTotal, pair.ChildFloorTotal);
            Assert.Equal(match.SelectionMask, pair.SelectionMask);
        }

        [Fact]
        public void ALineAtItsCeilingIsStillRanked_ByItsTraits()
        {
            int[] full = { 35, 35, 35, 35 };
            var hero = Kinsman(false, full);
            var plain = Kinsman(true, full);
            var swift = Kinsman(true, full, TraitRegistry.MaskOf(TraitRegistry.BloodOfKings));
            var faint = Kinsman(true, full, TraitRegistry.MaskOf(TraitRegistry.FaintHeart));
            var family = new[] { hero, faint, plain, swift };

            var order = Rank(family, Array.Empty<BreedingAdvisor.Person>(), ChildPurpose.Fight, hero: hero.CharacterId).Select(p => p.Partner).ToList();
            Assert.Equal(new[] { swift, plain, faint }, order);
        }

        [Fact]
        public void TheBestPairSkipsWhoeverCannotMarryNow_AndNamesEachCoupleOnce()
        {
            int[] good = { 20, 20, 20, 20 }, weak = { 5, 5, 5, 5 };
            var child = Kinsman(false, good, agePhase: 0);
            var resting = Kinsman(false, good, restingUntil: Now + 60);
            var free = Kinsman(false, weak);
            var wife = Kinsman(true, weak);
            var pairs = Rank(new[] { child, resting, free, wife }, Array.Empty<BreedingAdvisor.Person>(), ChildPurpose.Blood);
            var only = Assert.Single(pairs);
            Assert.Equal(free, only.Hero);
            Assert.Equal(wife, only.Partner);
        }

        [Fact]
        public void OfTwoEqualCarriersTheStrangerComesFirst()
        {
            var shared = Guid.NewGuid();
            long hawk = TraitRegistry.MaskOf(TraitRegistry.HawkEye);
            var hero = Kinsman(false, new[] { 20, 20, 20, 20 }, kin: shared);
            var cousin = Kinsman(true, new[] { 25, 25, 25, 25 }, hawk, kin: shared);
            var stranger = Kinsman(true, new[] { 10, 10, 10, 10 }, hawk);
            var order = Rank(new[] { hero, cousin, stranger }, Array.Empty<BreedingAdvisor.Person>(), ChildPurpose.Trait, TraitRegistry.HawkEye);
            Assert.Equal(stranger, order[0].Partner);
            Assert.True(order[1].IsRelated);
            Assert.Equal(order[0].TraitChancePct, order[1].TraitChancePct);
        }

        [Fact]
        public void TheWorthOfBloodIsWhatTheTickApplies()
        {
            int[] apt = { 20, 30, 35, 16 };
            long mask = TraitRegistry.MaskOf(TraitRegistry.KeenEdge, TraitRegistry.HawkEye, TraitRegistry.GreenThumb);
            var traits = TraitTotals.From(mask);
            // +30% from Strength, then +4% on top of it, as ApplyAttack compounds them.
            Assert.Equal(135_200, BloodlineBonuses.ApplyAttack(100_000, 20, traits));
            Assert.Equal("+35.2% damage, +40.5% health, +3 crit chance", BloodWorth.Fight(apt, mask).Line);
            // Skill 30: +37% speed, and the milestone's +5 joins the trait's +5.
            Assert.Equal("+37% gathering speed, +10% gathering yield", BloodWorth.Gather(apt, mask).Line);
            Assert.Equal(ExpeditionRules.AptitudeUpgradePct(101), BloodWorth.ExpeditionPct(apt));
            Assert.StartsWith("-5% damage", BloodWorth.Fight(new int[4], TraitRegistry.MaskOf(TraitRegistry.FaintHeart)).Line);
        }

        [Fact]
        public void TenThousandPairsAreRankedInUnderTwoSeconds()
        {
            var rng = new Random(1);
            int[] Roll() => Enumerable.Range(0, 4).Select(_ => rng.Next(4, 50)).ToArray();
            var family = Enumerable.Range(0, 200).Select(i => Kinsman(i % 2 == 0, Roll(), 1L << rng.Next(0, 11))).ToArray();
            var watch = System.Diagnostics.Stopwatch.StartNew();
            var pairs = Rank(family, Array.Empty<BreedingAdvisor.Person>(), ChildPurpose.Fight, selectable: 3);
            watch.Stop();
            Assert.Equal(10_000, pairs.Count);
            Console.WriteLine($"10,000 pairs ranked in {watch.ElapsedMilliseconds} ms");
            Assert.True(watch.ElapsedMilliseconds < 2_000, $"{watch.ElapsedMilliseconds} ms");
        }
    }

    /// <summary>The load behind the advice: the same relatedness the breeding engine finds.</summary>
    [Collection("Postgres collection")]
    public class BreedingAdvisorLoadTests
    {
        private readonly PostgresTestFixture _fixture;

        public BreedingAdvisorLoadTests(PostgresTestFixture fixture) => _fixture = fixture;

        [Fact]
        public async Task TheFamilyIsLoadedWithItsKin_AndMarriedNewcomersStayOut()
        {
            const long playerId = 960_178_001L;
            Guid father = Guid.NewGuid(), mother = Guid.NewGuid(), son = Guid.NewGuid(), daughter = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                int slot = 0;
                foreach (var (id, female) in new[] { (father, false), (mother, true), (son, false), (daughter, true) })
                {
                    db.CharacterRecords.Add(new CharacterRecord { Id = id, PlayerId = playerId, Name = "P" + slot, SlotIndex = slot++, IsFemale = female, AgePhase = AgePhaseCurve.Adult, AgeTicks = AgePhaseCurve.ChildEndTicks });
                    bool born = id == son || id == daughter;
                    db.CharacterLineages.Add(new CharacterLineageRegistry { CharacterId = id, GenerationIndex = born ? 1 : 0, ParentPaternalId = born ? father : null, ParentMaternalId = born ? mother : null });
                }
                db.VillageNewcomers.Add(new VillageNewcomer { PlayerId = playerId, RaceId = 1, IsFemale = true, AptitudeStrength = 9 });
                db.VillageNewcomers.Add(new VillageNewcomer { PlayerId = playerId, RaceId = 1, IsFemale = true, IsElder = true });
                await db.SaveChangesAsync();
            }

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var (family, newcomers) = await BreedingAdvisor.LoadAsync(db, playerId);
                Assert.Equal(4, family.Count);
                Assert.Equal(9, Assert.Single(newcomers).Aptitudes[0]);

                var pairs = BreedingAdvisor.Rank(family, newcomers, null, ChildPurpose.Blood, -1, 20, 1, 1_900_000_000L);
                Assert.Equal(6, pairs.Count); // two men, each with two women of the line and one newcomer
                foreach (var p in pairs.Where(p => p.Partner.Newcomer is null))
                {
                    var a = await db.CharacterLineages.FindAsync(p.Hero.CharacterId);
                    var b = await db.CharacterLineages.FindAsync(p.Partner.CharacterId);
                    Assert.Equal(await BreedingRelatedness.AreRelatedAsync(db, a!, b!), p.IsRelated);
                }
                Assert.False(pairs.Single(p => p.Hero.CharacterId == father && p.Partner.CharacterId == mother).IsRelated);
                Assert.True(pairs.Single(p => p.Hero.CharacterId == son && p.Partner.CharacterId == daughter).IsRelated);
            }
        }
    }
}
