using System;
using System.Collections.Generic;
using System.Linq;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// One title: a stable slug, the name a player sees, the Deep floor that
    /// earns it (0 = not a Deep title), the colour it is drawn in, and the
    /// animated effect it wears (one of <see cref="TitleEffects.All"/>, "" for none).
    /// </summary>
    public sealed record TitleDefinition(string Slug, string DisplayName, int DeepFloor, string Color, string Effect = "");

    /// <summary>
    /// The animated looks a title can wear on its chip (TitleChip.svelte draws
    /// each one as `fx-{name}`). Modul: THE EFFECT IS THE SERVER'S, like the
    /// name and the colour (owner, 2026-11-30: "titles from the world boss and
    /// the leaderboards should have an animated font with effects"). The client
    /// keeps no table of titles, so a title changes its look here and nowhere
    /// else; client_web/tests/titleEffects.test.ts reads this list and fails if
    /// the chip cannot draw one of them.
    /// </summary>
    public static class TitleEffects
    {
        public const string Gilded = "gilded";
        public const string Ember = "ember";
        public const string Frost = "frost";
        public const string Abyss = "abyss";
        public const string Prism = "prism";
        // Second set (owner, 2026-12-01: "not all of them just a frame - static
        // energy with detailed lightning, fire, wind, particles, a snake that
        // crawls by now and then").
        public const string Storm = "storm";
        public const string Gale = "gale";
        public const string Serpent = "serpent";
        public const string Spirit = "spirit";
        public static readonly IReadOnlyList<string> All = new[] { Gilded, Ember, Frost, Abyss, Prism, Storm, Gale, Serpent, Spirit };
    }

    /// <summary>
    /// Every title in the game, static in code.
    ///
    /// Modul: A MINIMAL TITLE SYSTEM, FIRST EARNED IN THE DEEP (task 37 spec §4).
    /// Before it, nothing in the game was purely a mark of having done
    /// something - every reward was power or currency, which is exactly what a
    /// bottomless gold sink must not pay. A title costs the economy nothing.
    ///
    /// SLUGS ARE STRINGS, NEVER POSITIONS. An ordered list that crosses the wire
    /// as an index drifted ten of twelve entries once (auto-reroll's
    /// KNOWN_AFFIX_IDS), so a player's title is stored and sent by slug, and
    /// the client renders the display name the SERVER sends and keeps no list
    /// of its own. Renaming a title is a one-line change here that touches no
    /// earned row. Names final by the owner, 2026-09-24; Patronage (spec §7)
    /// will add its patron_* titles to this same list.
    /// </summary>
    public static class TitleRegistry
    {
        /// <summary>Worn by an account that has taken RebirthRules.RewardedRebirths.</summary>
        public const string RebirthTitleSlug = "rebirth_max";

        // Modul: declared ABOVE All. Static initialisers run in text order,
        // and Build() reads this - below All it was still null and the whole
        // registry failed to initialise.
        /// <summary>One hue per region boss, so "Wolfbane IV" and "Wyrmbane IV" read apart at a glance.</summary>
        private static readonly string[] AscensionColorByRegion = { "#7ed957", "#ff9f43", "#5ad1ff", "#ff5e5e", "#ffd23f" };

        // Above All for the same reason: Build() reads it.
        private static readonly IReadOnlyDictionary<string, string> EffectBySlug = BuildEffects();

        /// <summary>
        /// The longest a title may be (owner, 2026-12-22). A title is drawn whole
        /// beside a name on a 360px phone; past this it could only be cut off with
        /// three dots, which TitleRegistryTests refuses.
        /// </summary>
        public const int MaxNameLength = 20;

        public static readonly IReadOnlyList<TitleDefinition> All = Build();

        private static IReadOnlyList<TitleDefinition> Build()
        {
            // Modul: THE COLOUR IS THE SERVER'S, like the name (2026-10-09). A
            // title is drawn as a chip in its own colour next to a player's name
            // in chat, on the boards and in rosters; the client renders the hex
            // it is sent and keeps no table of its own. The Deep cools from lamp
            // light to the abyss as it goes down.
            var list = new List<TitleDefinition>
            {
                new TitleDefinition("deep_10", "Lamplighter", 10, "#f2c14e"),
                new TitleDefinition("deep_15", "Deepwalker", 15, "#4fd1c5"),
                new TitleDefinition("deep_20", "Of the Dark Water", 20, "#3ba7f0"),
                new TitleDefinition("deep_30", "Lantern-Eater", 30, "#6c7cff"),
                new TitleDefinition("deep_40", "Where No Bell Rings", 40, "#a66cff"),
                new TitleDefinition("deep_50", "The Bottomless", 50, "#e05cff"),

                // Granted by hand only (the admin mail), never earned in play.
                new TitleDefinition(BetatesterSlug, "Betatester", 0, "#ff7ad9"),
                new TitleDefinition(DevSlug, "DEV", 0, "#ff4d4d"),

                // Samhain: The Cailleach's tiers 3 and 6, first clear, by mail.
                new TitleDefinition(Combat.SeasonalBossRegistry.FrostTitleSlug, "Frost-Touched", 0, "#9fd8ff"),
                new TitleDefinition(Combat.SeasonalBossRegistry.BreakerTitleSlug, "Winterbreaker", 0, "#f09a3e"),
                // Yule: Karachun's tiers 3 and 6, first clear, by mail.
                new TitleDefinition(Combat.SeasonalBossRegistry.HearthKeeperTitleSlug, "Hearth-Keeper", 0, "#f59e0b"),
                new TitleDefinition(Combat.SeasonalBossRegistry.WintersEndTitleSlug, "Winter's End", 0, "#7dd3fc"),

                // Task 114: the tenth and last rebirth (RebirthEngine grants it).
                new TitleDefinition(RebirthTitleSlug, "The Ever-Returning", 0, "#ffd700"),
                // 2026-11-13: the milestones past ten (RebirthRules.TitleMilestones).
                new TitleDefinition("rebirth_bloodline", "Keeper of the Blood", 0, "#e05a7a"),
                new TitleDefinition("rebirth_undying", "The Undying", 0, "#b48cff"),
                new TitleDefinition("rebirth_wheel", "Wheel of Ages", 0, "#7fe0ff"),
                // Rebirth Trials (RebirthTrials.All, 2026-11-13).
                new TitleDefinition("trial_want", "The Frugal", 0, "#c9a227"),
                new TitleDefinition("trial_slow_hand", "The Patient", 0, "#6fb3a8"),
                new TitleDefinition("trial_frailty", "The Unbroken", 0, "#d26464"),
                new TitleDefinition("trial_iron", "Ironborn", 0, "#9aa4b1"),
                // Expeditions (ExpeditionRules.TitleMilestones, 2026-11-13).
                new TitleDefinition("expedition_10", "Pathfinder", 0, "#8fbf6a"),
                new TitleDefinition("expedition_50", "Far-Strider", 0, "#5fa8d3"),
                new TitleDefinition("expedition_100", "Lord of Long Roads", 0, "#d4a64a"),

                // Chernobog (owner, 2026-10-13): two milestone titles, kept for
                // good, and last week's top three, which move every Sunday.
                new TitleDefinition(Combat.WorldBossStrike.WorldBossRewards.SerpentBaneSlug, "Serpent Bane", 0, "#7fb3d5"),
                new TitleDefinition(Combat.WorldBossStrike.WorldBossRewards.ChainerSlug, "Chainer of the Dark", 0, "#4a6fa5"),
                new TitleDefinition(Combat.WorldBossStrike.WorldBossRewards.FirstPlaceSlug, "Svarog's Hammer", 0, "#ff8c1a"),
                new TitleDefinition(Combat.WorldBossStrike.WorldBossRewards.SecondPlaceSlug, "Dazhbog's Light", 0, "#ffd24d"),
                new TitleDefinition(Combat.WorldBossStrike.WorldBossRewards.ThirdPlaceSlug, "Simargl's Wing", 0, "#e8743b"),
            };

            // The Descent into Nav (NavEngine.DescendAsync, 2026-11-19).
            list.Add(new TitleDefinition(NavRules.VelesTitleSlug, "Veles' Guest", 0, "#d4a64a"));
            foreach (var t in NavRules.CircleTitles) list.Add(new TitleDefinition(t.Slug, t.Name, 0, t.Color));
            list.Add(new TitleDefinition(NavRules.WeeklyTitleSlug, "Deepest of the Week", 0, "#9ad0ff"));

            // The three dungeons: the first clears of stage 15 and of stage 20 (DungeonEngine.PayAsync).
            foreach (var kind in Combat.DungeonBoss.All)
            {
                var boss = Combat.DungeonBoss.For(kind);
                list.Add(new TitleDefinition(boss.TitleSlug, boss.TitleName, 0, boss.TitleColor));
                list.Add(new TitleDefinition(boss.LegendTitleSlug, boss.LegendTitleName, 0, boss.TitleColor));
            }

            // Weapon Mastery: three per weapon type (WeaponMastery.Types).
            foreach (var type in WeaponMastery.Types)
            {
                foreach (var step in type.Steps) list.Add(new TitleDefinition(step.TitleSlug, step.TitleName, 0, step.Color, step.Effect));
            }

            // Task 87: one title per Boss Ascension step per boss - a rank the
            // player wears ("Wolfbane IV"). DeepFloor 0 marks them as not the
            // Deep's, so ForDeepFloor and NextDeepTitle never see them. The names
            // come from BossAscensionRegistry, the one place the ladder lives.
            for (int region = Combat.BossAscensionRegistry.FirstRegion; region <= Combat.BossAscensionRegistry.LastRegion; region++)
            {
                for (int step = 1; step <= Combat.BossAscensionRegistry.MaxStep; step++)
                {
                    list.Add(new TitleDefinition(
                        Combat.BossAscensionRegistry.TitleSlug(region, step),
                        Combat.BossAscensionRegistry.TitleName(region, step), 0,
                        AscensionColor(region),
                        // The top of each boss's ladder is a rank worth showing off:
                        // Perun's lightning, the god who beats the serpent of the deep.
                        step == Combat.BossAscensionRegistry.MaxStep ? TitleEffects.Storm : ""));
                }
            }

            // Modul: RESTRAINT IS THE POINT. An effect marks the titles that are
            // rare by construction - a weekly top three only three people hold,
            // the last rung of a ladder, a hand-given mark - so a moving chip in
            // chat still means something. Ordinary milestones stay still.
            return list.Select(t => EffectBySlug.TryGetValue(t.Slug, out var fx) ? t with { Effect = fx } : t).ToList();
        }

        private static IReadOnlyDictionary<string, string> BuildEffects()
        {
            var map = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                // Chernobog's weekly top three: Svarog's forge, Dazhbog's sun, Simargl's wing.
                [Combat.WorldBossStrike.WorldBossRewards.FirstPlaceSlug] = TitleEffects.Ember,
                [Combat.WorldBossStrike.WorldBossRewards.SecondPlaceSlug] = TitleEffects.Gilded,
                [Combat.WorldBossStrike.WorldBossRewards.ThirdPlaceSlug] = TitleEffects.Gale,
                [Combat.WorldBossStrike.WorldBossRewards.ChainerSlug] = TitleEffects.Abyss,
                // The Black Serpent's bane wears the serpent it beat.
                [Combat.WorldBossStrike.WorldBossRewards.SerpentBaneSlug] = TitleEffects.Serpent,
                // The weekly Deepest board's holder, and the bottom of the Deep and of Nav.
                [NavRules.WeeklyTitleSlug] = TitleEffects.Frost,
                ["deep_50"] = TitleEffects.Abyss,
                ["nav_circle5"] = TitleEffects.Abyss,
                // The Cailleach's winter.
                [Combat.SeasonalBossRegistry.FrostTitleSlug] = TitleEffects.Frost,
                [Combat.SeasonalBossRegistry.BreakerTitleSlug] = TitleEffects.Frost,
                // Karachun's long night: the hearth glows, the end of winter is frost.
                [Combat.SeasonalBossRegistry.HearthKeeperTitleSlug] = TitleEffects.Ember,
                [Combat.SeasonalBossRegistry.WintersEndTitleSlug] = TitleEffects.Frost,
                // Rebirth's last milestones.
                [RebirthTitleSlug] = TitleEffects.Gilded,
                ["rebirth_undying"] = TitleEffects.Abyss,
                ["rebirth_wheel"] = TitleEffects.Prism,
                ["expedition_100"] = TitleEffects.Gilded,
                // Granted by hand to the people who tested the game before it was one.
                [BetatesterSlug] = TitleEffects.Prism,
            };
            // Each dungeon's stage-20 legend title wears its own boss: the
            // witch's will-o'-wisps, Koschei's dark, the Zmey's fire.
            map[Combat.DungeonBoss.For(Combat.DungeonKind.Equipment).LegendTitleSlug] = TitleEffects.Spirit;
            map[Combat.DungeonBoss.For(Combat.DungeonKind.Xp).LegendTitleSlug] = TitleEffects.Abyss;
            map[Combat.DungeonBoss.For(Combat.DungeonKind.Gold).LegendTitleSlug] = TitleEffects.Ember;
            return map;
        }

        /// <summary>
        /// One title per animated look that the player has not earned yet, with
        /// a line on how to earn it - the goals shown under the title picker.
        /// Modul: THE RARE TITLES WERE INVISIBLE UNTIL EARNED (2026-12-01). The
        /// looks exist to be wanted, and a player only ever saw the ones they
        /// already wore. One of each look, in registry order, so the row stays
        /// short; titles given by hand (Betatester, DEV) are never a goal.
        /// </summary>
        public static IReadOnlyList<(TitleDefinition Title, string How)> Showcase(IReadOnlySet<string> earned)
        {
            var shown = new List<(TitleDefinition, string)>();
            var looks = new HashSet<string>(StringComparer.Ordinal);
            foreach (var t in All)
            {
                if (t.Effect == "" || earned.Contains(t.Slug) || t.Slug == BetatesterSlug || t.Slug == DevSlug) continue;
                string how = HowToEarn(t.Slug);
                if (how == "" || !looks.Add(t.Effect)) continue;
                shown.Add((t, how));
            }
            return shown;
        }

        /// <summary>How a title with an effect is earned, in a player's words; "" when not one of those.</summary>
        public static string HowToEarn(string slug)
        {
            switch (slug)
            {
                case Combat.WorldBossStrike.WorldBossRewards.FirstPlaceSlug: return "First place against Chernobog in a week";
                case Combat.WorldBossStrike.WorldBossRewards.SecondPlaceSlug: return "Second place against Chernobog in a week";
                case Combat.WorldBossStrike.WorldBossRewards.ThirdPlaceSlug: return "Third place against Chernobog in a week";
                case NavRules.WeeklyTitleSlug: return "Deepest descent into Nav of the week";
                case "deep_50": return "Clear floor 50 of the Deep";
                case "nav_circle5": return "Reach the fifth Circle of Nav";
                case Combat.SeasonalBossRegistry.FrostTitleSlug: return "Beat the Cailleach's third tier (winter event)";
                case Combat.SeasonalBossRegistry.BreakerTitleSlug: return "Beat the Cailleach's last tier (winter event)";
                case Combat.SeasonalBossRegistry.HearthKeeperTitleSlug: return "Beat Karachun's third tier (Yule event)";
                case Combat.SeasonalBossRegistry.WintersEndTitleSlug: return "Beat Karachun's last tier (Yule event)";
                case "expedition_100": return "100 expeditions";
            }
            // Numbers come from the lists that pay them, so a retuned milestone
            // cannot leave this line telling an old story.
            if (slug == RebirthTitleSlug) return $"{FolkIdle.Server.Engine.RebirthRules.RewardedRebirths} rebirths";
            var rebirth = FolkIdle.Server.Engine.RebirthRules.TitleMilestones.FirstOrDefault(m => m.TitleSlug == slug);
            if (rebirth != null) return $"{rebirth.Rebirths} rebirths";
            var strike = Combat.WorldBossStrike.WorldBossRewards.Milestones.FirstOrDefault(m => m.TitleSlug == slug);
            if (strike != null) return $"{strike.Damage.ToString("N0", System.Globalization.CultureInfo.InvariantCulture)} damage to Chernobog in one week";
            foreach (var kind in Combat.DungeonBoss.All)
            {
                var boss = Combat.DungeonBoss.For(kind);
                if (slug == boss.LegendTitleSlug) return $"Clear stage 20 of {boss.DungeonName}";
            }
            string mastery = WeaponMastery.HowToEarn(slug);
            if (mastery != "") return mastery;
            for (int region = Combat.BossAscensionRegistry.FirstRegion; region <= Combat.BossAscensionRegistry.LastRegion; region++)
            {
                if (slug == Combat.BossAscensionRegistry.TitleSlug(region, Combat.BossAscensionRegistry.MaxStep))
                    return "The last step of a region boss's Ascension";
            }
            return "";
        }

        public const string BetatesterSlug = "betatester";
        public const string DevSlug = "dev";

        private static string AscensionColor(int region)
            => AscensionColorByRegion[Math.Clamp(region - Combat.BossAscensionRegistry.FirstRegion, 0, AscensionColorByRegion.Length - 1)];

        public static TitleDefinition? Find(string? slug)
            => slug == null ? null : All.FirstOrDefault(t => string.Equals(t.Slug, slug, StringComparison.Ordinal));

        public static string? DisplayNameFor(string? slug) => Find(slug)?.DisplayName;

        /// <summary>Every Deep title a player who has cleared <paramref name="floorCleared"/> has earned.</summary>
        public static IEnumerable<TitleDefinition> ForDeepFloor(int floorCleared)
            => All.Where(t => t.DeepFloor > 0 && t.DeepFloor <= floorCleared);

        /// <summary>The next Deep title past <paramref name="deepestFloor"/>, or null when every one is earned.</summary>
        public static TitleDefinition? NextDeepTitle(int deepestFloor)
            => All.Where(t => t.DeepFloor > deepestFloor).OrderBy(t => t.DeepFloor).FirstOrDefault();
    }
}
