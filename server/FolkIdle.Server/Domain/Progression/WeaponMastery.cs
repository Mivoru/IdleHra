using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>Kills waiting for the next checkpoint, by the weapon that made them (TickStatePayload.PendingWeaponKills).</summary>
    public struct WeaponKillTally
    {
        public long Melee;
        public long Ranged;
        public long Magic;

        public readonly bool IsEmpty => Melee == 0L && Ranged == 0L && Magic == 0L;

        public void Add(in WeaponKillTally other)
        {
            Melee += other.Melee;
            Ranged += other.Ranged;
            Magic += other.Magic;
        }

        public void Subtract(in WeaponKillTally other)
        {
            Melee -= other.Melee;
            Ranged -= other.Ranged;
            Magic -= other.Magic;
        }
    }

    /// <summary>One title of a weapon type and the kills that earn it.</summary>
    public sealed record WeaponMasteryStep(long Kills, string TitleSlug, string TitleName, string Color, string Effect);

    /// <summary>One weapon type: <see cref="Kind"/> is EquipmentSlotEngine.ResolveWeaponKind's answer.</summary>
    public sealed record WeaponMasteryType(byte Kind, string Name, string WithA, IReadOnlyList<WeaponMasteryStep> Steps);

    /// <summary>
    /// Weapon Mastery (owner, 2026-12-24; docs/design/WEAPON_TYPES_PROPOSAL_2026_12_24.md):
    /// kills counted per weapon type, and three titles for each. No stats, gold
    /// or drops - the three types stay equal in a fight.
    /// </summary>
    /// <remarks>
    /// Modul: WHAT COUNTS. Every enemy a fighter kills on the Combat screen,
    /// ordinary or boss, watched or away. A dungeon, Nav and Chernobog are runs
    /// of their own with no monster killed on that screen, and count nothing.
    /// One enemy is ONE kill: Scholar's extra reward draw is not a second enemy.
    ///
    /// THE WEAPON IN HAND WHEN THE ENEMY DIES decides the type, also after a
    /// swap in mid-fight. An empty hand counts for nothing. ResolveWeaponKind
    /// answers 0 for it, the same as for a sword, so the equipped id is asked
    /// first. An away window counts for the weapon the character was left with.
    ///
    /// THE COUNT IS THE ACCOUNT'S, like the titles it earns: all three fighters
    /// add to it, and an heir or a rebirth takes nothing off it.
    ///
    /// EACH KILL IS SAVED BY EXACTLY ONE CHECKPOINT. The tally moves the way
    /// PendingGoldIncome does: onto the checkpoint job, into the player's own row
    /// inside that transaction, and back on a failure. It is therefore saved
    /// with the level, the XP and the logout time or not at all. After a crash
    /// the away window replays exactly the time whose kills were lost. The codex
    /// queue would have counted those kills twice. It also costs no query: the
    /// checkpoint already holds and updates that row.
    /// </remarks>
    public static class WeaponMastery
    {
        public const byte Melee = 0;
        public const byte Ranged = 1;
        public const byte Magic = 2;

        public const long FirstStep = 1_000;
        public const long SecondStep = 10_000;
        public const long ThirdStep = 50_000;

        // The first title of each type is still; the look belongs to the long road.
        public static readonly IReadOnlyList<WeaponMasteryType> Types = new[]
        {
            new WeaponMasteryType(Melee, "Melee", "a melee weapon", new[]
            {
                new WeaponMasteryStep(FirstStep, "mastery_melee_1", "Bladebearer", "#c9ced6", ""),
                new WeaponMasteryStep(SecondStep, "mastery_melee_2", "Bogatyr", "#ff9f43", TitleEffects.Ember),
                new WeaponMasteryStep(ThirdStep, "mastery_melee_3", "Heir of Kladenets", "#ffd75e", TitleEffects.Storm),
            }),
            new WeaponMasteryType(Ranged, "Bow", "a bow", new[]
            {
                new WeaponMasteryStep(FirstStep, "mastery_ranged_1", "Bowbearer", "#a9cf7f", ""),
                new WeaponMasteryStep(SecondStep, "mastery_ranged_2", "Leshy's Eye", "#6fd08c", TitleEffects.Gale),
                new WeaponMasteryStep(ThirdStep, "mastery_ranged_3", "Arrow of the Zorya", "#8fe3c8", TitleEffects.Spirit),
            }),
            new WeaponMasteryType(Magic, "Magic staff", "a magic staff", new[]
            {
                new WeaponMasteryStep(FirstStep, "mastery_magic_1", "Staffbearer", "#b9a6e8", ""),
                new WeaponMasteryStep(SecondStep, "mastery_magic_2", "Volkhv", "#8fc7ff", TitleEffects.Frost),
                new WeaponMasteryStep(ThirdStep, "mastery_magic_3", "Voice of Veles", "#b06cff", TitleEffects.Abyss),
            }),
        };

        /// <summary>
        /// Counts <paramref name="kills"/> enemies for the weapon the character
        /// in the active register holds. Tick thread, or the login's away window.
        /// </summary>
        public static void NoteKills(ref TickStatePayload payload, long kills)
        {
            if (kills <= 0 || payload.EquippedWeaponId <= 0) return;
            switch (payload.EquippedWeaponKind)
            {
                case Ranged: payload.PendingWeaponKills.Ranged += kills; break;
                case Magic: payload.PendingWeaponKills.Magic += kills; break;
                default: payload.PendingWeaponKills.Melee += kills; break;
            }
            payload.IsDirty = true;
        }

        public static long KillsOf(PlayerRecord player, byte kind) => kind switch
        {
            Ranged => player.RangedWeaponKills,
            Magic => player.MagicWeaponKills,
            _ => player.MeleeWeaponKills,
        };

        /// <summary>
        /// A checkpoint's tally onto its locked row, and every title it crossed,
        /// in the caller's transaction. A title is asked for only when this batch
        /// steps over its number, so a checkpoint normally sends no extra query.
        /// </summary>
        internal static async Task ApplyAsync(FolkIdleDbContext db, PlayerRecord player, WeaponKillTally tally, DateTime utcNow)
        {
            if (tally.IsEmpty) return;
            foreach (var type in Types)
            {
                long added = type.Kind switch { Ranged => tally.Ranged, Magic => tally.Magic, _ => tally.Melee };
                if (added <= 0) continue;
                long before = KillsOf(player, type.Kind);
                long after = before + added;
                switch (type.Kind)
                {
                    case Ranged: player.RangedWeaponKills = after; break;
                    case Magic: player.MagicWeaponKills = after; break;
                    default: player.MeleeWeaponKills = after; break;
                }
                foreach (var step in type.Steps)
                {
                    if (before < step.Kills && after >= step.Kills) await TitleEngine.GrantAsync(db, player.Id, step.TitleSlug, utcNow);
                }
            }
        }

        /// <summary>"10,000 kills with a bow", or "" when the title is not one of these.</summary>
        public static string HowToEarn(string slug)
        {
            foreach (var type in Types)
            {
                var step = type.Steps.FirstOrDefault(s => s.TitleSlug == slug);
                if (step != null) return $"{step.Kills.ToString("N0", CultureInfo.InvariantCulture)} kills with {type.WithA}";
            }
            return "";
        }
    }
}
