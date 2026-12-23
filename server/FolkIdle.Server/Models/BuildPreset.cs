using System;

namespace FolkIdle.Server.Models
{
    /// <summary>
    /// One saved build: the four attributes and the War half of the skill tree,
    /// under a name the player chose. Up to BuildPresetRules.MaxSlots a player.
    /// Written only by NetworkBroadcastSystem.BuildPresets.
    /// </summary>
    /// <remarks>
    /// Modul: A PRESET IS A WISH, NOT A GRANT (owner, 2026-11-07). It stores the
    /// numbers the player wants and nothing is paid for until it is applied;
    /// applying goes through the same respec and commit a player would click
    /// (SkillTreeEngine.RespecAsync / CommitAsync, the attribute respec and
    /// spends on the tick), so a preset can never hold more than the game
    /// allows at the moment it is used. Its own table, so the tick's checkpoint
    /// of PlayerRecords can never write over it: one writer.
    /// </remarks>
    public class BuildPreset
    {
        public long PlayerId { get; set; }

        /// <summary>1 to BuildPresetRules.MaxSlots.</summary>
        public int Slot { get; set; }

        public string Name { get; set; } = string.Empty;

        public int Strength { get; set; }
        public int Dexterity { get; set; }
        public int Constitution { get; set; }
        public int Luck { get; set; }

        /// <summary>The War half's ranks as "id:level,id:level" - only the nodes above 0.</summary>
        public string WarRanks { get; set; } = string.Empty;

        public DateTime UpdatedAtUtc { get; set; }

        /// <summary>SkillLoadoutEngine.Activity flags: the activities that fight with this preset's tree.</summary>
        public int BoundActivities { get; set; }

        /// <summary>
        /// The eight worn pieces as "slot:instanceId,...", or null when the build
        /// holds no gear (saved before 2026-12-23, or from a template).
        /// </summary>
        /// <remarks>
        /// Modul: AN ID HERE IS A WISH, NEVER A CLAIM. The piece may since have
        /// been sold, fused or put on someone else, so BuildGearEngine asks every
        /// question an ordinary equip asks, each time the build is used.
        /// </remarks>
        public string? GearItems { get; set; }

        /// <summary>The followed pets as "petSlot:petId,...", or null when none was saved.</summary>
        public string? PetIds { get; set; }

        /// <summary>
        /// Which fielded place wore it: 0 is the first person. A place and not a
        /// person, because gear stays with the place when a successor takes it.
        /// </summary>
        public int GearPosition { get; set; }
    }
}
