using System;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Domain.Combat
{
    /// <summary>What the first win over an unbeaten region boss looks like from here.</summary>
    public enum FirstWinOutlook : byte
    {
        /// <summary>Not an unbeaten region boss, or no swing can hurt it.</summary>
        None = 0,

        /// <summary>The character wins that one fight on the larder it holds, bad luck included.</summary>
        Likely = 1,

        /// <summary>The larder empties first; with enough food the fight is won.</summary>
        FoodRunsOut = 2,

        /// <summary>Lost, or too close to promise, however much food is held.</summary>
        Unlikely = 3,
    }

    /// <summary>What one monster is worth to this character, per the advisor.</summary>
    public readonly struct HuntingEstimate
    {
        public int MonsterId { get; init; }

        /// <summary>False when no swing can hurt it - every other field is then 0.</summary>
        public bool CanDamage { get; init; }

        /// <summary>The expected seconds a kill takes, and an 80% band around it.</summary>
        public double SecondsPerKill { get; init; }
        public double SecondsPerKillLow { get; init; }
        public double SecondsPerKillHigh { get; init; }

        public long XpPerHour { get; init; }
        public long GoldPerHour { get; init; }

        /// <summary>
        /// Survives an hour of back-to-back fights, eating from the larder the
        /// character actually holds. A death ends the activity on the live
        /// tick, so this is the difference between farming and a death card.
        /// </summary>
        public bool SurvivesWithFood { get; init; }

        /// <summary>The same hour with an empty larder.</summary>
        public bool SurvivesWithoutFood { get; init; }

        /// <summary>How many kills an empty larder lasts, when it does not last the hour.</summary>
        public int KillsBeforeDeathWithoutFood { get; init; }

        /// <summary>Bites the larder spends in that hour (0 when no food is needed).</summary>
        public double FoodPerHour { get; init; }

        /// <summary>
        /// Seconds until auto-eat finds this larder empty, when that is what
        /// ends the hour; 0 when the food lasts, or when the fight is lost with
        /// food still in it. "Dies within the hour" was one sentence for two
        /// different futures, and the common one is this.
        /// </summary>
        public int FoodLastsSeconds { get; init; }

        /// <summary>
        /// The out-of-food order would send the character fishing at that point
        /// (AutomationRules.CanGoFishing), so an empty larder ends the fight and
        /// not the character. Every new account starts with that order.
        /// </summary>
        public bool FishesWhenFoodRunsOut { get; init; }

        /// <summary>
        /// The ONE fight that opens the next region, apart from the hour every
        /// other field describes. Bots stood in front of a boss they beat in a
        /// minute because the hour said the food would run out (2026-12-22).
        /// </summary>
        public FirstWinOutlook FirstWin { get; init; }

        /// <summary>How long that fight takes when it runs badly (nine in ten end sooner); 0 when not won.</summary>
        public int FirstWinSeconds { get; init; }
    }

    /// <summary>
    /// Task 78: the hunting advisor. For one monster, what this character's
    /// kills take, pay and cost, projected from the live payload. Also the
    /// fight the OFFLINE projection runs (OfflineSimulationEngine.ProjectCombat):
    /// one expected-value model of RunCombatTick, two callers.
    /// </summary>
    /// <remarks>
    /// Modul: A TICK SIMULATION OF EXPECTED VALUES, NOT A THIRD DAMAGE MODEL.
    /// Every figure comes from the functions the live tick itself calls -
    /// SimulationEngine.LiveCombatStats, EffectiveMaxMilliHpFor,
    /// EffectiveMilliAttackFor, LiveAttackIntervalMs, LiveCritChancePct,
    /// LiveCritMultiplier, LiveKillXpMultiplierPct, HasCrossedInterval,
    /// ExpectedMonsterMilliDamagePerSwing; CombatDamageModel.Mitigate and
    /// HitChance; BossFirstClearRules; FoodRegistry; CombatGoldReward. The swing
    /// timing, the order inside a tick (regen, player, monster, auto-eat, death,
    /// kill) and the reset of the swing clock on respawn are RunCombatTick's.
    /// Each roll is replaced by its expectation - or, for how many swings a
    /// fight takes, by its exact distribution (SwingsToKill) - so the answer is
    /// deterministic. HuntingProjectionTests and OfflineCombatParityTests run
    /// the REAL RunCombatTick against it and fail if they drift.
    ///
    /// Left out of the ADVISOR, each on purpose: the food buff's regen and
    /// Death Ward (both timed consumables - an estimate is about standing
    /// gear). The offline projection includes both, because they are what the
    /// live tick would have done in that window. Left out of both: Last Stand
    /// (the tick reads it only at the top of a tick with the bar already at or
    /// below zero, which the death branch at the bottom of the previous tick
    /// never leaves - in practice only a session's very first tick) and
    /// Thunderer (armed only on a session's first spawn, never on a respawn).
    /// </remarks>
    public static class HuntingProjection
    {
        private const int TickMs = 100;
        public const int HorizonTicks = 60 * 60 * 1000 / TickMs;

        /// <summary>z for an 80% two-sided band.</summary>
        private const double BandZ = 1.2816;

        public static HuntingEstimate Project(
            in TickStatePayload payload, int monsterId, int globalXpMultiplier, int activeGlobalEventId)
        {
            if (monsterId < 1 || monsterId > ContentRegistry.Monsters.Length)
            {
                return new HuntingEstimate { MonsterId = monsterId };
            }

            // The advisor prices standing gear: no timed consumables (see remarks).
            var setup = FightSetup.For(in payload, monsterId, timedEffects: false);
            if (!setup.CanDamage)
            {
                return new HuntingEstimate { MonsterId = monsterId };
            }

            var withFood = FightState.FullBar(in payload, in setup, withFood: true);
            Advance(ref withFood, in setup, HorizonTicks);
            var noFood = FightState.FullBar(in payload, in setup, withFood: false);
            Advance(ref noFood, in setup, HorizonTicks);

            // Seconds per kill: the cycle the simulation measured, and a band
            // from the swing count's spread (hit, crit and Double Strike rolls).
            // Swings to kill ~ HP/mean with standard deviation sqrt(n)*sd/mean.
            PlayerSwing swing = setup.Swing;
            int playerIntervalMs = setup.PlayerIntervalMs;
            double swings = setup.FarmMilliHp / swing.Mean;
            double swingSd = Math.Sqrt(Math.Max(1.0, swings)) * swing.StdDev / swing.Mean;
            double lowSwings = Math.Max(1.0, Math.Ceiling(swings - (BandZ * swingSd)));
            double highSwings = Math.Max(lowSwings, Math.Ceiling(swings + (BandZ * swingSd)));
            double secondsPerKill = withFood.Kills > 0
                ? withFood.Ticks * TickMs / 1000.0 / withFood.Kills
                : Math.Ceiling(swings) * playerIntervalMs / 1000.0;

            double killsPerHour = 3600.0 / secondsPerKill;

            MonsterDefinition monster = setup.Monster;
            long xpPerKill = XpPerKill(in payload, in monster, globalXpMultiplier, activeGlobalEventId);
            long goldPerKill = CombatGoldReward.PerKill(in payload, in monster, setup.Stats.GoldAcquisitionMultiplierPct);
            var (firstWin, firstWinSeconds) = ProjectFirstWin(in payload, in setup);

            return new HuntingEstimate
            {
                MonsterId = monsterId,
                CanDamage = true,
                SecondsPerKill = secondsPerKill,
                SecondsPerKillLow = Math.Min(secondsPerKill, lowSwings * playerIntervalMs / 1000.0),
                SecondsPerKillHigh = Math.Max(secondsPerKill, highSwings * playerIntervalMs / 1000.0),
                XpPerHour = (long)(killsPerHour * xpPerKill),
                GoldPerHour = (long)(killsPerHour * goldPerKill),
                SurvivesWithFood = !withFood.Died && (!noFood.Died || !CritBeatsAutoEat(in payload, in setup)),
                SurvivesWithoutFood = !noFood.Died,
                KillsBeforeDeathWithoutFood = noFood.Died ? (int)noFood.Kills : 0,
                // Bites and rations both leave the larder.
                FoodPerHour = withFood.Died
                    ? (withFood.Bites + withFood.Rations) * (3600.0 / Math.Max(1.0, withFood.Ticks * TickMs / 1000.0))
                    : withFood.Bites + withFood.Rations,
                FoodLastsSeconds = withFood.Died && withFood.StarvedAtTick > 0
                    ? (int)Math.Max(1L, withFood.StarvedAtTick * TickMs / 1000)
                    : 0,
                FishesWhenFoodRunsOut = AutomationRules.CanGoFishing(in payload, out _),
                FirstWin = firstWin,
                FirstWinSeconds = firstWinSeconds,
            };
        }

        /// <summary>
        /// Whether the character survives this fight for as long as the larder
        /// feeds it, and the larder feeds it for at least
        /// <paramref name="worthTicks"/>. What the fishing order asks before it
        /// goes back: an empty larder is not a death to it, because it leaves
        /// for the water again. A boss not yet beaten must be a likely win.
        /// </summary>
        internal static bool HoldsWhileFed(in TickStatePayload payload, int monsterId, int worthTicks)
        {
            var setup = FightSetup.For(in payload, monsterId, timedEffects: false);
            if (!setup.CanDamage) return false;
            if (BossFirstClearRules.IsFirstClearPending(payload.DefeatedRegionBossMask, monsterId)
                && ProjectFirstWin(in payload, in setup).Outlook != FirstWinOutlook.Likely) return false;

            var fed = FightState.FullBar(in payload, in setup, withFood: true);
            fed.StopWhenStarved = true;
            Advance(ref fed, in setup, HorizonTicks);
            if (fed.Died || (fed.Starved && fed.Ticks < worthTicks)) return false;
            if (!CritBeatsAutoEat(in payload, in setup)) return true;

            // The crit rule is about fights that need food (see its remarks).
            var unfed = FightState.FullBar(in payload, in setup, withFood: false);
            Advance(ref unfed, in setup, HorizonTicks);
            return !unfed.Died;
        }

        /// <summary>
        /// How long the larder feeds this fight, in seconds: until the slots are
        /// empty, the character falls, or the hour is over. Falls is true when it
        /// loses with food still there, or cannot hurt the monster at all.
        /// </summary>
        internal static (int Seconds, bool Falls) HowLongFed(in TickStatePayload payload, int monsterId)
        {
            var setup = FightSetup.For(in payload, monsterId, timedEffects: false);
            if (!setup.CanDamage) return (0, true);
            var fed = FightState.FullBar(in payload, in setup, withFood: true);
            fed.StopWhenStarved = true;
            Advance(ref fed, in setup, HorizonTicks);
            return ((int)(fed.Ticks * TickMs / 1000), fed.Died && !fed.Starved);
        }

        /// <summary>A promise needs a margin: the monster is priced this much above its mean swing.</summary>
        private const double FirstWinMonsterMargin = 1.15;

        /// <summary>
        /// The first-clear fight alone, from a full bar, at the unlucky end of
        /// the player's rolls (the 90th percentile of swings) and with the boss
        /// hitting a little above its mean.
        /// </summary>
        private static (FirstWinOutlook Outlook, int Seconds) ProjectFirstWin(in TickStatePayload payload, in FightSetup setup)
        {
            if (!BossFirstClearRules.IsFirstClearPending(payload.DefeatedRegionBossMask, setup.Monster.Id))
                return (FirstWinOutlook.None, 0);

            FightSetup hard = setup with { FirstClearMonsterSwing = setup.FirstClearMonsterSwing * FirstWinMonsterMargin };
            int swings = setup.FirstClearKill?.AtQuantile(0.9) ?? UnluckySwings(setup.ThornsFirstClearMilliHp, setup.Swing);

            var state = FightState.FullBar(in payload, in hard, withFood: true);
            if (WinsFirst(ref state, in hard, swings) && !CritBeatsAutoEat(in payload, in setup))
                return (FirstWinOutlook.Likely, (int)Math.Ceiling(state.Ticks * TickMs / 1000.0));

            // Would food have changed it? The same fight on a larder that cannot empty.
            if (state.StarvedAtTick > 0)
            {
                TickStatePayload stocked = payload;
                if (stocked.Food1_Count > 0) stocked.Food1_Count = StockedLarder;
                if (stocked.Food2_Count > 0) stocked.Food2_Count = StockedLarder;
                if (stocked.Food3_Count > 0) stocked.Food3_Count = StockedLarder;
                FightSetup withFish = hard;
                if (payload.Food1_Count + payload.Food2_Count + payload.Food3_Count == 0)
                {
                    // Nothing held at all: price the fish of the boss's own region.
                    stocked.Food1_ItemId = FoodRegistry.FirstRawFishOfTier(setup.RationRegionTier);
                    stocked.Food1_Count = StockedLarder;
                    withFish = hard with
                    {
                        FoodItem1 = stocked.Food1_ItemId,
                        Heal1 = InheritanceMilestones.FoodHealMilliHp(in stocked, stocked.Food1_ItemId, setup.MaxMilliHp),
                    };
                }
                var fed = FightState.FullBar(in stocked, in withFish, withFood: true);
                if (WinsFirst(ref fed, in withFish, swings) && !CritBeatsAutoEat(in stocked, in withFish))
                    return (FirstWinOutlook.FoodRunsOut, 0);
            }
            return (FirstWinOutlook.Unlikely, 0);
        }

        private const int StockedLarder = 1_000_000;

        private static int UnluckySwings(long milliHp, in PlayerSwing swing)
        {
            double n = Math.Max(1.0, milliHp / swing.Mean);
            return (int)Math.Ceiling(n + (BandZ * Math.Sqrt(n) * swing.StdDev / swing.Mean));
        }

        private static bool WinsFirst(ref FightState state, in FightSetup setup, int swings)
        {
            state.SwingsNeeded = swings;
            for (int done = 0; done < HorizonTicks && !state.Died && state.FirstClearKills == 0; done++)
                Advance(ref state, in setup, 1);
            return state.FirstClearKills > 0;
        }

        /// <summary>The auto-eat share past which a later bite no longer adds safety: the bite's cooldown, not the line, decides.</summary>
        private const double CritRuleCapShare = 0.5;

        /// <summary>
        /// One monster crit takes the auto-eat line's share of the bar, or more
        /// than the best bite in the larder heals.
        /// </summary>
        /// <remarks>
        /// Modul: THE MEAN NEVER SEES THE CRIT (HuntingSurvivalHarness,
        /// 2026-11-25, owner approved). The projection swings for the mean, so a
        /// fight "held" whose live character rests just above the auto-eat line,
        /// is not fed, and loses the rest of the bar to one crit. Measured over
        /// 665 fights said to hold: at the 30% line 22 of the 23 with this
        /// property killed, and 1 of the 642 without it; no fight that always
        /// held was marked at 30, 50 or 70%. Only fights that NEED food are
        /// asked: none of the 420 that hold without it ever killed. The larder's
        /// cap is there because above 50% a second blow lands inside the bite's
        /// cooldown whatever the line says. The offline projection does not read
        /// this; it runs the swings.
        /// </remarks>
        private static bool CritBeatsAutoEat(in TickStatePayload payload, in FightSetup setup)
        {
            double share = Math.Min(payload.AutoEatThreshold / 100.0, CritRuleCapShare);
            if (share <= 0.0) return false; // never eats: the food-less verdict already answers
            CombatStats stats = setup.Stats;
            long attack = BossFirstClearRules.AttackPowerFor(payload.DefeatedRegionBossMask, setup.Monster.Id);
            long crit = SimulationEngine.LandedMonsterMilliDamage(
                attack, SimulationEngine.MonsterCritMultiplier(in stats), in stats, setup.Monster.RegionTier, setup.MaxMilliHp,
                BossFirstClearRules.IsFirstClearPending(payload.DefeatedRegionBossMask, setup.Monster.Id));
            if (crit >= share * setup.MaxMilliHp) return true;

            // Modul: A CRIT ONE BITE CANNOT REPAIR (HuntingSurvivalHarness on run
            // L's characters, 2026-11-27). At the 50% line the rule above caught
            // none of the 5 fights that killed while marked "holds with food":
            // their crits took 38-42% of the bar, under the line. What all five
            // shared is a crit bigger than the best bite in the larder (36%), so
            // one eat cannot undo one crit and a long fight walks the bar down
            // between bites. Measured, "crit > bite" flags 11 of 839 fights at
            // 50% (all 5 deadly; the other 6 have crit within 3% of the bite and
            // short fights). At 30% it catches the one fight the line missed and
            // adds no false alarm (23 of 23 deadly, 1 false; was 22 and 1).
            // Out of sample (runs N and P, 50%, crit >= 30% of the bar): 77 fights
            // held under the old rule, 11 of them deadly - several killed in 20 of
            // 20 seeds. The new rule flags 17: all 11 deadly and 6 false alarms,
            // each a crit at most 5% of the bar above the bite.
            long bite = 0;
            if (payload.Food1_Count > 0) bite = Math.Max(bite, setup.Heal1);
            if (payload.Food2_Count > 0) bite = Math.Max(bite, setup.Heal2);
            if (payload.Food3_Count > 0) bite = Math.Max(bite, setup.Heal3);
            return bite > 0 && crit > bite;
        }

        /// <summary>
        /// XP one kill pays: the live multiplier, then ProcessMonsterDeath's own
        /// two terms (Blood Moon's +15, the mentorship penalty's 80%), with the
        /// same integer truncation per kill.
        /// </summary>
        internal static long XpPerKill(in TickStatePayload payload, in MonsterDefinition monster, int globalXpMultiplier, int activeGlobalEventId)
        {
            int multiplier = SimulationEngine.LiveKillXpMultiplierPct(in payload, globalXpMultiplier);
            if (activeGlobalEventId == 2) multiplier += 15;
            long xp = (long)LowRegionXp.BaseXp(in payload, in monster) * multiplier / 100;
            if (payload.XpPenaltyExpiresEpoch > GameClock.UtcNowOffset.ToUnixTimeSeconds())
            {
                xp = (long)(xp * 0.8f);
            }
            return xp;
        }

        /// <summary>
        /// Everything about a fight that does not change while it is fought:
        /// both swings, the bar, the larder's heal per bite, and - for a
        /// first-clear boss - the boss both before and after it falls.
        /// </summary>
        internal readonly struct FightSetup
        {
            public bool CanDamage { get; init; }
            public MonsterDefinition Monster { get; init; }
            public CombatStats Stats { get; init; }
            public long MaxMilliHp { get; init; }
            public int PlayerIntervalMs { get; init; }
            public PlayerSwing Swing { get; init; }
            public double EatAtMilliHp { get; init; }
            public long LifestealCeiling { get; init; }
            public long Heal1 { get; init; }
            public long Heal2 { get; init; }
            public long Heal3 { get; init; }
            public double ThornsFraction { get; init; }

            /// <summary>The larder's item ids, for rations (FoodRegistry.PickRationSlot).</summary>
            public int FoodItem1 { get; init; }
            public int FoodItem2 { get; init; }
            public int FoodItem3 { get; init; }

            /// <summary>Ticks between rations against this monster; 0 = none (region 1).</summary>
            public int RationIntervalTicks { get; init; }

            /// <summary>The monster's region, the lowest food tier a ration accepts.</summary>
            public int RationRegionTier { get; init; }

            /// <summary>The food buff's regen, per tick (timed effects only).</summary>
            public long RegenPerTick { get; init; }

            /// <summary>A Death Ward in the defensive slot (timed effects only).</summary>
            public bool DeathWardArmed { get; init; }

            public long FirstClearMilliHp { get; init; }
            public double FirstClearMonsterSwing { get; init; }
            public SwingsToKill? FirstClearKill { get; init; }
            public long FarmMilliHp { get; init; }
            /// <summary>
            /// The health a THORNS fight starts its count from: execute-adjusted
            /// and with First Strike's opening already off, exactly as the swing
            /// count path prices it (roadmap 3.6: a small gear thorns share used
            /// to drop both, and parity broke by up to 13% on geared rows).
            /// </summary>
            public long ThornsFirstClearMilliHp { get; init; }
            public long ThornsFarmMilliHp { get; init; }
            public double FarmMonsterSwing { get; init; }
            public SwingsToKill? FarmKill { get; init; }

            /// <param name="timedEffects">
            /// The food buff's regen and a Death Ward. The offline projection
            /// includes them - they are what the live tick would have done in
            /// that window. The advisor leaves them out (see the class remarks).
            /// </param>
            public static FightSetup For(in TickStatePayload payload, int monsterId, bool timedEffects)
            {
                MonsterDefinition monster = ContentRegistry.Monsters[monsterId - 1];
                TickStatePayload copy = payload;
                // Momentum, as the streak an hour of farming holds: full after
                // the first MomentumMaxStreak kills, nothing against a boss.
                if (WarTreeRegistry.Resolve(in copy).MomentumTenthsPerKill > 0)
                    copy.KillStreak = SimulationEngine.IsRegionBossId(monsterId) ? (byte)0 : (byte)WarEffects.MomentumMaxStreak;
                CombatStats stats = SimulationEngine.LiveCombatStats(in copy);
                long maxMilliHp = SimulationEngine.EffectiveMaxMilliHpFor(in copy, in stats);
                long rawMilliAttack = SimulationEngine.EffectiveMilliAttackFor(
                    ref copy, in stats, SimulationEngine.LineageOf(in copy).DamageScalePerLevelPct);

                var swing = PlayerSwing.For(in copy, in stats, in monster, rawMilliAttack);
                if (swing.Mean <= 0.0)
                {
                    return new FightSetup { CanDamage = false, Monster = monster, Stats = stats, MaxMilliHp = maxMilliHp };
                }

                // Modul: A FIRST-CLEAR BOSS IS BIGGER UNTIL IT FALLS, THEN IT IS
                // NOT. The live tick spawns it through BossFirstClearRules on the
                // payload's mask and marks the mask at the kill, so exactly one
                // fight is at first-clear health and attack and every respawn
                // after it is the farmable boss. Both are priced here; the state
                // says which one is standing.
                byte mask = copy.DefeatedRegionBossMask;
                byte farmMask = BossFirstClearRules.MarkDefeated(mask, monsterId);
                long firstClearHp = BossFirstClearRules.MaxHpFor(mask, monsterId, BossFirstClearRules.ReliefFor(in copy)) * 1000L;
                long farmHp = BossFirstClearRules.MaxHpFor(farmMask, monsterId, BossFirstClearRules.ReliefFor(in copy)) * 1000L;
                double thornsFraction = SimulationEngine.ThornsFractionFor(in copy, in stats);
                bool thorns = thornsFraction > 0;
                long effectiveMaxHp = SimulationEngine.Bar(maxMilliHp);

                // First Strike: the first CONNECTING hit of each fight lands
                // harder. Priced as the health it takes off before the count
                // starts - the mean of a connecting swing, times the bonus.
                var warFight = WarTreeRegistry.Resolve(in copy);
                int firstStrike = warFight.FirstStrikeTenthsPct;
                double pHit = CombatDamageModel.HitChance(in stats, in monster);
                long opening = firstStrike > 0 && pHit > 0 ? (long)(swing.Mean / pHit * firstStrike / 1000.0) : 0L;

                // Modul: THORNS AS A SHARE OF EVERY SWING, like Riposte (2026-10-31).
                // Thorns fights used to leave the swing-count distribution for
                // mean-health tracking, and that path, not thorns, drifted 6-40%
                // from the live tick once geared rows could roll the affix: a
                // mean cannot describe a monster that dies in one to three
                // swings. The reflect is now the expected thorns damage per
                // PLAYER swing (monster swings per player interval x the landed
                // monster blow x the fraction) spread over the swing's outcomes,
                // so the count stays exact. Only the kill count reads it - the
                // heals stay on the hit, and a fight too long to count still
                // tracks health with the reflect applied on the monster's swing.
                int playerMs = SimulationEngine.LiveAttackIntervalMs(in copy, in stats);
                double firstClearMonsterSwing = SimulationEngine.ExpectedMonsterMilliDamagePerSwing(in stats, monsterId, mask, maxMilliHp);
                double farmMonsterSwing = SimulationEngine.ExpectedMonsterMilliDamagePerSwing(in stats, monsterId, farmMask, maxMilliHp);
                PlayerSwing WithThorns(double monsterSwing)
                {
                    if (!thorns) return swing;
                    int monsterMs = monster.AttackIntervalMs > 0 ? monster.AttackIntervalMs : 2000;
                    return swing.WithExtraPerSwing(playerMs / (double)monsterMs * monsterSwing * thornsFraction);
                }

                // Executioner: the bar's last 35% priced as smaller by the bonus.
                var firstClearSwing = WithThorns(firstClearMonsterSwing);
                var farmSwing = WithThorns(farmMonsterSwing);
                SwingsToKill? firstClearKill = SwingsToKill.For(in firstClearSwing, Math.Max(1L, warFight.ExecuteAdjustedHp(firstClearHp) - opening));
                SwingsToKill? farmKill = farmHp == firstClearHp && farmMonsterSwing == firstClearMonsterSwing ? firstClearKill
                    : SwingsToKill.For(in farmSwing, Math.Max(1L, warFight.ExecuteAdjustedHp(farmHp) - opening));

                return new FightSetup
                {
                    CanDamage = true,
                    Monster = monster,
                    Stats = stats,
                    MaxMilliHp = maxMilliHp,
                    PlayerIntervalMs = playerMs,
                    Swing = swing,
                    EatAtMilliHp = (copy.AutoEatThreshold / 100.0f) * effectiveMaxHp,
                    LifestealCeiling = effectiveMaxHp / 100,
                    Heal1 = InheritanceMilestones.FoodHealMilliHp(in copy, copy.Food1_ItemId, maxMilliHp),
                    Heal2 = InheritanceMilestones.FoodHealMilliHp(in copy, copy.Food2_ItemId, maxMilliHp),
                    Heal3 = InheritanceMilestones.FoodHealMilliHp(in copy, copy.Food3_ItemId, maxMilliHp),
                    FoodItem1 = copy.Food1_ItemId,
                    FoodItem2 = copy.Food2_ItemId,
                    FoodItem3 = copy.Food3_ItemId,
                    RationIntervalTicks = FoodRegistry.RationIntervalTicks(ContentRegistry.GetMonsterRegionTier(monsterId)),
                    RationRegionTier = ContentRegistry.GetMonsterRegionTier(monsterId),
                    ThornsFraction = thornsFraction,
                    RegenPerTick = timedEffects && copy.ActiveFoodBuffId > 0
                        ? Math.Max(1L, effectiveMaxHp / ConsumableEngine.FoodRegenDivisor)
                        : 0,
                    DeathWardArmed = timedEffects
                        && ConsumableEngine.DeathWardItemId > 0
                        && copy.ActiveDefensivePotionId == ConsumableEngine.DeathWardItemId,
                    FirstClearMilliHp = firstClearHp,
                    ThornsFirstClearMilliHp = Math.Max(1L, warFight.ExecuteAdjustedHp(firstClearHp) - opening),
                    ThornsFarmMilliHp = Math.Max(1L, warFight.ExecuteAdjustedHp(farmHp) - opening),
                    FirstClearMonsterSwing = firstClearMonsterSwing,
                    FirstClearKill = firstClearKill,
                    FarmMilliHp = farmHp,
                    FarmMonsterSwing = farmMonsterSwing,
                    FarmKill = farmKill,
                };
            }
        }

        /// <summary>
        /// Where a projected fight stands: the player's bar, the monster, the
        /// swing clock, the larder, and the running totals.
        /// </summary>
        internal struct FightState
        {
            public double PlayerHp;
            public double MonsterHp;
            public int SwingsThisFight;
            public int SwingsNeeded;
            public int Accumulator;
            public int EatCooldown;
            public int Food1, Food2, Food3;
            public bool WithFood;
            public bool FirstClearPending;
            public bool DeathWardUp;
            public bool DeathWardUsed;
            public long FirstClearFights;
            public long FarmFights;
            public long Kills;
            public long FirstClearKills;
            public long Bites;

            /// <summary>Fish eaten as rations (FoodRegistry.RationIntervalTicks) - upkeep, no heal.</summary>
            public long Rations;
            public int RationTicks;

            /// <summary>The last ration went unpaid; kills pay HungryRewardPct.</summary>
            public bool Hungry;
            public long HungryKills;
            public long Ticks;
            public bool Died;

            /// <summary>
            /// Auto-eat wanted a bite and the larder was empty - the moment the
            /// live tick raises ActivityHaltReason.OutOfFood.
            /// </summary>
            public bool Starved;

            /// <summary>The tick auto-eat first found the larder empty; 0 while it has not.</summary>
            public long StarvedAtTick;

            /// <summary>
            /// Task 85: stop at the end of the tick that starved, because a
            /// rule (AutomationRules.FishWhenLarderDry) will move the character.
            /// Off for the advisor and for a character without the rule, which
            /// fight on unhealed as the live tick does.
            /// </summary>
            public bool StopWhenStarved;

            /// <summary>A fresh fight from a full bar, as the advisor prices one.</summary>
            public static FightState FullBar(in TickStatePayload payload, in FightSetup setup, bool withFood)
                => Begin(in payload, in setup, setup.MaxMilliHp, withFood);

            /// <summary>
            /// A fresh fight from <paramref name="playerMilliHp"/> - the bar the
            /// character logged off with, for the offline projection. At or below
            /// zero is a full bar, as the tick's own top-of-tick reset makes it.
            /// </summary>
            public static FightState Begin(in TickStatePayload payload, in FightSetup setup, double playerMilliHp, bool withFood)
            {
                var state = new FightState
                {
                    PlayerHp = playerMilliHp > 0 ? Math.Min(playerMilliHp, setup.MaxMilliHp) : setup.MaxMilliHp,
                    Food1 = payload.Food1_Count,
                    Food2 = payload.Food2_Count,
                    Food3 = payload.Food3_Count,
                    WithFood = withFood,
                    RationTicks = payload.RationTicksSinceMeal,
                    Hungry = payload.Hungry,
                    FirstClearPending = BossFirstClearRules.IsFirstClearPending(payload.DefeatedRegionBossMask, setup.Monster.Id),
                    DeathWardUp = setup.DeathWardArmed,
                };
                StartFight(ref state, in setup);
                return state;
            }
        }

        /// <summary>A new monster: its health, its swing count, and the swing clock at zero.</summary>
        private static void StartFight(ref FightState s, in FightSetup setup)
        {
            s.Accumulator = 0;
            s.SwingsThisFight = 0;
            SwingsToKill? kill;
            long fightIndex;
            if (s.FirstClearPending)
            {
                s.MonsterHp = setup.ThornsFirstClearMilliHp;
                kill = setup.FirstClearKill;
                fightIndex = s.FirstClearFights++;
            }
            else
            {
                s.MonsterHp = setup.ThornsFarmMilliHp;
                kill = setup.FarmKill;
                fightIndex = s.FarmFights++;
            }
            s.SwingsNeeded = kill?.Sample(fightIndex) ?? 0;
        }

        /// <summary>
        /// Up to <paramref name="ticks"/> ticks of back-to-back fights, in
        /// RunCombatTick's order - food buff regen, player swing, monster swing,
        /// auto-eat, death (and a Death Ward), kill and respawn with the swing
        /// clock reset - each roll replaced by its expectation. Stops at a
        /// death. Callable repeatedly on one state, so the offline projection
        /// can re-derive the character between stretches (a level gained).
        /// </summary>
        /// <remarks>
        /// Modul: HOW LONG A FIGHT TAKES IS A DISTRIBUTION, NOT A MEAN. Counting
        /// how many MEAN swings a monster's health holds is exact only when every
        /// swing lands the same. With misses and crits, and the swing clock reset
        /// at every kill, a monster that dies in one to three swings takes a
        /// different number of ticks on average than one that always takes two -
        /// the offline projection's old seconds-per-kill (a mean divided into the
        /// health) read a region-5 character one-shotting region 1 as a third
        /// of its real kill rate. So each fight draws its swing count from
        /// SwingsToKill, the exact distribution of the live rolls, along a
        /// golden-ratio sequence: deterministic, and within a few dozen fights
        /// the counts are the distribution's own. Fights where thorns can land
        /// the last blow, or that take so many swings the mean is exact enough,
        /// track health instead.
        /// </remarks>
        internal static void Advance(ref FightState s, in FightSetup setup, int ticks)
        {
            PlayerSwing swing = setup.Swing;
            double swingHeal = swing.ExpectedHeal(setup.LifestealCeiling);
            double max = setup.MaxMilliHp;
            long effectiveMaxHp = setup.MaxMilliHp;

            for (int i = 0; i < ticks && !s.Died; i++)
            {
                s.Ticks++;

                if (setup.RegenPerTick > 0 && s.PlayerHp > 0 && s.PlayerHp < max)
                {
                    s.PlayerHp = Math.Min(max, s.PlayerHp + setup.RegenPerTick);
                }

                s.Accumulator++;
                bool monsterDown = false;

                if (SimulationEngine.HasCrossedInterval(s.Accumulator, setup.PlayerIntervalMs))
                {
                    s.PlayerHp = Math.Min(max, s.PlayerHp + swingHeal);
                    if (s.SwingsNeeded > 0)
                    {
                        s.SwingsThisFight++;
                        monsterDown = s.SwingsThisFight >= s.SwingsNeeded;
                    }
                    else
                    {
                        s.MonsterHp -= swing.Mean;
                        monsterDown = s.MonsterHp <= 0;
                    }
                }

                if (!monsterDown && SimulationEngine.HasCrossedInterval(s.Accumulator, setup.Monster.AttackIntervalMs))
                {
                    double monsterSwing = s.FirstClearPending ? setup.FirstClearMonsterSwing : setup.FarmMonsterSwing;
                    s.PlayerHp -= monsterSwing;
                    if (setup.ThornsFraction > 0 && s.SwingsNeeded == 0)
                    {
                        s.MonsterHp -= monsterSwing * setup.ThornsFraction;
                        monsterDown = s.MonsterHp <= 0;
                    }
                }

                if (s.EatCooldown > 0)
                {
                    s.EatCooldown--;
                }
                else if (s.WithFood && s.PlayerHp > 0 && s.PlayerHp <= setup.EatAtMilliHp)
                {
                    // Best heal first, as auto-eat picks.
                    int best = 0;
                    long heal = 0;
                    if (s.Food1 > 0 && setup.Heal1 > heal) { best = 1; heal = setup.Heal1; }
                    if (s.Food2 > 0 && setup.Heal2 > heal) { best = 2; heal = setup.Heal2; }
                    if (s.Food3 > 0 && setup.Heal3 > heal) { best = 3; heal = setup.Heal3; }
                    if (best > 0)
                    {
                        if (best == 1) s.Food1--; else if (best == 2) s.Food2--; else s.Food3--;
                        s.PlayerHp = Math.Min(max, s.PlayerHp + heal);
                        s.EatCooldown = SimulationEngine.AutoEatCooldownTicks;
                        s.Bites++;
                    }
                    else
                    {
                        // The live tick's `bestFoodIndex == 0` branch: OutOfFood.
                        s.Starved = true;
                        if (s.StarvedAtTick == 0) s.StarvedAtTick = Math.Max(1L, s.Ticks);
                    }
                }

                // SimulationEngine.TickRation, at the same point of the tick.
                // The advisor's food-less run eats no rations either: it prices
                // the fight, and a ration never touches health.
                if (s.WithFood && setup.RationIntervalTicks > 0
                    && (s.Hungry || ++s.RationTicks >= setup.RationIntervalTicks))
                {
                    int slot = FoodRegistry.PickRationSlot(
                        setup.FoodItem1, s.Food1, setup.FoodItem2, s.Food2, setup.FoodItem3, s.Food3,
                        setup.RationRegionTier, out int fish, out int counterAfter);
                    if (slot == 0)
                    {
                        s.Hungry = true;
                        s.Starved = true;
                    }
                    else
                    {
                        if (slot == 1) s.Food1 -= fish; else if (slot == 2) s.Food2 -= fish; else s.Food3 -= fish;
                        s.RationTicks = counterAfter;
                        s.Hungry = false;
                        s.Rations += fish;
                    }
                }

                if (s.PlayerHp <= 0)
                {
                    if (s.DeathWardUp)
                    {
                        // ConsumableEngine.TryInterceptLethalDamage: up at a fifth of the bar.
                        s.PlayerHp = Math.Max(1L, effectiveMaxHp / ConsumableEngine.DeathWardReviveDivisor);
                        s.DeathWardUp = false;
                        s.DeathWardUsed = true;
                    }
                    else
                    {
                        s.Died = true;
                        return;
                    }
                }

                if (monsterDown)
                {
                    s.Kills++;
                    if (s.Hungry) s.HungryKills++;
                    if (s.FirstClearPending) s.FirstClearKills++;
                    s.FirstClearPending = false;
                    StartFight(ref s, in setup);
                }

                // Modul: task 85. At the END of the starving tick, after its
                // death and kill: the live tick answers the rule at the top of
                // the next tick (RunCombatTick), so everything this tick did
                // still counts on both paths.
                if (s.Starved && s.StopWhenStarved)
                {
                    return;
                }
            }
        }

        /// <summary>
        /// How many swings a monster takes to die, as a distribution over the
        /// live rolls (miss, hit, crit, doubled crit). Built by convolving one
        /// swing's outcomes over the monster's health in fine buckets; each
        /// outcome's damage is split between its two neighbouring buckets so
        /// the bucketing keeps the mean exact.
        /// </summary>
        internal sealed class SwingsToKill
        {
            private const int Buckets = 4096;

            /// <summary>Past this many expected swings the mean is exact enough (the ceiling's bias is under 2%), and health is tracked instead.</summary>
            private const double MaxExpectedSwings = 60.0;

            private const int MaxSwings = 4000;
            private const double GoldenRatioConjugate = 0.6180339887498949;

            private readonly double[] _cdf;

            private SwingsToKill(double[] cdf) => _cdf = cdf;

            /// <summary>The expected swing count.</summary>
            public double Mean
            {
                get
                {
                    double mean = 0, previous = 0;
                    for (int i = 0; i < _cdf.Length; i++)
                    {
                        mean += (i + 1) * (_cdf[i] - previous);
                        previous = _cdf[i];
                    }
                    return mean;
                }
            }

            /// <summary>The swing count that <paramref name="u"/> of all fights end within.</summary>
            public int AtQuantile(double u)
            {
                int i = Array.FindIndex(_cdf, c => c >= u);
                return i < 0 ? _cdf.Length : i + 1;
            }

            /// <summary>The fight's swing count: the median first, then the golden-ratio walk.</summary>
            public int Sample(long fightIndex)
            {
                double u = (0.5 + (fightIndex * GoldenRatioConjugate)) % 1.0;
                int lo = 0, hi = _cdf.Length - 1;
                while (lo < hi)
                {
                    int mid = (lo + hi) / 2;
                    if (_cdf[mid] >= u) hi = mid; else lo = mid + 1;
                }
                return lo + 1;
            }

            public static SwingsToKill? For(in PlayerSwing swing, long monsterMilliHp)
            {
                if (monsterMilliHp <= 0 || swing.Mean <= 0 || monsterMilliHp / swing.Mean > MaxExpectedSwings)
                {
                    return null;
                }

                double unit = (double)monsterMilliHp / Buckets;
                Span<double> p = stackalloc double[3] { swing.PNormal, swing.PCrit, swing.PDouble };
                Span<double> d = stackalloc double[3] { swing.NormalDamage / unit, swing.CritDamage / unit, swing.DoubleDamage / unit };
                double pMiss = Math.Max(0.0, 1.0 - swing.PNormal - swing.PCrit - swing.PDouble);

                var cur = new double[Buckets];
                var next = new double[Buckets];
                cur[0] = 1.0;
                int top = 0;
                double absorbedTotal = 0.0;
                var cdf = new System.Collections.Generic.List<double>();

                for (int n = 1; n <= MaxSwings && absorbedTotal < 1.0 - 1e-9; n++)
                {
                    Array.Clear(next, 0, Buckets);
                    int newTop = 0;
                    double absorbed = 0.0;
                    for (int i = 0; i <= top; i++)
                    {
                        double mass = cur[i];
                        if (mass <= 0) continue;
                        next[i] += mass * pMiss;
                        if (pMiss > 0 && i > newTop) newTop = i;
                        for (int o = 0; o < 3; o++)
                        {
                            if (p[o] <= 0) continue;
                            double at = i + d[o];
                            double m = mass * p[o];
                            if (at >= Buckets) { absorbed += m; continue; }
                            int lo = (int)at;
                            double frac = at - lo;
                            next[lo] += m * (1 - frac);
                            if (lo > newTop) newTop = lo;
                            if (lo + 1 >= Buckets)
                            {
                                absorbed += m * frac;
                            }
                            else
                            {
                                next[lo + 1] += m * frac;
                                if (lo + 1 > newTop) newTop = lo + 1;
                            }
                        }
                    }
                    (cur, next) = (next, cur);
                    top = newTop;
                    absorbedTotal += absorbed;
                    cdf.Add(Math.Min(1.0, absorbedTotal));
                }

                // Whatever mass the cut-off left behind is folded into the last count.
                cdf[^1] = 1.0;
                return new SwingsToKill(cdf.ToArray());
            }
        }

        /// <summary>
        /// One player swing as a distribution over its four outcomes - miss,
        /// hit, crit, doubled crit - each landed through the live armour, codex
        /// and set-fire steps, plus burn.
        /// </summary>
        internal readonly struct PlayerSwing
        {
            public double Mean { get; init; }
            public double StdDev { get; init; }

            // Per-outcome landed damage and probability, for the heal terms
            // (capped per hit, so not derivable from the mean) and for
            // SwingsToKill.
            private readonly double _pHit, _pCrit, _pDouble;
            private readonly double _normal, _crit, _double;
            private readonly float _lifestealPct;
            private readonly long _bloodthirstTenths;
            // Landed damage includes burn; the heals are on the hit before it.
            private readonly double _burnFactor;

            /// <summary>P(a plain hit), P(a crit that is not doubled), P(a doubled crit).</summary>
            public double PNormal => _pHit * (1 - _pCrit);
            public double PCrit => _pHit * _pCrit * (1 - _pDouble);
            public double PDouble => _pHit * _pCrit * _pDouble;
            public double NormalDamage => _normal;
            public double CritDamage => _crit;
            public double DoubleDamage => _double;

            private PlayerSwing(double pHit, double pCrit, double pDouble, double normal, double crit, double dbl, float lifestealPct, long bloodthirstTenths, double burnFactor)
            {
                _burnFactor = burnFactor;
                _pHit = pHit; _pCrit = pCrit; _pDouble = pDouble;
                _normal = normal; _crit = crit; _double = dbl;
                _lifestealPct = lifestealPct; _bloodthirstTenths = bloodthirstTenths;

                double pN = pHit * (1 - pCrit);
                double pC = pHit * pCrit * (1 - pDouble);
                double pD = pHit * pCrit * pDouble;
                double mean = (pN * normal) + (pC * crit) + (pD * dbl);
                double second = (pN * normal * normal) + (pC * crit * crit) + (pD * dbl * dbl);
                Mean = mean;
                StdDev = Math.Sqrt(Math.Max(0.0, second - (mean * mean)));
            }

            public static PlayerSwing For(in TickStatePayload payload, in CombatStats stats, in MonsterDefinition target, long rawMilliAttack, double fightMilliHp = 0)
            {
                double pHit = CombatDamageModel.HitChance(in stats, in target);
                double pCrit = SimulationEngine.LiveCritChancePct(in payload, in stats) / 100.0;
                float critMult = SimulationEngine.LiveCritMultiplier(in payload, in stats);
                double pDouble = SimulationEngine.DoubleStrikeChance(in payload);
                var fightWar = WarTreeRegistry.Resolve(in payload);
                double fightHp = fightMilliHp > 0 ? fightMilliHp : target.MaxHp * 1000.0;

                // Modul: SUNDER AS THE FIGHT'S AVERAGE ARMOUR (skill tree v3
                // step B). The live swing strips armour hit by hit; here the
                // monster is priced at the armour it has on an AVERAGE connecting
                // hit of a fight this long - stacks 0, 1, 2 ... capped, over the
                // hits it takes to kill. A long fight sits near the cap, a monster
                // that dies in two hits barely below its own armour.
                MonsterDefinition monster = target;
                double sunderDamage = 1.0;
                if (fightWar.SunderTenthsPerStack > 0)
                {
                    double plain = Landed(in payload, in stats, in target, rawMilliAttack, 1.0f);
                    double hits = plain > 0 ? Math.Max(1.0, fightHp / plain) : 1.0;
                    double avgStacks = AverageSunderStacks(hits);
                    double cut = Math.Min(1.0, avgStacks * fightWar.SunderTenthsPerStack / 1000.0);
                    if (monster.Armor > 0) monster.Armor = (int)Math.Round(target.Armor * (1.0 - cut));
                    // Juggernaut: the average stack's damage, on every outcome.
                    sunderDamage = 1.0 + avgStacks * fightWar.SunderDamageTenthsPerStack / 1000.0;
                }

                double normal = Landed(in payload, in stats, in monster, rawMilliAttack, 1.0f) * sunderDamage;
                double crit = Landed(in payload, in stats, in monster, rawMilliAttack, critMult) * sunderDamage;
                double dbl = Landed(in payload, in stats, in monster, rawMilliAttack, critMult * 2f) * sunderDamage;

                // Perfect Sequence: one swing in six crits if it lands, at +50%
                // crit damage. The crit outcome becomes the weighted mix of an
                // ordinary crit and a perfect one, at the combined chance.
                var keys = WarTreeRegistry.Resolve(in payload);
                if (keys.PerfectSequence && !keys.LivingFortress)
                {
                    double sixth = 1.0 / WarEffects.PerfectEvery;
                    double combined = (1 - sixth) * pCrit + sixth;
                    double share = combined > 0 ? sixth / combined : 0;
                    double perfectCrit = Landed(in payload, in stats, in monster, rawMilliAttack, critMult + WarEffects.PerfectCritBonus);
                    double perfectDbl = Landed(in payload, in stats, in monster, rawMilliAttack, (critMult + WarEffects.PerfectCritBonus) * 2f);
                    crit = (1 - share) * crit + share * perfectCrit;
                    dbl = (1 - share) * dbl + share * perfectDbl;
                    pCrit = combined;
                }

                // Ruin: one connecting hit in RuinEvery lands at RuinMultiplier.
                if (keys.Ruin)
                {
                    double ruin = 1.0 + (WarEffects.RuinMultiplier - 1.0) / WarEffects.RuinEvery;
                    normal *= ruin;
                    crit *= ruin;
                    dbl *= ruin;
                }
                // Echo, as an expectation on every crit, doubled ones included.
                double echo = 1.0 + WarTreeRegistry.Resolve(in payload).EchoChance * WarEffects.EchoShare;
                crit *= echo;
                dbl *= echo;

                // Modul: THE BLEED AS AN EXPECTATION ON EVERY CRIT (skill tree v3
                // step B). A crit adds BleedTenthsPct of itself to a pool paid over
                // BleedSeconds; the pool dies with the monster, so the share that
                // lands depends on how long the fight still runs after the crit.
                // Crits fall evenly over a fight of T seconds; the delivered share
                // is the mean of min(1, (T - t) / BleedSeconds), which is
                // 1 - BleedSeconds / (2T) for a long fight and T / (2 BleedSeconds)
                // for one shorter than the bleed.
                if (fightWar.BleedTenthsPct > 0 && pCrit > 0)
                {
                    double meanHit = pHit * ((1 - pCrit) * normal + pCrit * crit);
                    double swings = meanHit > 0 ? fightHp / meanHit : 1.0;
                    double seconds = swings * SimulationEngine.LiveAttackIntervalMs(in payload, in stats) / 1000.0;
                    double delivered = BleedDeliveredShare(seconds);
                    double bleed = 1.0 + fightWar.BleedTenthsPct / 1000.0 * delivered;
                    crit *= bleed;
                    dbl *= bleed;
                }

                long bloodthirst = SimulationEngine.BloodthirstTenths(in payload);
                double burnFactor = stats.SetBurnApplicationActive ? 1.0 + SimulationEngine.BurnDamageFraction : 1.0;

                // Riposte, as the expected answer per PLAYER swing: monster
                // swings in one player interval, times the chance each answers,
                // times one answer. It is spread over the swing's outcomes by
                // scaling them (SwingsToKill reads the outcomes, not the mean),
                // and the same factor goes into burnFactor so the heals - which
                // a Riposte does not pay - stay on the hit alone.
                long riposte = SimulationEngine.RiposteMilliDamage(in payload, in stats, in target, rawMilliAttack);
                if (riposte > 0)
                {
                    int monsterMs = monster.AttackIntervalMs > 0 ? monster.AttackIntervalMs : 2000;
                    double perSwing = SimulationEngine.LiveAttackIntervalMs(in payload, in stats) / (double)monsterMs
                        * SimulationEngine.RiposteChance(in stats) * riposte;
                    double mean = (pHit * (1 - pCrit) * normal) + (pHit * pCrit * (1 - pDouble) * crit) + (pHit * pCrit * pDouble * dbl);
                    if (mean > 0)
                    {
                        double k = 1.0 + perSwing / mean;
                        normal *= k;
                        crit *= k;
                        dbl *= k;
                        burnFactor *= k;
                    }
                }
                return new PlayerSwing(pHit, pCrit, pDouble, normal, crit, dbl, stats.LifestealPct, bloodthirst, burnFactor);
            }

            /// <summary>Mean Sunder stacks over the connecting hits of a fight that takes this many.</summary>
            internal static double AverageSunderStacks(double hits)
            {
                int cap = WarEffects.SunderMaxStacks;
                if (hits <= 1.0) return 0.0;
                if (hits <= cap + 1) return (hits - 1.0) / 2.0;
                return (cap * (cap + 1) / 2.0 + cap * (hits - cap - 1.0)) / hits;
            }

            /// <summary>The share of a bleed that lands before a fight of this many seconds ends.</summary>
            internal static double BleedDeliveredShare(double fightSeconds)
            {
                double b = WarEffects.BleedSeconds;
                if (fightSeconds <= 0) return 0.0;
                return fightSeconds >= b ? 1.0 - b / (2.0 * fightSeconds) : fightSeconds / (2.0 * b);
            }

            /// <summary>
            /// This swing with <paramref name="extra"/> milli-damage more on
            /// average, spread over the outcomes by scaling them (as Riposte
            /// is), with the heals left on the hit alone.
            /// </summary>
            public PlayerSwing WithExtraPerSwing(double extra)
            {
                if (extra <= 0 || Mean <= 0) return this;
                double k = 1.0 + extra / Mean;
                return new PlayerSwing(_pHit, _pCrit, _pDouble, _normal * k, _crit * k, _double * k, _lifestealPct, _bloodthirstTenths, _burnFactor * k);
            }

            /// <summary>Landed damage of one connecting swing, burn included.</summary>
            private static double Landed(in TickStatePayload payload, in CombatStats stats, in MonsterDefinition monster, long rawMilliAttack, float critMult)
            {
                // Modul: long, as the live swing is since 2026-11-19 - an int of milli-HP
                // capped (and the war multipliers wrapped) past 2.1M hit points.
                long raw = (long)(rawMilliAttack * (double)critMult);
                long net = CombatDamageModel.Mitigate(
                    raw, monster.Armor, CombatDamageModel.MonsterArmourHalvingConstant(monster.RegionTier), stats.FlatArmorPenetration);
                // Crushing Blow, as the live swing rolls it: a share of hits doubled.
                var war = WarTreeRegistry.Resolve(in payload);
                double crushing = war.CrushingChanceWith(AffixFamilies.Totals(in payload));
                if (crushing > 0) net = (long)(net * (1 + crushing * (WarEffects.CrushingMultiplier - 1)));
                int knowYourPrey = SimulationEngine.KnowYourPreyTenthsPct(in payload, in monster);
                if (knowYourPrey > 0) net += (net * knowYourPrey / 1000L);
                int mastery = BossAscensionRegistry.MasteryTenthsPctFor(payload.BossAscensionPacked, monster.RegionTier);
                if (mastery > 0) net += (net * mastery / 1000L);
                int bossbane = SimulationEngine.BossbaneTenthsPctFor(in payload, in monster);
                if (bossbane > 0) net += (net * bossbane / 1000L);
                if (war.RegionBossDamageTenthsPct > 0 && SimulationEngine.IsRegionBossId(monster.Id))
                    net += (net * war.RegionBossDamageTenthsPct / 1000L);
                net = (long)(net * (double)SimulationEngine.LiveCodexDamageMultiplier(in payload));
                if (stats.SetFireDamageMultiplierPct > 0f)
                {
                    net = (long)(net * (1.0 + (stats.SetFireDamageMultiplierPct / 100.0)));
                }
                long burn = stats.SetBurnApplicationActive ? (long)(net * (double)SimulationEngine.BurnDamageFraction) : 0;
                return net + burn;
            }

            /// <summary>
            /// Health one swing gives back on average: Bloodthirst on the hit,
            /// lifesteal capped at 1% of the bar per hit - both on the post-armour
            /// figure before burn, as the tick applies them.
            /// </summary>
            public double ExpectedHeal(long lifestealCeiling)
            {
                if (_lifestealPct <= 0f && _bloodthirstTenths <= 0) return 0.0;
                return (PNormal * HealOn(_normal, lifestealCeiling)) + (PCrit * HealOn(_crit, lifestealCeiling)) + (PDouble * HealOn(_double, lifestealCeiling));
            }

            private double HealOn(double landed, long lifestealCeiling)
            {
                double hit = landed / _burnFactor;
                double heal = 0.0;
                if (_bloodthirstTenths > 0) heal += hit * _bloodthirstTenths / 1000.0;
                if (_lifestealPct > 0f) heal += Math.Min(lifestealCeiling, hit * (_lifestealPct / 100.0));
                return heal;
            }
        }
    }
}
