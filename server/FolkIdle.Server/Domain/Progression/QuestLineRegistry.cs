using System;
using System.Collections.Generic;
using System.Linq;
using FolkIdle.Server.Engine;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// Everything the quest line's predicates read, loaded once per request by
    /// QuestLineEngine.LoadFactsAsync. A plain record so a test can build any
    /// player it likes without a database.
    /// </summary>
    /// <remarks>
    /// Modul: EVERY FIELD IS A DURABLE FACT, never client state. Where the
    /// "has this ever happened" evidence is a counter or a ledger row it is
    /// named for what it IS (FusionsCompleted, GoldSpentOnReroll); the acts with
    /// no evidence of their own are answered by the engine's latch, not here.
    /// </remarks>
    public sealed record QuestFacts
    {
        public int Level { get; init; }
        public long Gold { get; init; }
        public int Diamonds { get; init; }
        public int HighestUnlockedRegion { get; init; } = 1;
        /// <summary>The market's trade licence: listing and buying both need a guild.</summary>
        public bool InGuild { get; init; }

        public int ForgeLevel { get; init; }
        public int BreedingGroundsLevel { get; init; }
        /// <summary>Any building at level 1 or above, or an upgrade under way.</summary>
        public bool AnyVillageBuildingStarted { get; init; }

        public long FusionsCompleted { get; init; }
        public long GoldSpentOnFusion { get; init; }
        public long RerollsPerformed { get; init; }
        public long GoldSpentOnReroll { get; init; }
        public long GoldSpentOnVillage { get; init; }
        public long GoldSpentOnBreeding { get; init; }
        public long GoldSpentOnDelve { get; init; }

        public int InheritanceLevelsBought { get; init; }
        public int DelveDeepestFloor { get; init; }
        /// <summary>A sell listing is open, or one of the player's listings has sold.</summary>
        public bool HasOpenOrSoldListing { get; init; }
        /// <summary>The player has a row on the CURRENT world boss's board.</summary>
        public bool HasWorldBossAttemptRow { get; init; }
        public int HighestAscensionStep { get; init; }
        public int RebirthCount { get; init; }
        public long GoldFromChestSales { get; init; }
        public bool AutoSellRuleSet { get; init; }
        /// <summary>
        /// A potion is running or waiting on a shelf. Momentary, not durable -
        /// the engine's latch makes it a fact the first time it is seen.
        /// </summary>
        public bool PotionRunningOrShelved { get; init; }

        // Modul: the five facts below were added 2026-11-20, when the quest
        // line had fallen six weeks behind the game: daily missions, the
        // dungeons, situational builds and Nav all shipped after the last step
        // was written, and no tier of the tutorial named any of them.

        /// <summary>A daily mission or a Chronicle pass level has ever been claimed.</summary>
        public bool MissionOrPassClaimed { get; init; }
        /// <summary>DungeonEngine.IsOpen: the region-2 boss is beaten.</summary>
        public bool DungeonsOpen { get; init; }
        /// <summary>A dungeon stage was won, or a dungeon fight was counted by the missions.</summary>
        public bool DungeonFought { get; init; }
        /// <summary>A saved build is bound to at least one activity (BuildPreset.BoundActivities).</summary>
        public bool BuildBoundToActivity { get; init; }
        /// <summary>NavRules.Enabled() and NavRules.IsOpen: Malakor is beaten on a server running Nav.</summary>
        public bool NavOpen { get; init; }
        public int NavRunsTotal { get; init; }
    }

    public readonly record struct QuestReward(int Region, long Gold, string MaterialLog, string MaterialOre, int MaterialQuantity);

    /// <summary>
    /// One step of the quest line. <see cref="Unlocked"/> and <see cref="Done"/>
    /// are pure predicates over <see cref="QuestFacts"/>; the engine ORs Done
    /// with the durable latch.
    /// </summary>
    public sealed record QuestStep(
        string Id,
        int Order,
        string Title,
        string Explanation,
        string Screen,
        string[] GuideTargets,
        string UnlockHint,
        Func<QuestFacts, bool> Unlocked,
        Func<QuestFacts, bool> Done);

    /// <summary>
    /// The owner's quest line (2026-10-07, caught up 2026-11-20): the acts a player is MADE to try
    /// once, because a friend played for weeks without learning that fusion or
    /// affix reroll existed. Static definitions only; QuestLineEngine decides
    /// state and pays.
    /// </summary>
    /// <remarks>
    /// Modul: THE ORDER IS THE OWNER'S, and so is the rule that a step is done
    /// only when the act HAPPENED. A step never completes because a screen was
    /// opened or a button was merely visible - which is the difference between
    /// this and the tier-three objectives (tutorialObjectives.ts), which are
    /// acknowledged by being read. The client mirrors NOTHING from here: titles,
    /// explanations, screens and highlight targets all arrive in the quest
    /// view, so a retune is one edit on the server.
    ///
    /// Modul: EACH UNLOCK IS THE LEVEL OR BUILDING THAT MAKES THE ACT POSSIBLE,
    /// mirroring what the menu already gates (client ui/unlocks.ts): the Forge
    /// opens at level 5, the Market at 10, the Delve with its first entry fee in
    /// hand. Rebirth is gated at RebirthRules.RenownLevel rather than offered
    /// at any level - a rebirth is allowed at level 2 but resets the whole life,
    /// so the one step that wipes progress must not be pointed at a newcomer.
    /// A step the player has ALREADY done is never locked, whatever its unlock
    /// says: a veteran who fused a year ago sees it ticked, not greyed.
    ///
    /// Modul: GuideTargets ARE `data-guide` VALUES in client_web, most specific
    /// first - the same convention as guided.ts. They are the server's words
    /// for "which control", so adding one means putting the attribute on the
    /// button; the client degrades to the explanation alone when none is on the
    /// page (an empty chest has no Fuse button to light).
    /// </remarks>
    public static class QuestLineRegistry
    {
        // Modul: 2026-10-07 evening, owner: a friend never found out the chest
        // can be cleared in one go or that drops can sell themselves. Both are
        // the first chores a player meets, so they go first.
        public const string ClearChest = "clear_chest";
        public const string AutoSell = "auto_sell";
        public const string Fuse = "fuse";
        public const string Reroll = "reroll";
        public const string Village = "village";
        public const string Market = "market";
        public const string Breed = "breed";
        public const string Inheritance = "inheritance";
        public const string Delve = "delve";
        public const string WorldBoss = "world_boss";
        public const string Ascension = "ascension";
        public const string Rebirth = "rebirth";
        public const string Potion = "potion";
        public const string Missions = "missions";
        public const string Dungeon = "dungeon";
        public const string Builds = "builds";
        public const string Nav = "nav";
        public const int PotionOpenLevel = 5;

        public const int ForgeOpenLevel = 5;
        public const int MarketOpenLevel = 10;
        public const int WorldBossOpenLevel = 10;

        /// <summary>
        /// Modul: BREEDING IS SURFACED WHEN THE FIRST REBIRTH IS NEAR (owner
        /// 2026-10-14). It works from the moment the Breeding Grounds stand,
        /// but asking a level-15 player to plan a bloodline is asking them to
        /// learn the endgame before the game. Ten levels before Renown is when
        /// a child bred now is one the next run can start with. The client's
        /// menu rule mirrors it (unlocks.ts BLOODLINE_NEAR_LEVEL, pinned by
        /// serverMirrors.test.ts).
        /// </summary>
        public const int BloodlineNearLevel = RebirthRules.RenownLevel - 10;

        private static bool ForgeOpen(QuestFacts f) => f.Level >= ForgeOpenLevel || f.ForgeLevel >= 1;

        /// <summary>The first thing Inheritance sells - its cheapest level, in diamonds.</summary>
        public static long CheapestInheritanceLevel => InheritanceRegistry.GetUpgradeCost(0);

        public static readonly IReadOnlyList<QuestStep> Steps = new QuestStep[]
        {
            new(ClearChest, 1, "Clear out the chest",
                "Drops pile up in the Village Chest. Open \"Clear out\" there to sell everything up to a rarity in one go - up to Epic is safe; Legendary and better is never swept.",
                "chest", new[] { "chest-sweep-sell", "chest-sweep" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.GoldFromChestSales > 0),

            new(AutoSell, 2, "Set an auto-sell rule",
                "Under \"Auto-sell rules\" in the Chest, pick a rarity and drops at or below it sell the moment they land, per region if you like. No more clearing by hand.",
                "chest", new[] { "chest-rules" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.AutoSellRuleSet),

            // Modul: 2026-11-20. The Chronicle is a side bubble, not a menu
            // screen, so the step points at Home and lights the bubble; the
            // missions are the daily reason to come back, and a player who
            // never opens the bubble never learns the pass exists.
            new(Missions, 3, "Finish a daily mission",
                "The Chronicle bubble at the side of the screen holds six daily missions. Each one pays Chronicle XP, and the Chronicle pass turns that XP into rewards over the season - claim them in the same window.",
                "hub", new[] { "chronicle" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.MissionOrPassClaimed),

            new(Fuse, 4, "Fuse an item",
                "The Forge fuses spare pieces of one rarity into one of the next rarity up. Fusing is how gear climbs past what drops.",
                "forge", new[] { "forge-fuse" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.FusionsCompleted > 0 || f.GoldSpentOnFusion > 0),

            new(Reroll, 5, "Reroll an affix",
                // 2026-10-11: the step now teaches the affix RARITY axis - a
                // player stuck at boss 4 for days had rerolled without ever
                // learning that the boss gates on Epic affixes.
                "The Forge can reroll one affix on a piece you own for gold. The slot stays; what is in it changes. " +
                "Every affix also has its own rarity - Common, Uncommon, Rare, Epic, Legendary - and rerolling is the way to land " +
                "a rarer one. The bosses of regions 4 and 5 want Epic and Legendary affixes.",
                "forge", new[] { "forge-reroll", "forge-reroll-item" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.RerollsPerformed > 0 || f.GoldSpentOnReroll > 0),

            new(Village, 6, "Upgrade a village building",
                "Some buildings make logs and ore by themselves, others open whole systems. The Village screen names the one to start with. An upgrade finishes on its own.",
                "village", new[] { "village-upgrade" }, $"Reach level {ForgeOpenLevel}",
                ForgeOpen,
                f => f.AnyVillageBuildingStarted || f.GoldSpentOnVillage > 0),

            // Herbs and potions (step 5, 2026-10-31): the herbs a newcomer picks
            // have a use, and the shelf is a screen nobody finds alone.
            new(Potion, 7, "Brew and drink a potion",
                "Pick herbs on the Gathering screen, brew a potion at Alchemy in Crafting, then put it on a shelf on Auto-Eat and drink it. A potion runs for an hour, online and offline.",
                "larder", new[] { "potion-drink", "potion-stock" }, $"Reach level {PotionOpenLevel}",
                f => f.Level >= PotionOpenLevel,
                f => f.PotionRunningOrShelved),

            new(Market, 8, "List an item on the market",
                "The market is player to player. List a piece you will not wear instead of salvaging it - the mailbox pays you when it sells. Trading needs a guild.",
                "market", new[] { "market-list" }, $"Reach level {MarketOpenLevel} and join a guild",
                f => f.Level >= MarketOpenLevel && f.InGuild,
                f => f.HasOpenOrSoldListing),

            new(Inheritance, 9, "Buy an inheritance level",
                "Inheritance is permanent: diamonds buy a bonus that survives every rebirth. Diamonds come from the Delve.",
                "inheritance", new[] { "inheritance-buy" }, "Hold enough diamonds for the cheapest level",
                f => f.Diamonds >= CheapestInheritanceLevel,
                f => f.InheritanceLevelsBought > 0),

            new(Delve, 10, "Enter the Delve",
                "The Delve turns gold into diamonds, if your nerve holds. The first run of every day is free; after that a run costs an entry fee. Pick a door on each floor, and bank what you have before your lanterns run out.",
                "delve", new[] { "delve-start" }, $"Reach level {ForgeOpenLevel} or hold one entry fee in gold",
                // Modul: 2026-11-20 - the day's first run is free (DelveEngine
                // .StartRunAsync), so holding the fee is no longer the only way
                // in. Level 5 mirrors client unlocks.ts delveOpen.
                f => ForgeOpen(f) || f.Gold >= DelveRegistry.EntryFeeForRegion(f.HighestUnlockedRegion),
                f => f.GoldSpentOnDelve > 0 || f.DelveDeepestFloor > 0),

            new(WorldBoss, 11, "Strike the world boss",
                "One strike a day on the shared boss. Everybody's damage is added up, and the board pays out weekly by damage.",
                "worldboss", new[] { "worldboss-strike" }, $"Reach level {WorldBossOpenLevel}",
                f => f.Level >= WorldBossOpenLevel,
                f => f.HasWorldBossAttemptRow),

            new(Ascension, 12, "Clear a boss Ascension step",
                "Every region boss can be fought again, stronger, at ten steps. Each first clear pays a title and a loot chest; step 10 adds +2% damage against that region for good.",
                "combat", new[] { "ascension-start", "ascension" }, "Defeat the first region's boss",
                f => f.HighestUnlockedRegion >= 2,
                f => f.HighestAscensionStep >= 1),

            // Modul: 2026-11-20. DungeonEngine.IsOpen is the gate the Dungeon
            // screen itself shows, so the step can never point at a closed
            // gate. A lost run leaves BestStage at 0, which is why the mission
            // counter for a dungeon fight also counts as done.
            new(Dungeon, 13, "Fight in a dungeon",
                "Three dungeon gates open with the second region's boss. Each gate takes a ticket - two come back every day - and drops gear of its own school and set. Clear a stage once, then Sweep it for the loot without fighting.",
                "dungeon", new[] { "dungeon-enter" }, "Defeat the second region's boss",
                f => f.DungeonsOpen,
                f => f.DungeonFought),

            // Modul: skill tree v3 (2026-11-14) made builds situational - the
            // world boss, the dungeons and grinding each fight with the build
            // bound to them. A player who never binds one fights everything
            // with a single tree and never sees why the keystones differ.
            new(Builds, 14, "Bind a build to an activity",
                "Under Builds on the Character screen, save your skill tree and attributes into a slot and tap the activities it should fight: world boss, dungeon or grinding. The game switches to it on its own, and switching costs nothing.",
                "character", new[] { "build-presets" }, "Defeat the second region's boss",
                f => f.DungeonsOpen,
                f => f.BuildBoundToActivity),

            // Second to last on purpose: the child is what the rebirth after it
            // carries. Open again after a rebirth (the level is 1 by then).
            new(Breed, 15, "Breed an heir",
                "A rebirth takes your level and gear - your bloodline is what stays. Marry a villager on the Breeding screen: " +
                "the child inherits the four aptitudes, a bonus to damage, gathering, health and luck that grows over the rebirths. " +
                "Field the child from the Hall of Ancestors to raise it, and mark it Keep so it carries.",
                "breeding", new[] { "breeding-start" }, $"Reach level {BloodlineNearLevel} with the Breeding Grounds built",
                f => f.BreedingGroundsLevel >= 1 && (f.Level >= BloodlineNearLevel || f.RebirthCount > 0),
                f => f.GoldSpentOnBreeding > 0),

            new(Rebirth, 16, "Take a Rebirth",
                "A rebirth starts a new life at level 1 but keeps what is permanent. One taken from level 50 or above also adds Renown.",
                "rebirth", new[] { "rebirth-start", "rebirth" }, $"Reach level {RebirthRules.RenownLevel}",
                f => f.Level >= RebirthRules.RenownLevel,
                f => f.RebirthCount > 0),

            // Modul: 2026-11-20. Nav opens with Malakor's fall and has no top;
            // it is the endgame's last door, so it is the line's last step.
            new(Nav, 17, "Descend into Nav",
                "Below the World Tree's roots the depths never end. Each descent spends a charge - one returns every 20 minutes - and every guardian you beat pays Souls, which buy strength that works inside Nav only.",
                "nav", new[] { "nav-descend" }, "Defeat Malakor, the last region's boss",
                f => f.NavOpen,
                f => f.NavRunsTotal > 0),
        };

        public static QuestStep? Find(string? id)
            => id == null ? null : Steps.FirstOrDefault(s => string.Equals(s.Id, id, StringComparison.Ordinal));

        /// <summary>
        /// What ONE step pays for a player whose highest unlocked region is
        /// <paramref name="region"/>.
        /// </summary>
        /// <remarks>
        /// Modul: DERIVED FROM EXISTING PER-REGION CONSTANTS, NOT A NEW TABLE.
        ///
        /// GOLD is a quarter of the region's Delve entry fee
        /// (DelveRegistry.EntryFeeByRegion: 7,000 / 17,000 / 52,500 / 150,000 /
        /// 500,000). That table is already written as "minutes of the region's
        /// own income" and asserted against measured income, so a reward that is
        /// a fixed fraction of it scales with the economy and moves when the
        /// economy is retuned - rather than being a second set of numbers that
        /// silently stops meaning "a few minutes" the next time income changes.
        /// A quarter is a few minutes of play and well under one fusion's fee,
        /// so the reward thanks a player for trying a feature without paying for
        /// the next try.
        ///
        /// MATERIALS are the region's own log and ore - the pair the village's
        /// upgrade ladder asks for at that tier (VillageManagementEngine
        /// .GetTierMaterials) - a quarter of that tier's first upgrade price
        /// each. A handful that makes the next village step cheaper, in the
        /// materials the player is actually short of in that region.
        ///
        /// The reward is the same for every step on purpose: the steps differ in
        /// how much WORK they ask, not in how much they are worth, and a ladder
        /// of growing rewards would make skipping the early ones look free.
        /// </remarks>
        public static QuestReward RewardFor(int region)
        {
            int r = Math.Clamp(region, 1, 5);
            int tierLevel = (r - 1) * 5;
            var mats = VillageManagementEngine.GetTierMaterials(tierLevel);
            long firstUpgrade = VillageManagementEngine.CalculateProductionUpgradeCost(tierLevel);
            int qty = (int)Math.Max(1L, firstUpgrade / 4L);
            long gold = Math.Max(1L, DelveRegistry.EntryFeeForRegion(r) / 4L);
            return new QuestReward(r, gold, mats.Log, mats.Ore, qty);
        }
    }
}
