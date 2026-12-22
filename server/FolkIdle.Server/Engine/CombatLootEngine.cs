using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Engine
{
    // Modul 03/10/11/12: 14-tier rarity system for combat-dropped equipment.
    // Tier 1 (Normal) is the unweighted remainder probability; tiers 2-14 are
    // the explicit GDD weights below. This reconciles the brief's "tier 1 to
    // 14" range with its 13-name weighted list (Common..Transcendent) - Normal
    // is the base tier every drop falls back to when nothing rarer rolls.
    public static class RarityTier
    {
        public const int Normal = 1;
        public const int Common = 2;
        public const int Uncommon = 3;
        public const int Rare = 4;
        public const int UltraRare = 5;
        public const int Epic = 6;
        public const int Legendary = 7;
        public const int Mythic = 8;
        public const int Relic = 9;
        public const int Ancient = 10;
        public const int Divine = 11;
        public const int Demonic = 12;
        public const int Godly = 13;
        public const int Transcendent = 14;

        // Modul: the names, server-side. The client has had this list since it
        // shipped and the server had only the constants, so anything the server
        // wanted to SAY about a rarity had to ship a number and hope.
        private static readonly string[] _tierNames =
        {
            "", "Normal", "Common", "Uncommon", "Rare", "Ultra Rare", "Epic",
            "Legendary", "Mythic", "Relic", "Ancient", "Divine", "Demonic",
            "Godly", "Transcendent",
        };

        public static string GetName(int tier)
            => tier >= 1 && tier < _tierNames.Length ? _tierNames[tier] : $"tier {tier}";

        // Modul: WHAT AN ITEM'S QUALITY TIER IS WORTH, 2026-09-04.
        //
        // Reported by the player as "there isn't much difference between them,
        // and the biggest difference is in tiers and not the 14 rarities", and
        // the arithmetic agreed more than the report did. Measured before this
        // existed (ItemRarityPowerTests prints the baseline):
        //
        //   the WHOLE 14-tier rarity ladder was worth   1.48x
        //   one region step (base attack x3) was worth  3.00x
        //
        // So walking from the worst item in the game to the best one bought
        // less than half of a single region step. Quality tier contributed
        // exactly ZERO to base power - it only decided how many affixes rolled,
        // 1 to 5, and a weapon's affixes are nearly all Percentage law, whose
        // magnitude reads neither the region nor the affix-rarity multiplier.
        // The whole ladder could therefore never be worth more than about 12%.
        //
        // THE DESIGN DECISION, taken deliberately: a full rarity ladder is now
        // worth the same as one region step. Rarity becomes an axis of
        // progression rather than a colour, but never overtakes actually
        // playing the game - a Transcendent from the region below still loses
        // to a Normal from two regions above.
        //
        // ANCHORED AT TIER 1, not at the mean. Normal keeps exactly the power
        // it has today and every tier above it gains; nothing a player already
        // owns gets weaker. That is a choice with a cost - average player power
        // rises - and the cost is paid where it belongs, by the monster ladder,
        // rather than by silently nerfing the gear people are already wearing.
        //
        // Smooth across all fourteen tiers by construction, which is also what
        // ends the old defect that nine of thirteen adjacent pairs were
        // mechanically identical: every tier is now worth about 7.4% more base
        // power than the one below it, including Godly to Transcendent.
        // Tuned, not guessed: 2.53 overshot to 3.43x because wiring the item's
        // tier into affix rarity contributed more than the first estimate
        // budgeted for. ItemRarityPowerTests prints the resulting ladder and
        // fails if it drifts, so this number and that table cannot separate.
        public const double TopTierPowerMultiplier = 2.12;

        public static double PowerMultiplier(int tier)
        {
            if (tier <= Normal) return 1.0;
            if (tier >= Transcendent) return TopTierPowerMultiplier;
            return System.Math.Pow(TopTierPowerMultiplier, (tier - 1) / 13.0);
        }

        // Index 0 unused (tiers are 1-based); index 1 (Normal) is never read
        // directly - RollTier computes it as the remainder of the other 13.
        private static readonly double[] _explicitWeights = new double[]
        {
            0.0,    // unused
            0.0,    // Normal - remainder, computed in RollTier
            50.0,   // Common
            25.0,   // Uncommon
            12.5,   // Rare
            5.0,    // Ultra Rare
            2.5,    // Epic
            1.0,    // Legendary
            0.5,    // Mythic
            0.1,    // Relic
            0.05,   // Ancient
            0.01,   // Divine
            0.005,  // Demonic
            0.001,  // Godly
            0.0001  // Transcendent
        };

        // Modul 03: FinalChance = BaseChance * (1 + LootLuckPct / 100.0),
        // applied to every explicitly-weighted tier (2-14). Tier 1 (Normal)
        // keeps a flat, unscaled weight so its share of the total shrinks as
        // luck raises the other tiers - "shifting generation logic smoothly
        // into higher rarity thresholds" without needing renormalization.
        public static int RollTier(float lootLuckPct) => RollTier(lootLuckPct, Random.Shared);

        /// <summary>
        /// A tier's share of all drops at zero luck, exactly as RollTier
        /// weighs it (Normal's flat 100 included in the total). Task 54's
        /// cosmetic chests drop "as rarely as" a tier, and read it here so the
        /// two cannot drift apart.
        /// </summary>
        public static double BaseShare(int tier)
        {
            double total = 100.0;
            for (int t = 2; t <= 14; t++) total += _explicitWeights[t];
            return (tier == Normal ? 100.0 : _explicitWeights[tier]) / total;
        }

        // Modul: the same roll with the random source passed in, so
        // RarityRollDistributionTests can seed it. The overload above is the
        // only production caller shape; both run this one body, so the test
        // still asks the real roll rather than a copy of it.
        public static int RollTier(float lootLuckPct, Random rng)
        {
            const double normalBaseWeight = 100.0;
            double luckFactor = 1.0 + (lootLuckPct / 100.0);

            Span<double> effectiveWeights = stackalloc double[15]; // 1-14, index 0 unused
            effectiveWeights[1] = normalBaseWeight;
            double totalWeight = normalBaseWeight;

            for (int tier = 2; tier <= 14; tier++)
            {
                double weight = _explicitWeights[tier] * luckFactor;
                effectiveWeights[tier] = weight;
                totalWeight += weight;
            }

            double roll = rng.NextDouble() * totalWeight;
            double cumulative = 0.0;
            for (int tier = 1; tier <= 14; tier++)
            {
                cumulative += effectiveWeights[tier];
                if (roll < cumulative)
                {
                    return tier;
                }
            }

            return RarityTier.Normal;
        }

        /// <summary>
        /// One drop's rarity, start to finish: the weighted roll, then Golden
        /// Fleece, then Fortune's elevation. Returns what the roll produced as
        /// well as where the piece landed, so the drop record can tell a piece
        /// ROLLED Ancient from one LIFTED into it.
        /// </summary>
        /// <remarks>
        /// Modul: TASK 26. These three steps were inline in TryRollEquipment,
        /// which is an instance method that needs a DbContext - so the only
        /// way to measure the chain end to end was to reimplement it in a
        /// test, which is a second copy of the drop table waiting to drift.
        /// </remarks>
        public static (int Rolled, int Final) ResolveDropTier(float lootLuckPct, int bonusRarityTiers, float rarityElevationPct)
        {
            int rolled = RollTier(lootLuckPct);
            int tier = rolled;

            // Modul: Golden Fleece, the Fortune crown. Two tiers ABOVE what the
            // roll produced, rather than a reroll with better odds - the crown
            // is meant to be a moment the player can see coming and then see
            // land, and "your hundredth kill rolled slightly better" is not
            // one. Clamped to the fourteen real tiers.
            if (bonusRarityTiers > 0)
            {
                tier = Math.Clamp(tier + bonusRarityTiers, 1, Domain.Economy.CraftingEngine.RarityTierCount);
            }

            // Modul: FORTUNE'S RARITY ELEVATION, 2026-09-06.
            //
            // One tier above what the roll produced, on a chance. It replaces
            // forge success as Fortune's second per-point effect - fusion cannot
            // fail, so that stat was only ever a discount on the fusion fee,
            // under a name promising otherwise.
            //
            // Deliberately a SEPARATE mechanic from loot luck rather than more
            // of it: luck reweights the rarity roll silently and elevation bumps
            // the result, so the player can see this one happen. Rolled AFTER
            // the Golden Fleece bonus and clamped with it, so the two stack
            // without either being able to leave the fourteen real tiers.
            if (rarityElevationPct > 0f && Random.Shared.NextDouble() * 100.0 < rarityElevationPct)
            {
                tier = Math.Clamp(tier + 1, 1, Domain.Economy.CraftingEngine.RarityTierCount);
            }

            return (rolled, tier);
        }

        /// <summary>
        /// The EXPECTED final-tier distribution of <see cref="ResolveDropTier"/>,
        /// computed rather than sampled: index t is the share of drops that
        /// land at tier t. <paramref name="fleeceChance"/> is the share of drops
        /// that carry the Golden Fleece bonus (0.01 with the crown, else 0).
        /// </summary>
        /// <remarks>
        /// Modul: TASK 26. What the player is shown as their odds comes from
        /// here, from the same weights RollTier reads - never from a client
        /// copy. RarityRollDistributionTests checks it against both its own
        /// restated table and a Monte-Carlo run of ResolveDropTier.
        /// </remarks>
        public static double[] ExpectedFinalShares(float lootLuckPct, float rarityElevationPct, double fleeceChance, int fleeceTiers)
        {
            const double normalBaseWeight = 100.0;
            double luckFactor = 1.0 + (lootLuckPct / 100.0);
            int top = Domain.Economy.CraftingEngine.RarityTierCount;

            var rolled = new double[15];
            double total = normalBaseWeight;
            rolled[1] = normalBaseWeight;
            for (int tier = 2; tier <= 14; tier++)
            {
                rolled[tier] = _explicitWeights[tier] * luckFactor;
                total += rolled[tier];
            }
            for (int tier = 1; tier <= 14; tier++) rolled[tier] /= total;

            double fleece = Math.Clamp(fleeceChance, 0.0, 1.0);
            var afterFleece = new double[15];
            for (int tier = 1; tier <= 14; tier++)
            {
                afterFleece[tier] += rolled[tier] * (1.0 - fleece);
                afterFleece[Math.Clamp(tier + Math.Max(0, fleeceTiers), 1, top)] += rolled[tier] * fleece;
            }

            double elevation = Math.Clamp(rarityElevationPct / 100.0, 0.0, 1.0);
            var final = new double[15];
            for (int tier = 1; tier <= 14; tier++)
            {
                final[tier] += afterFleece[tier] * (1.0 - elevation);
                final[Math.Clamp(tier + 1, 1, top)] += afterFleece[tier] * elevation;
            }
            return final;
        }

        public static int GetAffixCount(int tier)
        {
            if (tier <= 3) return 1;
            if (tier <= 6) return 2;
            if (tier <= 9) return 3;
            if (tier <= 12) return 4;
            return 5;
        }
    }

    public struct CombatLootDropNotification
    {
        public long PlayerId;
        public bool ConsumedInventorySlot;

        // Modul: inventory census. ConsumedInventorySlot above is set on every
        // kill regardless of what actually dropped, and the tick thread's drain
        // decrements InventorySpaceRemaining by one for each - a counter that
        // only ever falls. After 20 kills every player's backpack read as full
        // and all loot was silently discarded for the rest of the session,
        // whether or not a single item had dropped. Nothing restored the
        // counter; only a relogin did, because hydration reset it to capacity
        // without looking at the backpack either.
        //
        // These two fields replace that guess with the truth. OccupiedSlots is
        // counted inside the same Serializable transaction that granted the
        // loot, so it accounts for stacking (a second Iron Ore joins an existing
        // row and occupies no new slot), for items sold or consumed since the
        // last kill, and for equipment moved onto the character.
        public bool HasSlotCensus;
        public int OccupiedSlots;
    }

    // Modul: Guild War scoreboard sync. GuildWarMatches has always held the
    // real running war totals, but nothing ever copied them back into each
    // member's live TickStatePayload - so all six scoreboard fields (and the
    // war multiplier) were permanently zero on every client during a real
    // war, which read as a broken feature rather than as a missing sync.
    // This is the missing link: one notification per guild per sync pass,
    // drained by the tick thread onto every online member of that guild.
    public struct GuildWarScoreboardNotification
    {
        public long GuildId;
        public int OurCombatVanguardPoints;
        public int OurProductionLogisticsPoints;
        public int OurGatheringSupplyChainPoints;
        public int EnemyCombatVanguardPoints;
        public int EnemyProductionLogisticsPoints;
        public int EnemyGatheringSupplyChainPoints;

        // This guild's share of the combined war score, 0..1. See
        // GuildWarEngine.RunScoreboardSyncLoopAsync for why the previously
        // undefined CachedWarMultiplier field carries this.
        public float ScoreShare;

        // Modul: Guild War scoreboard sync. Set when the guild's war has ENDED.
        // The sync loop only ever published for matches with IsActive, and
        // nothing anywhere cleared ActiveGuildWarId or the six point totals when
        // a war finished - so the payload kept the final score forever and the
        // client, which decides "a war is on" from ActiveGuildWarId > 0, went on
        // showing a concluded war as live until the player relogged.
        public bool WarEnded;
    }

    // Modul: Deploy activation fix. Carries a committed activity change from
    // the background dispatch that persisted it back to the tick thread that
    // owns the live payload. CharacterId is included so the tick can confirm
    // the change actually applies to the character the live session is
    // simulating (Slot1) rather than blindly retargeting the fight.
    public struct ActivityChangeNotification
    {
        public long PlayerId;
        public Guid CharacterId;
        public long TargetActivityId;
    }

    /// <summary>
    /// Every term of a drop's loot luck, named. CombatLootDropRequest.Build
    /// takes <see cref="Total"/> and nothing else, so this IS the sum - a test,
    /// a screen or an admin view that wants to show a term reads it from here
    /// rather than restating the arithmetic.
    /// </summary>
    /// <remarks>
    /// Modul: TASK 26, 2026-09-23. "No Ancient+ in five days" could only be
    /// answered by computing this sum BY HAND from six tables, because nothing
    /// could print it. Split out so RarityRollDistributionTests can pin every
    /// term for a real build and fail when one moves. The sum used to be
    /// written inline and carried a plea to keep it contiguous, because an
    /// edit had once slid a term out of it; one named field per term is the
    /// structural answer to that plea.
    /// </remarks>
    public readonly struct LootLuckBreakdown
    {
        /// <summary>combatStats.LootLuckPct: the LCK curve, its milestones, completed areas and equipped affixes.</summary>
        public float Stats { get; init; }
        public float Inheritance { get; init; }
        /// <summary>The Fortune root (BranchLootRarity).</summary>
        public float FortuneRoot { get; init; }
        public float GuildDropRate { get; init; }
        /// <summary>Fortune, the bloodline's luck aptitude.</summary>
        public float FortuneAptitude { get; init; }

        public float Total => Stats + Inheritance + FortuneRoot + GuildDropRate + FortuneAptitude;

        /// <summary>combatStats.RarityElevationPct: the LCK curve plus heritable traits.</summary>
        public float StatsElevation { get; init; }

        /// <summary>
        /// Rarity, the Fortune bough: +1% ELEVATION per level, 8 levels, +8% at cap.
        /// </summary>
        /// <remarks>
        /// Modul: THE BOUGH WAS SOLD AS ONE THING AND DID ANOTHER (task 26, H4).
        /// Its card has always said "a drop has a chance to roll one rarity
        /// higher than it should", and it was added to LOOT LUCK instead,
        /// "the same currency as the root, so it simply adds". Luck reweights
        /// tiers 2-14 equally and can only shrink Normal, so 8 levels bought
        /// about +1.5% relative Ancient+ where the advertised elevation buys
        /// about +9%. Decided with the owner 2026-09-24: the node does what
        /// its card says. Hard-capped by the bough's 8 levels.
        /// </remarks>
        public float RarityBough { get; init; }

        /// <summary>The chance, in percent, that a drop comes out one tier above what it rolled.</summary>
        /// <summary>The Loot luck 5 inheritance milestone's elevation, in percent.</summary>
        public float InheritanceElevation { get; init; }

        public float ElevationTotal => StatsElevation + RarityBough + InheritanceElevation;

        public static LootLuckBreakdown From(in TickStatePayload payload, in CombatStats combatStats)
        {
            return new LootLuckBreakdown
            {
                Stats = combatStats.LootLuckPct,
                Inheritance = InheritanceRegistry.GetBonusPct(payload.Inherit_LootLuck),
                // The War half's Scavenger.
                FortuneRoot = WarTreeRegistry.Resolve(in payload).LootLuckTenthsPct / 10f,
                GuildDropRate = GuildBonusesCache.GetBuffTier(payload.GuildId, "DropRate") * 2.0f,
                FortuneAptitude = BreedingAptitudes.BonusPercentFor(payload.Aptitude_Fortune),
                StatsElevation = combatStats.RarityElevationPct,
                RarityBough = WarTreeRegistry.Resolve(in payload).RarityElevationTenthsPct / 10f,
                InheritanceElevation = InheritanceMilestones.ElevationPctFor(payload.Inherit_LootLuck),
            };
        }
    }

    // Modul 03/10/11/12: an equipment drop roll request from the 10 Hz tick.
    // ProcessSubTick is a static method (matching CodexEngine.KillEventQueue's
    // established convention) so it enqueues onto this static queue directly
    // rather than needing an instance reference to CombatLootEngine.
    public struct CombatLootDropRequest
    {
        public long PlayerId;
        public int MonsterId;
        public float LootLuckPct;

        // Modul: Plenty, the Fortune bough - bigger material stacks. Carried
        // on the request beside loot luck because the loot engine runs off the
        // tick thread and has no access to the payload, which is exactly why
        // LootLuckPct is here too.
        public float MaterialQuantityPct;

        // Modul: Golden Fleece, the Fortune crown - every hundredth kill drops
        // an item two rarity tiers above its due. Carried per-request rather
        // than counted here, because the count belongs to the tick that did
        // the killing and this engine runs off that thread.
        public int BonusRarityTiers;

        // Modul: HOW MANY KILLS THIS REQUEST STANDS FOR.
        //
        // The live tick enqueues one request per kill and leaves this at its
        // default. Offline catch-up cannot: it resolves thousands of kills at
        // once, and every request costs a scope, a SERIALIZABLE transaction and
        // a commit - which is why offline used to cap equipment at 500 requests
        // and hand players a fraction of the gear they had earned. One request
        // carrying N kills rolls N times inside ONE transaction instead.
        //
        // ZERO MEANS ONE. This is a struct with no field initialisers, so
        // `new CombatLootDropRequest { ... }` leaves this at 0 - and the live
        // tick's initialiser does not set it. Reading 0 as "no kills" would
        // silently switch off every drop in the game.
        public int Kills;

        // Modul: THE CHEST'S DRAIN, carried per request.
        //
        // A drop at or below this quality tier is sold on the way in rather
        // than written as an EquipmentInstances row. Here beside LootLuckPct
        // for exactly the same reason: this engine runs off the tick thread and
        // cannot read the payload, so anything the roll depends on has to ride
        // the request.
        //
        // ZERO IS OFF, and unlike Kills above that is the honest default - a
        // request built without it salvages nothing, which is the behaviour
        // every drop had before this field existed.
        public int AutoSalvageBelowTier;

        /// <summary>
        /// Fortune's chance, in percent, that a dropped piece comes out one
        /// rarity tier above what it rolled. Carried on the request rather than
        /// re-read here, for the same reason LootLuckPct is: the roll happens on
        /// the worker thread and the stats belong to the tick.
        /// </summary>
        public float RarityElevationPct;

        /// <summary>Extra auto-salvage gold, in tenths of a percent (the Hearth node Salvager).</summary>
        public int SalvageGoldTenthsPct;

        // Modul: named for the SKIP, not the roll, for the same reason - a
        // `RollMaterials` bool would default to false and silently stop the
        // live tick paying materials at all.
        //
        // Offline sets this. Its materials come from
        // OfflineSimulationEngine's own bulk projection, which is uncapped and
        // already models the whole window; letting the equipment request roll
        // them a second time is a double grant, and it was one - bounded only
        // by the 500-request cap that also hid it.
        public bool SkipMaterialRoll;

        // Modul: WHERE THIS REQUEST CAME FROM, for the drop record (task 26).
        //
        // ZERO MEANS LIVE KILL, like Kills above: the struct has no field
        // initialisers, so a request built without this would otherwise record
        // under a source that does not exist. Read it through RecordedSource,
        // the one place 0 is mapped.
        public DropSource Source;

        public readonly DropSource RecordedSource => Source == 0 ? DropSource.LiveKill : Source;

        /// <summary>
        /// Whether the player holds the Golden Fleece crown - not whether THIS
        /// kill procced it (that is BonusRarityTiers). Only for the odds line
        /// the Wiki shows; the roll never reads it.
        /// </summary>
        public bool HasGoldenFleece;

        // Modul: TASK 85, RULE 3 - "fuse stacks up to tier N", carried per
        // request for the reason LootLuckPct is: the worker cannot read the
        // payload, and the rule belongs to the character whose kill this is.
        // ZERO IS OFF, the honest default for a request built without it.
        // Set by Build, so the live kill and the offline window (the only two
        // builders) cannot disagree about it.
        public int AutoFuseToTier;

        /// <summary>
        /// Builds a drop request from a payload and its combat stats. THE ONLY
        /// place loot luck is composed.
        /// </summary>
        /// <remarks>
        /// Modul: THE OFFLINE COPY OF THIS SUM WAS NEVER UPDATED, AND IT COST
        /// PLAYERS EVERY RARITY BONUS THEY OWNED.
        ///
        /// Rarity is decided by RollTier(lootLuckPct) and nothing else, so this
        /// sum IS the drop table. The live tick added six terms to it; the
        /// offline path added two, and passed no BonusRarityTiers at all. A
        /// fully-invested player was rolling with up to 73 points less luck
        /// while away, and Golden Fleece never fired offline - which is exactly
        /// the "nothing good ever drops when I am offline" this replaces.
        ///
        /// The live sum already carried a comment begging for it to be kept
        /// contiguous, because an edit had once slid a term out of it. That is
        /// the same failure twice, and a comment cannot fix it: the sum has to
        /// exist once. Both callers now build their request here.
        /// </remarks>
        public static CombatLootDropRequest Build(
            in TickStatePayload payload,
            in CombatStats combatStats,
            int monsterId,
            int kills,
            int bonusRarityTiers,
            bool skipMaterialRoll,
            DropSource source = DropSource.LiveKill)
        {
            var odds = LootLuckBreakdown.From(in payload, in combatStats);
            return new CombatLootDropRequest
            {
                PlayerId = payload.PlayerId,
                MonsterId = monsterId,
                Kills = kills,
                BonusRarityTiers = bonusRarityTiers,
                SkipMaterialRoll = skipMaterialRoll,
                // Modul: the per-region rules are folded in HERE (task 81), so
                // the request still carries one tier and the worker's salvage
                // test is unchanged. The region is the monster's region, the
                // same one ProcessMonsterLootDropAsync stamps on the piece.
                AutoSalvageBelowTier = ChestSalvageRules.EffectiveTier(
                    payload.AutoSalvageBelowTier,
                    payload.AutoSalvageRegionTiers,
                    ContentRegistry.GetMonsterRegionTier(monsterId)),
                Source = source,
                HasGoldenFleece = FolkIdle.Server.Domain.Combat.SimulationEngine.HasGoldenFleece(in payload),
                AutoFuseToTier = AutomationRules.AutoFuseTierFor(in payload),

                // Everything that shifts WHAT falls, summed into one figure -
                // by LootLuckBreakdown, the only place the terms are named.
                LootLuckPct = odds.Total,

                // Plenty changes HOW MUCH of a material falls, which is a
                // different question from what falls, and has its own field.
                MaterialQuantityPct = WarTreeRegistry.Resolve(in payload).MaterialStackTenthsPct / 10f,

                // The LCK curve, traits and the Rarity bough - see
                // LootLuckBreakdown.RarityBough for why the bough is here and
                // not in the luck sum above.
                RarityElevationPct = odds.ElevationTotal,

                // Salvager rides the request, so the live kill and the offline
                // window (both built here) pay it alike.
                SalvageGoldTenthsPct = HearthTreeRegistry.Resolve(in payload).SalvageGoldTenthsPct,
            };
        }
    }

    // Modul 03/10/11/12: rolls and persists combat-kill equipment/diamond
    // drops. Drains CombatLootDropQueue on a background poll loop (mirrors
    // CodexEngine's KillEventQueue/StartCron pattern) since the 10 Hz tick
    // thread cannot perform DB access directly.
    public class CombatLootEngine
    {
        public static readonly ConcurrentQueue<CombatLootDropRequest> DropRequestQueue = new();

        // Modul: inventory census. How many backpack slots a player actually
        // occupies right now.
        //
        // The backpack is stack-based: CommodityRecords holds one row per
        // material type with an unbounded quantity, so a thousand Iron Ore
        // occupy one slot, not a thousand. Equipment does not stack - each
        // EquipmentInstance is its own slot - except for the at most three
        // pieces currently worn, which live on the character rather than in the
        // pack.
        //
        // Two COUNTs per kill. That is the price of an inventory number that is
        // correct; the previous free version was a one-way counter that made the
        // game stop producing loot after 20 kills.
        public static async Task<int> CountOccupiedBackpackSlotsAsync(FolkIdleDbContext db, long playerId)
        {
            int materialStacks = await db.CommodityRecords
                .AsNoTracking()
                .CountAsync(c => c.PlayerId == playerId && c.Quantity > 0);

            int ownedEquipment = await db.EquipmentInstances
                .AsNoTracking()
                .CountAsync(e => e.PlayerId == playerId);

            // Modul: per-character equipment. Worn gear lives on the character
            // now, and every character's worn pieces are off the player's back -
            // three characters in full kit means up to eighteen items that are
            // not taking backpack slots. Counting only the main character's
            // three would have shrunk the apparent backpack by everything the
            // other two were wearing.
            var wornSlots = await db.CharacterRecords
                .AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .Select(c => new
                {
                    c.EquippedWeaponId,
                    c.EquippedHelmetId,
                    c.EquippedChestId,
                    c.EquippedGlovesId,
                    c.EquippedLeggingsId,
                    c.EquippedBootsId,
                    c.EquippedAmuletId,
                    c.EquippedRingId
                })
                .ToListAsync();

            int wornCount = 0;
            for (int i = 0; i < wornSlots.Count; i++)
            {
                var character = wornSlots[i];
                if (character.EquippedWeaponId.HasValue) wornCount++;
                if (character.EquippedHelmetId.HasValue) wornCount++;
                if (character.EquippedChestId.HasValue) wornCount++;
                if (character.EquippedGlovesId.HasValue) wornCount++;
                if (character.EquippedLeggingsId.HasValue) wornCount++;
                if (character.EquippedBootsId.HasValue) wornCount++;
                if (character.EquippedAmuletId.HasValue) wornCount++;
                if (character.EquippedRingId.HasValue) wornCount++;
            }

            int backpackEquipment = ownedEquipment - wornCount;
            if (backpackEquipment < 0) backpackEquipment = 0;

            return materialStacks + backpackEquipment;
        }

        // Modul: gathering grants. Static and drained by this engine's own
        // poll loop, exactly like DropRequestQueue above - SimulationEngine
        // holds a LootTableEngine, not this class, so an instance call from
        // the tick was never available.
        public static readonly ConcurrentQueue<GatheredMaterialGrant> GatheringGrantQueue = new();

        private readonly IServiceProvider _serviceProvider;
        private readonly PlayerSessionRegistry _playerRegistry;
        private CancellationTokenSource _cts = new();

        // Modul: Loot Event Feed staging buffer - see
        // ProcessMonsterLootDropAsync for why drops are held until commit.
        private readonly List<Network.ResponseLootDropPacket> _pendingDrops = new(8);

        // Modul: parallel to _pendingDrops - the EquipmentInstance each staged
        // equipment drop wrote, null for a material. Its Id only exists after
        // SaveChanges, so the packet's InstanceId is stamped at publish time.
        private readonly List<EquipmentInstance?> _pendingDropInstances = new(8);
        // Modul: task 51, the best-drop record. The best piece THIS request
        // wrote, reset per request like _pendingDrops, and the best this worker
        // has already recorded per player - so the conditional UPDATE after the
        // commit runs only when a drop can actually be a record, a dozen times
        // in an account's life rather than once per kill.
        private int _requestBestTier;
        private string _requestBestBaseId = string.Empty;
        private readonly Dictionary<long, int> _recordedBestTier = new();

        // Modul: task 57, the collection log. The best tier THIS request wrote
        // per piece, and what this worker has already recorded per player and
        // piece - so the upsert after the commit runs only for a piece that can
        // raise the log, which is rare after the first few hours: COALESCED,
        // per the drain budget, not one write per drop.
        private readonly Dictionary<string, int> _requestCollection = new();
        private readonly Dictionary<(long, string), int> _recordedCollection = new();

        // Modul: the drop record (task 26) - see DropRecord.
        private readonly DropTally _dropTally = new();

        // Modul: task 85, rule 3. The base items the LAST request committed as
        // chest rows (auto-salvaged pieces are not rows and are not here), and
        // per player the stacks this cycle's drops landed in with the highest
        // tier any of its requests asked for. The fusion runs once per player
        // per cycle AFTER the drain - not per kill, which would be a
        // serializable stack scan on every live kill.
        private readonly List<string> _requestCommittedBaseIds = new();
        private readonly Dictionary<long, (int Tier, HashSet<string> BaseIds)> _autoFuseWork = new();

        // Modul: THE LOOT PATH HAD NO OBSERVABILITY AT ALL, and it cost a day.
        //
        // Reported live: kills climbing, gold climbing, gathering materials
        // climbing, and not one equipment row or combat material for hours.
        // Every part answered for itself - the roll matches its table over two
        // million samples, every monster grants gear against a real database,
        // the content tables are correct, the drop chance has only ever gone up
        // - and none of that could say which HALF was broken, because the queue
        // between them printed nothing whether it carried everything or
        // nothing.
        //
        // One line a minute, and only when something moved. It answers the only
        // question that matters when this is reported again: did the requests
        // arrive (the tick's half) and did rows come out (this half)?
        private static long _requestsDrained;
        private static long _killsRolled;
        private static long _equipmentWritten;
        private static long _materialsGranted;
        private static long _salvagedOnTheWayIn;
        private static long _requestsFailed;

        // Modul: the gathering half of the same loop, which is what actually
        // starved the loot half. Reported beside it because "loot is silent"
        // and "gathering is drowning this worker" look identical from outside
        // and have completely different fixes.
        private static long _gatheringGrantsCoalesced;
        private static long _gatheringWrites;

        // Modul: counted on the TICK thread, reported on the worker's. The tick
        // must not allocate or lock here, so this is a plain interlocked
        // increment and nothing more.
        private static long _killsEnqueued;
        private long _lastLootReportMs;

        /// <summary>
        /// One kill's loot request has just been queued by the tick. Paired
        /// with the worker's own drain count so a silent loot path says WHICH
        /// half is silent.
        /// </summary>
        public static void NoteKillEnqueued() => Interlocked.Increment(ref _killsEnqueued);

        /// <summary>The odds a player's most recent drop request rolled with.</summary>
        public readonly record struct LootOddsSnapshot(float LootLuckPct, float RarityElevationPct, bool HasGoldenFleece, DateTime AtUtc);

        // Modul: THE ODDS THE PLAYER IS SHOWN ARE THE ODDS THE ROLL USED (task 26).
        //
        // "Is my luck even working?" was answerable only by recomputing a
        // six-term sum by hand. The worker already holds the exact figures each
        // request rolls with, so it keeps the last pair per player and the
        // Wiki's odds line reads them back - no client copy of the formula, no
        // new wire field, no database. Lost on restart by design: the line says
        // "kill something" until the next drop request arrives.
        private static readonly ConcurrentDictionary<long, LootOddsSnapshot> _lastOdds = new();

        private static void NoteOdds(in CombatLootDropRequest request)
        {
            _lastOdds[request.PlayerId] = new LootOddsSnapshot(
                request.LootLuckPct, request.RarityElevationPct, request.HasGoldenFleece, GameClock.UtcNow);
        }

        public static bool TryGetLastOdds(long playerId, out LootOddsSnapshot odds) => _lastOdds.TryGetValue(playerId, out odds);

        private static long _codexKills;

        /// <summary>A kill reached the codex enqueue, sixty lines above the loot one.</summary>
        public static void NoteCodexKill() => Interlocked.Increment(ref _codexKills);

        public CombatLootEngine(IServiceProvider serviceProvider, PlayerSessionRegistry playerRegistry)
        {
            _serviceProvider = serviceProvider;
            _playerRegistry = playerRegistry;
        }

        public void StartCron()
        {
            _cts = new CancellationTokenSource();
            _worker = Task.Run(() => ExecuteAsync(_cts.Token));

            // Said out loud so "loot is not being granted" can be told from
            // "the worker never started" without attaching a debugger to a
            // production container.
            Console.WriteLine("Loot worker started.");
        }

        // Modul: A WORKER NOTHING COULD STOP DRAINED ANOTHER TEST'S LOOT,
        // 2026-09-23.
        //
        // Both queues are STATIC and this worker had no stop, so every test
        // that started one left it running for the rest of the test process,
        // pointed at its own database. SustainedLoadTests - its own container -
        // then lost its grants to whichever leftover worker dequeued them
        // first, and they were written into the other test's database. CI
        // showed it as all twenty gatherers receiving nothing; it came and
        // went with test ordering, which is why it looked like load. Production
        // starts exactly one worker and never stops it; this exists for tests.
        public void StopCron()
        {
            _cts.Cancel();
        }

        private Task? _worker;

        /// <summary>
        /// Stops the worker and writes what is still queued - drops, deferred
        /// batches and gathering grants - for at most <paramref name="budget"/>.
        /// Call it once the tick has stopped, so nothing new is enqueued.
        /// Returns true when every queue is empty.
        /// </summary>
        /// <remarks>
        /// Modul: A SHUTDOWN USED TO THROW THE QUEUES AWAY (2026-11-07). Both
        /// queues are in memory, and the process exited with whatever the last
        /// three-second cycle had not reached. The gathering ledger showed it
        /// at the end of two bot runs: 16 and 29 grants still queued when the
        /// server stopped, so every deploy dropped the last seconds of loot
        /// and gathering of everyone online. The worker is stopped first and
        /// awaited, because a cycle is not safe to run twice at once.
        /// </remarks>
        public async Task<bool> DrainForShutdownAsync(TimeSpan budget)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            _cts?.Cancel();
            if (_worker != null)
            {
                try { await _worker.WaitAsync(budget); }
                catch (Exception) { /* the worker's own stop, or the budget; the drain below still runs */ }
            }

            int cycles = 0;
            while (clock.Elapsed < budget && HasQueuedWork)
            {
                await RunCycleAsync();
                cycles++;
            }

            bool empty = !HasQueuedWork;
            Console.WriteLine(empty
                ? $"Loot: queues drained for shutdown in {cycles} cycles ({clock.ElapsedMilliseconds} ms)."
                : $"Loot: shutdown drain ran out of time after {cycles} cycles - {DropRequestQueue.Count} drop requests, "
                  + $"{_deferredBatches.Count} deferred batches and {GatheringGrantQueue.Count} gathering grants were not written.");
            return empty;
        }

        private bool HasQueuedWork
            => !DropRequestQueue.IsEmpty || _deferredBatches.Count > 0 || !GatheringGrantQueue.IsEmpty;

        /// <summary>The production period of <see cref="RunCycleAsync"/>.</summary>
        internal const int CyclePeriodMs = 3000;

        internal delegate void DropRequestVisitor(in CombatLootDropRequest request);

        // Transactions this worker opened for drops (one per coalesced batch).
        private long _batchesWritten;

        /// <summary>
        /// Takes up to <paramref name="budget"/> requests off the queue and folds
        /// the ones that differ ONLY in Kills into one request carrying the sum.
        ///
        /// Modul: ONE TRANSACTION PER PLAYER AND MONSTER A CYCLE, NOT ONE PER
        /// KILL (owner-approved, 2026-11-03). The live tick enqueues a request
        /// per kill, and each cost a scope, a Serializable transaction and a
        /// commit: about 8,000 a minute at 20 players, most of a lockstep run's
        /// wall time and the same load in production. ProcessMonsterLootDropAsync
        /// already rolls Kills = N as N independent kills inside one transaction
        /// - the offline catch-up has relied on that since 2026-09-30 - so the
        /// drop distribution is unchanged: materials, equipment, the boss
        /// guarantee and the chest are all rolled once per kill in its loop.
        /// Losing the transaction loses nothing either: its catch already writes
        /// every resolved roll to the durable PendingGrantOutbox.
        ///
        /// The key is the whole request with Kills cleared, so a field added to
        /// CombatLootDropRequest later splits batches rather than being silently
        /// merged. Batches keep the order their first request arrived in.
        /// </summary>
        internal static List<CombatLootDropRequest> CoalesceDropRequests(
            ConcurrentQueue<CombatLootDropRequest> queue, int budget, DropRequestVisitor? onTaken = null,
            IEnumerable<CombatLootDropRequest>? carriedOver = null)
        {
            var batches = new List<CombatLootDropRequest>();
            var index = new Dictionary<CombatLootDropRequest, int>();
            // Batches kept from a cycle that could not get a transaction come
            // first and absorb this cycle's kills of the same key, so an outage
            // grows the kill counts, not the number of batches.
            foreach (var kept in carriedOver ?? Array.Empty<CombatLootDropRequest>())
            {
                Fold(kept);
            }
            for (int taken = 0; taken < budget && queue.TryDequeue(out var request); taken++)
            {
                onTaken?.Invoke(in request);
                Fold(request);
            }
            return batches;

            void Fold(CombatLootDropRequest request)
            {
                int kills = request.Kills <= 0 ? 1 : request.Kills; // zero means one
                var key = request;
                key.Kills = 0;
                if (index.TryGetValue(key, out int at))
                {
                    var batch = batches[at];
                    long sum = (long)batch.Kills + kills;
                    batch.Kills = sum > int.MaxValue ? int.MaxValue : (int)sum;
                    batches[at] = batch;
                }
                else
                {
                    request.Kills = kills;
                    index[key] = batches.Count;
                    batches.Add(request);
                }
            }
        }

        /// <summary>
        /// One drain cycle: the queued drops, the auto-fusions they asked for, the
        /// gathering grants, the throughput line. The loop below runs it every
        /// three seconds; lockstep (SimCronPump) every 30 ticks.
        /// </summary>
        internal async Task RunCycleAsync()
        {
            // Modul: TAKE A BUDGET, NOT "EVERYTHING THERE IS".
            //
            // Both drains below used to be `while (TryDequeue)`, which
            // terminates only when the producer pauses. Gathering
            // produces faster than this worker can write - see
            // DrainGatheringGrantsAsync - so the second loop never
            // returned, the first never ran again, and equipment stopped
            // for everyone with a gatherer online. Reading the depth
            // once and stopping there makes a cycle finite whatever the
            // producers are doing.
            await DrainDropRequestsAsync(DropRequestQueue);

            // Task 85: after the drops, before the gathering drain - one
            // fusion pass per player whose drops this cycle asked for one.
            await RunAutoFusionsAsync();

            await DrainGatheringGrantsAsync();

            // Reported at the END of a cycle, so its queue depths
            // describe what this cycle could not finish rather than what
            // it had not started.
            ReportLootThroughput();
        }

        /// <summary>Batches that could not get a transaction, retried first next cycle.</summary>
        private readonly List<CombatLootDropRequest> _deferredBatches = new();
        private long _batchesDeferred;

        internal int DeferredBatchCount => _deferredBatches.Count;
        internal IReadOnlyList<CombatLootDropRequest> DeferredBatches => _deferredBatches;

        /// <summary>
        /// The drop half of a cycle: last cycle's deferred batches, then this
        /// cycle's queue, coalesced. Its own method so a test can drive it with
        /// its own queue and a service provider that refuses connections.
        /// </summary>
        internal async Task DrainDropRequestsAsync(ConcurrentQueue<CombatLootDropRequest> queue)
        {
            var carriedOver = _deferredBatches.ToArray();
            _deferredBatches.Clear();
            int lootBudget = queue.Count;
            var batches = CoalesceDropRequests(queue, lootBudget, (in CombatLootDropRequest taken) =>
                     {
                         _requestsDrained++;
                         NoteOdds(in taken);
                     }, carriedOver);
            int deferredThisCycle = 0;
            foreach (var request in batches)
            {
                int killsThisRequest = request.Kills;
                _killsRolled += killsThisRequest;
                _batchesWritten++;

                try
                {
                    await ProcessMonsterLootDropAsync(
                        request.PlayerId, request.MonsterId, request.LootLuckPct,
                        request.MaterialQuantityPct, request.BonusRarityTiers,
                        // Zero means one - see CombatLootDropRequest.Kills.
                        killsThisRequest,
                        request.SkipMaterialRoll,
                        request.AutoSalvageBelowTier,
                        request.RarityElevationPct,
                        request.RecordedSource,
                        request.SalvageGoldTenthsPct);

                    if (request.AutoFuseToTier >= 2)
                    {
                        NoteAutoFuse(request.PlayerId, request.AutoFuseToTier, _requestCommittedBaseIds);
                    }
                }
                catch (LootTransactionUnavailableException ex)
                {
                    // Nothing was rolled: keep the batch whole for next cycle.
                    _killsRolled -= killsThisRequest;
                    _batchesWritten--;
                    _batchesDeferred++;
                    _deferredBatches.Add(request);
                    if (deferredThisCycle++ == 0)
                    {
                        Console.WriteLine(
                            $"Loot: no database transaction for player {request.PlayerId} (monster {request.MonsterId}, {killsThisRequest} kills): {ex.InnerException?.Message ?? ex.Message}; batch kept for the next cycle");
                    }
                }
                catch (Exception ex)
                {
                    _requestsFailed++;
                    Console.WriteLine(
                        $"Loot: drop request for player {request.PlayerId} (monster {request.MonsterId}) failed: {ex.Message}");
                }
            }
            if (deferredThisCycle > 1)
            {
                Console.WriteLine($"Loot: {deferredThisCycle} batches kept for the next cycle (no database transaction)");
            }
        }

        // Modul: ONE FAILED REQUEST USED TO KILL LOOT FOR THE WHOLE PROCESS.
        //
        // This loop had no exception handling of any kind, and
        // ProcessMonsterLootDropAsync opens its scope and its SERIALIZABLE
        // transaction OUTSIDE its own try - so the two operations that acquire
        // a database connection could throw straight through this loop, out of
        // the Task.Run in StartCron, and end the worker. Nothing restarted it,
        // nothing logged it, and the queue simply filled for the rest of the
        // process's life.
        //
        // That is not hypothetical. Production runs against Supabase's SESSION
        // pooler, which refuses the sixteenth client with
        // `XX000 (EMAXCONNSESSION) max clients reached in session mode - max
        // clients are limited to pool_size: 15`, and the boot log shows exactly
        // that error hitting cold recovery. One of those on a connection
        // acquire, at any moment, and equipment and combat materials stopped
        // for everyone - while kills, XP, gold, the codex and gathering all
        // carried on, because they are on other paths. That is precisely how it
        // was reported: "nothing drops any more", on a server where every
        // component tested green in isolation and locally, where there is no
        // pooler and no sixteenth client, it never reproduced once.
        //
        // So: every request is isolated, and the cycle itself is guarded. The
        // cost of a failure is now ONE kill's loot instead of all of it.
        private async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(3000, stoppingToken);

                    await RunCycleAsync();
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    // Shutdown, not a fault.
                    break;
                }
                catch (Exception ex)
                {
                    // Nothing above should reach this - the per-item handlers
                    // cover the work. It exists because the ONE thing this
                    // worker must never do is stop.
                    Console.WriteLine($"Loot worker cycle failed: {ex.Message}");
                }
            }

            Console.WriteLine("Loot worker STOPPED. No further drops will be granted until restart.");
        }

        /// <summary>
        /// One player's running total of one gathered material, plus the node it
        /// last came from (the feed wants an origin, and every grant in a batch
        /// for the same material is overwhelmingly from the same node).
        /// </summary>
        internal struct GatheringGrantTotal
        {
            public long ActivityId;
            public int Quantity;
        }

        /// <summary>
        /// How many raw grants one cycle will take off the queue. High enough
        /// that a normal backlog clears in one pass, low enough that the
        /// dictionary and the SELECT it builds stay small.
        /// </summary>
        internal const int MaxGatheringGrantsPerCycle = 50_000;

        /// <summary>
        /// Takes at most <paramref name="budget"/> grants off the queue and adds
        /// them up per (player, material).
        ///
        /// Modul: THE GRANT COUNT IS NOT THE HARVEST COUNT.
        ///
        /// A harvest enqueues one grant PER ROLL, and the roll count is scaled
        /// by the codex yield multiplier - which is uncapped and stood at
        /// <b>71.9x</b> on the live account that reported this. So one harvest
        /// enqueued seventy-two grants, each of which used to cost its own
        /// scope, its own transaction and three round trips to a database in
        /// another datacentre. Two characters gathering produced several hundred
        /// grants a second against a worker that could write perhaps thirty.
        ///
        /// Adding them up first turns that into one write per material per
        /// cycle. The player is owed a total, not a sequence of ones.
        /// </summary>
        /// <returns>How many raw grants were removed from the queue.</returns>
        internal static int CoalesceGatheringGrants(
            ConcurrentQueue<GatheredMaterialGrant> queue,
            int budget,
            Dictionary<(long PlayerId, int ItemId), GatheringGrantTotal> into)
        {
            int taken = 0;
            while (taken < budget && queue.TryDequeue(out var grant))
            {
                taken++;
                if (grant.Quantity <= 0) continue;
                GatheringGrantLedger.NoteTaken(grant.Quantity);
                if (grant.ItemId <= 0) { GatheringGrantLedger.NoteUnnamed(grant.Quantity); continue; }

                var key = (grant.PlayerId, grant.ItemId);
                into.TryGetValue(key, out var total);
                // Saturating rather than wrapping: a long offline batch on a
                // 70x yield multiplier is genuinely capable of overflowing an
                // int, and a negative quantity would be written to the chest.
                long summed = (long)total.Quantity + grant.Quantity;
                if (summed > int.MaxValue) GatheringGrantLedger.NoteClipped(summed - int.MaxValue);
                total.Quantity = summed > int.MaxValue ? int.MaxValue : (int)summed;
                total.ActivityId = grant.ActivityId;
                into[key] = total;
            }

            return taken;
        }

        /// <summary>
        /// Task 85: remembers that <paramref name="playerId"/>'s rule wants the
        /// stacks <paramref name="baseItemIds"/> fused up to <paramref name="tier"/>.
        /// </summary>
        internal void NoteAutoFuse(long playerId, int tier, IEnumerable<string> baseItemIds)
        {
            if (!_autoFuseWork.TryGetValue(playerId, out var work))
            {
                work = (0, new HashSet<string>(StringComparer.Ordinal));
            }
            bool any = false;
            foreach (string baseId in baseItemIds)
            {
                if (!string.IsNullOrEmpty(baseId)) { work.BaseIds.Add(baseId); any = true; }
            }
            if (!any && work.BaseIds.Count == 0) return;
            _autoFuseWork[playerId] = (Math.Max(work.Tier, tier), work.BaseIds);
        }

        /// <summary>
        /// Task 85, rule 3: fuses what this cycle's drops asked for, one
        /// transaction per player, through ForgeSplicingEngine's one stack
        /// fusion. Each player is isolated in its own try, the scope included -
        /// see CLAUDE.md on guards that start after CreateScope.
        /// </summary>
        /// <remarks>
        /// Modul: THE GOLD IS SPENT ON THE ROW, SO THE SESSION MOVES ITS
        /// DISPLAY ONLY. The fee comes off CommodityRecords["gold"] inside the
        /// fusion's transaction, as the Forge button's does. The live payload's
        /// CurrentGold is then behind by exactly that fee, which is what
        /// ChestSaleGoldQueue corrects without banking anything (a negative
        /// amount here). Putting it on RedisPendingGoldDelta instead would make
        /// the checkpoint take the fee from the row a second time.
        /// </remarks>
        internal async Task RunAutoFusionsAsync()
        {
            if (_autoFuseWork.Count == 0) return;

            var work = new List<KeyValuePair<long, (int Tier, HashSet<string> BaseIds)>>(_autoFuseWork);
            _autoFuseWork.Clear();
            foreach (var entry in work)
            {
                try
                {
                    using var scope = _serviceProvider.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                    var outcome = await ForgeSplicingEngine.AutoFuseStacksAsync(db, entry.Key, entry.Value.BaseIds, entry.Value.Tier);
                    if (outcome.TotalFusions <= 0) continue;

                    _autoFusions += outcome.TotalFusions;
                    if (outcome.GoldCost > 0)
                    {
                        _playerRegistry?.ChestSaleGoldQueue.Enqueue(new ChestSaleGoldNotification
                        {
                            PlayerId = entry.Key,
                            GoldGained = -outcome.GoldCost,
                        });
                    }
                    _playerRegistry?.ForgeUpgradeQueue.Enqueue(new ForgeUpgradeNotification
                    {
                        PlayerId = entry.Key,
                        ResultingQualityTier = outcome.BestTier,
                    });
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Loot: auto-fuse for player {entry.Key} failed: {ex.Message}");
                }
            }
        }

        private long _autoFusions;

        /// <summary>Fusions the automation rule has made since the process started.</summary>
        public long AutoFusions => Interlocked.Read(ref _autoFusions);

        private async Task DrainGatheringGrantsAsync()
        {
            int budget = GatheringGrantQueue.Count;
            if (budget <= 0) return;
            if (budget > MaxGatheringGrantsPerCycle) budget = MaxGatheringGrantsPerCycle;

            var totals = new Dictionary<(long PlayerId, int ItemId), GatheringGrantTotal>();
            _gatheringGrantsCoalesced += CoalesceGatheringGrants(GatheringGrantQueue, budget, totals);

            // Modul: A GATHERING GRANT IS NEVER DROPPED HERE (2026-11-06). The
            // coalesced totals are off the queue, so a batch this loop gives up
            // on is gone. GrantGatheredMaterialsAsync answers every failure
            // itself - granted, kept in the outbox, or put back on the queue -
            // and the catch below is for a fault outside those paths: it puts
            // the batch back rather than logging it away.
            foreach (var player in totals.GroupBy(t => t.Key.PlayerId))
            {
                try
                {
                    var outcome = await GrantGatheredMaterialsAsync(player.Key, player);
                    if (outcome == GatheringGrantOutcome.Applied || outcome == GatheringGrantOutcome.AppliedByOutbox) _gatheringWrites++;
                }
                catch (Exception ex)
                {
                    foreach (var grant in player)
                    {
                        GatheringGrantQueue.Enqueue(new GatheredMaterialGrant
                        {
                            PlayerId = grant.Key.PlayerId,
                            ActivityId = grant.Value.ActivityId,
                            ItemId = grant.Key.ItemId,
                            Quantity = grant.Value.Quantity,
                        });
                    }
                    GatheringGrantLedger.NoteRequeued(player.Sum(g => (long)g.Value.Quantity));
                    Console.WriteLine(
                        $"Loot: gathering grant for player {player.Key} failed ({ex.Message}); batch put back on the queue");
                }
            }
        }

        /// <summary>
        /// One line a minute while loot is flowing, silent when nothing is.
        /// See the counters' declaration for why this exists.
        /// </summary>
        private void ReportLootThroughput()
        {
            // Modul: ASK WHETHER THERE IS ANYTHING TO SAY *FIRST*.
            //
            // Stamping the clock before that check meant the empty call three
            // seconds after start-up consumed the whole window, and since the
            // loop calls this every three seconds and the counters only reset
            // on a successful print, the rate limiter kept re-arming against
            // nothing. Shipped once and printed not a single line while loot
            // was demonstrably flowing - telemetry that lies by silence is
            // worse than none, because silence is what "no requests" looks
            // like. See LootThroughputReportTests.
            // Modul: UNCONDITIONAL, one line a minute.
            //
            // The quiet version could not be told apart from a loop that had
            // stopped calling this at all, and that ambiguity is the whole
            // reason this hunt took a day. A heartbeat costs 1440 log lines a
            // day and answers "is this worker still turning" without a
            // debugger.
            long nowMs = Environment.TickCount64;
            if (nowMs - _lastLootReportMs < 60_000) return;
            _lastLootReportMs = nowMs;

            Console.WriteLine(
                $"Loot: tick saw {Interlocked.Exchange(ref _codexKills, 0)} kills, "
                + $"enqueued {Interlocked.Exchange(ref _killsEnqueued, 0)}, "
                + $"worker drained {_requestsDrained} requests / {_killsRolled} kills in {_batchesWritten} batches -> "
                + $"{_equipmentWritten} equipment, {_materialsGranted} materials, "
                + $"{_salvagedOnTheWayIn} auto-salvaged, {_requestsFailed} failed, {_batchesDeferred} deferred ({_deferredBatches.Count} waiting), "
                + $"{DropRequestQueue.Count} still queued; "
                + $"gathering {_gatheringGrantsCoalesced} grants -> {_gatheringWrites} writes, "
                + $"{GatheringGrantQueue.Count} still queued");
            Console.WriteLine(GatheringGrantLedger.Report(GatheringGrantQueue.Count));

            _gatheringGrantsCoalesced = 0;
            _gatheringWrites = 0;
            _requestsFailed = 0;
            _requestsDrained = 0;
            _batchesWritten = 0;
            _batchesDeferred = 0;
            _killsRolled = 0;
            _equipmentWritten = 0;
            _materialsGranted = 0;
            _salvagedOnTheWayIn = 0;
        }

        // Modul: Architecture Overhaul, Part 3. Independent Multi-Drop
        // Evaluation. A single kill previously guaranteed exactly one
        // equipment roll (100% base chance, only rarity was randomized).
        // Every category below now rolls independently, so a kill can
        // award materials and several equipment pieces in the same event,
        // or none at all. Baselines sit in the GDD's stated 0.33%-0.50%
        // band; materials roll far more often since they are the common
        // case the crafting economy depends on.
        // Modul: drop preview, 2026-08-02. Public so the loot endpoint quotes
        // the SAME numbers the roller uses. A copy in the API layer would be a
        // second source of truth about drop rates, and players would eventually
        // be shown chances the server does not honour.
        public const double MaterialDropChance = 0.35;

        // Modul: ONE equipment roll against the monster's own table, replacing
        // four per-category rolls against a region-wide pool.
        //
        // The four constants this replaces were 0.50/0.40/0.40/0.33 percent -
        // 1.63% of kills produced a piece of gear, and every one of those pieces
        // was a weapon or an offhand, because armour was on a separate boss-only
        // roll. See EquipmentDropTable for the rest of what that cost.
        //
        // 2% is deliberately a shade above the old total: the pool now includes
        // the armour a character actually needs for five of its seven slots, so
        // holding the rate flat would have made each individual slot rarer than
        // it was. Per-slot rates are no longer a knob at all - a monster's table
        // is rolled uniformly, and which slots that monster offers is the table's
        // business.
        //
        // Modul: 2% -> 5%, from a live playtest and then from the arithmetic.
        //
        // Per HOUR the old rate was already even - three and a half to five
        // pieces in every region, because kill times are tuned to be flat. Per
        // REGION it was not, because regions are not the same length, and
        // region 1 is two and a bit hours: EIGHT drops for SEVEN slots. A new
        // player was dressed once, exactly, with nothing spare.
        //
        // Fusion is what settles it. It takes THREE IDENTICAL pieces at the
        // same rarity, and region 1 produced 2.5 of each item type spread
        // across fourteen rarity tiers - so the system did not merely feel slow
        // to a new player, it was unreachable, and nothing on screen said so.
        //
        // Pacing is safe: the model already assumes the player holds the best
        // weapon their region authors, so more drops move real play TOWARD that
        // assumption rather than past it. This is the opposite of the attack
        // speed defect, which multiplied a number the model never saw.
        //
        // One rate for regulars and bosses alike. A boss is killed once per
        // region, so a separate rate would be a knob with nothing on the end
        // of it. Test_Drops_HowLongUntilAPlayerIsDressed prints what this
        // buys, and is the thing to re-read before touching it again.
        //
        // Modul: 15%, not 5% - and this is a THIRD change nobody asked for on
        // its own. Monster HP was tripled to make the ladder bite, which
        // triples how long a kill takes, and a drop is rolled PER KILL. Left at
        // 5% the raise would have quietly undone the drop-rate decision made
        // two changes earlier, so drops per HOUR are held where they were
        // rather than being cut to a third by a side effect.
        //
        // If a slower drip is wanted, this is the one line to change - the
        // difficulty raise does not depend on it.
        public const double EquipmentDropChance = 0.150;

        // Modul: approximate backpack capacity used purely to decide
        // whether an equipment drop must be redirected to overflow
        // handling - mirrors StateCheckpointManager's default 20-slot
        // Backpack (see InventorySpaceRemaining's default initializer);
        // the Human race's variable bonus slots are intentionally not
        // modeled here since this check only needs to be conservative,
        // never exact.
        // Modul: the village chest is UNBOUNDED, so nothing here counts slots.
        //
        // There was a keep-threshold and a 100-slot cap in an earlier version
        // of this pass. Both are gone: a cap only forces the engine to decide
        // what to destroy, and that decision belongs to the player. The chest
        // grows; the player sells or bins what they do not want.

        private async Task ProcessMonsterLootDropAsync(
            long playerId, int monsterId, float lootLuckPct, float materialQuantityPct,
            int bonusRarityTiers, int kills, bool skipMaterialRoll, int autoSalvageBelowTier,
            float rarityElevationPct, DropSource source = DropSource.LiveKill, int salvageGoldTenthsPct = 0)
        {
            int monsterRegion = ContentRegistry.GetMonsterRegionTier(monsterId);
            if (monsterRegion < 1) monsterRegion = 1;

            // Modul: ContentRegistry.IsRegionalBoss, not `% 6 == 0`. The old
            // heuristic matched no real boss and four ordinary monsters - see
            // that method for what it cost.
            bool isRegionalBoss = ContentRegistry.IsRegionalBoss(monsterId);

            // Modul: A BATCH THAT NEVER GOT A TRANSACTION IS STILL QUEUED, NOT
            // LOST (review of #316, 2026-11-04). The scope and the transaction
            // are acquired before the try below, so a refused connection (the
            // pooler's EMAXCONNSESSION, a restart of Postgres) throws before a
            // single roll is made - nothing is resolved, so there is nothing
            // for the PendingGrantOutbox to keep. Before #316 that cost one
            // kill; a coalesced batch carries every kill of a player on a
            // monster for the cycle. The acquire failure is therefore its own
            // exception, and RunCycleAsync puts the batch back for the next
            // cycle instead of counting it failed.
            IServiceScope? acquiredScope = null;
            Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction acquiredTransaction;
            try
            {
                acquiredScope = _serviceProvider.CreateScope();
                acquiredTransaction = await acquiredScope.ServiceProvider.GetRequiredService<FolkIdleDbContext>()
                    .Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            }
            catch (Exception ex)
            {
                acquiredScope?.Dispose();
                throw new LootTransactionUnavailableException(ex);
            }
            using var scope = acquiredScope;
            var dbContext = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            using var transaction = acquiredTransaction;

            // Modul: Loot Event Feed. Drops are staged here and only
            // published once the transaction actually commits - announcing a
            // drop the database then rolled back would leave the player
            // looking at loot they do not own. Reused across calls (this
            // worker is single-threaded: ExecuteAsync drains the queue one
            // request at a time), so the feed costs no per-kill allocation
            // once the list has grown to its steady-state size.
            _pendingDrops.Clear();
            _pendingDropInstances.Clear();
            _requestBestTier = 0;
            _requestBestBaseId = string.Empty;
            _requestCollection.Clear();
            _requestCommittedBaseIds.Clear();

            // Modul: the drop record's accumulator, reused like _pendingDrops
            // (this worker is single-threaded). Cleared here as well as by the
            // write, because a request that throws never reaches the write.
            _dropTally.Clear();

            // What auto-salvage turned into gold across this whole request.
            // Accumulated rather than credited per roll: an offline catch-up
            // walks thousands of kills here, and paying each one separately
            // would be thousands of notifications for one number.
            //
            // Modul: all three of these are declared BEFORE the try, not
            // inside it - a local declared inside a try block is out of
            // scope in its own catch, and the catch below needs salvage.Gold
            // and both outbox accumulators to persist what this batch had
            // already decided before the write that is about to fail.
            SalvageTally salvage = default;

            // Modul: THE DURABLE RETRY OUTBOX (audit #18), plain-data twin
            // of what the change tracker is about to write. Neither
            // collection is EF state - they are the exact outcome of every
            // roll this batch makes, so if the transaction below throws,
            // the catch block can persist precisely what was decided
            // rather than re-rolling the dice on retry. See
            // PendingGrantOutbox's own doc comment for why that
            // distinction is load-bearing.
            var resolvedCommodityDeltas = new Dictionary<string, long>();
            var resolvedEquipmentGrants = new List<EquipmentGrantPayload>();

            // Task 54: cosmetic chests this request rolled, by rarity. Declared
            // out here for the same reason as the two above - the catch writes
            // what was decided rather than losing it.
            var rolledChests = new List<int>();

            try
            {
                // Modul: THE BACKPACK IS GONE. Loot is routed by what it is,
                // not by how much room is left.
                //
                // The old model gave a character twenty slots shared between
                // material types and equipment instances, and measured filling
                // at roughly 28 equipment drops an hour - so an idle session
                // hit the wall in about forty minutes and then stopped
                // producing anything at all. No capacity fixes that: eight
                // hours unattended needs 224 slots, and 224 rows of loot is
                // not an inventory anyone wants to sort.
                //
                // Materials go straight to the village chest, which is
                // unbounded and is what crafting, the forge and the market all
                // already spend from.
                //
                // Equipment cannot follow them - the chest is (ItemId,
                // Quantity) and carries no affixes, while every equipment
                // instance has its own affix roll, which is also why two
                // identical-looking pieces are genuinely different objects and
                // cannot stack. So equipment goes to the BANK, which does
                // carry AffixPayload, and only if it clears the keep
                // threshold; everything below scraps into stackable material.
                //
                // At the measured 28 drops an hour, keeping Ultra Rare and
                // above puts 1.3 an hour into a 100-slot bank - about 77 hours
                // - while the other 95% becomes chest material the player can
                // actually use. The session never stops.

                // Modul: ONE ITERATION PER KILL, all inside the one transaction
                // this method already opens. `kills` is 1 for the live tick, so
                // it walks this exactly once and behaves as it always has; the
                // offline catch-up passes its whole window and gets the same
                // rolls it would have got online, rather than the first 500.
                for (int kill = 0; kill < kills; kill++)
                {
                    // Roll 1: Crafting Materials, quantity bounded by the loot
                    // table entry's authored [MinQuantity, MaxQuantity] range.
                    if (!skipMaterialRoll && Random.Shared.NextDouble() < MaterialDropChance)
                    {
                        int monsterLootTableId = GetMonsterLootTableId(monsterId);
                        LootTableEntry[] lootTable = ContentRegistry.GetLootTable(monsterLootTableId).ToArray();
                        if (lootTable.Length > 0)
                        {
                            RollMaterialDrop(playerId, monsterId, lootTable, materialQuantityPct, resolvedCommodityDeltas);
                            _materialsGranted++;
                        }
                    }

                    // Roll 2: equipment, from THIS monster's table. Independent of
                    // the materials roll above, so a kill can pay both, either or
                    // neither.
                    salvage.Add(TryRollEquipment(dbContext, playerId, monsterId, monsterRegion, lootLuckPct,
                        EquipmentDropChance, resolvedEquipmentGrants, bonusRarityTiers, autoSalvageBelowTier, rarityElevationPct,
                        _dropTally, source));

                    // Regional bosses always drop one piece on top of that, which
                    // is the whole of what makes a boss kill worth walking to. It
                    // comes from the boss's own table, so - unlike the armour-only
                    // roll this replaces - what a boss guarantees is whatever that
                    // boss is authored to carry.
                    if (isRegionalBoss)
                    {
                        salvage.Add(TryRollEquipment(dbContext, playerId, monsterId, monsterRegion, lootLuckPct,
                            1.0, resolvedEquipmentGrants, bonusRarityTiers, autoSalvageBelowTier, rarityElevationPct,
                            _dropTally, source == DropSource.Offline ? DropSource.OfflineBossGuarantee : DropSource.BossGuarantee));
                    }

                    // Roll 3 (task 54): a cosmetic chest, as rarely as a Mythic
                    // to Divine item and unmoved by luck. At most one per kill.
                    int chestRarity = Domain.Progression.CosmeticRegistry.RollMonsterChest(Random.Shared.NextDouble());
                    if (chestRarity > 0) rolledChests.Add(chestRarity);
                }

                // Salvager (Hearth): the request's auto-salvage gold, raised once
                // for the whole request, before either the commit or the retry
                // outbox reads it.
                if (salvageGoldTenthsPct > 0 && salvage.Gold > 0L)
                    salvage.Gold = salvage.Gold * (1000L + salvageGoldTenthsPct) / 1000L;

                // Every material this request rolled, in one locked read and
                // one write, however many kills it carried.
                await ApplyCommodityDeltasAsync(dbContext, playerId, resolvedCommodityDeltas);

                await dbContext.SaveChangesAsync();

                List<long>? chestIds = rolledChests.Count > 0
                    ? await Domain.Progression.CosmeticEngine.InsertChestsAsync(
                        dbContext, playerId, rolledChests, Domain.Progression.CosmeticSource.Kill, GameClock.UtcNow)
                    : null;

                // Modul: THE DROP RECORD (task 26) - one upsert for the whole
                // request, however many kills it carried, inside the same
                // transaction as the drops it counts.
                await DropRecord.WriteAsync(dbContext, playerId, _dropTally, GameClock.UtcNow);
                await transaction.CommitAsync();

                // Task 85: what now sits in the chest, for the auto-fuse rule.
                foreach (var grant in resolvedEquipmentGrants) _requestCommittedBaseIds.Add(grant.BaseItemId);

                // Modul: THE CENSUS IS GONE, and it was pure waste on the
                // hottest path in the game.
                //
                // This used to call CountOccupiedBackpackSlotsAsync here - two
                // COUNTs over EquipmentInstances and CommodityRecords plus a
                // roster read, ONCE PER KILL - and hand the answer to the tick
                // thread as OccupiedSlots. The tick thread then threw it away:
                // SimulationEngine's CombatLootDropQueue drain has assigned
                // `InventorySpaceRemaining = InventoryCapacity` unconditionally
                // since the backpack was retired, because the chest is
                // unbounded and there is no capacity left to run out of. Its
                // own comment says so.
                //
                // So every kill paid for a count of a table that had grown to
                // 17,836 rows on the worst-affected account, to produce a number
                // that was overwritten before it was read. The notification
                // still goes - it is what clears an InventoryFull halt left over
                // from before the backpack was removed - it simply no longer
                // carries a census nobody wanted.
                _playerRegistry.CombatLootDropQueue.Enqueue(new CombatLootDropNotification
                {
                    PlayerId = playerId,
                    ConsumedInventorySlot = true,
                    HasSlotCensus = false,
                    OccupiedSlots = 0
                });

                // Modul: auto-salvage pays through the tick thread, not the
                // database. CommodityRecords["gold"] is the authoritative
                // balance, but a LIVE player's session holds unbanked gold in
                // TickStatePayload and the checkpoint applies it as an
                // INCREMENT - so crediting the row here as well would double-pay
                // the moment the next checkpoint landed. A kill always has an
                // online player, so the payload channel is always the right one,
                // and it is the same one combat gold itself uses.
                if (salvage.Gold > 0L)
                {
                    _playerRegistry.AutoSalvageQueue.Enqueue(new AutoSalvageNotification
                    {
                        PlayerId = playerId,
                        GoldGained = salvage.Gold,
                        ItemsSalvaged = salvage.Count
                    });
                }

                for (int i = 0; i < _pendingDrops.Count; i++)
                {
                    var drop = _pendingDrops[i];
                    drop.InstanceId = _pendingDropInstances[i]?.Id ?? 0L;
                    _playerRegistry.OutboundLootDropQueue.Enqueue(drop);
                }
                _pendingDrops.Clear();
                _pendingDropInstances.Clear();

                if (chestIds != null)
                {
                    for (int i = 0; i < chestIds.Count; i++)
                    {
                        _playerRegistry.OutboundLootDropQueue.Enqueue(new Network.ResponseLootDropPacket
                        {
                            PlayerId = playerId,
                            ItemId = 0,
                            Quantity = 1,
                            MonsterId = monsterId,
                            QualityTier = (byte)rolledChests[i],
                            DropKind = Network.ResponseLootDropPacket.DropKindCosmeticChest,
                            InstanceId = chestIds[i],
                        });
                    }
                }

                // Masterplan P1-3: the return card's best piece. After the
                // commit, so it names only a piece the player owns; in memory
                // only (ReturnReport), so it cannot fail the request.
                if (_requestBestTier > 0 && (source == DropSource.Offline || source == DropSource.OfflineBossGuarantee))
                {
                    ReturnReport.NoteOfflineDrop(playerId, _requestBestTier, _requestBestBaseId);
                }

                // Task 51: after the commit, never inside it - see
                // PersonalRecords.RecordBestDropAsync. Its own try: a record is
                // decoration, and a failure here must not reach the catch below,
                // which would queue the already-committed loot for a retry.
                if (_requestBestTier > 0 && _requestBestTier > _recordedBestTier.GetValueOrDefault(playerId))
                {
                    try
                    {
                        await Domain.Progression.PersonalRecords.RecordBestDropAsync(
                            dbContext, playerId, _requestBestTier, _requestBestBaseId, GameClock.UtcNow);
                        _recordedBestTier[playerId] = _requestBestTier;
                    }
                    catch (Exception recordEx)
                    {
                        Console.WriteLine($"Best-drop record failed for {playerId}: {recordEx.Message}");
                    }
                }

                // Task 57: the collection log, same rules - after the commit,
                // its own try, and only for pieces that can raise the log.
                if (_requestCollection.Count > 0)
                {
                    try
                    {
                        await CollectionLog.RecordAsync(dbContext, playerId, _requestCollection, GameClock.UtcNow);
                        foreach (var (baseId, t) in _requestCollection) _recordedCollection[(playerId, baseId)] = t;
                    }
                    catch (Exception collectionEx)
                    {
                        Console.WriteLine($"Collection record failed for {playerId}: {collectionEx.Message}");
                    }
                }
            }
            catch (Exception ex)
            {
                await transaction.SafeRollbackAsync();
                _pendingDrops.Clear();
                _pendingDropInstances.Clear();
                Console.WriteLine($"Combat loot drop failed: {ex.Message} - queued for retry.");

                // Modul: THE DURABLE RETRY OUTBOX (audit #18). Auto-salvage
                // gold normally pays through AutoSalvageQueue - a live-session
                // channel with no meaning for a player who may not be
                // connected by the time a retry lands - so it is re-credited
                // here as an ordinary CommodityRecords["gold"] outbox delta
                // instead. The loot event feed (_pendingDrops, already
                // cleared above) is cosmetic and correctly left unsent: there
                // is no live session to announce to, and the retried grant
                // still lands in the player's chest/bank.
                if (salvage.Gold > 0L)
                {
                    // GoldLedger: counted when the outbox applies it (PendingGrantOutbox).
                    resolvedCommodityDeltas["gold"] = resolvedCommodityDeltas.GetValueOrDefault("gold") + salvage.Gold;
                }

                if (resolvedCommodityDeltas.Count > 0)
                {
                    await PendingGrantOutbox.EnqueueCommodityDeltasAsync(
                        dbContext, playerId, PendingGrantSourceType.CombatLoot, resolvedCommodityDeltas);
                }
                foreach (var grant in resolvedEquipmentGrants)
                {
                    // The whole payload, so the replay can record where the
                    // drop came from (task 26's drop record).
                    await PendingGrantOutbox.EnqueueEquipmentGrantAsync(
                        dbContext, playerId, PendingGrantSourceType.CombatLoot, grant);
                }

                // Task 54: a chest this batch rolled is written directly rather
                // than through the outbox, which has no cosmetic kind. One
                // chance in thousands of kills - losing one to a rollback is
                // the kind of silent loss this project keeps paying for. Its
                // own try: the rollback above already ended the transaction.
                if (rolledChests.Count > 0)
                {
                    try
                    {
                        await Domain.Progression.CosmeticEngine.InsertChestsAsync(
                            dbContext, playerId, rolledChests, Domain.Progression.CosmeticSource.Kill, GameClock.UtcNow);
                    }
                    catch (Exception chestEx)
                    {
                        Console.WriteLine($"Cosmetic chest write after a failed loot batch lost {rolledChests.Count} chest(s) for {playerId}: {chestEx.Message}");
                    }
                }
            }
        }

        // Modul: no direct MonsterId -> LootTableId lookup existed on
        // ContentRegistry outside of the full MonsterDefinition record -
        // this mirrors the exact lookup SimulationEngine's own combat tick
        // already performs (index by Id - 1 into the Monsters span).
        private static int GetMonsterLootTableId(int monsterId)
        {
            var monsters = ContentRegistry.Monsters;
            if (monsterId < 1 || monsterId > monsters.Length)
            {
                return 0;
            }
            return monsters[monsterId - 1].LootTableId;
        }

        // Modul: Architecture Overhaul, Part 3. Grants a single weighted
        // material entry from the monster's loot table at a quantity drawn
        // from its authored range; MaxQuantity <= 0 (every entry authored
        // before this pass) preserves the legacy one-unit-per-success
        // behavior instead of rolling an empty range.
        // Modul: Loot Event Feed. Instance (was static) so it can publish
        // the drop it just granted onto OutboundLootDropQueue - the player
        // needs to be told WHAT dropped, which is the whole point of the
        // feed, and only this method knows which loot-table entry won the
        // weighted roll.
        //
        // Modul: A ROLL NO LONGER TOUCHES THE DATABASE (2026-09-25). This
        // used to take its own SELECT ... FOR UPDATE on the material's chest
        // row for every roll, and an offline catch-up passes its whole window
        // through the kill loop - so twelve hours away was thousands of
        // single-row round trips in one transaction. pg_stat_statements
        // counted 9.3M of them, and against Supabase every one was billable
        // egress; that is what spent the free quota. The roll now only adds
        // to resolvedCommodityDeltas, and ProcessMonsterLootDropAsync writes
        // the sum once per request through ApplyCommodityDeltasAsync.
        private void RollMaterialDrop(
            long playerId, int monsterId, LootTableEntry[] lootTable,
            float materialQuantityPct, Dictionary<string, long> resolvedCommodityDeltas)
        {
            if (!TryPickMaterialDrop(Random.Shared, lootTable, materialQuantityPct, out LootTableEntry entry, out int quantity))
            {
                return;
            }

            // Modul: GetMaterialString only covers the original 6
            // hardcoded gathering materials (ids 1-6) and falls back
            // to "unknown" for everything else - the 501-525 monster
            // loot range (ids 250+) needs GetItemBaseId, the same
            // full-catalog lookup equipment drops already use.
            string materialItemId = ContentRegistry.GetItemBaseId(entry.ItemId);
            if (string.IsNullOrEmpty(materialItemId)) return;

            // Modul: THE ONE ACCUMULATOR. It is both what the write applies
            // (ApplyCommodityDeltasAsync, after the kill loop) and what the
            // durable retry outbox (audit #18) persists if that write
            // throws, so the two cannot disagree about what was rolled.
            resolvedCommodityDeltas.TryGetValue(materialItemId, out long existingDelta);
            resolvedCommodityDeltas[materialItemId] = existingDelta + quantity;

            PublishLootDrop(playerId, monsterId, entry.ItemId, quantity, qualityTier: 0, Network.ResponseLootDropPacket.DropKindMaterial);
        }

        /// <summary>
        /// One weighted material pick from a monster's table and the quantity
        /// it pays, Plenty included. What a kill's material roll grants once it
        /// has passed <see cref="MaterialDropChance"/>.
        /// </summary>
        /// <remarks>
        /// Modul: split out 2026-09-30 so the offline catch-up rolls the SAME
        /// pick (<see cref="RollMaterialsForKills"/>). Its own copy granted one
        /// unit per roll, scaled the roll count by the codex yield and the
        /// global drop multiplier - neither of which a live kill's materials
        /// read - and resolved the id through GetMaterialString, which names
        /// only six legacy slugs, so every monster material was "unknown" and
        /// an offline window's combat materials were silently discarded.
        /// </remarks>
        internal static bool TryPickMaterialDrop(Random rng, LootTableEntry[] lootTable, float materialQuantityPct, out LootTableEntry entry, out int quantity)
        {
            entry = default;
            quantity = 0;

            int totalWeight = 0;
            for (int i = 0; i < lootTable.Length; i++) totalWeight += lootTable[i].Weight;
            if (totalWeight <= 0) return false;

            int roll = rng.Next(totalWeight);
            int cumulative = 0;
            for (int i = 0; i < lootTable.Length; i++)
            {
                cumulative += lootTable[i].Weight;
                if (roll >= cumulative) continue;

                entry = lootTable[i];
                quantity = entry.MaxQuantity > 0
                    ? rng.Next(Math.Max(1, entry.MinQuantity), entry.MaxQuantity + 1)
                    : 1;

                // Modul: Plenty, the Fortune bough. Scales the drawn quantity
                // rather than the authored range, so a stack can exceed
                // MaxQuantity - which is the point of the branch. Rounded UP
                // from at least one, because a bonus that rounds a single-item
                // drop back down to one would be invisible on exactly the
                // drops a new player sees most.
                if (materialQuantityPct > 0f)
                {
                    quantity = (int)Math.Ceiling(quantity * (1f + materialQuantityPct / 100f));
                }

                return true;
            }

            return false;
        }

        /// <summary>
        /// The material rolls of <paramref name="kills"/> kills of one monster,
        /// exactly as the kill loop in ProcessMonsterLootDropAsync makes them
        /// (a <see cref="MaterialDropChance"/> gate, then
        /// <see cref="TryPickMaterialDrop"/>), summed by BaseId into
        /// <paramref name="deltas"/>. Returns how many kills dropped one.
        /// </summary>
        /// <remarks>
        /// Modul: the offline catch-up's materials, 2026-09-30. Rolled per kill
        /// rather than as an expectation because the kill count is bounded
        /// (OfflineSimulationEngine.MaxOfflineKillsPerSlot) and a loop of
        /// Random calls is cheap; the result is then a sample of the live
        /// distribution, not an approximation of it.
        /// </remarks>
        internal static int RollMaterialsForKills(Random rng, int monsterId, long kills, float materialQuantityPct, Dictionary<string, long> deltas)
        {
            if (kills <= 0) return 0;
            LootTableEntry[] lootTable = ContentRegistry.GetLootTable(GetMonsterLootTableId(monsterId)).ToArray();
            if (lootTable.Length == 0) return 0;

            int drops = 0;
            for (long kill = 0; kill < kills; kill++)
            {
                if (rng.NextDouble() >= MaterialDropChance) continue;
                if (!TryPickMaterialDrop(rng, lootTable, materialQuantityPct, out LootTableEntry entry, out int quantity)) continue;

                string materialItemId = ContentRegistry.GetItemBaseId(entry.ItemId);
                if (string.IsNullOrEmpty(materialItemId)) continue;

                deltas.TryGetValue(materialItemId, out long existing);
                deltas[materialItemId] = existing + quantity;
                drops++;
            }

            return drops;
        }

        /// <summary>
        /// Adds each (BaseId, quantity) to the player's chest: one
        /// SELECT ... FOR UPDATE over every row the batch touches, then an
        /// increment or an insert per material, which the caller's
        /// SaveChangesAsync writes. The row lock is taken only over those rows,
        /// exactly as the per-roll version took it, just once.
        /// </summary>
        internal static async Task ApplyCommodityDeltasAsync(
            FolkIdleDbContext dbContext, long playerId, IReadOnlyDictionary<string, long> deltas)
        {
            if (deltas.Count == 0) return;

            // Modul: one multi-row upsert (CommodityLedger.AddManyAsync), run
            // at once inside the caller's transaction. It used to be FOR UPDATE
            // plus an insert for any row that was missing, which two workers
            // could both do for the same new material (task 44).
            await CommodityLedger.AddManyAsync(dbContext, playerId, deltas);
        }

        /// <summary>
        /// What one request's auto-salvaged drops came to. A count as well as a
        /// sum, because the client says "salvaged 14 drops for 2,300g" and a
        /// bare number of gold does not explain where it came from.
        /// </summary>
        private struct SalvageTally
        {
            public long Gold;
            public int Count;

            public void Add(long gold)
            {
                if (gold <= 0L) return;
                Gold += gold;
                Count++;
            }
        }

        // Modul: one equipment roll against the monster's authored table.
        // On success, picks uniformly from what THIS monster drops, rolls the
        // rarity tier and creates the EquipmentInstance.
        //
        // No longer async: it never awaited anything. The DbSet.Add below is
        // synchronous and the single SaveChangesAsync happens once for the whole
        // kill in the caller, so the four awaits this replaces each cost a state
        // machine to return an already-completed task.
        //
        // Returns the GOLD this roll salvaged, or 0 when it dropped nothing or
        // the piece was kept. Zero is not "nothing happened" - the caller adds
        // it to a tally and only a positive number is ever paid.
        private long TryRollEquipment(
            FolkIdleDbContext dbContext, long playerId, int monsterId, int monsterRegion,
            float lootLuckPct, double dropChance, List<EquipmentGrantPayload> resolvedEquipmentGrants,
            int bonusRarityTiers = 0, int autoSalvageBelowTier = 0, float rarityElevationPct = 0f,
            DropTally? tally = null, DropSource source = DropSource.LiveKill)
        {
            if (Random.Shared.NextDouble() >= dropChance) return 0L;

            ReadOnlySpan<int> table = EquipmentDropTable.GetDrops(monsterId);
            if (table.Length == 0) return 0L;

            int chosenItemId = table[Random.Shared.Next(table.Length)];
            if (chosenItemId == 0) return 0L;

            var (rolledTier, tier) = RarityTier.ResolveDropTier(lootLuckPct, bonusRarityTiers, rarityElevationPct);
            string baseItemId = ContentRegistry.GetItemBaseId(chosenItemId);

            // Modul: NOTHING IS DESTROYED ON THE WAY IN UNLESS THE PLAYER ASKED.
            //
            // An earlier version of this scrapped anything below a rarity
            // threshold into material, unconditionally. That was wrong, and
            // wrong in a way the player would have felt immediately: the forge
            // upgrades a piece by consuming two others, so a low-tier drop is
            // not junk - it is the fuel for raising a better one. Auto-scrapping
            // it destroys the upgrade path without being asked.
            //
            // What changed is WHO DECIDES, not that it happens. Leaving it
            // entirely to the player was also wrong, for a reason that only
            // showed up with time: the chest had no drain at all, so the table
            // grew forever - 17,836 rows on the worst-affected live account -
            // until the inventory screen that would have let them clean it up
            // was itself too slow to open. That is not a choice, it is a trap.
            //
            // So the threshold is back, as a SETTING, defaulting to off. At or
            // below it the piece is sold for the same gold the chest would have
            // paid; above it, every word of the paragraph above still holds and
            // the piece is stored untouched. See
            // PlayerRecord.AutoSalvageBelowTier.
            //
            // Salvaged BEFORE the affix payload is built and before the drop is
            // published: rolling affixes onto a piece that is about to be sold
            // is work for nobody, and announcing a drop the player never
            // received would be a lie in the loot feed.
            if (autoSalvageBelowTier > 0 && tier <= autoSalvageBelowTier)
            {
                // Same valuation as a manual chest sale - one function, so
                // salvaging and selling can never drift into two economies.
                _salvagedOnTheWayIn++;
                tally?.Count(source, monsterRegion, tier, salvaged: true);
                return VillageChestEngine.ValueEquipment(baseItemId, tier);
            }

            string affixPayload = BuildAffixPayload(tier, monsterRegion, baseItemId);

            // Modul: EquipmentInstances, NOT the bank.
            //
            // An earlier version of this pass routed loot to
            // BankEquipmentInstances because that table carries AffixPayload
            // and I had mistaken the backpack's cap for a property of its
            // table. It is not - the cap lived in the census and the tick gate,
            // both of which are gone. Routing to the bank quietly broke
            // EQUIPPING: EquipmentSlotEngine reads EquipmentInstances, as do
            // forge fusion, affix reroll and market listing, so a player could
            // loot a Legendary and never be able to wear, upgrade or sell it.
            //
            // This table is the chest's equipment half. It is unbounded now.
            var instance = new EquipmentInstance
            {
                BaseItemId = baseItemId,
                PlayerId = playerId,
                QualityTier = tier,
                AffixPayload = affixPayload,
                IsAffixLocked = false
            };
            dbContext.EquipmentInstances.Add(instance);
            if (tier > _requestBestTier)
            {
                _requestBestTier = tier;
                _requestBestBaseId = baseItemId;
            }
            if (tier > _requestCollection.GetValueOrDefault(baseItemId)
                && tier > _recordedCollection.GetValueOrDefault((playerId, baseItemId)))
            {
                _requestCollection[baseItemId] = tier;
            }

            if (tally != null)
            {
                tally.Count(source, monsterRegion, tier);
                if (DropRecord.IsNotable(tier))
                {
                    tally.Notable(playerId, source, instance, baseItemId, rolledTier, tier, lootLuckPct, GameClock.UtcNow);
                }
            }

            // Modul: THE DURABLE RETRY OUTBOX (audit #18) - see the plain-data
            // accumulator declared at the top of ProcessMonsterLootDropAsync.
            // This roll is already fully decided; the outbox never re-rolls.
            resolvedEquipmentGrants.Add(new EquipmentGrantPayload
            {
                BaseItemId = baseItemId,
                QualityTier = tier,
                AffixPayload = affixPayload,
                RegionTier = monsterRegion,
                RolledTier = rolledTier,
                LootLuckPct = lootLuckPct,
                OriginalSource = (short)source
            });

            _equipmentWritten++;

            PublishLootDrop(playerId, monsterId, chosenItemId, 1, (byte)tier, Network.ResponseLootDropPacket.DropKindEquipment, instance);

            // Modul: A RARE DROP IS WORTH SAYING OUT LOUD.
            //
            // Asked for directly: "when someone gets a tier 8 or better, write
            // them a congratulation in chat". The reroll path has announced its
            // Epic-and-above results since it shipped and drops - the far more
            // common way a player meets a rare item - said nothing at all.
            //
            // Ancient and above (owner, 2026-11-19; Relic from 2026-10-31,
            // Mythic from 2026-10-02 until each flooded News), so it stays rare enough to
            // mean something. Enqueued
            // rather than sent: the queue is bounded and drained by the chat
            // dispatch worker, so an unlucky flood drops announcements instead
            // of stalling the loot path.
            //
            // Worded by AnnouncementText: the monster and the closing
            // "Congratulations!" are gone, because with a long item and boss
            // name the old sentence overran the packet's 128-byte text buffer.
            if (tier >= AnnounceableRarityTier
                || (PlayerNameResolver.IsKnownBot(playerId) && Domain.Social.PlaytestBots.ClaimDropNews(playerId, tier, GameClock.UtcNow)))
            {
                Domain.Social.ChatEngine.EnqueueSystemAnnouncement(
                    AnnouncementText.Drop(PlayerNameResolver.GetCachedOrFallback(playerId), RarityTier.GetName(tier), Readable(baseItemId)));
            }

            // The piece was kept, so there is nothing to pay for.
            return 0L;
        }

        /// <summary>
        /// "golden_birch_axe_tool" -> "Golden Birch Axe". The catalogue speaks
        /// in slugs and an announcement has to speak in words.
        /// </summary>
        private static string Readable(string baseItemId)
        {
            if (string.IsNullOrEmpty(baseItemId)) return "item";

            var builder = new System.Text.StringBuilder(baseItemId.Length);
            foreach (string part in baseItemId.Split('_'))
            {
                if (part.Length == 0 || part == "tool" || part == "slot") continue;
                if (builder.Length > 0) builder.Append(' ');
                builder.Append(char.ToUpperInvariant(part[0]));
                if (part.Length > 1) builder.Append(part, 1, part.Length - 1);
            }
            return builder.Length > 0 ? builder.ToString() : baseItemId;
        }

        /// <summary>
        /// Ancient (tier 10 of 14) and above. Named after the tier rather than a
        /// bare number so the threshold reads as the decision it is.
        /// </summary>
        /// <remarks>
        /// Modul: MYTHIC LEFT THE NEWS (owner, 2026-10-31). It was the floor
        /// since 2026-10-02, and with the loot chests and the Ascension chests
        /// paying Mythic pieces it filled the News channel; the owner asked for
        /// Mythic to be skipped and only the tiers above it written.
        ///
        /// Modul: AND RELIC LEFT IT TOO (owner, 2026-11-19): "only Ancient and up
        /// in News, no more Relic". Endgame accounts now drop Relic pieces
        /// routinely, so the channel was a Relic list again.
        /// </remarks>
        public const int AnnounceableRarityTier = RarityTier.Ancient;

        // Modul: Loot Event Feed. Enqueue only - the actual socket write is
        // NetworkBroadcastSystem's job (it owns the connections; this engine
        // never touches one). Called from inside the drop transaction but
        // only AFTER the row has been added, and the enqueued items are
        // discarded if that transaction later rolls back - see
        // ProcessMonsterLootDropAsync's own note on _pendingDrops.
        /// <summary>
        /// Grants one gathered material and publishes it to the loot feed.
        ///
        /// Modul: GATHERING GRANTED NOTHING. The 10Hz tick rolled the node's
        /// loot table, picked a winning entry, decremented a backpack counter
        /// and then simply broke out of the loop - there was no write to
        /// CommodityRecords anywhere on the gathering path and no queue
        /// carrying one. Chopping wood for an hour produced mastery XP and not
        /// a single log. The offline catch-up DID grant materials, which is why
        /// the gap survived: logging back in after a night away filled the
        /// chest, so the chest was never empty enough to make anyone look.
        ///
        /// The publish is the other half of the same fix - combat has had a
        /// visible drop feed since the loot event feed landed and gathering
        /// showed nothing at all, so there was no way to tell a working node
        /// from a broken one.
        /// </summary>
        public Task GrantGatheredMaterialAsync(long playerId, long activityId, int itemId, int quantity)
        {
            if (itemId <= 0 || quantity <= 0) return Task.CompletedTask;

            var single = new List<KeyValuePair<(long PlayerId, int ItemId), GatheringGrantTotal>>(1)
            {
                new(
                    (playerId, itemId),
                    new GatheringGrantTotal { ActivityId = activityId, Quantity = quantity })
            };

            return GrantGatheredMaterialsAsync(playerId, single);
        }

        /// <summary>
        /// Writes one player's whole coalesced batch of gathered materials in a
        /// single transaction, then publishes one feed line per material.
        ///
        /// Modul: ONE TRANSACTION FOR THE BATCH, not one per grant. The
        /// per-grant version was three round trips (SELECT FOR UPDATE, UPDATE,
        /// COMMIT) against a database in another datacentre, and the tick can
        /// enqueue hundreds of grants a second - see CoalesceGatheringGrants for
        /// where that number comes from. The row lock is still taken with FOR
        /// UPDATE, and still only over the rows this batch actually touches.
        /// </summary>
        internal async Task<GatheringGrantOutcome> GrantGatheredMaterialsAsync(
            long playerId,
            IEnumerable<KeyValuePair<(long PlayerId, int ItemId), GatheringGrantTotal>> grants)
        {
            // ItemId (numeric, from the loot table) -> BaseId (the string the
            // chest is keyed on). Anything the catalogue cannot name is dropped
            // here rather than written as an empty key.
            var byMaterial = new Dictionary<string, (int ItemId, long ActivityId, int Quantity)>();
            foreach (var grant in grants)
            {
                if (grant.Value.Quantity <= 0) continue;
                string materialItemId = ContentRegistry.GetItemBaseId(grant.Key.ItemId);
                if (string.IsNullOrEmpty(materialItemId)) { GatheringGrantLedger.NoteUnnamed(grant.Value.Quantity); continue; }

                byMaterial.TryGetValue(materialItemId, out var existing);
                long summed = (long)existing.Quantity + grant.Value.Quantity;
                if (summed > int.MaxValue) GatheringGrantLedger.NoteClipped(summed - int.MaxValue);
                byMaterial[materialItemId] = (
                    grant.Key.ItemId,
                    grant.Value.ActivityId,
                    summed > int.MaxValue ? int.MaxValue : (int)summed);
            }

            if (byMaterial.Count == 0) return GatheringGrantOutcome.Nothing;

            // Modul: RESERVE, THEN GRANT (lockstep validation, 2026-11-06).
            // byMaterial is resolved before any write, so the outbox stores
            // the exact amounts (audit #18) - but it used to be written only
            // AFTER a failed grant, on the context that had just failed. Two
            // holes: an outbox write that also failed lost the batch (the
            // queue had already moved on), and a commit whose answer was lost
            // would be granted again by the drain. Now the row comes first and
            // the grant deletes it in its own transaction - see
            // PendingGrantOutbox.ReserveCommodityDeltasAsync.
            var deltas = byMaterial.ToDictionary(m => m.Key, m => (long)m.Value.Quantity);
            long batchQuantity = deltas.Values.Sum();
            long reservationId;
            try
            {
                using var reserveScope = _serviceProvider.CreateScope();
                var reserveDb = reserveScope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                reservationId = await PendingGrantOutbox.ReserveCommodityDeltasAsync(
                    reserveDb, playerId, PendingGrantSourceType.Gathering, deltas, GatheringReservationHoldMs);
                GatheringGrantLedger.NoteReserved();
            }
            catch (Exception ex)
            {
                // Nothing is written anywhere: put the batch back on the queue
                // whole, so the next cycle tries it again.
                foreach (var material in byMaterial.Values)
                {
                    GatheringGrantQueue.Enqueue(new GatheredMaterialGrant
                    {
                        PlayerId = playerId,
                        ActivityId = material.ActivityId,
                        ItemId = material.ItemId,
                        Quantity = material.Quantity,
                    });
                }
                GatheringGrantLedger.NoteRequeued(batchQuantity);
                Console.WriteLine($"Loot: gathering grant for player {playerId} could not be reserved ({SqlStateOf(ex)}: {ex.Message}); batch put back on the queue");
                return GatheringGrantOutcome.Requeued;
            }

            bool granted;
            try
            {
                granted = await TransientDbConflict.RetryAsync(
                    () => ApplyReservedGatheringAsync(playerId, reservationId, deltas),
                    GatheringGrantAttempts,
                    operation: "Gathering grant");
            }
            catch (Exception ex)
            {
                // The grant rolled back and the reservation is still in the
                // outbox: hand it to the drain now instead of after the hold.
                await ReleaseGatheringReservationAsync(reservationId, ex);
                GatheringGrantLedger.NoteLeftToDrain(batchQuantity);
                Console.WriteLine($"Loot: gathering grant for player {playerId} kept in the outbox as pending grant {reservationId} ({SqlStateOf(ex)}: {ex.Message})");
                return GatheringGrantOutcome.KeptInOutbox;
            }

            // false: the drain worker applied this reservation first (the hold
            // ran out), so it is granted - once - and the feed line is skipped.
            if (!granted)
            {
                GatheringGrantLedger.NoteLeftToDrain(batchQuantity);
                return GatheringGrantOutcome.AppliedByOutbox;
            }
            GatheringGrantLedger.NoteCreditedInline(batchQuantity);

            foreach (var material in byMaterial)
            {
                // MonsterId doubles as "where this came from" on the wire; a
                // gathering node id is as much an origin as a monster id is.
                _playerRegistry.OutboundLootDropQueue.Enqueue(new Network.ResponseLootDropPacket
                {
                    PlayerId = playerId,
                    ItemId = material.Value.ItemId,
                    Quantity = material.Value.Quantity,
                    MonsterId = (int)material.Value.ActivityId,
                    QualityTier = 0,
                    DropKind = Network.ResponseLootDropPacket.DropKindMaterial
                });
            }
            return GatheringGrantOutcome.Applied;
        }

        /// <summary>How long a reserved gathering grant is hidden from the drain worker.</summary>
        internal const long GatheringReservationHoldMs = 60_000L;

        /// <summary>Attempts for one gathering grant against a lost race; a test sets 1 to exhaust them.</summary>
        internal int GatheringGrantAttempts { get; set; } = TransientDbConflict.DefaultAttempts;

        internal enum GatheringGrantOutcome { Nothing, Applied, AppliedByOutbox, KeptInOutbox, Requeued }

        /// <summary>
        /// One attempt at a reserved gathering grant: deletes the reservation
        /// and credits the deltas in one transaction, on a fresh scope. False,
        /// with nothing credited, when the reservation is already gone.
        /// </summary>
        /// <remarks>
        /// Modul: THE DELETE GOES FIRST. It takes the row lock the drain's
        /// FOR UPDATE SKIP LOCKED steps around, and when the drain got there
        /// first the DELETE waits for it and then finds nothing - so the two
        /// can never both grant. A lost race here (a deadlock with the
        /// checkpoint flush on the commodity rows) rolls back the delete too.
        /// </remarks>
        internal async Task<bool> ApplyReservedGatheringAsync(long playerId, long reservationId, IReadOnlyDictionary<string, long> deltas)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted);
            try
            {
                int claimed = await db.Database.ExecuteSqlInterpolatedAsync(
                    $"DELETE FROM pending_grants WHERE \"Id\" = {reservationId}");
                if (claimed == 0)
                {
                    await transaction.SafeRollbackAsync();
                    return false;
                }

                // Modul: one multi-row upsert (CommodityLedger), task 44.
                await CommodityLedger.AddManyAsync(db, playerId, deltas);
                // Task 79: the material flow, in the same transaction, so a
                // rolled-back attempt counts nothing.
                await MaterialLedger.RecordManyAsync(db, playerId, MaterialFlowDirection.Gathered, deltas);

                await db.SaveChangesAsync();
                await transaction.CommitAsync();
                return true;
            }
            catch
            {
                await transaction.SafeRollbackAsync();
                throw;
            }
        }

        /// <summary>Makes a reservation the inline grant gave up on eligible for the drain now. Best effort: the hold expires anyway.</summary>
        private async Task ReleaseGatheringReservationAsync(long reservationId, Exception cause)
        {
            try
            {
                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                string error = $"inline gathering grant failed: {SqlStateOf(cause)}: {cause.Message}";
                if (error.Length > 512) error = error.Substring(0, 512);
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE pending_grants SET \"NextAttemptAtEpochMs\" = {nowMs}, \"LastError\" = {error} WHERE \"Id\" = {reservationId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Loot: pending grant {reservationId} stays held until its hold ends ({ex.Message})");
            }
        }

        private static string SqlStateOf(Exception ex)
        {
            for (var e = ex; e != null; e = e.InnerException)
            {
                if (e is Npgsql.PostgresException pg) return pg.SqlState;
            }
            return ex.GetType().Name;
        }

        private void PublishLootDrop(long playerId, int monsterId, int itemId, int quantity, byte qualityTier, byte dropKind, EquipmentInstance? instance = null)
        {
            if (itemId <= 0 || quantity <= 0) return;

            _pendingDropInstances.Add(instance);
            _pendingDrops.Add(new Network.ResponseLootDropPacket
            {
                PlayerId = playerId,
                ItemId = itemId,
                Quantity = quantity,
                MonsterId = monsterId,
                QualityTier = qualityTier,
                DropKind = dropKind
            });
        }

        // Modul: SelectRegionalEquipmentItemId lived here. It scanned the whole
        // item catalogue per roll for anything in the region whose BaseId
        // contained a category substring, which is the region-wide pool that
        // EquipmentDropTable replaces - and the substring match is where the
        // "_ranged_" / "_range_" typo silently deleted every canonical bow from
        // the game. The tables are built once at first use now, so the per-kill
        // cost is an index into an int[] instead of a 437-entry scan.

        // Modul: Affix System Unification. Rolls from AffixRegistry (GDD
        // Module 14 section 1.3) rather than the previous hand-rolled
        // four-candidate list keyed "1".."5".
        //
        // The old version had two fatal problems. It wrote numeric keys that
        // AffixRerollEngine did not understand and that EquipmentSlotEngine
        // only partially read - "5" (flat HP) was written by every single drop
        // and read by nothing at all, so the GDD's headline flat affix never
        // applied. And it ignored slot legality entirely, so it could only
        // produce attack/defense/crit/luck regardless of what the GDD says
        // each slot may roll.
        private static string BuildAffixPayload(int tier, int region, string baseItemId)
        {
            int affixCount = RarityTier.GetAffixCount(tier);
            var affixes = new Dictionary<string, int>(affixCount);
            AffixRegistry.RollAffixes(baseItemId, region, tier, affixCount, affixes);
            return JsonSerializer.Serialize(affixes);
        }
    }
}
