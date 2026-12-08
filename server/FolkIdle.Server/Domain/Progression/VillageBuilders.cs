using System;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// How many village upgrades may run at once (builders), and whether a
    /// server-run build queue starts the next one by itself.
    /// </summary>
    /// <remarks>
    /// Modul: THE VILLAGE HAD ONE BUILDER BEFORE THIS HAD A NAME. Until
    /// 2026-12-07 UpgradeBuildingOnceAsync refused any upgrade while another
    /// building was upgrading ("the single, village-wide upgrade slot"), so the
    /// default below - one builder, no queue - is exactly the game as it was.
    /// More builders and the queue SPEED the village up; they are not a new
    /// limit. Both are read from the environment so a bot measurement can run
    /// the variants side by side (owner, 2026-12-07):
    ///   A  FOLKIDLE_VILLAGE_BUILDERS=1        FOLKIDLE_VILLAGE_QUEUE=off  (today)
    ///   B  FOLKIDLE_VILLAGE_BUILDERS=1        FOLKIDLE_VILLAGE_QUEUE=on
    ///   C  FOLKIDLE_VILLAGE_BUILDERS=2        FOLKIDLE_VILLAGE_QUEUE=on
    ///   D  FOLKIDLE_VILLAGE_BUILDERS=3        FOLKIDLE_VILLAGE_QUEUE=on
    ///   E  FOLKIDLE_VILLAGE_BUILDERS=2,3@6    FOLKIDLE_VILLAGE_QUEUE=on  (the plan)
    /// "2,3@6" reads "two builders, three from Town Hall 6". The plan's numbers
    /// become the default only once the measurement is in and the owner has
    /// chosen; until then production keeps variant A.
    /// </remarks>
    public static class VillageBuilders
    {
        /// <summary>The most entries one player's queue holds.</summary>
        public const int QueueCapacity = 5;

        /// <summary>Builders from the start.</summary>
        public static int BaseBuilders { get; private set; } = 1;

        /// <summary>Builders once the Town Hall reaches <see cref="UnlockTownHallLevel"/>; equal to the base when nothing unlocks.</summary>
        public static int UnlockedBuilders { get; private set; } = 1;

        /// <summary>The Town Hall level that raises the count to <see cref="UnlockedBuilders"/>; 0 when nothing unlocks.</summary>
        public static int UnlockTownHallLevel { get; private set; }

        /// <summary>Whether the server keeps a build queue and starts its entries itself.</summary>
        public static bool QueueEnabled { get; private set; }

        /// <summary>The flag values as read, for the start-up line and the run folder.</summary>
        public static string Describe()
            => $"builders {BaseBuilders}" + (UnlockTownHallLevel > 0 ? $", {UnlockedBuilders} from Town Hall {UnlockTownHallLevel}" : "")
               + $", queue {(QueueEnabled ? "on" : "off")}";

        /// <summary>Builders a village with this Town Hall has.</summary>
        public static int BuildersFor(int townHallLevel)
            => UnlockTownHallLevel > 0 && townHallLevel >= UnlockTownHallLevel ? UnlockedBuilders : BaseBuilders;

        /// <summary>The next Town Hall level that adds a builder, or 0 when none does.</summary>
        public static int NextUnlockFor(int townHallLevel)
            => UnlockTownHallLevel > 0 && townHallLevel < UnlockTownHallLevel && UnlockedBuilders > BaseBuilders ? UnlockTownHallLevel : 0;

        /// <summary>Reads FOLKIDLE_VILLAGE_BUILDERS and FOLKIDLE_VILLAGE_QUEUE once at start-up.</summary>
        public static void Configure(string? buildersFlag, string? queueFlag)
        {
            var (baseCount, unlocked, at) = ParseBuilders(buildersFlag);
            BaseBuilders = baseCount;
            UnlockedBuilders = unlocked;
            UnlockTownHallLevel = at;
            QueueEnabled = ParseQueue(queueFlag);
        }

        /// <summary>
        /// "N" or "N,M@T" (M builders from Town Hall T). Anything unreadable is
        /// one builder, the game as it was - a typo in a flag must not hand out
        /// builders.
        /// </summary>
        public static (int Base, int Unlocked, int AtTownHall) ParseBuilders(string? flag)
        {
            const int max = 5;
            if (string.IsNullOrWhiteSpace(flag)) return (1, 1, 0);
            string[] parts = flag.Trim().Split(',', StringSplitOptions.TrimEntries);
            if (!int.TryParse(parts[0], out int baseCount) || baseCount < 1 || baseCount > max) return (1, 1, 0);
            if (parts.Length == 1) return (baseCount, baseCount, 0);
            string[] unlock = parts[1].Split('@', StringSplitOptions.TrimEntries);
            if (parts.Length != 2 || unlock.Length != 2
                || !int.TryParse(unlock[0], out int unlocked) || unlocked < baseCount || unlocked > max
                || !int.TryParse(unlock[1], out int at) || at < 1 || at > VillageManagementEngine.MaxStructuralBuildingLevel)
            {
                return (1, 1, 0);
            }
            return (baseCount, unlocked, at);
        }

        public static bool ParseQueue(string? flag)
            => flag != null && (flag.Trim().Equals("on", StringComparison.OrdinalIgnoreCase) || flag.Trim() == "1");

        /// <summary>Test seam: sets the rules directly.</summary>
        internal static void SetForTests(int baseBuilders, int unlockedBuilders, int unlockTownHallLevel, bool queueEnabled)
        {
            BaseBuilders = baseBuilders;
            UnlockedBuilders = unlockedBuilders;
            UnlockTownHallLevel = unlockTownHallLevel;
            QueueEnabled = queueEnabled;
        }
    }
}
