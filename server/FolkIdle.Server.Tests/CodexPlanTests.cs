using System;
using System.Collections.Generic;
using System.Linq;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The Codex screen's advice: the multipliers it quotes are the ones the
    /// engine pays, and the hour it promises is the pace it was handed.
    /// </summary>
    public class CodexPlanTests
    {
        public CodexPlanTests()
        {
            ContentRegistry.Initialize();
        }

        private static CodexPlan.MonsterPlan Row(CodexPlan.Response plan, int id) => plan.Monsters.Single(m => m.MonsterId == id);

        [Fact]
        public void ANewPlayer_SeesEveryCanonicalMonster_AndNoBonusYet()
        {
            var plan = CodexPlan.Build(Array.Empty<(int, int, int)>(), _ => 0.0);

            Assert.Equal(Enumerable.Range(91, 25), plan.Monsters.Select(m => m.MonsterId));
            Assert.Equal(1.0, plan.DamageMultiplier);
            Assert.Equal(1.0, plan.YieldMultiplier);
            // No pace: nothing is promised.
            Assert.All(plan.Monsters, m =>
            {
                Assert.Equal(0, m.KillsPerHour);
                Assert.Equal(0, m.SecondsToRequired);
                Assert.Equal(1.0, m.DamageAfterHour);
                Assert.Equal(m.MonsterId % 5 == 0 ? 100 : 1000, m.RequiredKills);
            });
        }

        [Fact]
        public void AnHour_AddsTheLevelsTheEngineWouldPay()
        {
            // 25 kills at level 2, ten seconds each: 385 after the hour = level 38.
            var rows = new List<(int, int, int)> { (91, 2, 25), (96, 98, 980) };
            var plan = CodexPlan.Build(rows, id => id == 91 ? 10.0 : 0.0);

            Assert.Equal(100, plan.LevelSum);
            Assert.Equal(1.40, plan.DamageMultiplier, 3);
            Assert.Equal(1.50, plan.YieldMultiplier, 3);

            var mouse = Row(plan, 91);
            Assert.Equal(360, mouse.KillsPerHour);
            Assert.Equal(9750, mouse.SecondsToRequired);
            Assert.Equal((double)CodexEngine.DamageMultiplierFor(136), mouse.DamageAfterHour);
            Assert.Equal((double)CodexEngine.YieldMultiplierFor(136), mouse.YieldAfterHour);

            // One it cannot hurt adds nothing.
            Assert.Equal(plan.DamageMultiplier, Row(plan, 96).DamageAfterHour);
        }

        [Fact]
        public void TheFasterMonster_AddsMore_WhateverItsRegion()
        {
            var plan = CodexPlan.Build(Array.Empty<(int, int, int)>(), id => id == 91 ? 4.0 : 20.0);
            Assert.All(plan.Monsters.Where(m => m.MonsterId != 91),
                m => Assert.True(m.DamageAfterHour < Row(plan, 91).DamageAfterHour));
        }

        [Fact]
        public void TheHarvestBonus_StopsAtItsCap_AndADoneMonsterHasNoTimeLeft()
        {
            var plan = CodexPlan.Build(new List<(int, int, int)> { (91, 5000, 50_000) }, _ => 1.0);
            Assert.Equal(CodexEngine.MaxYieldMultiplier, plan.YieldMultiplier);
            Assert.Equal(CodexEngine.MaxYieldMultiplier, Row(plan, 92).YieldAfterHour);
            Assert.Equal(0, Row(plan, 91).SecondsToRequired);
            Assert.Equal(1000, Row(plan, 92).SecondsToRequired);
        }
    }
}
