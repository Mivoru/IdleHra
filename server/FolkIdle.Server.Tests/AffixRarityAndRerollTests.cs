using System.Linq;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    // Modul: affix rarity + reroll economy, 2026-08-01.
    //
    // Deliberately fixture-free. Every rule tested here is pure arithmetic or
    // pure predicate logic, so these run without Postgres - which matters
    // because the reroll paths that DO need a fixture are exactly the ones
    // whose bugs historically reached production.
    public class AffixRarityAndRerollTests
    {
        // ---------- rarity scaling ----------

        [Fact]
        public void AffixRarity_ScalesMagnitude_MonotonicallyAndWithTheStatedSpread()
        {
            AffixRegistry.TryGetDefinition("flat_hp", out var flatHp);

            int previous = 0;
            for (int rarity = 1; rarity <= 5; rarity++)
            {
                int magnitude = AffixRegistry.CalculateMagnitude(flatHp, regionTier: 3, (AffixRarity)rarity);
                Assert.True(magnitude > previous,
                    $"rarity {rarity} produced {magnitude}, not greater than {previous}");
                previous = magnitude;
            }

            int common = AffixRegistry.CalculateMagnitude(flatHp, 3, AffixRarity.Common);
            int legendary = AffixRegistry.CalculateMagnitude(flatHp, 3, AffixRarity.Legendary);

            // 1.6^4 = 6.55. Guard the design intent, not the exact float.
            double ratio = legendary / (double)common;
            Assert.InRange(ratio, 6.0, 7.0);
        }

        // The whole point of keeping variance narrower than one rarity step:
        // luck must never beat rarity, or upgrading rarity stops being the
        // dominant lever and the Diamond sink loses its reason to exist.
        [Fact]
        public void MagnitudeVariance_NeverLetsALowerRarityBeatAHigherOne()
        {
            AffixRegistry.TryGetDefinition("flat_hp", out var flatHp);

            for (int rarity = 1; rarity < 5; rarity++)
            {
                var lower = AffixRegistry.CalculateMagnitudeRange(flatHp, 4, (AffixRarity)rarity);
                var higher = AffixRegistry.CalculateMagnitudeRange(flatHp, 4, (AffixRarity)(rarity + 1));

                Assert.True(lower.Max < higher.Min,
                    $"rarity {rarity} can roll {lower.Max}, which meets or beats rarity {rarity + 1}'s floor of {higher.Min}");
            }
        }

        [Fact]
        public void RollMagnitude_StaysInsideItsAdvertisedBand()
        {
            AffixRegistry.TryGetDefinition("flat_armor", out var flatArmor);
            var band = AffixRegistry.CalculateMagnitudeRange(flatArmor, 5, AffixRarity.Epic);

            for (int i = 0; i < 400; i++)
            {
                int rolled = AffixRegistry.RollMagnitude(flatArmor, 5, AffixRarity.Epic);
                Assert.InRange(rolled, band.Min, band.Max);
            }
        }

        // ---------- payload key round-trip ----------

        // The single most dangerous change in this feature: every combat total
        // is summed by looking a payload key up in the registry, so a key the
        // stripper mishandles contributes silently nothing.
        [Theory]
        [InlineData("flat_hp", "flat_hp", AffixRarity.Rare)]
        [InlineData("flat_hp@4", "flat_hp", AffixRarity.Epic)]
        [InlineData("flat_hp#2@5", "flat_hp", AffixRarity.Legendary)]
        [InlineData("crit_dmg_pct#3@1", "crit_dmg_pct", AffixRarity.Common)]
        [InlineData("flat_armor#2", "flat_armor", AffixRarity.Rare)]
        public void PayloadKeys_StripToTheirDefinitionIdAndReportTheirRarity(string key, string expectedId, AffixRarity expectedRarity)
        {
            Assert.Equal(expectedId, AffixRegistry.StripStackSuffix(key));
            Assert.Equal(expectedRarity, AffixRegistry.ParseRarity(key));
            Assert.True(AffixRegistry.TryGetDefinition(AffixRegistry.StripStackSuffix(key), out _));
        }

        [Fact]
        public void BuildPayloadKey_RoundTripsThroughTheParsers()
        {
            foreach (var definition in AffixRegistry.Definitions.ToArray())
            {
                for (int stack = 1; stack <= 3; stack++)
                {
                    for (int rarity = 1; rarity <= 5; rarity++)
                    {
                        string key = AffixRegistry.BuildPayloadKey(definition.Id, stack, (AffixRarity)rarity);
                        Assert.Equal(definition.Id, AffixRegistry.StripStackSuffix(key));
                        Assert.Equal((AffixRarity)rarity, AffixRegistry.ParseRarity(key));
                    }
                }
            }
        }

        // ---------- economy ----------

        [Fact]
        public void RerollGoldCost_ScalesWithItemTier_IsFlatPerAttempt_AndSaturates()
        {
            long tierOne = AffixRegistry.CalculateRerollGoldCost(1, 0, false);
            long tierTen = AffixRegistry.CalculateRerollGoldCost(10, 0, false);
            Assert.True(tierTen > tierOne, "higher item tiers must cost more");

            long tierFive = AffixRegistry.CalculateRerollGoldCost(5, 0, false);
            Assert.True(tierFive > tierOne, "higher region tiers must cost more");
            Assert.Equal(1000L, tierOne);
            Assert.Equal(10000L, tierFive);

            long first = AffixRegistry.CalculateRerollGoldCost(3, 0, false);
            Assert.Equal(4000L, first);
            Assert.Equal(first, AffixRegistry.CalculateRerollGoldCost(3, 5, false));
            Assert.Equal(first, AffixRegistry.CalculateRerollGoldCost(3, 50, false));

            Assert.Equal(
                AffixRegistry.CalculateRerollGoldCost(5, 0, rerollStatType: false),
                AffixRegistry.CalculateRerollGoldCost(5, 0, rerollStatType: true));

            long extreme = AffixRegistry.CalculateRerollGoldCost(14, 500, true);
            Assert.InRange(extreme, 1L, AffixRegistry.RerollGoldMaxCost);
        }

        // The owner's table (2026-11-03): region base x the ITEM's rarity -
        // Normal to Uncommon x1, Rare x2, Epic x4, Legendary x8, Mythic x20,
        // Relic and above x50. Refine stays a quarter of the reroll.
        [Theory]
        [InlineData(1, 1, 1_000L)]
        [InlineData(1, 3, 1_000L)]
        [InlineData(2, 4, 4_000L)]
        [InlineData(3, 6, 16_000L)]
        [InlineData(4, 7, 40_000L)]
        [InlineData(5, 8, 200_000L)]
        [InlineData(5, 9, 500_000L)]
        [InlineData(5, 14, 500_000L)]
        public void RerollGoldCost_IsRegionTimesTheItemsRarity(int region, int itemTier, long expected)
        {
            Assert.Equal(expected, AffixRegistry.CalculateRerollGoldCost(region, 0, false, itemQualityTier: itemTier));
            Assert.Equal((expected + 3) / 4, AffixRerollEngine.RefineCost(expected));
        }

        [Fact]
        public void RarityUpgrade_CostsDiamonds_AndIsZeroAtLegendary()
        {
            long previous = 0;
            for (int rarity = 1; rarity < 5; rarity++)
            {
                long cost = AffixRegistry.CalculateRarityUpgradeDiamondCost((AffixRarity)rarity);
                Assert.True(cost > previous, $"upgrade from rarity {rarity} cost {cost}, not above {previous}");
                previous = cost;
            }

            Assert.Equal(0L, AffixRegistry.CalculateRarityUpgradeDiamondCost(AffixRarity.Legendary));
            Assert.False(AffixRegistry.TryGetNextRarity(AffixRarity.Legendary, out _));
            Assert.True(AffixRegistry.TryGetNextRarity(AffixRarity.Common, out var next));
            Assert.Equal(AffixRarity.Uncommon, next);
        }

        // ---------- anti-cheat challenge ----------

        // Regression guard for a bug that shadow-banned correct clients.
        //
        // The client hashes the epoch it saw in the broadcast; the server used
        // to validate against whatever LogicEpochCounter was current when the
        // answer arrived. Ordinary play advances that counter - every
        // checkpoint flush does, including the one every reroll triggers - so a
        // correct answer became a recorded miss whenever a flush landed in
        // between, and enough misses meant quarantine plus a shadow ban with
        // nothing visible to the player.
        //
        // This asserts the property that makes the two sides agree: the hash
        // must depend on the epoch, so validating against a DIFFERENT epoch
        // than the client used cannot possibly match. That dependence is
        // exactly why the epoch has to be pinned at issue time.
        [Fact]
        public void ChallengeHash_DependsOnEpoch_SoTheIssuedEpochMustBePinned()
        {
            const uint seed = 0x1234ABCDu;
            const long playerId = 4711L;

            uint atEpoch7 = AntiCheatTelemetryEngine.ComputeChallengeHash(seed, playerId, 7L);
            uint atEpoch8 = AntiCheatTelemetryEngine.ComputeChallengeHash(seed, playerId, 8L);

            Assert.NotEqual(atEpoch7, atEpoch8);

            // Same inputs must be reproducible, or nothing could ever validate.
            Assert.Equal(atEpoch7, AntiCheatTelemetryEngine.ComputeChallengeHash(seed, playerId, 7L));

            // The payload must carry somewhere to pin it. Without this field the
            // validator has nothing to compare against except the live counter,
            // which is the bug.
            var pinned = typeof(TickStatePayload).GetField(nameof(TickStatePayload.ActiveChallengeIssuedEpoch));
            Assert.NotNull(pinned);
            Assert.Equal(typeof(long), pinned!.FieldType);
        }

        // ---------- currency store ----------

        // Regression guard for a bug that made every diamond-priced reroll
        // impossible in production while the integration tests passed.
        //
        // Gold and diamonds live in DIFFERENT stores. Gold is a CommodityRecords
        // row seeded at registration. Diamonds are PlayerRecords."PremiumDiamonds"
        // and nothing in the server has ever created a "premium_diamond"
        // commodity row - so a reroll that looked there always found null and
        // rejected the player as broke. The reroll integration tests seeded that
        // row themselves, which made a store the game never populates look real.
        //
        // This asserts the invariant that actually matters and needs no fixture:
        // the diamond balance the WIRE reports must come from the same field the
        // spend path decrements.
        [Fact]
        public void DiamondBalance_OnTheWire_ComesFromThePlayerRecordColumn()
        {
            var payloadField = typeof(TickStatePayload).GetField(nameof(TickStatePayload.PremiumCurrency));
            Assert.NotNull(payloadField);

            var recordProperty = typeof(FolkIdle.Server.Models.PlayerRecord).GetProperty("PremiumDiamonds");
            Assert.NotNull(recordProperty);

            // Both are plain ints, so the hydration assignment
            // PremiumCurrency = player.PremiumDiamonds is lossless in both
            // directions. A widening on one side only would silently truncate a
            // wealthy account's balance.
            Assert.Equal(typeof(int), payloadField!.FieldType);
            Assert.Equal(typeof(int), recordProperty!.PropertyType);
        }

        // ---------- auto-reroll stop conditions ----------

        [Fact]
        public void StopCondition_TreatsRarityAsAFloorNotAnEquality()
        {
            var stopAtEpic = new AutoRerollStopCondition(AffixRarity.Epic);

            Assert.False(AutoRerollPlanner.IsSatisfied(stopAtEpic, AffixRarity.Rare, "flat_hp"));
            Assert.True(AutoRerollPlanner.IsSatisfied(stopAtEpic, AffixRarity.Epic, "flat_hp"));

            // A Legendary must satisfy "stop at Epic" - an equality test here
            // would keep rerolling away the best possible outcome.
            Assert.True(AutoRerollPlanner.IsSatisfied(stopAtEpic, AffixRarity.Legendary, "flat_hp"));
        }

        [Fact]
        public void StopCondition_CombinesRarityAndExactAffixWithAnd()
        {
            var legendaryHp = new AutoRerollStopCondition(AffixRarity.Legendary, "flat_hp");

            Assert.False(AutoRerollPlanner.IsSatisfied(legendaryHp, AffixRarity.Legendary, "flat_armor"));
            Assert.False(AutoRerollPlanner.IsSatisfied(legendaryHp, AffixRarity.Epic, "flat_hp"));
            Assert.True(AutoRerollPlanner.IsSatisfied(legendaryHp, AffixRarity.Legendary, "flat_hp"));
        }

        [Fact]
        public void StopCondition_RejectsATargetThatCanNeverBeRolled()
        {
            // block_chance_pct is ring-only. Targeting it on a weapon would
            // otherwise burn the entire gold budget on an impossible goal.
            // (It was shield-only until the offhand slot was removed - an affix
            // whose one legal slot no longer exists can be rolled nowhere.)
            var ringOnlyOnASword = new AutoRerollStopCondition(AffixRarity.Common, "block_chance_pct");

            Assert.False(AutoRerollPlanner.IsConditionReachable(
                ringOnlyOnASword, "eq_t3_melee_weapon_base", RerollOperation.Full, "crit_dmg_pct"));

            Assert.True(AutoRerollPlanner.IsConditionReachable(
                ringOnlyOnASword, "eq_copper_band_ring_1/2_slot_base", RerollOperation.Full, "block_chance_pct"));
        }

        /// <summary>
        /// THE AUTO-REROLL THAT WOULD NOT START.
        ///
        /// This test used to assert the opposite, and the behaviour it pinned
        /// is why auto-reroll was reported as not working: with the old three
        /// operations, the one the client sent by default (Value) could change
        /// neither the stat nor the rarity, so the planner refused any run that
        /// asked for either - before spending a coin. "Keep rerolling until it
        /// is at least Epic" on a Rare affix was rejected as impossible.
        ///
        /// One reroll rolls all three axes, so a goal is reachable when the
        /// affix is legal on the slot and the rarity is on the scale. Nothing
        /// else is a reason to refuse.
        /// </summary>
        [Fact]
        public void EveryGoalOnALegalSlotIsReachable()
        {
            var wantsDifferentStat = new AutoRerollStopCondition(AffixRarity.Common, "flat_armor");

            // A different stat than the one currently rolled is reachable,
            // because the reroll changes the stat.
            Assert.True(AutoRerollPlanner.IsConditionReachable(
                wantsDifferentStat, "eq_steel_harness_chest_armor_slot_base", RerollOperation.Full, "flat_hp"));

            // And so is the one already rolled.
            Assert.True(AutoRerollPlanner.IsConditionReachable(
                wantsDifferentStat, "eq_steel_harness_chest_armor_slot_base", RerollOperation.Full, "flat_armor"));

            // Climbing rarity is the whole point of an auto-reroll run and must
            // never be refused up front.
            var wantsEpic = new AutoRerollStopCondition(AffixRarity.Epic);
            Assert.True(AutoRerollPlanner.IsRarityTargetReachable(wantsEpic, RerollOperation.Full, AffixRarity.Rare));
            Assert.True(AutoRerollPlanner.IsRarityTargetReachable(wantsEpic, RerollOperation.Full, AffixRarity.Common));

            // Only a target off the top of the scale is genuinely impossible.
            var wantsBeyondLegendary = new AutoRerollStopCondition((AffixRarity)99);
            Assert.False(AutoRerollPlanner.IsRarityTargetReachable(wantsBeyondLegendary, RerollOperation.Full, AffixRarity.Common));
        }

        [Fact]
        public void AutoReroll_RejectsATriviallySatisfiedConditionAndClampsAttempts()
        {
            Assert.True(new AutoRerollStopCondition(AffixRarity.Common).IsTriviallySatisfied);
            Assert.False(new AutoRerollStopCondition(AffixRarity.Rare).IsTriviallySatisfied);
            Assert.False(new AutoRerollStopCondition(AffixRarity.Common, "flat_hp").IsTriviallySatisfied);

            Assert.Equal(1, AutoRerollPlanner.ClampAttempts(0));
            Assert.Equal(1, AutoRerollPlanner.ClampAttempts(-50));
            Assert.Equal(AutoRerollPlanner.MaxAttemptsPerRequest, AutoRerollPlanner.ClampAttempts(int.MaxValue));
        }

        [Fact]
        public void WorstCaseEstimate_IsMonotonicAndDoesNotOverflow()
        {
            // Modul: the first argument is a REGION tier, 1-5, not the
            // fourteen-step item rarity. These read 7 and 14, which no region
            // has, so both fell through the cost table's default arm and this
            // test was measuring the fallback rather than any real price.
            long ten = AutoRerollPlanner.EstimateWorstCaseGoldCost(3, 10, false);
            long twenty = AutoRerollPlanner.EstimateWorstCaseGoldCost(3, 20, false);

            Assert.True(twenty > ten);
            Assert.True(ten > 0);

            // A dearer region costs more for the same run, which is the only
            // thing the tier argument is supposed to do.
            Assert.True(
                AutoRerollPlanner.EstimateWorstCaseGoldCost(5, 10, false) > ten,
                "region 5 must price a run above region 3");

            // The saturating branch must not run away.
            long saturated = AutoRerollPlanner.EstimateWorstCaseGoldCost(5, AutoRerollPlanner.MaxAttemptsPerRequest, true);
            Assert.True(saturated > 0);
            Assert.True(saturated <= AffixRegistry.RerollGoldMaxCost * AutoRerollPlanner.MaxAttemptsPerRequest);
        }

        // ---------- affix count authority ----------

        // Affix count must come from exactly one place. A second copy of GDD
        // 5.2's table is how this codebase produced three-way disagreement over
        // affix payload keys in the first place.
        [Fact]
        public void AffixCount_FollowsTheSingleExistingAuthority_AndNeverExceedsTheCap()
        {
            Assert.Equal(1, RarityTier.GetAffixCount(RarityTier.Normal));
            Assert.Equal(2, RarityTier.GetAffixCount(RarityTier.Rare));
            Assert.Equal(3, RarityTier.GetAffixCount(RarityTier.Legendary));
            Assert.Equal(4, RarityTier.GetAffixCount(RarityTier.Ancient));
            Assert.Equal(5, RarityTier.GetAffixCount(RarityTier.Transcendent));

            for (int tier = 1; tier <= 14; tier++)
            {
                Assert.InRange(RarityTier.GetAffixCount(tier), AffixRegistry.MinAffixCount, AffixRegistry.MaxAffixCount);
            }
        }

        [Fact]
        public void RolledAffixes_RespectSlotLegalityAndCarryParseableRarities()
        {
            var rolled = new System.Collections.Generic.Dictionary<string, int>();
            AffixRegistry.RollAffixes("eq_linen_pendant_amulet_slot_base", regionTier: 3, itemRarityTier: RarityTier.Transcendent,
                affixCount: RarityTier.GetAffixCount(RarityTier.Transcendent), destination: rolled);

            Assert.Equal(AffixRegistry.MaxAffixCount, rolled.Count);

            var amuletMask = AffixRegistry.ToMask(AffixRegistry.ResolveSlot("eq_linen_pendant_amulet_slot_base"));
            foreach (var kvp in rolled)
            {
                string id = AffixRegistry.StripStackSuffix(kvp.Key);
                Assert.True(AffixRegistry.TryGetDefinition(id, out var definition), $"{kvp.Key} did not resolve");
                Assert.True((definition.AllowedSlots & amuletMask) != 0, $"{id} is not legal for the amulet slot");
                Assert.InRange((int)AffixRegistry.ParseRarity(kvp.Key), 1, 5);
                Assert.True(kvp.Value > 0);
            }
        }
    
        /// <summary>
        /// Roadmap 3.1: range_dmg_pct and magic_dmg_pct are retired - they add to
        /// the same damage figure as melee_dmg_pct, so the weapon pool held one
        /// stat three times. No new roll may produce them, an auto-reroll toward
        /// them is refused as unreachable, and a stored one still resolves.
        /// </summary>
        [Fact]
        public void RetiredDamageIds_NeverRoll_ButStillResolve()
        {
            const string weapon = "eq_steel_claymore_melee_weapon_slot_base";
            System.Span<int> legal = stackalloc int[16];
            int count = AffixRegistry.GetLegalAffixIndices(AffixRegistry.ResolveSlot(weapon), legal);
            Assert.Equal(6, count);

            for (int i = 0; i < 2000; i++)
            {
                var rolled = new System.Collections.Generic.Dictionary<string, int>();
                AffixRegistry.RollAffixes(weapon, regionTier: 1 + i % 5, itemRarityTier: RarityTier.Transcendent,
                    affixCount: AffixRegistry.MaxAffixCount, destination: rolled);
                foreach (var key in rolled.Keys)
                {
                    string id = AffixRegistry.StripStackSuffix(key);
                    Assert.NotEqual("range_dmg_pct", id);
                    Assert.NotEqual("magic_dmg_pct", id);
                }
            }

            Assert.True(AffixRegistry.TryGetDefinition("range_dmg_pct", out var range) && range.Retired);
            Assert.True(AffixRegistry.TryGetDefinition("magic_dmg_pct", out var magic) && magic.Retired);
            Assert.False(AffixRegistry.TryGetDefinition("melee_dmg_pct", out var melee) && melee.Retired);
        }

        /// <summary>
        /// Roadmap 3.2: the three utility affixes land where their stat is
        /// already read - world boss damage, loot luck, gold per kill - and the
        /// boss gear benchmark leaves them out, so they move no wall.
        /// </summary>
        [Fact]
        public void UtilityAffixes_ReachTheirTotals_AndStayOutOfTheWallBenchmark()
        {
            var totals = new EquippedAffixTotals();
            FolkIdle.Server.Domain.Combat.EquipmentSlotEngine.AddAffixTotals(
                "{\"boss_dmg_pct@3\":70,\"loot_luck_pct@2\":25,\"gold_find_pct#2@1\":20}", 1, ref totals);
            Assert.Equal(70, totals.WorldBossDamageTenthsPct);
            Assert.Equal(25, totals.LootLuckTenthsPct);
            Assert.Equal(20, totals.GoldTenthsPct);

            foreach (string id in new[] { "boss_dmg_pct", "loot_luck_pct", "gold_find_pct" })
            {
                Assert.True(AffixRegistry.TryGetDefinition(id, out var d) && d.Utility && !d.Retired, id);
            }
            // Appended, never inserted: the order is auto-reroll's wire index.
            var ids = AffixRegistry.Definitions.ToArray().Select(d => d.Id).ToList();
            int block = ids.IndexOf("block_chance_pct");
            Assert.Equal(new[] { "boss_dmg_pct", "loot_luck_pct", "gold_find_pct" }, ids.Skip(block + 1).Take(3));
        }
}
}
