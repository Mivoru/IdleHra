using System;
using System.Linq;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The Chronicle pass's numbers, pinned to the table the owner approved on
    /// 2026-11-15 - printed as well, so a change shows its new totals.
    /// </summary>
    public class ChronicleRegistryTests
    {
        private readonly ITestOutputHelper _output;
        public ChronicleRegistryTests(ITestOutputHelper output) => _output = output;

        private static readonly ChronicleSeason Veles = ChronicleRegistry.Season(1);

        [Fact]
        public void TheApprovedSeasonTotals()
        {
            var all = Enumerable.Range(1, ChronicleRegistry.Levels).SelectMany(l => ChronicleRegistry.RewardsFor(l, Veles)).ToList();
            int diamonds = all.Where(r => r.Kind == ChronicleRewardKind.Diamonds).Sum(r => r.Amount);
            int goldMinutes = all.Where(r => r.Kind == ChronicleRewardKind.Gold).Sum(r => r.Amount);
            int ticketSets = all.Where(r => r.Kind == ChronicleRewardKind.Tickets).Sum(r => r.Amount);
            int goldChests = all.Count(r => r.Kind == ChronicleRewardKind.LootChest && r.Amount == (int)LootChestTier.Gold);
            int ancientChests = all.Count(r => r.Kind == ChronicleRewardKind.LootChest && r.Amount == (int)LootChestTier.Ancient);
            int legendaryWardrobe = all.Count(r => r.Kind == ChronicleRewardKind.WardrobeChest && r.Amount == CosmeticRegistry.Legendary);
            _output.WriteLine($"diamonds {diamonds}, gold {goldMinutes / 60.0:0.#} h, tickets {ticketSets}, chests gold {goldChests} ancient {ancientChests} wardrobe {legendaryWardrobe}");

            Assert.Equal(300, diamonds);
            Assert.Equal(25 * 60, goldMinutes);
            Assert.Equal(10, ticketSets);
            Assert.Equal(3, goldChests);
            Assert.Equal(2, ancientChests);
            Assert.Equal(2, legendaryWardrobe);
        }

        [Fact]
        public void TheKeepsakesSitAt25_40_50()
        {
            Assert.Contains(ChronicleRegistry.RewardsFor(25, Veles), r => r.Kind == ChronicleRewardKind.Avatar);
            Assert.Contains(ChronicleRegistry.RewardsFor(40, Veles), r => r.Kind == ChronicleRewardKind.Frame);
            Assert.Contains(ChronicleRegistry.RewardsFor(50, Veles), r => r.Kind == ChronicleRewardKind.Pet);
        }

        [Fact]
        public void EveryLevelPaysSomething()
        {
            foreach (int l in Enumerable.Range(1, ChronicleRegistry.Levels))
            {
                Assert.NotEmpty(ChronicleRegistry.RewardsFor(l, Veles));
                Assert.NotEmpty(ChronicleRegistry.RewardsFor(l, ChronicleRegistry.Season(7)));
            }
        }

        /// <summary>A season with no paintings must not promise a pet or avatar it cannot give.</summary>
        [Fact]
        public void ASeasonWithoutArtPaysChestsInstead()
        {
            var bare = ChronicleRegistry.Season(3);
            Assert.False(bare.HasArt);
            var all = Enumerable.Range(1, ChronicleRegistry.Levels).SelectMany(l => ChronicleRegistry.RewardsFor(l, bare)).ToList();
            Assert.DoesNotContain(all, r => r.Kind is ChronicleRewardKind.Avatar or ChronicleRewardKind.Pet or ChronicleRewardKind.Frame);
            Assert.Equal("The Wild Hunt", bare.Name);
        }

        /// <summary>
        /// An artless season's frame is registered nowhere, so granting it wrote a
        /// row the wardrobe skips. Level 40 pays a Legendary wardrobe chest and
        /// keeps its +25 diamonds; the season still has the approved diamond total.
        /// </summary>
        [Fact]
        public void ASeasonWithoutArt_PaysAWardrobeChestForItsFrame()
        {
            var bare = ChronicleRegistry.Season(3);
            var forty = ChronicleRegistry.RewardsFor(40, bare);
            Assert.Contains(forty, r => r.Kind == ChronicleRewardKind.WardrobeChest && r.Amount == CosmeticRegistry.Legendary);
            Assert.Contains(forty, r => r.Kind == ChronicleRewardKind.Diamonds && r.Amount == ChronicleRegistry.BonusDiamonds);
            Assert.DoesNotContain(CosmeticRegistry.All, c => c.Id == bare.FrameId);
            var all = Enumerable.Range(1, ChronicleRegistry.Levels).SelectMany(l => ChronicleRegistry.RewardsFor(l, bare)).ToList();
            Assert.Equal(300, all.Where(r => r.Kind == ChronicleRewardKind.Diamonds).Sum(r => r.Amount));
        }

        [Fact]
        public void LevelsAndOverflow()
        {
            Assert.Equal(0, ChronicleRegistry.LevelFor(99));
            Assert.Equal(1, ChronicleRegistry.LevelFor(100));
            Assert.Equal(50, ChronicleRegistry.LevelFor(5000));
            Assert.Equal(50, ChronicleRegistry.LevelFor(9000));
            Assert.Equal(0, ChronicleRegistry.OverflowChestsFor(5099));
            Assert.Equal(1, ChronicleRegistry.OverflowChestsFor(5100));
            // A perfect season is 30 x 200 XP = 6,000: ten bonus chests at most.
            Assert.Equal(10, ChronicleRegistry.OverflowChestsFor(30 * 200));
        }

        [Fact]
        public void SeasonOneStartsOn15November2026_AndSeasonsAre30Days()
        {
            int day = (int)(new DateTime(2026, 11, 15) - new DateTime(1970, 1, 1)).TotalDays;
            Assert.Equal(ChronicleRegistry.FirstSeasonDayKey, day);
            Assert.Equal(1, ChronicleRegistry.SeasonNumberFor(day));
            Assert.Equal(1, ChronicleRegistry.SeasonNumberFor(day + 29));
            Assert.Equal(2, ChronicleRegistry.SeasonNumberFor(day + 30));
            Assert.Equal(13, ChronicleRegistry.SeasonNumberFor(day + 12 * 30));
            // The names cycle after twelve.
            Assert.Equal("Veles' Chronicle", ChronicleRegistry.Season(13).Name);
        }

        [Fact]
        public void TheSeasonKeepsakesAreRegistered()
        {
            Assert.NotNull(PetRegistry.Find(Veles.PetId));
            Assert.Equal(ChronicleRegistry.PetPct, PetRegistry.Find(Veles.PetId)!.Bonuses.Single().Pct);
            Assert.Contains(CosmeticRegistry.All, c => c.Id == Veles.AvatarId && c.Bound && c.Kind == CosmeticKind.Avatar);
            Assert.Contains(CosmeticRegistry.All, c => c.Id == Veles.FrameId && c.Bound && c.Kind == CosmeticKind.Frame);
        }

        /// <summary>Season 2 (opened 2026-12-15) has its own keepsakes, never season 1's or the fallback chests.</summary>
        [Fact]
        public void SeasonTwo_Morana_HasItsKeepsakes()
        {
            var morana = ChronicleRegistry.Season(2);
            Assert.True(morana.HasArt);
            Assert.Equal("Morana's Chronicle", morana.Name);
            Assert.Equal(PetStat.Xp, PetRegistry.Find(morana.PetId)!.Bonuses.Single().Stat);
            Assert.Equal(ChronicleRegistry.PetPct, PetRegistry.Find(morana.PetId)!.Bonuses.Single().Pct);
            Assert.Contains(CosmeticRegistry.All, c => c.Id == morana.AvatarId && c.Bound && c.Kind == CosmeticKind.Avatar);
            Assert.Contains(CosmeticRegistry.All, c => c.Id == morana.FrameId && c.Bound && c.Kind == CosmeticKind.Frame);
            Assert.Contains(ChronicleRegistry.RewardsFor(25, morana), r => r.Kind == ChronicleRewardKind.Avatar);
            Assert.Contains(ChronicleRegistry.RewardsFor(40, morana), r => r.Kind == ChronicleRewardKind.Frame);
            Assert.Contains(ChronicleRegistry.RewardsFor(50, morana), r => r.Kind == ChronicleRewardKind.Pet);
            Assert.NotEqual(Veles.PetId, morana.PetId);
        }

        /// <summary>
        /// Modul: THE SNOW OWL'S +12% REACHES THE XP TOTAL, AND ONLY THAT
        /// (2026-12-14). A worn pet is folded in by PetRegistry.AddTo, the one
        /// path the tick reads (CachedAffixTotals.XpTenthsPct). The owner
        /// approved +12% XP; this pins that the declared bonus is the paid one.
        /// </summary>
        [Fact]
        public void TheSnowOwl_AddsTwelvePercentXp_AndNothingElse()
        {
            var owl = PetRegistry.Find(ChronicleRegistry.Season(2).PetId)!;
            Assert.Equal("Snow Owl", owl.Name);
            Assert.Equal(PetSource.Chronicle, owl.Source);
            var totals = new EquippedAffixTotals();
            PetRegistry.AddTo(owl, ref totals);
            Assert.Equal(new EquippedAffixTotals { XpTenthsPct = 120 }, totals);
        }

        /// <summary>
        /// Modul: SEASON 2 OPENS BY THE SERVER'S UTC CLOCK (2026-12-14):
        /// 2026-12-15 00:00 UTC, 01:00 in Prague. One tick before is still
        /// season 1, whatever the client's time zone says.
        /// </summary>
        [Fact]
        public void SeasonTwo_OpensAtUtcMidnightOn15December2026()
        {
            var opens = new DateTime(2026, 12, 15, 0, 0, 0, DateTimeKind.Utc);
            Assert.Equal(1, ChronicleRegistry.SeasonNumberFor(MissionEngine.DayKeyOf(opens.AddTicks(-1))));
            Assert.Equal(2, ChronicleRegistry.SeasonNumberFor(MissionEngine.DayKeyOf(opens)));
            Assert.Equal(2, ChronicleRegistry.SeasonNumberFor(MissionEngine.DayKeyOf(new DateTime(2027, 1, 13, 23, 59, 59, DateTimeKind.Utc))));
            Assert.Equal(3, ChronicleRegistry.SeasonNumberFor(MissionEngine.DayKeyOf(new DateTime(2027, 1, 14, 0, 0, 0, DateTimeKind.Utc))));
            Assert.Equal(ChronicleRegistry.StartDayOf(2), MissionEngine.DayKeyOf(opens));
        }

        /// <summary>The plan's promise: every mission on 25 of the 30 days reaches level 50.</summary>
        [Fact]
        public void TwentyFiveFullMissionDaysReachTheEnd()
        {
            int fullDay = MissionRegistry.MissionsPerDay * MissionRegistry.XpPerMission + MissionRegistry.XpAllDoneBonus;
            Assert.Equal(ChronicleRegistry.Levels, ChronicleRegistry.LevelFor(25 * fullDay));
            Assert.True(ChronicleRegistry.LevelFor(24 * fullDay) < ChronicleRegistry.Levels);
        }
    }
}
