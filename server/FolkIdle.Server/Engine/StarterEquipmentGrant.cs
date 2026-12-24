using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using System.Text.Json;
using FolkIdle.Server.Models;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// What a brand-new account owns before it has done anything.
    ///
    /// Three tools, one per gathering profession. Gathering resolves the tool
    /// that matches the job - an axe for wood, a pickaxe for ore, a rod for
    /// fish - so an account holding none of them could not usefully do any of
    /// the three professions the game opens on, and the only route to a tool is
    /// crafting one out of materials those professions produce.
    ///
    /// These are the catalogue's own `normal_*_tool` entries at tier 0: the
    /// weakest tools that exist, worth nothing on the market, and superseded by
    /// the first Birch set a player crafts. They are a starting position, not a
    /// gift.
    ///
    /// Both registration paths call this - device auto-provisioning and
    /// ordinary sign-up - because seeding one and not the other is how the
    /// "some accounts start with 25 copper ore" report happened in the first
    /// place.
    /// </summary>
    public static class StarterEquipmentGrant
    {
        public static readonly string[] StarterToolBaseIds =
        {
            "normal_axe_tool",
            "normal_pickaxe_tool",
            "normal_fishing_rod_tool",
        };

        /// <summary>
        /// Modul: A WEAPON AND A LITTLE FOOD, 2026-09-28 - the owner's call,
        /// reversing the 2026-09-23 "no starter weapon". A new player used to
        /// open on "go fishing, or the first monster kills you", naked. Now the
        /// chest holds a Normal region-1 claymore (region 1 asks no attribute,
        /// see EquipmentAttributeGate) and a few fish, and the tutorial walks
        /// the player through wearing one and loading the other - by hand,
        /// because doing it is how they learn where those two things live.
        /// Both go in the CHEST, not on the character, for exactly that reason.
        /// (P0-3, 2026-12: the fish now start in the larder on a new account -
        /// see StartInTheFight. The weapon is still in the chest.)
        ///
        /// Sixty fish, not a larder's worth: enough to win the first fights AND
        /// the first level, few enough that "fish, then load the larder" is
        /// still the lesson a few minutes later.
        ///
        /// Modul: 10 -> 40 (owner, 2026-11-01). Measured with
        /// ProgressionRateTests.TheStarterKitWinsTheFirstFights at about four
        /// fish a Field Mouse: ten fish won 1-2 fights (93-186 XP) and the new
        /// account stayed level 1 until it found out on its own that it had to
        /// fish - the playtest bots saw the same. Forty win about six and
        /// reach level 2 before the first fishing trip.
        ///
        /// Modul: 40 -> 60 (owner, 2026-12-25). Since P0-3 the fight is already
        /// running while the player finds the claymore, and the bites eaten
        /// bare-handed came off the forty. Measured on the live tick, 300 runs a
        /// row, share that reaches level 2 before the food ends, by when the
        /// claymore goes on: 40 fish = 91% at once, 22% at 30 s, 2% at 60 s,
        /// none at 90 s - stuck at 465 of 482 XP, then half an hour at the
        /// water. 50 fish = 98% at 90 s, 49% at 120 s. 60 = all of them up to
        /// 120 s. Two hours in, the level is 7 with any of these, so this moves
        /// the first level-up and not the pace.
        /// </summary>
        public const string StarterWeaponBaseId = "eq_steel_claymore_melee_weapon_slot_base";
        public const int StarterFishCount = 60;

        public static List<EquipmentInstance> Seed(FolkIdleDbContext db, long playerId)
        {
            var granted = new List<EquipmentInstance>(StarterToolBaseIds.Length + 1);
            foreach (string baseId in StarterToolBaseIds.Append(StarterWeaponBaseId))
            {
                var rolled = new Dictionary<string, int>();
                AffixRegistry.RollAffixes(
                    baseId,
                    regionTier: 1,
                    itemRarityTier: RarityTier.Normal,
                    affixCount: RarityTier.GetAffixCount(RarityTier.Normal),
                    destination: rolled);

                var instance = new EquipmentInstance
                {
                    BaseItemId = baseId,
                    PlayerId = playerId,
                    QualityTier = RarityTier.Normal,
                    AffixPayload = JsonSerializer.Serialize(rolled),
                    IsAffixLocked = false,
                };
                db.EquipmentInstances.Add(instance);
                granted.Add(instance);
            }
            return granted;
        }

        /// <summary>
        /// Puts the starter tools on the account's first character. Call after
        /// the instances have been saved, so they have ids.
        /// </summary>
        /// <remarks>
        /// Modul: WORN, NOT PACKED. The tools used to be granted into the chest
        /// and left there, so a brand-new Character screen showed eleven empty
        /// slots and Gathering read "axe 0 - pickaxe 0 - rod 0" to a player
        /// holding all three - the first thing they saw looked like a missing
        /// grant. Slots 8, 9 and 10 (CLAUDE.md "ELEVEN equipment slots").
        /// </remarks>
        /// <summary>
        /// Rule parameter for region 1's first fishing spot (node 3001), the one
        /// a new account can reach before it has killed anything.
        /// </summary>
        public const int StarterFishingSpotParam = 1;

        /// <summary>
        /// The order a brand-new account's first character starts with: when
        /// the larder runs dry, fish region 1's first spot instead of fighting
        /// on unhealed.
        /// </summary>
        /// <remarks>
        /// Modul: PROPOSAL A, APPROVED BY THE OWNER 2026-12-10 (release sprint 2026-12-10,
        /// audit item D2 / R8). New characters started with no orders at all,
        /// so the first night away ended the same way for everyone who had not
        /// found the Orders panel: the larder ran dry, the character died and
        /// stood idle for the rest of the window (measured 2026-11-21: level
        /// 7 -> 10 instead of 7 -> 16, every casual and idle bot, every first
        /// night). Slot 1 opens at level 1 for exactly this reason, but an
        /// empty slot does nothing. This fills it for NEW accounts only - an
        /// existing character's orders are never touched, so there is no
        /// migration and nothing a player chose is overwritten. The player
        /// can clear or change it in Orders like any other rule.
        /// </remarks>
        public static long StarterOrders() => AutomationRules.Pack(new[]
        {
            new AutomationRules.Rule { Type = AutomationRules.FishWhenLarderDry, Param = StarterFishingSpotParam },
        });

        /// <summary>Gives a new account's first character <see cref="StarterOrders"/>. Call before the save.</summary>
        public static async Task GiveStarterOrdersAsync(FolkIdleDbContext db, Guid characterId)
        {
            var character = db.CharacterRecords.Local.FirstOrDefault(c => c.Id == characterId)
                ?? await db.CharacterRecords.FindAsync(characterId);
            if (character == null || character.AutomationRules != 0) return;
            character.AutomationRules = StarterOrders();
        }

        /// <summary>
        /// The starter fish, into the chest. See StarterFishCount. A rebirth
        /// only since P0-3: registration puts them in the larder instead
        /// (<see cref="StartInTheFight"/>).
        /// </summary>
        public static async Task SeedStarterFoodAsync(FolkIdleDbContext db, long playerId)
        {
            int fishId = FoodRegistry.FirstRawFishOfTier(1);
            if (fishId <= 0) return;
            string fishBaseId = ContentRegistry.GetItemBaseId(fishId);
            if (string.IsNullOrEmpty(fishBaseId)) return;
            await CommodityLedger.AddAsync(db, playerId, fishBaseId, StarterFishCount);
        }

        /// <summary>
        /// A NEW ACCOUNT'S first minute (masterplan P0-3): the starter
        /// fish go straight into larder slot 1 and the founder is already
        /// fighting the first monster of the game. Registration only - both
        /// routes call it. Call before the save.
        /// </summary>
        /// <remarks>
        /// Modul: THE FIRST SCREEN IS A FIGHT (P0-3, approved 2026-12-10). The
        /// first instruction a new player got was a chore - "load your fish
        /// into the larder" - on a dimmed Home with an idle founder, and
        /// skipping the tutorial meant dying in 18 seconds. The fish now start
        /// where they work, and the founder starts where the game is.
        ///
        /// The claymore stays in the CHEST, and wearing it stays the guided
        /// first step: measured with ProgressionRateTests on the live tick,
        /// forty fish carry a NAKED founder through three Field Mice and never
        /// to level 2 (first kill at 46-50 s), while the claymore makes it six
        /// kills and level 2 at 163-173 s (sixty fish since 2026-12-25, see
        /// StarterFishCount). So the fight that is already running
        /// is the reason to put the weapon on, which is the lesson.
        ///
        /// A rebirth does NOT come through here: it still grants the fish into
        /// the chest (RebirthEngine), because the reset there works on the live
        /// payload and moving its larder is a separate change.
        /// </remarks>
        public static void StartInTheFight(PlayerRecord player, CharacterRecord founder)
        {
            int fishId = FoodRegistry.FirstRawFishOfTier(1);
            if (fishId > 0)
            {
                player.LarderSlot1ItemId = fishId;
                player.LarderSlot1Count = StarterFishCount;
            }
            if (founder.ActiveActivityId == 0)
            {
                founder.ActiveActivityId = ContentRegistry.FirstCanonicalMonsterId;
            }
        }

        public static async Task EquipOnAsync(FolkIdleDbContext db, Guid characterId, IReadOnlyList<EquipmentInstance> tools)
        {
            var character = db.CharacterRecords.Local.FirstOrDefault(c => c.Id == characterId)
                ?? await db.CharacterRecords.FindAsync(characterId);
            if (character == null) return;

            foreach (var tool in tools)
            {
                int slot = EquipmentSlotEngine.ResolveSlotIndex(tool.BaseItemId);
                if (slot < EquipmentSlotEngine.SlotAxe || slot > EquipmentSlotEngine.SlotRod) continue;
                EquipmentSlotEngine.WriteSlot(character, slot, tool.Id);
            }
        }
    }
}
