using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;

namespace FolkIdle.Bots
{
    /// <summary>
    /// The bot's small decision rules, kept pure so the tests can pin them
    /// without a server. Each one exists because a night run measured the
    /// bot getting it wrong; the reasons are on the callers in BotBrain.
    /// </summary>
    public static class BotRules
    {
        /// <summary>A chore's wait, 40% shorter to 40% longer than asked; the same on average.</summary>
        /// <remarks>
        /// Modul: NOBODY OPENS THE FORGE EVERY 180 SECONDS (2026-12-24). A bot
        /// with nothing but spares to fuse did, twenty times in a row, and the
        /// server restricted it as the script it is. The owner asked for bots
        /// that play like people, uneven pauses included.
        /// </remarks>
        public static double Varied(double minutes, Random rng) => minutes * (0.6 + 0.8 * rng.NextDouble());

        /// <summary>
        /// For each armour set, the best owned pieces that would be new on the
        /// character - two or more, since one is a plain swap.
        /// </summary>
        /// <remarks>
        /// Modul: ONE PIECE AT A TIME NEVER CHANGES SETS. The projection counts
        /// set bonuses, but from a full five-piece set every single swap loses
        /// one, so a bot kept region 2's set with region 3's in its chest.
        /// </remarks>
        public static List<List<long>> SetKits(IEnumerable<(long Id, string BaseId, double Score)> wearable, IEnumerable<string> wornBaseIds)
        {
            var wornSetInSlot = wornBaseIds.GroupBy(EquipmentSlotEngine.ResolveSlotIndex)
                .ToDictionary(g => g.Key, g => ArmourSetRegistry.SetIdOf(g.First()));
            return wearable.Where(p => ArmourSetRegistry.SetIdOf(p.BaseId) > 0)
                .GroupBy(p => ArmourSetRegistry.SetIdOf(p.BaseId))
                .Select(set => set.GroupBy(p => EquipmentSlotEngine.ResolveSlotIndex(p.BaseId))
                    .Where(slot => !wornSetInSlot.TryGetValue(slot.Key, out int now) || now != set.Key)
                    .Select(slot => slot.OrderByDescending(p => p.Score).First().Id)
                    .ToList())
                .Where(kit => kit.Count >= 2)
                .ToList();
        }

        /// <summary>
        /// The expedition length a persona picks: someone who checks in every
        /// N hours takes the longest trip that is back by then (never shorter
        /// than the shortest one), someone who is always around takes the
        /// middle one. See BotBrain.ExpeditionsAsync.
        /// </summary>
        public static int ExpeditionHours(double checkInEveryGameHours, IReadOnlyList<int> durations)
        {
            if (durations.Count == 0) return 0;
            var sorted = durations.OrderBy(h => h).ToList();
            if (checkInEveryGameHours <= 0) return sorted[sorted.Count / 2];
            double reach = Math.Max(checkInEveryGameHours, sorted[0]);
            return sorted.Where(h => h <= reach).DefaultIfEmpty(sorted[^1]).Max();
        }

        /// <summary>
        /// Modul: A REFUSAL NEEDS AN ANSWER, NOT JUST A CLOCK (night
        /// 2026-11-05). The window was 8 game seconds, which is 0.4 wall
        /// seconds at x20 - shorter than a command's round trip plus the next
        /// snapshot. The x20 reference logged 394 "refused (halt 0, result 0)"
        /// changes against 56 in lockstep, and 153 trips ended as refused
        /// against 17: the paced bot was striking fights the server had
        /// accepted. Paced, the window now also waits two wall seconds and two
        /// state frames after the command (ten wall seconds at most). Lockstep
        /// keeps the game-time rule: its frames follow the conductor's steps,
        /// and the server answers inside the step that carried the command.
        /// At x1, 8 game seconds is already longer than the wall floor.
        /// </summary>
        public static bool ConfirmationWindowOver(bool lockstep, double gameSeconds, double wallSeconds, long framesSince)
        {
            if (gameSeconds <= 8) return false;
            if (lockstep) return true;
            return wallSeconds >= 10 || (wallSeconds >= 2 && framesSince >= 2);
        }

        /// <summary>
        /// Hours of fighting one fishing trip stocks up for.
        /// </summary>
        /// <remarks>
        /// Modul: A NEW CHARACTER OUTGROWS ITS FOOD (live bots, 2026-12-22). At
        /// level 1 the fight eats up to 770 fish an hour, at level 6 a fraction
        /// of it. Stocking three hours at level 1 kept a live bot at the river
        /// for 49 minutes, still level 1, while its twin fished 17 minutes and
        /// reached level 5. No player waits that long for the first fight.
        /// </remarks>
        public static double FishingHours(int level) => level < 10 ? 1 : 3;

        /// <summary>What a bot does about an unbeaten region boss.</summary>
        public enum BossPlan { Wait, Attempt, FishFirst }

        /// <summary>
        /// Fight the boss now, stock food for it, or leave it for later.
        /// </summary>
        /// <remarks>
        /// Modul: "DIES WITH FOOD" MAY ONLY MEAN "THE LARDER IS SMALL" (live
        /// bots, 2026-12-22). The projection runs an hour, so a boss fight that
        /// a stocked larder carries reads as lost on 149 fish. The bot fished
        /// only for better XP, never for the boss, and patient2 stood at level
        /// 19 in front of a boss its twin beat at 15. The door needs one kill,
        /// and the first one is up to seven times the farmed health
        /// (BossFirstClearRules), so food for that many kills is enough to try.
        /// foodLastsSeconds is 0 unless the fight was lost to an empty larder.
        /// </remarks>
        public static BossPlan PlanBoss(bool holds, double foodLastsSeconds, double secondsPerKill, double firstClearHpMultiplier, int foodHeld, double foodPerHour)
        {
            if (holds) return BossPlan.Attempt;
            if (foodLastsSeconds <= 0) return BossPlan.Wait;
            if (foodLastsSeconds >= secondsPerKill * firstClearHpMultiplier * 1.5) return BossPlan.Attempt;
            return foodHeld < foodPerHour ? BossPlan.FishFirst : BossPlan.Wait;
        }

        /// <summary>
        /// Whether a gear hunt can go on: the fight holds, or is lost only
        /// because the larder empties, a quarter of an hour from now or later.
        /// </summary>
        /// <remarks>
        /// Modul: THE SAME HOUR AS PlanBoss (live bots, 2026-12-22). optimal1
        /// hunted region 2 until its larder held less than an hour of food,
        /// then every region 2 fight read as lost and it went back to region 1
        /// - and never fished, because region 1 needed no food. The fishing
        /// rule (NeedsHuntFood) refills it long before the quarter hour.
        /// </remarks>
        public static bool HuntHolds(bool safe, bool fed, double foodLastsSeconds, bool hasFood)
            => safe || (hasFood && (fed || foodLastsSeconds >= 900));

        /// <summary>Under half an hour of the hunt's food is left.</summary>
        public static bool NeedsHuntFood(bool safe, double foodPerHour, int foodHeld)
            => !safe && foodHeld < foodPerHour * 0.5;

        /// <summary>
        /// Whether to fight in the newest region for its gear although an older
        /// one pays more XP.
        /// </summary>
        /// <remarks>
        /// Modul: THE BEST XP CAN BE THE WRONG REGION (live bots, 2026-12-22).
        /// Region 1 pays 0.200 XP for each point of health and region 2 0.147,
        /// so a bot that picks by XP never left region 1: level 26 and not one
        /// region 2 fight. The region 2 boss needs region 2 gear
        /// (BossWallTests), and chests aside it drops there. A player who stands
        /// before that boss goes and gets it, unless the XP is a pittance.
        /// </remarks>
        public static bool HuntForGear(int region, bool bossWaits, double regionXpPerHour, double bestXpPerHour)
            => region >= 2 && bossWaits && regionXpPerHour > 0 && regionXpPerHour >= bestXpPerHour * 0.3;

        /// <summary>
        /// The oldest region whose spares are worth the Forge's fee. Before a
        /// waiting boss it is that boss's own region: one idle bot paid
        /// 730,000 gold for a region 1 wand while the region 2 boss waited for
        /// region 2 gear (live bots, 2026-12-23).
        /// </summary>
        public static int OldestRegionToFuse(int region, bool bossWaits)
            => bossWaits ? region : Math.Max(1, region - 1);

        /// <summary>
        /// Whether a pile is worth another press: never pressed, or something
        /// changed since the server left it as it was.
        /// </summary>
        /// <remarks>
        /// Modul: ONE STUCK PILE HELD UP ALL THE OTHERS (live bots, 2026-12-23).
        /// The bot always took its best pile. Three Sentry Gauntlets the server
        /// would not fuse were pressed in every run for a day, and no other
        /// pile was. A player sees that nothing happened and takes the next.
        /// </remarks>
        public static bool PileWorthFusing((int Count, long Gold)? lastPress, int count, long gold)
            => lastPress is not { } last || count != last.Count || gold >= last.Gold * 2;

        /// <summary>
        /// The building the village works towards: the most urgent one the
        /// player can pay for by gathering. 0 when none is within reach.
        /// </summary>
        /// <remarks>
        /// Modul: WAITING FOR A MATERIAL BEHIND A LOCKED DOOR (live bots,
        /// 2026-12-22). Town Hall 5 asks for region 3's log and ore. The bots
        /// held region 2, ranked the Town Hall first, and would build nothing
        /// ranked far below it while they waited - so the Forge stood at 7 for
        /// good, the region 2 boss asks for rarity 8, and the Forge's level is
        /// the rarity it can make. The door to region 3 was that boss.
        /// </remarks>
        public static int BuildingToWorkTowards(IEnumerable<(int Id, int Rank, bool Reachable)> options)
            => options.Where(o => o.Reachable).OrderBy(o => o.Rank).ThenBy(o => o.Id).Select(o => o.Id).FirstOrDefault();

        /// <summary>
        /// What each worn piece the waiting boss asks for adds to a build's
        /// score: 5%, so a full set outweighs a third of the XP and no more.
        /// </summary>
        public static double BossGearFactor(bool bossWaits, int piecesThatMeet)
            => bossWaits ? 1 + 0.05 * Math.Clamp(piecesThatMeet, 0, 8) : 1;

        /// <summary>The Forge comes first while it cannot make the rarity the waiting boss asks for.</summary>
        public static bool ForgeHoldsBossBack(int forgeLevel, bool bossWaits, int requiredTier)
            => bossWaits && forgeLevel < requiredTier;

        /// <summary>
        /// Go fishing before the larder is empty: when the best fight that needs
        /// food beats every fight that holds without it, and the food held
        /// covers less than half an hour of that fight.
        /// </summary>
        public static bool NeedsFoodTopUp(int foodHeld, double foodFightXpPerHour, double bestSafeXpPerHour, double foodPerHour)
        {
            if (foodPerHour <= 0) return false;
            if (foodFightXpPerHour <= bestSafeXpPerHour) return false;
            return foodHeld < foodPerHour * 0.5;
        }
    }
}
