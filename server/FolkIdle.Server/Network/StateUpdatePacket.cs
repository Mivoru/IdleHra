using System.Runtime.InteropServices;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Network
{

    // Modul: halt reasons. Why a character is not currently earning, on the
    // wire so the client can name the cause. This exists because every one of
    // these states used to look identical to "idle by choice": the activity id
    // silently became 0 (or, for a full backpack, stayed non-zero while every
    // drop was discarded) and the player was left staring at a character that
    // had simply stopped, with nothing on screen saying why.
    public static class ActivityHaltReason
    {
        // Running normally, or idle because the player has not deployed.
        public const byte None = 0;

        // Auto-eat fired with all three larder slots empty. The activity is
        // stopped; restocking the larder and redeploying resumes it.
        public const byte OutOfFood = 1;

        // The character was killed and respawned at full HP. Combat activities
        // stop on death, gathering does not.
        public const byte Died = 2;

        // The activity is still running but the backpack is full, so every
        // material and equipment drop is being discarded. Not a stop - a
        // silent, ongoing loss, which is worse, and the reason this warning
        // is reported even while ActiveActivityId is non-zero.
        public const byte InventoryFull = 3;

        // No character is eligible to run an activity - typically the only
        // character is lent out as an Academy mentor.
        public const byte NoEligibleCharacter = 4;

        // Modul: THE ACCOUNT IS QUARANTINED, and until now that was silent.
        //
        // A quarantined account returns from the tick before anything runs -
        // no combat, no gathering, no XP - and set no reason, so the screen
        // said "deployed to Wild Boar, but nothing is happening" and could
        // offer no explanation because it had not been given one. The player
        // pressed Stand down and Deploy forever.
        //
        // A punishment the punished cannot see is not a deterrent, it is a
        // bug report. This codebase has already learned that once, from an
        // anti-cheat that banned fast clickers permanently.
        public const byte Quarantined = 5;

        // Modul: task 85, the automation rules. NOT stops - notes that a rule
        // acted, so a character that is suddenly fishing, or fighting something
        // smaller, is explained rather than mysterious. Like OutOfFood the tick
        // does not clear them while the activity runs (SimulationEngine.
        // ProcessTick); a redeploy does. See Domain.Combat.AutomationRules.
        //
        // The larder ran dry and the rule sent the character fishing.
        public const byte AutomationFishing = 6;

        // The character died and the rule sent it one monster down the ladder.
        public const byte AutomationSteppedDown = 7;

        // Fishing by order, and the catch is in, but no fight it may go back
        // to is one it would survive (or that the food would carry), so it
        // fishes on. Asked again after every stint.
        public const byte AutomationStaysFishing = 8;

        // Back from the water, but against something easier than the monster it
        // left, because that one would kill it now.
        public const byte AutomationReturnedEasier = 9;

        /// <summary>A reason that reports a rule acting rather than a stop.</summary>
        public static bool IsStandingNote(byte reason) =>
            reason == OutOfFood || (reason >= AutomationFishing && reason <= AutomationReturnedEasier);
    }

    // Modul: larder. Per-slot cap on stocked food. Chosen so a slot count
    // always fits the packet's ushort with room to spare, and so a single
    // command cannot move a player's whole cooking stockpile into the larder
    // in one click.
    public static class LarderLimits
    {
        // Modul: 9,999, up from 999.
        //
        // Reported as "I want to load a slot and then keep adding to it" - and
        // a thousand fish is about forty minutes of the larder bill in a late
        // region, so a player was topping up constantly. Still comfortably
        // inside the ushort the wire carries this in (65,535), so the count
        // fields did not change size.
        public const int SlotCapacity = 9_999;
        public const int SlotCount = 3;
    }
    // Modul: generic client error-feedback channel. Previously every
    // rejected command (forge fusion, market listing, guild contribution,
    // reroll) was a silent no-op from the player's perspective - the
    // rejection reason existed only as a server-side Console.WriteLine.
    // The CommandResult0-3 ring buffer (see its own doc comment below)
    // carries the outcome of up to the 4 most recently resolved
    // rejectable commands back to the client; a ResultTick of 0 in a slot
    // means that slot has never been populated this session - callers
    // that need to distinguish "no command attempted" from "the last
    // command succeeded" should track that separately client-side, these
    // slots only ever tell you the reason for a rejection.
    public enum CommandResultCode : byte
    {
        Success = 0,
        InvalidPrice = 1,
        ItemEquipped = 2,
        InsufficientMaterials = 3,
        InvalidActivity = 4,
        InsufficientGold = 5,
        TargetNotFound = 6,
        GuildNotFound = 7,
        GenericValidationFailure = 8,

        // Modul: Phase - Full-Stack Production Polish Phase 2, Part 1.
        // Returned by MailboxAndBankEngine when a deposit/withdraw/claim
        // command targets a player who already has an unresolved bank
        // transaction in flight - see that engine's own doc comment on
        // _pendingBankTransactions.
        TransactionPending = 9,

        // Modul: Final Production Polish, Part 1. Returned by
        // ForgeSplicingEngine when the target item is already at
        // MaxQualityTier and cannot be fused further.
        MaxTierReached = 10,

        // Modul: Final Production Polish, Part 1. Returned by the mail
        // claim / bank withdraw request drains when InventorySpaceRemaining
        // is exhausted and the item could not be delivered.
        InventoryFull = 11,

        // Modul: Advanced Economy Refactoring, Part 2.1. Returned by
        // MarketEscrowEngine when a player without a guild (GuildId <= 0)
        // attempts to list or buy on the global market - trading requires
        // an active guild membership as its trade license.
        NoGuildLicense = 12,

        // Modul: Advanced Economy Refactoring, Part 2.3. Was returned when a
        // player's level was below an item's derived RequiredLevel; that gate
        // (EquipmentLevelGate) is gone - RegionUnlockGate replaced it. Still
        // returned today for a character slot the Town Hall has not unlocked
        // (SimulationEngine's slot-activation path). The value stays 13: it is
        // a wire code.
        LevelTooLow = 13,

        // Modul: Architecture Overhaul, Part 2. Returned by
        // SimulationEngine.ChangeCharacterActivityAsync when another
        // character belonging to the same player already occupies the
        // requested gathering or combat activity id - see
        // CharacterSlotEngine.IsActivityOccupiedByAnotherSlot.
        NodeOccupied = 14,

        // Modul: Full-Stack Social Layer, Part 2. Returned by
        // RelationshipEngine.AddFriendAsync/BlockPlayerAsync when a
        // relationship row for the exact same (PlayerId, TargetPlayerId)
        // pair and RelationType already exists - the safe roll-back
        // condition the unique index on PlayerRelationships enforces.
        RelationshipAlreadyExists = 15,

        // Modul: forge fusion requires three items of the SAME rarity.
        // Distinct from GenericValidationFailure so the client can name the
        // actual rule instead of saying "that did not work".
        RarityMismatch = 16,

        // Modul: a gathering node in a location the player has not reached.
        // Distinct from InvalidActivity, which means the id is not a thing at
        // all - this one means "not yet".
        LocationLocked = 17,

        // Modul: region progression. Gear from a region whose boss is still
        // standing, or an attempt to fight in one. Separate from LocationLocked
        // because the remedy is different and the client should be able to say
        // which one it is: a locked location is somewhere you have not gone, a
        // locked region is a boss you have not beaten. Replaces LevelTooLow on
        // the equip path - see RegionUnlockGate.
        RegionLocked = 18,

        // Modul: the two reasons a fusion is refused that a player can DO
        // something about, and that the forge used to swallow.
        //
        // Reported as "I press fuse, I get an error, and nothing happens".
        // Several of that engine's failure paths wrote a line to the SERVER'S
        // console and returned - the player was told nothing at all, so a
        // refusal for a fixable reason was indistinguishable from a broken
        // button.
        ForgeLevelTooLow = 19,
        ItemsNotIdentical = 20,

        // Modul: the Town Hall caps every other building at 2 + level * 2, and
        // hitting that cap used to roll the transaction back in silence. The
        // player pressed Upgrade and nothing happened - no toast, no reason -
        // which is exactly how "I cannot upgrade anything" was reported.
        //
        // Its own code rather than MaxTierReached, because that one says "this
        // piece is already at the highest rarity there is" and sending it here
        // would answer a question about a building with a sentence about an
        // item. A refusal has to say what to DO, and here the answer is
        // "raise the Town Hall".
        //
        // Adding an enum value does not resize the packet - the field is one
        // byte and stays one byte - so no layout guard or protocol
        // regeneration is involved.
        TownHallCeilingReached = 21,

        // Modul: the item asks for an attribute this character does not have -
        // see EquipmentAttributeGate. Its own code rather than RegionLocked,
        // because the two refusals need different sentences: one says "beat the
        // boss that opens this region", the other says "put points into Might".
        // A refusal that cannot say what to DO is the shape this codebase keeps
        // finding at the bottom of "the button does nothing".
        AttributeRequirementNotMet = 22,

        // Modul: an auto-reroll RUN is one event with three honest endings, and
        // it used to report Success once per attempt - fifty toasts for a
        // fifty-attempt run, reported from a phone. One message now, and it has
        // to say which ending it was: "Done" is true of a run that met the
        // condition and misleading about one that spent every attempt and found
        // nothing.
        //
        // Neither of the first two is a failure, so the client styles them like
        // Success rather than red - see COMMAND_RESULT_OK_CODES.
        AutoRerollConditionMet = 23,
        AutoRerollAttemptsSpent = 24,

        // The stop condition cannot be met on this item at all - a chest asked
        // for crit chance, which only a weapon or a helmet can roll. Refused
        // before anything is spent, and its own code because
        // GenericValidationFailure renders as "the server rejected that", which
        // is how this feature came to look dead.
        AutoRerollConditionImpossible = 25,

        // Modul: BREEDING, which had TWENTY rollbacks and not one result.
        //
        // Every refusal below was a transaction that rolled back in silence -
        // the button stayed enabled, nothing appeared, and the player was left
        // to guess. That is the shape this codebase keeps finding at the bottom
        // of "the feature does nothing", and breeding was its single largest
        // concentration. One code per reason, none of them shared, mapped in
        // BreedingGateRules.ResultCodeFor and asserted distinct by
        // BreedingGateTests.
        //
        // There is deliberately no "parent not level 50" here. That gate read
        // a characters.Level column whose only writer was the dev fixture, so
        // it refused every real player on every attempt since launch; it is
        // deleted rather than given a message.
        BreedingNoGrounds = 26,
        BreedingParentNotAdult = 27,
        BreedingParentResting = 28,
        BreedingParentInEscrow = 29,
        BreedingSameSex = 30,
        BreedingSexRolesSwapped = 31,
        BreedingRaceMismatch = 32,
        BreedingPartnerAlreadyMarried = 33,
        BreedingInsufficientGold = 34,
        BreedingSucceeded = 35,

        // The transaction threw - under Serializable isolation a concurrent
        // write is an ordinary cause - and was rolled back, so nothing was spent.
        // It used to be caught and printed to the server console only.
        BreedingFailed = 36,

        // Modul: GUILD WARS ARE LOCKED behind a population floor (see
        // GuildWarUnlock): 50 qualifying players and 4 guilds of 3. Opcodes
        // 23/27/49/50 answer this instead of acting - and instead of the
        // disconnect two of them used to answer a stale screen with. The
        // client renders it with the live progress ("now 12/50") from
        // /api/v1/guild/war-unlock, because a byte cannot carry the count.
        GuildWarsLocked = 37,

        // Modul: THE WORLD BOSS, which had five silent rollbacks and two
        // disconnects between a Strike press and a player who could be told
        // anything (task 25). Every refusal on that path now lands one of
        // these on the result ring, and an honest client is never
        // disconnected for a state race - a window that closed a moment ago,
        // a boss that died a moment ago, a double-tap. See
        // WorldBossEngine.ResultCodeFor.
        WorldBossNotActive = 38,
        WorldBossAlreadyDefeated = 39,
        WorldBossNoAttemptsLeft = 40,
        WorldBossSessionClosed = 41,

        // The strike threw - a refused connection, a serialization conflict -
        // and was rolled back, so nothing was spent. It used to be an
        // unobserved task exception or a server-console line.
        WorldBossStrikeFailed = 42,

        // Modul: OPCODE 32 UNDER THE SHIELD WHEEL (task 36 Phase 2). With
        // FOLKIDLE_BOSS_MINIGAME=wheel a strike is a REST challenge; a stale
        // bundle still pressing the old plate buttons cannot show the private
        // weak-hit answer or the damage card, so it is told to update over the
        // air. Answered, never TerminateSessionForSecurity - it is an honest
        // old client, not a protocol violation.
        WorldBossUpdateRequired = 43,

        // Modul: checkpoints off the tick thread (task 43). A market, forge,
        // reroll or guild command now flushes on CheckpointWriter and runs
        // its engine work only after the commit. When that flush fails the
        // work never runs - and the player is told so, un-suspended, rather
        // than left pressing a button that did nothing.
        CheckpointFailed = 44,

        // Modul: the epoch gate's answer (CommandGateVerdict.RefuseStale). The
        // client acted on a screen several checkpoints old - typically just
        // back from the background. It used to be a disconnect.
        StaleClientState = 45,

        // Modul: THE BOSS ASCENSION LADDER (task 87). StartBossAscension answers
        // instead of acting - never silently and never with a disconnect, because
        // the button is a menu choice, not evidence of a tampered client.
        //
        // 46: the boss has never been beaten - a ladder is climbed against a
        // boss you have already put down once. 47: a step above the one after
        // your highest cleared. 48 and 49 are not answers to a command: 48 is
        // sent by the reward worker AFTER the step's titles and frames are saved,
        // and 49 by the tick for a kill that landed after the step's time limit,
        // which leaves the attempt armed for the boss's respawn.
        AscensionBossNotDefeated = 46,
        AscensionStepLocked = 47,
        AscensionStepCleared = 48,
        AscensionTooSlow = 49,

        // The step was cleared but its reward could not be saved (a database
        // blip). Nothing is lost: the next cleared step pays every step between
        // what is stored and what it cleared.
        AscensionRewardNotSaved = 50,

        // Modul: THE GREAT WORKS (task 84). 60 a deposit landed, 61 it also
        // finished a stage (both are GOOD news), 62 the monument is already
        // complete. A short stock answers InsufficientMaterials (3) and a save
        // that failed CheckpointFailed (44). 51-59 are left for the parallel
        // tasks 83 and 85, which number their codes independently.
        GreatWorkDeposited = 60,
        GreatWorkStageBuilt = 61,
        GreatWorkComplete = 62,

        // Modul: THE SEASONAL EVENT SHOP (2026-10-09). 63 the item is yours
        // (sent by the worker AFTER the row is saved), 64 the shop is closed,
        // 65 not enough of the event currency, 66 you already own it - the
        // currency is refunded. A failed save answers CheckpointFailed (44),
        // also refunded.
        EventShopBought = 63,
        EventShopClosed = 64,
        EventShopInsufficient = 65,
        EventShopAlreadyOwned = 66,

        // A rare event pet was found alongside the currency (sent after it is
        // saved), and 68 a pet was placed or rested.
        EventPetFound = 67,
        PetAssigned = 68,

        // The seasonal boss: 69 a tier's first clear was saved and its reward
        // mailed (sent by the worker); 70 a tier was armed. A locked tier
        // answers AscensionBossNotDefeated (46) or AscensionStepLocked (47),
        // and an event that is not live EventShopClosed (64).
        SeasonalBossCleared = 69,
        SeasonalBossStarted = 70,

        // A monster pet the account already owns found it again; its
        // diamonds are in the mail (sent after the mail is saved).
        PetDuplicateDiamonds = 71,

        // An equip of a piece kept through a rebirth before this life has
        // reached its region again (EquipmentInstance.VaultLockRegion).
        VaultLocked = 72,
        // The Ancestral Boons (LegacyPerkResolver, 2026-11-13): a rank bought,
        // too few Legacy Shards, the boon already at its cap.
        BoonPurchased = 73,
        BoonInsufficientShards = 74,
        BoonMaxed = 75,

        // Modul: a single reroll or refine landed (owner, 2026-11-21: "the
        // popups while rerolling annoy me"). Its own code instead of Success so
        // the client can refetch on it without a toast - the Forge already shows
        // the outcome on the affix row itself. Success is shared by many
        // commands, so the client could not tell a reroll's "Done." apart.
        AffixRerollDone = 76,

        // An equip of a piece the player no longer owns: sold, fused, salvaged
        // or discarded since the screen that offered it was drawn. The loot
        // list is this session's history, so it can name such a piece.
        PieceNoLongerOwned = 77
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct StateUpdatePacket
    {
        public long PlayerId;
        public long ActiveActivityId;
        public int CurrentProgressTicks;
        public int RequiredProgressTicks;
        public int InventorySpaceRemaining;

        // Modul: inventory census. The backpack's total slot count, so
        // InventorySpaceRemaining can be recomputed as capacity minus a real
        // occupied-slot census rather than only ever decremented. Previously
        // capacity existed nowhere: hydration wrote "20 + human vault bonus"
        // straight into InventorySpaceRemaining and the number was thereafter
        // indistinguishable from remaining space, so nothing could ever restore
        // it. Also lets the client show "13/20" instead of a bare countdown.
        public int InventoryCapacity;

        // Modul: larder + halt reasons. Five fields were removed here to pay
        // for the larder's 13 bytes, all of them dead weight on a per-player
        // 10Hz packet:
        //   IsQuarantineActive              - a byte duplicating
        //     Quarantine_Active, which the client already reads (63 uses).
        //     Its only writer OR-ed the same two flags into both.
        //   UiScreenShakeIntensity          - never written and never read,
        //     anywhere, on either side.
        //   TotalAnalyticsEventsLoggedCount - a GLOBAL server counter, not
        //     player state.
        //   VisualActiveConnectionThroughput- a GLOBAL server metric.
        //   CurrentNodeMemoryLoadMetrics    - GC.GetTotalMemory(false)/1024,
        //     called once per player per tick to ship the server's own heap
        //     size to every client. The client mirrored all three into
        //     VisualSyncProxy properties that no UI element reads.
        // Server-diagnostic gauges belong on the /api/v1 metrics surface, not
        // on the hot path.

        // Modul: larder. The auto-eat larder, mirrored from TickStatePayload's
        // Food{1,2,3}_ItemId/_Count. Before this the payload's food slots were
        // read by four separate systems (auto-eat, both world-boss depletion
        // checks, the Chrono warp catch-up) and assigned by NOTHING - there was
        // no command, no UI and no persistence to put food in them - so every
        // player's larder was permanently empty and any combat activity halted
        // the first time HP crossed the auto-eat threshold. See
        // CommandType.StockFoodSlot.
        //
        // ushort rather than int on both axes: item ids run to ~140 and a slot
        // is capped at LarderSlotCapacity (999), so 2 bytes each is honest
        // sizing rather than 4 bytes of leading zeroes at 10Hz.
        public ushort Food1_ItemId;
        public ushort Food1_Count;
        public ushort Food2_ItemId;
        public ushort Food2_Count;
        public ushort Food3_ItemId;
        public ushort Food3_Count;

        // Modul: halt reasons. Why the activity is not running, so the client
        // can say so instead of showing a character that silently stopped.
        // ActiveActivityId dropping to 0 was previously indistinguishable from
        // "the player never deployed". See ActivityHaltReason.* constants.
        public byte ActivityHaltReason;

        public int CurrentMonsterId;
        public int CurrentMonsterHp;
        public int PlayerHp;

        // Modul: BOTH HEALTH BARS HAD A FICTIONAL MAXIMUM, and the client was
        // re-deriving a server rule to get one.
        //
        // Neither maximum was on this wire, so the client invented both. The
        // monster's came from `MaxHp * 5` in Combat.svelte - a hand-copy of
        // BossFirstClearRules that does not know First Blood softens the
        // penalty (about 3.4x at level 8) and does not know
        // ContentRegistry.GetScaledMonsterMaxHp multiplies past region 5. The
        // player's came from `observedMaxPlayerHp`, a SESSION HIGH-WATER MARK:
        // a measured trace showed the bar reading "2320 / 2320" while PlayerHp
        // was 3701, because the largest number seen so far was all the client
        // had to scale against.
        //
        // Both are the same defect - the client deciding something. It decides
        // nothing now: the server states both, from the same call the spawn
        // uses.
        public int CurrentMonsterMaxHp;
        public int PlayerMaxHp;

        public byte Quarantine_Active;
        
        public int CurrentLevel;
        public long CurrentXp;

        public System.Guid Slot1_CharacterId;
        public long Slot1_AgeTicks;
        public int Slot1_AgePhase;

        public System.Guid Slot2_CharacterId;
        public long Slot2_AgeTicks;
        public int Slot2_AgePhase;

        public System.Guid Slot3_CharacterId;
        public long Slot3_AgeTicks;
        public int Slot3_AgePhase;

        // Modul: a character's RACE never reached the client. GeneticVector
        // carries it in the low byte of TickStatePayload, but that field is
        // server-internal, so the Character screen could show a roster with no
        // species in it - and the six race sprites had nothing to key off.
        // One byte each rather than the whole 8-byte vector: the rest of the
        // vector is breeding genetics the UI has no use for.
        public byte Slot1_RaceId;
        public byte Slot2_RaceId;
        public byte Slot3_RaceId;

        public int CachedMentorCount;

        public int WoodcuttingMasteryXp;
        public int WoodcuttingMasteryLevel;
        public int MiningMasteryXp;
        public int MiningMasteryLevel;
        public int FishingMasteryXp;
        public int FishingMasteryLevel;
        public int HerbalismMasteryXp;
        public int HerbalismMasteryLevel;
        public int GatheringProgressTicks;
        
        public int CompletedAreaFlags;

        // Modul: the furthest location the player has reached, 1-5. Gates
        // gathering; see TickStatePayload for why CompletedAreaFlags could not.
        public byte HighestLocationReached;

        // Modul: the highest region the player may enter, 1-5. On the wire
        // because the client has to draw the closed ones as closed - a gate the
        // player only discovers by being refused is a gate that reads as a bug.
        public byte HighestUnlockedRegion;

        // Modul: which region bosses this player has already put down, one bit
        // per region.
        //
        // On the wire because the client cannot derive it and needs it to tell
        // the truth. A boss carries five times its health and twice its attack
        // until it falls once (BossFirstClearRules), and the monster list was
        // reading the authored figure straight out of the content tables - so
        // a player was shown 5,850 HP and met 29,250. A number a screen states
        // confidently and wrongly is worse than no number.
        //
        // HighestUnlockedRegion above cannot stand in for it: clearing region
        // 5's boss opens no sixth region, so that byte reads 5 before and
        // after, and the last boss in the game would be drawn at farm stats
        // forever.
        public byte DefeatedRegionBossMask;
        public int HumanMasteryLevel;
        public int VilaMasteryLevel;
        public int DraugrMasteryLevel;
        
        public int VillagePopulation;
        public int AutoEatThreshold;
        public int STR;
        public int DEX;
        public int CON;
        public int LCK;

        public long EquippedWeaponId;
        public byte EquippedWeaponAffixLocked;

        public long EquippedChestId;

        // Modul: wire compaction for 6-slot equipment. Eight more fields were
        // removed here to pay for the equipment and roster registers below.
        // Every one was mirrored into a VisualSyncProxy property that no UI
        // element anywhere in the project reads - the same audit that removed
        // the server-diagnostic gauges in the previous pass, run again:
        //   ActiveMatchId (16 bytes)        - cross-shard match Guid
        //   LogicalEpochFrameIndex (8)      - duplicate of LogicEpochCounter
        //   ActiveChronoEngineStatus (4)    - one of FOUR chrono fields, of
        //                                     which only VisualBankedChronoSeconds
        //                                     and IsChronoAccelerating are read
        //   ActiveBankedChronoSeconds (4)   - as above
        //   VisualActiveMatchMmr (4)        - cross-shard MMR
        //   ActiveMasteryBitmask (4)        - Race Mastery reads REST instead
        //   CraftingEngineStatus (1)        - never written to anything
        //   NotificationQueueStateLength (1)- a global server queue depth
        // Total 42 bytes reclaimed. A 10Hz per-player packet is the most
        // expensive place in the game to carry a field, so anything no screen
        // renders does not belong on it.

        // Modul: 6-slot equipment sync. The ACTIVE character's full equipment.
        // EquippedArmorId became EquippedChestId: the old single "Armor" slot
        // held all four armour pieces, and chest is where the generic
        // "_armor_slot_" fallback still resolves (see
        // EquipmentSlotEngine.ResolveSlotIndex), so nothing moves.
        //
        // These are the character the tick is broadcasting - slot 1 in normal
        // operation, because the tick loop's register always ends a frame with
        // slot 1 loaded. Slots 2 and 3 do not ship their equipment on the hot
        // path: gear changes on a button press, not at 10Hz, and the roster
        // screen reads the other characters' loadouts from
        // /api/v1/player/inventory instead of paying 96 bytes a frame for data
        // that changes once a minute.
        public long EquippedHelmetId;
        public long EquippedGlovesId;
        public long EquippedBootsId;

        // Modul: jewellery. EquippedOffhandId rode here and is gone - see
        // EquipmentSlotEngine on why an offhand slot was never in the design.
        // These two ride the same active-character path as the five above, for
        // the same reason: the character HUD has to show what is worn right
        // now, and it changes on a button press.
        public long EquippedAmuletId;
        public long EquippedRingId;

        // Modul: race unlock feedback. Bit (raceId - 1) per owned race. The
        // client diffs it against the last mask it saw to announce a new race -
        // see TickStatePayload.UnlockedRaceBitmask for why a mask and not an
        // event.
        public byte UnlockedRaceBitmask;

        // Modul: inheritance stats. The bought level of each permanent bonus,
        // so the Inheritance screen can price the next level and every other
        // screen can show why a number is larger than the item explains. Six
        // bytes; the cap is 20.
        public byte Inherit_Damage;
        public byte Inherit_MaxHp;
        public byte Inherit_XpGain;
        public byte Inherit_GoldGain;
        public byte Inherit_GatheringYield;
        public byte Inherit_LootLuck;

        // Modul: roster registers. What characters 2 and 3 are doing, so the
        // roster screen can show three live characters rather than one.
        //
        // ushort, not the long that ActiveActivityId uses: activity ids are
        // gathering nodes (101-412) and monster ids (1-525), so the entire id
        // space fits in 16 bits nine times over. Slot 1's activity is not
        // duplicated here - it is ActiveActivityId above, and duplicating it
        // would create two values that could disagree.
        public ushort Slot2ActivityId;
        public ushort Slot3ActivityId;

        // Per-slot halt reason (see ActivityHaltReason). One character running
        // out of food says nothing about the other two, so "why is this one
        // idle" has to be answered per character or the roster would show the
        // main character's excuse against all three.
        public byte Slot2ActivityHaltReason;
        public byte Slot3ActivityHaltReason;

        public byte EquippedArmorAffixLocked;

        // Modul: Full-Stack Expansion, Part 1. Third equipment slot -
        // Leggings, mirroring the weapon/armor field pairs above (+9
        // bytes; see NetworkPacketLayoutGuard's updated pin).
        public long EquippedLeggingsId;
        public byte EquippedLeggingsAffixLocked;

        public int CachedMiningMonolithLevel;
        public int CachedWoodcuttingMonolithLevel;
        
        public int ActiveOffensivePotionId;
        public int OffensivePotionDurationMs;
        public int ActiveDefensivePotionId;
        public int DefensivePotionDurationMs;

        // Modul: the potions' third slot and the shelves (2026-10-31, +21
        // bytes; see NetworkPacketLayoutGuard). The shelf counts move on the
        // tick (a drink, an auto-drink), so they are stream state like the
        // larder's Food fields, not a REST poll. ushort, as the larder: ids run
        // to ~470 and a shelf holds at most 999.
        public int ActiveGatheringPotionId;
        public int GatheringPotionDurationMs;
        public ushort PotionShelf1_ItemId;
        public ushort PotionShelf1_Count;
        public ushort PotionShelf2_ItemId;
        public ushort PotionShelf2_Count;
        public ushort PotionShelf3_ItemId;
        public ushort PotionShelf3_Count;
        public byte PotionAutoDrinkMask;

        public long WorldBossMaxHp;
        public uint WorldBossCurrentHp;
        public byte ActiveEventType;

        // Modul: onboarding flag - true (1) when this account's first
        // character has never aged (Slot1_AgeTicks == 0), the signal
        // UiLoginWindow/UiTutorialController use to decide whether to arm
        // the FTUE. Repurposes what was LiveOpsReserved0 - same byte, same
        // offset, packet size unchanged.
        public byte IsFreshAccount;

        // Modul: Combat System Overhaul - the Accuracy/Armor/BlockStrength
        // axes GAME_DESIGN_SPEC.md previously documented as unimplemented
        // placeholders. Transmitted as the server-computed values actually
        // used in that tick's combat resolution (see StatsCalculator's
        // AccuracyRating/BlockStrengthPct and CombatStats.FlatPhysicalArmor)
        // rather than left for the client to reconstruct from raw DEX/CON,
        // so UI combat feedback can never drift from what the server
        // actually rolled against. Repurposes what were
        // LiveOpsReserved1-12 (12 bytes) - packet size unchanged.
        public int PlayerAccuracyRating;
        public int PlayerArmorRating;
        public float PlayerBlockStrengthPct;

        // Modul: Full-Stack Production Hardening Phase 3, Part 5. Replaces
        // the single-slot LastCommandResultCode/LastCommandResultTick pair
        // with a flattened 4-slot ring buffer (4 explicit byte+uint field
        // pairs, matching this struct's own all-flat-fields convention
        // rather than nesting a CommandResultEntry struct into a
        // [Pack = 1] wire struct). A scalar could only ever carry the
        // single most recent rejection - a client that missed exactly one
        // broadcast (e.g. across a reconnect gap) while two or more
        // commands were rejected back to back would only ever see the
        // last one, silently and permanently losing the earlier
        // rejection's feedback. ResultTick is a per-player monotonically
        // increasing counter (never reset, never wraps in practice), so
        // the client can always tell which slots are newer than what it
        // has already displayed and in what order to apply them - see
        // TickStatePayload.CommandResultSlot0-3 (server) and
        // VisualSyncProxy.ApplyCommandResultState (client) for the
        // producing/consuming ends.
        public byte CommandResult0_Code;
        public uint CommandResult0_Tick;
        public byte CommandResult1_Code;
        public uint CommandResult1_Tick;
        public byte CommandResult2_Code;
        public uint CommandResult2_Tick;
        public byte CommandResult3_Code;
        public uint CommandResult3_Tick;

        // Village Infrastructure
        public int CachedCurrentToolTier;

        // Modul: the tier of the best tool the player owns, per profession.
        public byte AxeToolTier;
        public byte PickaxeToolTier;
        public byte RodToolTier;

        // Modul: the equipped tools' summed affix percentages.
        public ushort ToolGatherSpeedPct;
        public ushort ToolGatherYieldPct;
        public ushort ToolRareFindPct;
        public int CachedMaxPopulationCapacity;
        public int CachedInnMaturationBonus;

        public int ActiveChildMaturationMs;

        public long ActiveGuildWarId;
        public float CachedWarMultiplier;
        public int GuildCombatVanguardPoints;
        public int GuildProductionLogisticsPoints;
        public int GuildGatheringSupplyChainPoints;
        public int EnemyCombatVanguardPoints;
        public int EnemyProductionLogisticsPoints;
        public int EnemyGatheringSupplyChainPoints;
        public long LogicEpochCounter;
        public int LegacyShardBalance;
        public int CitizenMultiSlotsUnlocked;
        public long GuildLogisticsCurrentStock;
        public long GuildLogisticsTargetRequirement;
        public long CombatSimulationMatchId;
        public int CombatSimulationTurnCounter;
        public int CombatSimulationDamageDelta;
        public long ActiveMentorPlayerId;
        public double MentorshipExpBonusMultiplier;
        public byte ForgeLevel;
        public byte InnLevel;
        public byte BreedingLevel;
        public byte AcademyLevel;
        public byte CurrentPopulationCount;
        public uint ActiveChallengeSeed;
        public byte ActiveLanguageState;
        public uint PremiumCurrencyBalance;
        public byte ActiveAudioTrackId;
        // Lifetime crafted-item count, hydrated at login from
        // PlayerRecords."TotalItemsCrafted" and incremented on the tick thread as
        // crafts complete. UiTutorialController detects a finished craft purely
        // from this value rising, so it must keep moving within a session - it
        // sat at a hardcoded zero until 2026-08-01 and that tutorial step could
        // never complete. Clamped into uint at assembly; the durable column is
        // long.
        public uint TotalItemsCraftedCount;
        public uint ActiveStatusEffectModifierBitmask;
        public uint RemainingBuffDurationTicks;
        public uint GlobalNodeRemainingHp;
        public uint NetworkDiagnosticsToken;
        public long Gold;
        public byte WorldBossAttemptCount;
        public byte WorldBossEventState;
        public long WorldBossEventEndEpoch;

        // Modul: the boss's armour, so a player can SEE what everyone before
        // them learned. Bit i is plate i, broken.
        //
        // Without this the mechanic is a slot machine: a decision the player
        // cannot see the inputs to is not a decision. The weak point below is
        // 255 until somebody lands on it - it is held server-side and revealed
        // only by the consequence of a strike, or the deduction is over before
        // it starts.
        public byte WorldBossBrokenPlateMask;
        public byte WorldBossWeakPlate;

        public int GuildLogisticsLevel;
        public int GuildRaidTier;
        public long GuildRaidBossCurrentHp;
        public long GuildRaidBossMaxHp;

        // Modul 16: Village Infrastructure Passive Production & Warehouse Caps.
        public byte LumberjackLevel;
        public byte MineLevel;
        public byte WarehouseLevel;
        public long CachedWoodStock;
        public long CachedStoneStock;
        public long CachedIronOreStock;

        // Modul: Play Mode audit fix. Town Hall/Crafting Workshop (see
        // VillageManagementEngine's TownHallBuildingId/CraftingWorkshopBuildingId)
        // existed server-side with real upgrade logic (gates every other
        // building's max level, feeds crafting rarity odds) but had no
        // client-visible level at all - discovered live when the client's
        // Village window turned out to have no way to ever raise the
        // level-2 ceiling every other building hits. 689 -> 691 bytes;
        // see NetworkPacketLayoutGuard's updated pin.
        public byte TownHallLevel;
        public byte CraftingWorkshopLevel;

        // Modul: Play Mode audit fix. LegacyStoreEngine's 3 prestige perks
        // (XP Multiplier/Gold Drop Rate/Combat Speed, packed into
        // PlayerRecord.LegacyPerks at byte offsets 0/8/16 - see
        // LegacyPerkResolver) already flowed into TickStatePayload.
        // CachedLegacyPerks and gated real combat math (XP/gold bonus %,
        // see ProgressionEngine/OfflineSimulationEngine's finalXpMultiplier
        // callers), but were never on the wire - the client had no way to
        // show current rank or compute next-rank cost, so the entire perk
        // half of the Legacy Shop (citizen-slot unlocks were already
        // reachable via CitizenMultiSlotsUnlocked) had no purchasable UI.
        // 691 -> 699 bytes; see NetworkPacketLayoutGuard's updated pin.
        public long LegacyPerksBitmask;

        // Modul 16: timed upgrade queue - PendingUpgradeBuildingId == 0 means
        // no upgrade is currently in flight for this player's village.
        public byte PendingUpgradeBuildingId;
        public long PendingUpgradeCompletesAtEpoch;

        // Modul: THE SKILL TREE TOOK THE ACTIVE SKILLS' PLACE ON THE WIRE, and
        // the packet got smaller doing it.
        //
        // What was here: an unlock bitmask, a mana pair, four cooldowns and
        // three cast-result fields - 30 bytes to run a mechanic that turned out
        // to be +90% damage for clicking every three seconds, measured, in a
        // game whose premise is not clicking. See SkillTreeRegistry.
        //
        // What is here now: the points, which were the good part, and five
        // branch levels. Bytes because the cap is 20. Nine bytes for a thing
        // the player reads on a screen and never has to press.
        public int AvailableSkillPoints;

        /// <summary>
        /// Attribute points earned by levelling and not yet placed. See
        /// TickStatePayload.UnspentAttributePoints for why attributes stopped
        /// being dealt automatically.
        /// </summary>
        public int UnspentAttributePoints;
        // Modul: THE NODE LEVELS LEFT THE STREAM (skill tree rework slice 2.1b).
        // Twenty bytes rode every snapshot, about once a second, for a screen
        // opened a few times a session - and every new node would have been a
        // packet change and a protocol regeneration. The Skill Tree screen reads
        // GET /api/v1/skilltree/state instead, and asks again when
        // AvailableSkillPoints or the respec bytes below move, which every
        // purchase and every respec does.

        // Modul: respec availability. The panel has to know before the click
        // whether the button will work, because refusing after the fact is
        // how a player learns a rule by being punished by it.
        public byte FreeRespecUsed;
        public byte PaidRespecGrants;

        // Modul: the active character's aptitudes. On the wire because the
        // Breeding and Character screens both have to show what a bloodline is
        // worth - a bonus a player cannot see is indistinguishable from one
        // that does not work.
        public byte Aptitude_Strength;
        public byte Aptitude_Skill;
        public byte Aptitude_Endurance;
        public byte Aptitude_Fortune;

        // Modul: THE ONE BYTE AN ACHIEVEMENT TOAST NEEDS.
        //
        // Achievements reach the client over REST - /achievements/snapshot for
        // per-achievement progress, /achievements/state for the claim
        // bitmasks - and nothing about them was on this packet at all. So the
        // client had no way to learn that a tier had just been crossed except
        // by polling, which is both wasteful and late for something whose
        // whole value is landing in the same second the player earned it.
        //
        // This is the SUM of the three tiered achievements' current tiers,
        // 0-12. Not the tiers themselves: the client does not need to know
        // WHICH one moved from this byte, only THAT one did - it refetches the
        // snapshot and diffs to find out, which it must do anyway to draw the
        // card.
        //
        // Computed here from payload fields rather than read from
        // player_lifetime_achievements, because AchievementMilestones'
        // Evaluate*Tier are pure functions of counters the payload already
        // carries. No DB read on the broadcast path, and no dependency on
        // when StateCheckpointManager last flushed.
        //
        // A CONSEQUENCE OF COMPUTING IT LIVE: the DB's CompletedTier is a
        // high-water mark and this is not. Spend below a gold threshold and
        // this byte falls, then rises again on the way back up. The client
        // therefore toasts only on rising ABOVE ITS OWN HIGH-WATER MARK, and
        // treats the first packet of a session as the baseline - the same
        // edge-detection contract OfflineSummaryTick already established.
        public byte AchievementTierTotal;

        // Modul: Phase - Full-Stack Production Polish, Part 1.1 (Offline
        // "Welcome Back" flow). Set once by OfflineSimulationEngine.
        // ExtrapolateOfflineProgressAsync at login, carrying exactly what
        // that catch-up granted this session - never a running total.
        // OfflineSummaryTick mirrors LastSkillCastResultTick's own
        // edge-detection idiom exactly: it only increments when a real,
        // non-zero catch-up ran, and never resets
        // afterward - the client is responsible for comparing it against
        // its own last-seen value to show the summary exactly once per
        // login, not on every subsequent broadcast of the same tick.
        public long OfflineElapsedSeconds;
        public long OfflineGoldEarned;

        // Modul: per-character offline breakdown. Ints rather than longs: the
        // offline window is capped, so no single character can earn more in one
        // absence than an int holds, and three longs would not fit under the
        // packet ceiling.
        public int OfflineSlot1Gold;
        public int OfflineSlot1Xp;
        public int OfflineSlot1Drops;
        public int OfflineSlot2Gold;
        public int OfflineSlot2Xp;
        public int OfflineSlot2Drops;
        public int OfflineSlot3Gold;
        public int OfflineSlot3Xp;
        public int OfflineSlot3Drops;
        public long OfflineXpEarned;
        public int OfflineMaterialDropsGranted;

        // Modul: the previous two clamps (theoretical window ceiling, then
        // live warehouse room - see OfflineSimulationEngine.
        // GrantSingleCommodityProductionAsync) silently dropped whatever a
        // full warehouse couldn't hold. This is that discarded amount, made
        // visible - set once, at login, same contract as
        // OfflineMaterialDropsGranted right above it: exactly what THIS
        // catch-up discarded, never a running total.
        public long OfflineMaterialsLostToFullWarehouse;
        public byte OfflineSummaryTick;

        // Modul: THE TWO MOMENTS THE GAME NEVER MARKED.
        //
        // A first boss clear and a death are the two loudest things that happen
        // to a character, and the client learned about neither: death showed up
        // as an ActivityHaltReason badge in the corner, and a first clear - the
        // hardest fight in the game, carrying five times the boss's health -
        // produced no acknowledgement at all. The player found out they had
        // unlocked a race by noticing a new option on a different screen.
        //
        // Carried on the packet rather than fetched, following the offline
        // summary exactly: the numbers are small and fixed, and the alternative
        // is a table, an endpoint and an acknowledgement round trip for
        // something shown once and dismissed.
        //
        // Both TICK fields are EDGES, not values - the same contract
        // OfflineSummaryTick established. They increment only when a real event
        // happened and never reset, so the client compares against its own
        // last-seen value and shows each thing exactly once.
        public int LastVictoryMonsterId;
        public int LastVictoryDurationSeconds;
        public long LastVictoryGold;
        public long LastVictoryXp;
        public byte LastVictoryTick;

        public int LastDeathMonsterId;
        public byte LastDeathTick;

        // Modul: WHAT THE HIT LOOKED LIKE.
        //
        // This protocol carries no combat event of any kind - the client infers
        // every hit from the difference between two CurrentMonsterHp snapshots
        // (see the client's damage.ts). That is enough to show a number and
        // nothing else: it cannot know whether the blow crit, and it cannot
        // know what the character is swinging, so every hit looked identical.
        //
        // Two bytes fix both. LastHitWasCrit is set by the player's own attack
        // resolution - the only place that rolls it - and EquippedWeaponKind is
        // resolved from the equipped weapon's base id so the client does not
        // have to fetch an inventory to know whether to draw a slash, an arrow
        // or a burst.
        //
        // A BYTE RATHER THAN AN EVENT, deliberately. At 10 Hz against a ~1.5s
        // swing there is at most one hit between snapshots in ordinary play, so
        // "the last hit crit" answers the question the client actually asks
        // without inventing an event stream this wire has never had.
        public byte LastHitWasCrit;
        public byte EquippedWeaponKind;

        // Modul: Phase - Full-Stack Production Polish, Part 1.3 (save trust
        // indicator). Mirrors TickStatePayload.TicksSinceLastFlush exactly -
        // resets to 0 the tick StateCheckpointManager.FlushState actually
        // commits this player's row, increments by 1 every 10Hz tick
        // otherwise (see SimulationEngine's main tick loop) - so
        // TicksSinceLastFlush / 10 is exactly the whole-second age of the
        // last successful save. Previously tracked only server-side.
        public int TicksSinceLastFlush;

        // Modul: task 45, 801 -> 805. The effective offline-simulation cap in
        // seconds (OfflineSimulationEngine.MaxOfflineSeconds, extended by the
        // Vodnik mastery via RaceMasteryResolver.GetVodnikExtendedOfflineSeconds).
        // The client schedules a local notification one hour before it runs
        // out; it reads the cap here rather than keeping a second copy of the
        // rule. No payload twin: computed at the boundary from
        // VodnikMasteryLevel, which the login hydrates.
        public int OfflineCapSeconds;

        // Modul: personal records, 805 -> 819 (task 51). BestHit (int) and the
        // five region bosses' fastest kills in tenths (ushort each, clamped -
        // 109 minutes is past any boss fight). On the wire so the client can
        // say "New record" on the edge, and hydrated at login so a relogin
        // does not read zero (PersonalRecords.Hydrate).
        public int BestHit;
        public ushort BossBestKillTenthsR1;
        public ushort BossBestKillTenthsR2;
        public ushort BossBestKillTenthsR3;
        public ushort BossBestKillTenthsR4;
        public ushort BossBestKillTenthsR5;

        // Modul: the armed Boss Ascension step (task 87), 0 when none. On the
        // wire because it is a fact about the live fight the client cannot
        // derive - a death, a reload or a change of activity ends an attempt and
        // nothing else says so. Runtime only by design: an attempt does not
        // survive a relogin.
        public byte AscensionStep;

        // Modul: characters 2 and 3 at work, 811 -> 855 (2026-10-08). Slot 1's
        // fight and job progress have always been on this wire (PlayerHp,
        // PlayerMaxHp, CurrentMonster*, GatheringProgressTicks,
        // RequiredProgressTicks); the other two characters' were not, so the
        // combat screen could only ever show slot 1 and sent every Fight for
        // slot 1 - the character picked on the Character screen was ignored.
        // Same units as slot 1's fields. Not duplicated for slot 1. Runtime
        // only: a relogin starts every bar afresh.
        public int Slot2PlayerHp;
        public int Slot2PlayerMaxHp;
        public ushort Slot2MonsterId;
        public int Slot2MonsterHp;
        public int Slot2MonsterMaxHp;
        public ushort Slot2WorkProgressTicks;
        public ushort Slot2WorkRequiredTicks;
        public int Slot3PlayerHp;
        public int Slot3PlayerMaxHp;
        public ushort Slot3MonsterId;
        public int Slot3MonsterHp;
        public int Slot3MonsterMaxHp;
        public ushort Slot3WorkProgressTicks;
        public ushort Slot3WorkRequiredTicks;

        // Modul: the seasonal event, 855 -> 863 (2026-10-09). The currency
        // balance moves on a kill at 10Hz, so it rides the stream like Gold;
        // EarnedToday lets the chip say "312 / 400 today" without a poll.
        // Id 0 = no event; Phase is SeasonalEventPhase (1 live, 2 shop-only
        // grace). Id and Phase come from the calendar, not the row.
        public uint EventCurrency;
        public ushort EventCurrencyEarnedToday;
        public byte SeasonalEventId;
        public byte SeasonalEventPhase;
        // The seasonal boss, 863 -> 865: the armed tier (0 none, runtime only)
        // and the current event's first-cleared tiers (bit tier-1, hydrated).
        public byte SeasonalBossTier;
        public byte SeasonalBossClearedMask;

        // Modul: "+1 250" beside the wallet, 866 -> 882 (2026-12-23). What
        // rewards have paid this connection so far; the client shows how far
        // each rose, and never adds it to Gold. On this packet so the amount and
        // the balance that holds it arrive together. Kills are not counted: from
        // Gold alone a kill cannot be told from a sale, which is why these exist.
        public long WalletGainGold;
        public long WalletGainDiamonds;

        // Modul: Production Release Hardening, Part 2. ClaimedMilestonesBitmask,
        // ActiveChroniclePassLevel, AccumulatedSeasonalXp,
        // ClaimedAchievementFlags, TotalAchievementsClaimedCount, and
        // EventHorizonTransactionCount were removed from this hot-path
        // packet (all low-frequency/static metadata, none of them "ticks,
        // health, resources, active XP, positioning, live combat status")
        // and now live behind /api/v1/achievements/state and
        // /api/v1/player/metadata instead - see
        // NetworkBroadcastSystem.HandleAchievementsState/
        // HandlePlayerMetadata. GuildWarExpansionPadding0/1/2 were also
        // removed outright: dead reserved filler, never read or written by
        // any code on either side.
    }
}
