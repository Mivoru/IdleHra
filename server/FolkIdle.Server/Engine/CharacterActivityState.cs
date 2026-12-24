namespace FolkIdle.Server.Engine
{
    // Modul: multi-slot simulation. The complete per-character slice of a
    // player's tick state - everything that belongs to ONE character running
    // ONE activity, and nothing that belongs to the account.
    //
    // Why this exists: TickStatePayload modelled exactly one running activity.
    // CharacterRecord.ActiveActivityId has always been per-character and
    // ChangeCharacterActivityAsync has always written it per-character, but the
    // tick loop only ever simulated Slot1 - so a character assigned to slot 2
    // or 3 sat there doing nothing, forever. Same defect shape as the crafting
    // output and the empty larder: the assignment was recorded and never acted
    // on.
    //
    // The split is deliberately narrow. These eleven fields plus the four
    // identity fields are the only genuinely per-character state; the other
    // ~50 things ProcessSubTick touches (gold, XP, masteries, monoliths,
    // potions, the larder, backpack space, village levels, guild) are
    // account-scoped and are correctly shared between all three characters.
    // That means three characters share one backpack, one pantry and one gear
    // set, and each contributes to the same gold and mastery totals - which is
    // the intent: extra characters multiply how much of the world you can work
    // at once, they are not three separate accounts to gear up.
    //
    // Plain struct of unmanaged fields, so swapping one in and out of the
    // payload's active register is a handful of field copies with zero
    // allocation on the 10Hz path.
    public struct CharacterActivityState
    {
        // Modul: THE SLOT'S OWN BLOOD (2026-11-13). Aptitudes, traits and the
        // epic mark were loaded from slot 1's lineage onto the payload and never
        // swapped, so a bred character fielded in slot 2 or 3 fought and
        // gathered with slot 1's aptitudes - the bloodline counted on one
        // character only, and slot 2's stat sheet showed somebody else's
        // numbers. They travel with the character now, like its gear
        // (SimulationEngine.SwapRegisterWith).
        public byte AptitudeStrength;
        public byte AptitudeSkill;
        public byte AptitudeEndurance;
        public byte AptitudeFortune;
        public long TraitMask;
        public bool IsEpicMutation;

        public long ActiveActivityId;
        public int CurrentProgressTicks;
        public int RequiredProgressTicks;

        // Combat
        public int CurrentMonsterId;
        // Milli-HP. Long for the same reason as TickStatePayload's copy.
        public long CurrentMonsterHp;
        // Milli-HP, long - see TickStatePayload.PlayerHp.
        public long PlayerHp;
        // Per character since 2026-10-08: the maximum and the rested flag
        // belong to the bar they describe - see TickStatePayload's copies.
        // Account-wide, the maximum was whichever slot fought LAST, so slot 1's
        // bar was drawn against slot 3's pool.
        public long CachedEffectiveMaxHp;
        public bool RestedHpPending;
        public int CombatTargetTickAccumulator;
        public byte TargetStatusEffectBitmask;

        // Gathering
        public int GatheringProgressTicks;
        public long HarvestLoopCount;

        // Why this character is not currently earning - see
        // Network.ActivityHaltReason. Per-slot, because one character running
        // out of food says nothing about the other two.
        public byte ActivityHaltReason;

        // Task 85: this character's automation rules, parked - see
        // TickStatePayload.AutomationRules. A rule belongs to the character,
        // so slot 2 obeys slot 2's rules whether it is watched or away.
        public long AutomationRules;

        // The fishing errand of that order, parked - see TickStatePayload.
        public int OrderReturnMonsterId;
        public int OrderFishingTicks;

        // Modul: per-character equipment. Each character's own gear, and the
        // stat totals derived from it.
        //
        // Equipment used to be account-wide, which could not survive more than
        // one character working at once: a miner needs a pickaxe while a fighter
        // holds a sword, and one shared weapon slot cannot be both. The derived
        // totals ride along because recomputing them would mean a database read
        // per character per swap, on a 10Hz path - they are recalculated only
        // when that character's gear actually changes (see
        // EquipmentSlotUpdateQueue) exactly as the single-character version did.
        public long EquippedWeaponId;
        // Modul: THE KIND TRAVELS WITH THE WEAPON (2026-12-24). Only the id was
        // parked, so characters 2 and 3 swung slot 1's kind, and equipping one of
        // them left its kind on slot 1. It only picked an animation until Weapon
        // Mastery began to count kills by it.
        public byte EquippedWeaponKind;
        public long EquippedHelmetId;
        public long EquippedChestId;
        public long EquippedGlovesId;
        public long EquippedLeggingsId;
        public long EquippedBootsId;
        public long EquippedAmuletId;
        public long EquippedRingId;
        public bool EquippedWeaponAffixLocked;
        public bool EquippedArmorAffixLocked;
        public bool EquippedLeggingsAffixLocked;
        public EquippedAffixTotals CachedAffixTotals;
        public EquippedSetIds CachedSetIds;

        // Modul: THIS CHARACTER'S OWN TOOLS (owner, 2026-10-20: "the bonuses
        // from equipment should be connected to the slot they are on"). The
        // six tool fields were account-wide and read off ONE character - at
        // login the slot-1 character, after any equip the founder, who on
        // every active account had long since been benched - so a woodcutter
        // in slot 2 cut with somebody else's axe, or with none. They travel
        // with the register now, like the armour above.
        public byte AxeToolTier;
        public byte PickaxeToolTier;
        public byte RodToolTier;
        public ushort ToolAxeSpeedPct;
        public ushort ToolPickaxeSpeedPct;
        public ushort ToolRodSpeedPct;
        // Per tool, so each pays only its own profession (2026-10-29).
        public ushort ToolAxeYieldPct;
        public ushort ToolPickaxeYieldPct;
        public ushort ToolRodYieldPct;
        public ushort ToolAxeRareFindPct;
        public ushort ToolPickaxeRareFindPct;
        public ushort ToolRodRareFindPct;

        // Identity. Kept alongside the activity state rather than left behind
        // in the payload's Slot1_*/Slot2_*/Slot3_* fields, because combat stats
        // are derived from the ACTIVE character's race, age phase and genetic
        // loci - a slot has to fight as itself, not as slot 1.
        public System.Guid CharacterId;
        public long AgeTicks;
        public int AgePhase;
        public long GeneticVector;

        // Skill tree v3 step B: this slot's own fight state (TickStatePayload's
        // Sunder, kill streak and bleed), swapped with the register like the
        // monster's health - two slots fight two monsters.
        public byte SunderStacks;
        public byte KillStreak;
        public byte BleedSecondsLeft;
        public long BleedMilliPool;
    }
}
