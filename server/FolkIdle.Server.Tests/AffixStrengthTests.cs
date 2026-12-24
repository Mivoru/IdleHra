using System;
using System.Collections.Generic;
using System.Linq;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Lifesteal and dodge by item region (AffixDefinition.StrengthPctByRegion).
    /// These pin the SHAPE the numbers were chosen for, so a re-tune that keeps
    /// the shape passes and one that loses it names what broke.
    /// </summary>
    [Collection("Static loot queues")]
    public class AffixStrengthTests
    {
        public AffixStrengthTests() => ContentRegistry.Initialize();

        private static AffixDefinition Definition(string id)
        {
            Assert.True(AffixRegistry.TryGetDefinition(id, out var definition));
            return definition;
        }

        private static string Payload(string id, int region, AffixRarity rarity)
            => $"{{\"{AffixRegistry.BuildPayloadKey(id, 9, rarity)}\":{AffixRegistry.CalculateMagnitude(Definition(id), region, rarity)}}}";

        /// <summary>A Human in the region's own Uncommon gear, mid-region, against a regular monster.</summary>
        private static HuntingProjection.FightSetup Fight(int region, string? extraAffix)
        {
            int level = (region * 20) - 5;
            RaceAttributeGrowth.GetGrowthPerLevel(RaceIds.Human, out int str, out int dex, out int con, out int lck);
            var payload = new TickStatePayload
            {
                PlayerId = 978301L, CurrentLevel = level, HighestUnlockedRegion = (byte)region, AutoEatThreshold = 50,
                STR = 50 + (str * (level - 1)), DEX = 50 + (dex * (level - 1)), CON = 50 + (con * (level - 1)), LCK = 25 + (lck * (level - 1)),
                CachedCodexDamageMultiplier = 1f, CachedCodexYieldMultiplier = 1f,
            };
            var totals = BossGearBenchmark.BuildEquippedTotals(new ReferenceLoadout(level, region, region + 4, AffixRarity.Uncommon));
            if (extraAffix != null) EquipmentSlotEngine.AddAffixTotals(extraAffix, region, ref totals);
            payload.CachedAffixTotals = totals;
            int thirdMonster = 91 + ((region - 1) * 5) + 2;
            return HuntingProjection.FightSetup.For(in payload, thirdMonster, false);
        }

        /// <summary>The share of the incoming damage that one Rare lifesteal affix heals back.</summary>
        private static double LifestealShare(int region)
        {
            var setup = Fight(region, Payload("lifesteal_pct", region, AffixRarity.Rare));
            double healed = setup.Swing.ExpectedHeal(setup.LifestealCeiling) / setup.PlayerIntervalMs;
            double incoming = setup.FarmMonsterSwing / setup.Monster.AttackIntervalMs;
            return healed / incoming;
        }

        [Fact]
        public void Lifesteal_is_worth_about_the_same_from_region_two_to_five()
        {
            double region2 = LifestealShare(2);
            for (int region = 3; region <= 5; region++)
            {
                double share = LifestealShare(region);
                Assert.True(share > region2 * 0.75 && share < region2 * 1.25,
                    FormattableString.Invariant($"region {region}: one Rare lifesteal heals {share:P1} of the damage taken, region 2 heals {region2:P1}"));
            }
        }

        [Fact]
        public void Regions_one_and_two_keep_what_they_had()
        {
            foreach (string id in new[] { "lifesteal_pct", "dodge_chance_pct" })
            {
                Assert.Equal(100, AffixRegistry.StrengthPct(id, 1));
                Assert.Equal(100, AffixRegistry.StrengthPct(id, 2));
            }
        }

        [Fact]
        public void A_later_region_never_makes_an_affix_weaker()
        {
            foreach (var definition in AffixRegistry.Definitions.ToArray())
                for (int region = 2; region <= 5; region++)
                    Assert.True(AffixRegistry.StrengthPct(definition.Id, region) >= AffixRegistry.StrengthPct(definition.Id, region - 1),
                        $"{definition.Id} is weaker on region {region} gear than on region {region - 1} gear");
        }

        /// <summary>An item rolled before the rule holds the same number and is worth more, once.</summary>
        [Fact]
        public void An_item_already_owned_is_stronger_without_being_rewritten()
        {
            const string stored = "{\"dodge_chance_pct@5\":18,\"lifesteal_pct#2@3\":11,\"flat_hp@5\":2577}";
            EquippedAffixTotals totals = default;
            EquipmentSlotEngine.AddAffixTotals(stored, 4, ref totals);

            Assert.True(totals.DodgeTenthsPct > 18);
            Assert.True(totals.LifestealTenthsPct > 11);
            Assert.Equal(2577, totals.FlatHp);
            // The tree's Guard boost scales the affix part, so it carries the same number.
            Assert.Equal(totals.DodgeTenthsPct, totals.AffixPart.DodgeTenthsPct);
            Assert.Equal(totals.LifestealTenthsPct, totals.AffixPart.LifestealTenthsPct);
        }

        /// <summary>The number a player reads on an item is the number the fight adds.</summary>
        [Fact]
        public void The_shown_number_is_the_number_the_fight_uses()
        {
            for (int region = 1; region <= 5; region++)
            {
                const string stored = "{\"dodge_chance_pct@5\":19,\"lifesteal_pct@3\":13}";
                EquippedAffixTotals totals = default;
                EquipmentSlotEngine.AddAffixTotals(stored, region, ref totals);
                Dictionary<string, int> shown = PublicProfiles.ParseAffixes(stored, region);
                Assert.Equal(totals.DodgeTenthsPct, shown["dodge_chance_pct@5"]);
                Assert.Equal(totals.LifestealTenthsPct, shown["lifesteal_pct@3"]);
            }
        }

        /// <summary>
        /// The rule the dodge numbers are bound by: gear one item rarity, or one
        /// affix rarity, short of what a boss asks for still loses its first clear.
        /// Region 5's boss has always fallen one rarity early (10 for an 11), so
        /// its line is drawn there: nothing below that may win.
        /// </summary>
        [Theory]
        [InlineData(1)]
        [InlineData(2)]
        [InlineData(3)]
        [InlineData(4)]
        [InlineData(5)]
        public void Gear_one_step_short_still_loses_the_first_clear(int region)
        {
            int boss = RaceUnlockRegistry.GetRegionBossMonsterId(region);
            int level = BossGearBenchmark.ReferenceLevelForRegion(region);
            int required = BossFirstClearRules.RequiredQualityTierFor(region);
            AffixRarity affixes = BossFirstClearRules.RequiredAffixRarityFor(region);
            int lowestWinner = region == 5 ? required - 1 : required;

            Assert.True(BossGearBenchmark.ProjectFirstClear(boss, new ReferenceLoadout(level, region, required, affixes)).PlayerWins,
                $"region {region}: the required gear loses");
            Assert.False(BossGearBenchmark.ProjectFirstClear(boss, new ReferenceLoadout(level, region, lowestWinner - 1, affixes)).PlayerWins,
                $"region {region}: gear of rarity {lowestWinner - 1} wins");
            if (affixes > AffixRarity.Common)
                Assert.False(BossGearBenchmark.ProjectFirstClear(boss, new ReferenceLoadout(level, region, required, affixes - 1)).PlayerWins,
                    $"region {region}: affixes of rarity {affixes - 1} win");
        }

        /// <summary>
        /// Boss region, gear region, set (0 none, 1 offence, 2 defence), then the
        /// lowest item rarity that wins the first clear with Common, Uncommon,
        /// Rare, Epic and Legendary affixes; 0 = no rarity wins. Projected with
        /// both affixes at 100% in every region, so it is the ladder as it stood
        /// before the strength table.
        /// </summary>
        private static readonly int[,] LadderBefore =
        {
            { 1, 1, 0, 4, 4, 3, 1, 1 },
            { 1, 1, 1, 4, 4, 3, 1, 1 },
            { 1, 1, 2, 3, 2, 1, 1, 1 },
            { 2, 2, 0, 8, 4, 4, 4, 4 },
            { 2, 2, 1, 8, 4, 4, 4, 4 },
            { 2, 2, 2, 4, 4, 4, 4, 3 },
            { 2, 1, 0, 0, 0, 0, 10, 7 },
            { 2, 1, 1, 0, 0, 0, 10, 7 },
            { 2, 1, 2, 0, 12, 8, 6, 4 },
            { 3, 3, 0, 0, 12, 8, 4, 4 },
            { 3, 3, 1, 0, 12, 8, 4, 4 },
            { 3, 3, 2, 8, 6, 4, 4, 4 },
            { 3, 2, 0, 0, 0, 0, 0, 13 },
            { 3, 2, 1, 0, 0, 0, 0, 13 },
            { 3, 2, 2, 0, 0, 0, 10, 7 },
            { 4, 4, 0, 0, 0, 13, 10, 4 },
            { 4, 4, 1, 0, 0, 13, 10, 4 },
            { 4, 4, 2, 13, 10, 8, 5, 4 },
            { 4, 3, 0, 0, 0, 0, 0, 0 },
            { 4, 3, 1, 0, 0, 0, 0, 0 },
            { 4, 3, 2, 0, 0, 0, 0, 13 },
            { 5, 5, 0, 0, 0, 0, 13, 10 },
            { 5, 5, 1, 0, 0, 0, 13, 10 },
            { 5, 5, 2, 0, 0, 13, 9, 5 },
            { 5, 4, 0, 0, 0, 0, 0, 0 },
            { 5, 4, 1, 0, 0, 0, 0, 0 },
            { 5, 4, 2, 0, 0, 0, 0, 0 },
        };

        /// <summary>
        /// No gear, matching its boss's requirement or not, wins a first clear at
        /// a lower rarity than before, and none needs a higher one. A deliberate
        /// re-tune of the walls replaces the table; a strength number must not.
        /// </summary>
        [Fact]
        public void No_first_clear_falls_earlier_or_later_than_before()
        {
            for (int row = 0; row < LadderBefore.GetLength(0); row++)
            {
                int region = LadderBefore[row, 0], gearRegion = LadderBefore[row, 1], set = LadderBefore[row, 2];
                int boss = RaceUnlockRegistry.GetRegionBossMonsterId(region);
                for (int affix = 1; affix <= 5; affix++)
                {
                    int lowest = 0;
                    for (int quality = 1; quality <= RarityTier.Transcendent && lowest == 0; quality++)
                    {
                        int piece = set == 0 ? 0 : EquippedSetIds.Pack(((gearRegion - 1) * 2) + set, quality);
                        var sets = new EquippedSetIds { Helmet = piece, Chest = piece, Gloves = piece, Leggings = piece, Boots = piece };
                        var gear = new ReferenceLoadout(BossGearBenchmark.ReferenceLevelForRegion(region), gearRegion, quality, (AffixRarity)affix, sets);
                        if (BossGearBenchmark.ProjectFirstClear(boss, gear).PlayerWins) lowest = quality;
                    }
                    Assert.True(lowest == LadderBefore[row, 2 + affix],
                        $"region {region} boss, region {gearRegion} gear, set {set}, {(AffixRarity)affix} affixes: lowest winning rarity {lowest}, was {LadderBefore[row, 2 + affix]}");
                }
            }
        }
    }
}
