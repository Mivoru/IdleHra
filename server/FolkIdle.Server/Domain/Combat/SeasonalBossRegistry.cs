using System;
using System.Collections.Generic;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;

namespace FolkIdle.Server.Domain.Combat
{
    /// <param name="Diamonds">Paid once, on the tier's first clear, by mail.</param>
    /// <param name="Gold">Paid once, on the tier's first clear, by mail.</param>
    /// <param name="Currency">Event currency, once, on the tier's first clear.</param>
    /// <param name="TitleSlug">A TitleRegistry slug mailed on the first clear, or null.</param>
    /// <param name="PetId">A PetRegistry id given on the first clear, or null.</param>
    public sealed record SeasonalBossTier(
        int Tier, int Region, AscensionModifiers Modifiers,
        int Diamonds, long Gold, int Currency, string? TitleSlug, string? PetId);

    /// <summary>
    /// One event's seasonal boss: who it is, who signs the reward mail, and
    /// what each first clear says and pays. Lives on its
    /// SeasonalEventDefinition, so a second event is a second definition and
    /// never a second copy of the code (Yule, 2026-12-08).
    /// </summary>
    /// <param name="Name">Shown on the ladder and the fight window.</param>
    /// <param name="SenderName">The reward mail's sender.</param>
    /// <param name="Art">Sprite path under /sprites/.</param>
    /// <param name="Letters">Mail text for particular tiers; others get <paramref name="DefaultLetter"/>.</param>
    /// <param name="DefaultLetter">Format string; {0} is the tier as an ordinal word ("first").</param>
    public sealed record SeasonalBossDefinition(
        string Name, string SenderName, string Art,
        IReadOnlyList<SeasonalBossTier> Tiers,
        IReadOnlyDictionary<int, string> Letters,
        string DefaultLetter)
    {
        public SeasonalBossTier? Find(int tier) => tier >= 1 && tier <= Tiers.Count ? Tiers[tier - 1] : null;

        public string LetterFor(int tier)
            => Letters.TryGetValue(tier, out var text) ? text : string.Format(DefaultLetter, SeasonalBossRegistry.Ordinal(tier));
    }

    /// <summary>
    /// The seasonal boss - The Cailleach for Samhain. Plan:
    /// docs/superpowers/plans/2026-10-09-samhain-event.md.
    ///
    /// Modul: A TIER IS A REGION BOSS AT ITS WALL (owner, 2026-10-09: six tiers
    /// "graded like the bosses of the five regions, the sixth as strong as a
    /// sixth region's"). Tier N is fought as region N's boss at its FIRST-CLEAR
    /// strength - the wall the player had to gear for - even when that boss
    /// has long been beaten, so a tier is a real fight and not a farm.
    ///
    /// Modul: TIER 6 IS MEASURED (SeasonalBossTests prints the table). The
    /// first idea, one region step as +100% health and +50% attack, beat even
    /// the best gear in the game: boss attack is a cliff, not a slope - at +50%
    /// a Transcendent/Legendary level-100 character dies in 14 s. +20% attack
    /// is the point where region 5's wall gear loses (dead in 22 s) and the
    /// best gear still wins; +50% health makes it a long fight (~33 min for
    /// the best gear, against ~26 min for region 5's wall with wall gear).
    ///
    /// Modul: UNLIMITED ATTEMPTS (owner), SO ONLY A FIRST CLEAR PAYS. A repeat
    /// win is an ordinary kill of that boss - it rolls the event currency at
    /// the kill rate like any monster - so the boss is not a farm faster than
    /// the regions. Diamonds 10/15/20/20/25/30 = 120, the owner's floor.
    /// Diamonds, gold and titles arrive by mail (the payload owns the diamond
    /// balance; mail is how an off-tick worker pays one safely).
    /// </summary>
    public static class SeasonalBossRegistry
    {
        public const int MaxTier = 6;
        public const string FrostTitleSlug = "samhain_frost";
        public const string BreakerTitleSlug = "samhain_breaker";
        public const string HearthKeeperTitleSlug = "yule_hearth_keeper";
        public const string WintersEndTitleSlug = "yule_winters_end";

        private static readonly AscensionModifiers Wall = new(0, 0, 0);

        // Modul: AttackPct 20 -> 35, 2026-10-29. With the dodge curve's dead
        // zone gone, region 5's wall gear stopped dying to tier 6 at 20
        // (WallWindowScanTests: the rule "wall gear loses, best gear wins
        // inside an hour" holds for 25-50); 35 is the middle of that.
        // Modul: re-measured 2026-11-26 after the auto-eat default went 30 -> 50
        // and region 5's first-clear attack 7.15 -> 10.8: the rule holds for
        // 15-50, so 35 stays.
        public static readonly AscensionModifiers TopTierModifiers = new(AttackPct: 35, BossHpPct: 50, TimeLimitPctOfSwift: 0);

        /// <summary>
        /// The six-tier ladder every seasonal boss uses so far. Strength and pay
        /// are the measured Samhain numbers (owner, 2026-12-08: Yule keeps them);
        /// an event names only its two titles and its pet.
        /// </summary>
        public static IReadOnlyList<SeasonalBossTier> StandardLadder(string? tier3Title, string? tier6Title, string? tier6Pet) => new[]
        {
            new SeasonalBossTier(1, 1, Wall, 10, 25_000, 250, null, null),
            new SeasonalBossTier(2, 2, Wall, 15, 75_000, 500, null, null),
            new SeasonalBossTier(3, 3, Wall, 20, 200_000, 750, tier3Title, null),
            new SeasonalBossTier(4, 4, Wall, 20, 500_000, 1000, null, null),
            new SeasonalBossTier(5, 5, Wall, 25, 1_000_000, 1250, null, null),
            new SeasonalBossTier(6, 5, TopTierModifiers, 30, 2_000_000, 1500, tier6Title, tier6Pet),
        };

        /// <summary>The boss of an event, if it has one.</summary>
        public static SeasonalBossDefinition? BossOf(int eventId) => SeasonalEventRegistry.Find(eventId)?.Boss;

        public static SeasonalBossTier? Find(int eventId, int tier) => BossOf(eventId)?.Find(tier);

        public static int BossMonsterIdFor(SeasonalBossTier? tier) => tier != null ? RaceUnlockRegistry.GetRegionBossMonsterId(tier.Region) : 0;

        public static int BossMonsterIdFor(int eventId, int tier) => BossMonsterIdFor(Find(eventId, tier));

        /// <summary>
        /// The ladder a FIGHT reads: region and strength per tier, without any
        /// event's rewards.
        ///
        /// Modul: THE FIGHT IS CALENDAR-FREE, THE PAY IS NOT. The payload stores
        /// only the armed tier number, not the event, so the strength comes from
        /// this one ladder and the tick never asks the calendar - exactly as
        /// before Yule. What a first clear PAYS (currency, titles, pet, letter)
        /// is read from the event that is on at the moment of the kill. Every
        /// event's tiers must match this ladder in region and strength;
        /// SeasonalBossTests enforces it, and an event that wants its own
        /// strengths needs the event stamped on the payload first.
        /// </summary>
        public static readonly IReadOnlyList<SeasonalBossTier> FightLadder = StandardLadder(null, null, null);

        public static SeasonalBossTier? FightTier(int tier) => tier >= 1 && tier <= FightLadder.Count ? FightLadder[tier - 1] : null;

        public static bool IsCleared(byte mask, int tier) => tier >= 1 && tier <= MaxTier && (mask & (1 << (tier - 1))) != 0;

        public static byte WithCleared(byte mask, int tier) => tier >= 1 && tier <= MaxTier ? (byte)(mask | (1 << (tier - 1))) : mask;

        /// <summary>
        /// The defeated-boss mask the fight reads while a tier is armed: the
        /// tier's boss reads as NOT yet defeated, so health and attack come out
        /// at the first-clear wall. Only the fight reads this - progression,
        /// doors and trophies keep the real mask.
        /// </summary>
        public static byte WallMaskFor(byte realMask, SeasonalBossTier tier)
        {
            int bossId = BossMonsterIdFor(tier);
            if (bossId <= 0) return realMask;
            byte bit = BossFirstClearRules.MarkDefeated(0, bossId);
            return (byte)(realMask & ~bit);
        }

        /// <summary>
        /// Whether a tier may be started: the event is live and has a boss, the
        /// tier's region boss has been beaten once (it is reachable), and the
        /// tier below it is cleared.
        /// </summary>
        public static Network.CommandResultCode Validate(in TickStatePayload payload, int tier, int eventId, long nowEpochSeconds)
        {
            var (current, phase) = SeasonalEventRegistry.Current(nowEpochSeconds);
            if (current == null || phase != SeasonalEventPhase.Live || current.Id != eventId || current.Boss == null)
            {
                return Network.CommandResultCode.EventShopClosed;
            }
            var def = current.Boss.Find(tier);
            if (def == null) return Network.CommandResultCode.GenericValidationFailure;
            if (!BossFirstClearRules.IsDefeated(payload.DefeatedRegionBossMask, RaceUnlockRegistry.GetRegionBossMonsterId(def.Region)))
            {
                return Network.CommandResultCode.AscensionBossNotDefeated;
            }
            if (tier > 1 && !IsCleared(payload.SeasonalBossClearedMask, tier - 1))
            {
                return Network.CommandResultCode.AscensionStepLocked;
            }
            return Network.CommandResultCode.Success;
        }

        internal static string Ordinal(int n) => n switch
        {
            1 => "first", 2 => "second", 3 => "third", 4 => "fourth", 5 => "fifth", 6 => "sixth", _ => n + "th",
        };
    }
}
