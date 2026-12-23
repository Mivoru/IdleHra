using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Models
{
    [Table("characters")]
    public class CharacterRecord
    {
        [Key]
        public Guid Id { get; set; }
        
        public long PlayerId { get; set; }

        // Modul: WHO THIS IS. Rolled from FolkNameRegistry at birth, seeded by
        // the character's own id, so nobody has to type one and the migration
        // can name the characters that already exist without a second pass.
        // Renameable later; the roll is a starting point, not an identity.
        //
        // Before this, every screen that listed a character showed the first
        // eight hex digits of its Guid. A player could not find his own main in
        // a roster of ten.
        [MaxLength(24)]
        public string Name { get; set; } = string.Empty;

        // Modul: THERE IS NO CHARACTER LEVEL, and there never was one.
        //
        // A `Level` column lived here and nothing in the server ever wrote it
        // except DevFixtureSeeder. A player's level is
        // PlayerRecords.CurrentLevel - one level for the account, shared by
        // every character in it - so this column sat at 1 for all 80 characters
        // on the live box while breeding gated on it reaching 50. That made the
        // whole feature unreachable for every player since launch, and reachable
        // on the dev fixture, which is exactly why it survived so long.
        //
        // Do not add it back. If a per-character level is ever wanted it needs
        // a writer on all three progression paths (a kill, a warp and an
        // offline catch-up) before anything is allowed to read it.

        // Modul: Architecture Overhaul, Part 2. Multi-character slots.
        // SlotIndex 0 is the main character (always unlocked); 1 and 2
        // unlock progressively as the player's main character levels up -
        // see CharacterSlotEngine.IsSlotUnlocked. ActiveActivityId mirrors
        // TickStatePayload.ActiveActivityId's semantics (0 = idle) but is
        // tracked per character row so CharacterSlotEngine can detect two
        // characters belonging to the same player occupying the identical
        // gathering or combat node.
        public int SlotIndex { get; set; }
        public long ActiveActivityId { get; set; }
        public int AgePhase { get; set; } = 1; // 0 = Child, 1 = Adult, 2 = Senior, 3 = Old
        public long AgeTicks { get; set; } = 0;
        public bool IsLockedInEscrow { get; set; }

        // Modul: task 85, "Orders" - this character's up to three automation
        // rules, packed (Domain.Combat.AutomationRules: three 16-bit slots, type
        // low, parameter high). 0 is no rules, the default for every existing
        // row. Written only by POST /api/v1/automation-rules; hydrated onto the
        // payload's register at login and swapped with the character.
        public long AutomationRules { get; set; }

        // Modul: the monster "fish when the larder runs dry" will bring this
        // character back to, 0 for none (Domain.Combat.AutomationRules). It has
        // to outlive the session: a player who closes the page while the
        // character is at the water would otherwise find it still there in the
        // morning. Its own column and not spare bits of AutomationRules, because
        // the two have different writers - the checkpoint this one, REST that one.
        public int OrderReturnMonsterId { get; set; }

        // Modul: breeding pairs. A character's sex. There was no such concept:
        // ExecuteBreedingAsync simply took two character ids and labelled them
        // "paternal" and "maternal", so a character could be bred with itself's
        // own kind in any combination and the labels meant nothing.
        //
        // It matters now because races are granted as breeding PAIRS - a new
        // account starts with one male and one female Human, and each region
        // boss's first kill grants a male/female pair of the unlocked race. A
        // pair that cannot actually breed would be a decoration, since
        // BreedingEngine also requires both parents to share a race and there
        // is no other way to obtain a second character of a non-Human race.
        //
        // false = male, true = female. A bool rather than an enum because there
        // are exactly two breeding roles and the parent columns are already
        // named paternal/maternal.
        public bool IsFemale { get; set; }

        // Modul: per-character equipment. These six slots used to live on
        // PlayerRecord, which meant all three of a player's characters shared
        // one weapon, one chest piece and one pair of leggings.
        //
        // That was incoherent the moment more than one character could work at
        // once: a character mining needs a pickaxe while another fights with a
        // sword and a third fishes with a rod, and a single account-wide weapon
        // slot cannot hold three things. Gear belongs to whoever is wearing it.
        //
        // The slot set also widened from three (Weapon / Armor / Leggings) to
        // six. AffixRegistry.EquipmentSlotMask has always modelled Helmet,
        // Chest, Leggings, Boots, Gloves and Weapon separately, and
        // AffixRegistry.ResolveSlot has always matched the corresponding
        // "_helmet_armor_slot_", "_gloves_armor_slot_" and "_boots_armor_slot_"
        // BaseId markers - so helmets, gloves and boots already rolled
        // slot-correct affixes that no equip slot could ever receive. The old
        // "Armor" slot swallowed all four armour pieces into one, and three
        // quarters of the armour catalogue was unwearable.
        //
        // Nullable: null means the slot is empty. Every value is an
        // EquipmentInstances.Id.
        // Modul: the three tool slots. See EquipmentSlotEngine - a tool used to
        // be a material stack, so it could not carry the rarity and affixes
        // every other piece of gear has.
        public long? EquippedAxeId { get; set; }
        public long? EquippedPickaxeId { get; set; }
        public long? EquippedRodId { get; set; }

        public long? EquippedWeaponId { get; set; }
        public long? EquippedHelmetId { get; set; }
        public long? EquippedChestId { get; set; }
        public long? EquippedGlovesId { get; set; }
        public long? EquippedLeggingsId { get; set; }
        public long? EquippedBootsId { get; set; }

        // Modul: jewellery. EquippedOffhandId lived here and is gone - see
        // EquipmentSlotEngine on why an offhand slot was never part of the
        // design. These two are what was actually missing: one amulet and one
        // ring per tier have been in the catalogue all along with nowhere to be
        // worn, because ResolveSlotIndex returned -1 for both markers.
        public long? EquippedAmuletId { get; set; }
        public long? EquippedRingId { get; set; }

        // Modul 13.4.3: Breeding Grounds cooldown gate. Set on both parents by
        // BreedingEngine after a successful breed; ExecuteBreedingAsync rejects
        // a new attempt while BreedingCooldownEndEpoch is still in the future.
        public bool IsBreedingActive { get; set; }
        public long BreedingCooldownEndEpoch { get; set; }

        // Modul: CHILDREN GROW UP ON THEIR OWN (2026-11-13). The unix second
        // a bred child was born; 0 for everyone else (founders, race pairs,
        // and children born before this column - all treated as long grown).
        // ChildGrowthSweep promotes a child to adult ChildEndTicks after it,
        // working or not. Adults still age only on their own work (owner,
        // 2026-10-21) - that rule is about wearing out, and a newborn had to
        // take a working slot for an hour before it could ever breed.
        public long BornAtEpoch { get; set; }

        // Relationship to lineage
        public CharacterLineageRegistry? Lineage { get; set; }
    }
}
