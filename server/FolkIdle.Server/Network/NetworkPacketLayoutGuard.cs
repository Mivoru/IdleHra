using System;
using System.Runtime.CompilerServices;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Network
{
    public static class NetworkPacketLayoutGuard
    {
        // Modul: Full-Stack Production Hardening Phase 3, Part 4. Shrank
        // again - ClientCommandPacket from 384 to 352 (TelemetryBurstPadding,
        // SecurityPadding, Sprint70ExpansionPadding[24] removed - 32 bytes
        // of dead reserved filler, never read or written by any code on
        // either side); StateUpdatePacket from 696 to 680 (34 bytes of
        // dead *Reserved* filler removed, offset by the +18 bytes the
        // Part 5 command-result ring buffer added replacing a 2-byte
        // scalar with 4 explicit byte+uint slot pairs).
        // 352 -> 359: reroll operation kind (1), auto max attempts (4),
        // stop min rarity (1), stop affix index (1). Both guards move in
        // the same commit - the client copy silently drifted once before
        // and threw on every startup.
        // Modul: world boss armour, 339 -> 340. One byte, TargetedPlateIndex -
        // WHICH plate the strike is aimed at, replacing a damage figure the
        // client used to compute about itself. ClientPredictedDamage stays
        // because the guild war shard attack still posts one; AttackWorldBoss
        // now requires it to be zero.
        // Modul: breeding selection, 340 -> 341. One byte,
        // BreedingSelectionMask - a four-bit mask naming which aptitudes the
        // player is breeding for. A byte rather than a uint because packets are
        // demultiplexed by exact size and four bits do not need four bytes; 341
        // collides with none of the other pinned sizes below.
        public const int ExpectedClientCommandSize = 341;

        // Modul: Full-Stack Expansion, Part 1. 680 -> 689: the Leggings
        // equipment slot added EquippedLeggingsId (8 bytes) +
        // EquippedLeggingsAffixLocked (1 byte). Still strictly under the
        // 700-byte structural ceiling the tests pin.
        //
        // Modul: Play Mode audit fix. 689 -> 691: TownHallLevel +
        // CraftingWorkshopLevel (1 byte each). 691 -> 699: LegacyPerksBitmask
        // (8 bytes) - see StateUpdatePacket's own comments. Still under the
        // 700-byte ceiling, but with only 1 byte of headroom left before the
        // next addition needs to either shrink something else or move the
        // ceiling.
        //
        // Modul: larder + halt reasons. 699 -> 694, the first time this packet
        // has shrunk while gaining fields. Added 13 bytes (six ushort larder
        // slots + one ActivityHaltReason byte); removed 18 by deleting
        // IsQuarantineActive (a duplicate of Quarantine_Active),
        // UiScreenShakeIntensity (never written or read anywhere), and the
        // three server-diagnostic gauges TotalAnalyticsEventsLoggedCount,
        // VisualActiveConnectionThroughput and CurrentNodeMemoryLoadMetrics -
        // the last of which called GC.GetTotalMemory once per player per tick
        // to ship the server's own heap size to a client that never read it.
        // See StateUpdatePacket's own comment. Headroom under the 700-byte
        // ceiling the tests pin is back to 6 bytes, 4 of which the inventory
        // census then spent on InventoryCapacity: 694 -> 698.
        //
        // Modul: wire compaction for 6-slot equipment. 698 -> 686, the second
        // time this packet has shrunk while gaining fields. Added 30 bytes
        // (EquippedHelmetId/GlovesId/BootsId, the Slot2/Slot3 activity ids and
        // their halt reasons); reclaimed 42 by deleting eight fields that were
        // mirrored into VisualSyncProxy properties no UI element reads -
        // ActiveMatchId, LogicalEpochFrameIndex, ActiveChronoEngineStatus,
        // ActiveBankedChronoSeconds, VisualActiveMatchMmr, ActiveMasteryBitmask,
        // CraftingEngineStatus and NotificationQueueStateLength. See
        // StateUpdatePacket's own comment for why each one went.
        //
        // Modul: offhand slot. 686 -> 694: EquippedOffhandId (8 bytes, long).
        //
        // Modul: inheritance stats, 769 -> 775. Six bytes, one per permanent
        // bonus, so the Inheritance screen can price the next level and other
        // screens can explain a number the gear does not account for.
        //
        // Modul: jewellery, 761 -> 769. EquippedOffhandId LEFT (-8) and
        // EquippedAmuletId + EquippedRingId arrived (+16) - see
        // EquipmentSlotEngine on why an offhand slot was never in the design.
        // The client's copy of this constant must be changed in the same
        // commit - it silently drifted last time and threw on every client
        // startup until a later pass caught it.
        // Modul: race unlock feedback. 694 -> 695: UnlockedRaceBitmask (1 byte).
        // Headroom under the 700-byte ceiling the tests pin: 5 bytes.
        //
        // Modul: Fishing and Herbalism mastery. 695 -> 711, and the ceiling
        // moves 700 -> 768. Four ints: FishingMasteryXp/Level and
        // HerbalismMasteryXp/Level. Both professions already had activity
        // bands, authored nodes and loot tables; they had no mastery track, so
        // their XP was routed into Mining and neither could be displayed.
        //
        // The alternative was narrowing the two existing mastery LEVEL fields
        // from int to byte, which pays for exactly this addition and no more.
        // Gathering mastery has no cap anywhere in the codebase, so that trade
        // buys 6 bytes in exchange for a silent wrap at level 256 - the ceiling
        // moved instead. It is a discipline marker, not a transport limit:
        // nothing fragments at 700, and size-based demultiplexing stays
        // unambiguous because the next packet sizes down are 530 and up is
        // nothing.
        //
        // Modul: character race. 711 -> 714, one byte per roster slot. See
        // StateUpdatePacket's own comment for why the whole GeneticVector
        // does not go on the wire.
        //
        // Modul: per-character offline summary. 714 -> 750, nine ints. See
        // StateUpdatePacket for why ints and not longs.
        //
        // Modul: location gating. 750 -> 751, one byte for
        // HighestLocationReached.
        //
        // Modul: per-profession tool tiers. 751 -> 754, one byte each for axe,
        // pickaxe and rod.
        //
        // Modul: tool affixes. 754 -> 760, three ushorts for the equipped
        // tools' summed gather-speed, yield and rare-find percentages.
        //
        // Modul: region gating. 760 -> 761, one byte for
        // HighestUnlockedRegion. Sits beside HighestLocationReached because
        // they are the two halves of "where may I be" - one descriptive, one
        // permissive - and splitting them would invite the next reader to use
        // whichever they found first.
        // Modul: SKILL TREE, 775 -> 746. The packet got SMALLER, which is not
        // a thing that has happened here before.
        //
        // Out: an unlock bitmask, a mana pair, four cooldowns and three
        // cast-result fields - 30 bytes running a mechanic measured at +90%
        // damage for clicking every three seconds. In: five branch levels, one
        // byte each. See SkillTreeRegistry.
        //
        // Modul: first-clear bosses, 746 -> 747. DefeatedRegionBossMask (1
        // byte) - the client draws a boss's health from the content tables and
        // had no way to know a boss it has never beaten is five times that.
        //
        // Modul: achievement toast, 747 -> 748. AchievementTierTotal (1 byte) -
        // achievements travel over REST and the client had no push signal at
        // all, so a tier could be crossed and nothing on screen would say so.
        //
        // Modul: skill tree rings 2 and 3, 748 -> 763. Ten boughs and five
        // crowns, one byte each. See SkillTreeRegistry for why the tree grew
        // rings at all - the flat version was an ordering, not a choice.
        //
        // Modul: respec gate, 763 -> 765. FreeRespecUsed and PaidRespecGrants.
        //
        // Modul: breeding aptitudes, 765 -> 769. Four bytes, the active
        // character's Strength/Skill/Endurance/Fortune.
        // Modul: the victory and death cards, 769 -> 799. Thirty bytes: a first
        // boss clear carries its monster, duration, gold and xp (4+4+8+8) plus
        // an edge tick, and a death carries its killer plus an edge tick.
        //
        // ON THE PACKET RATHER THAN BEHIND AN ENDPOINT, deliberately. Both are
        // shown once and dismissed, exactly like the offline summary above
        // them, and the alternative for something that small is a table, a
        // route and an acknowledgement round trip. The two TICK bytes are
        // edges, never values - the same contract OfflineSummaryTick set.
        // Modul: the hit effect, 799 -> 801. Two bytes: whether the last blow
        // crit, and which of the three weapon families threw it. This wire
        // carries no combat event at all - the client infers every hit from a
        // health difference - so without these two a crit looked exactly like
        // an ordinary swing and a wand looked exactly like a sword.
        //
        // Modul: honest health bars, 779 -> 787. Two ints, CurrentMonsterMaxHp
        // and PlayerMaxHp. NEITHER MAXIMUM WAS ON THIS WIRE, so the client
        // invented both: the monster's from a hand-copy of BossFirstClearRules
        // that predates First Blood softening the penalty, the player's from a
        // running high-water mark of the largest PlayerHp seen this session -
        // which a measured trace caught reading "2320 / 2320" while PlayerHp
        // was 3701. See StateUpdatePacket's note at the fields.
        //
        // NOTE FOR THE NEXT READER: the running total in the comments above
        // says 801 and the constant said 779, so this history has drifted from
        // the code somewhere before this entry. The constant is the truth -
        // Validate() checks it against Unsafe.SizeOf - and the deltas are still
        // the record of WHY the packet grew. Do not "fix" the arithmetic by
        // changing the constant.
        //
        // Modul: world boss armour, 787 -> 789. Two bytes:
        // WorldBossBrokenPlateMask and WorldBossWeakPlate. A player choosing
        // which plate to strike has to be able to see which are already broken,
        // or the choice is a slot machine rather than a decision.
        //
        // Modul: the world boss battle session, 789 -> 797. One long,
        // WorldBossSessionEndsEpoch. A player has 300 seconds from their first
        // strike to spend the rest, and until now nothing said so - the attack
        // simply stopped working and never explained itself.
        //
        // Modul: attribute points, 797 -> 801. One int,
        // UnspentAttributePoints. Levelling used to allocate STR/DEX/CON/LCK by
        // race with no say from the player, and the offline path forgot to do
        // even that - the only account past level 1 reached level 86 holding a
        // fresh registration's attributes. A level pays a pool now and the
        // player places it, so the screen has to be able to see the balance.
        //
        // Modul: warehouse overflow visibility, 801 -> 809. One long,
        // OfflineMaterialsLostToFullWarehouse - the village passive-production
        // clamps (window ceiling, then live warehouse room) discarded whatever
        // a full warehouse could not hold and told nobody; this is that amount.
        //
        // Modul: the battle session is gone, 809 -> 801 (task 36 Phase 2). The
        // owner dropped the 300-second session on 2026-09-24 and one strike a
        // day left nothing for it to fence, so WorldBossSessionEndsEpoch had
        // been 0 on every packet since. CommandResultCode 41 stays reserved.
        //
        // Modul: the offline cap, 801 -> 805 (task 45). One int,
        // OfflineCapSeconds - the EFFECTIVE cap including the Vodnik
        // extension, so the client's local "stop earning in 1 h" notification
        // reads the rule instead of copying it.
        //
        // Modul: personal records, 805 -> 819 (task 51). BestHit (int) plus
        // five ushort boss kill times. They change a few times a session, but
        // the "New record" toast is an edge on the stream, the same contract as
        // LastVictoryTick; REST would need a poll to notice.
        //
        // Modul: simulation speed removed, 819 -> 810 (owner, 2026-09-28).
        // AccumulatedTimeBankMs (long) and CurrentSimulationSpeedMultiplier
        // (byte) went with the Store's speed buttons and the bank they spent.
        //
        // Modul: Boss Ascension, 810 -> 811 (task 87). AscensionStep (1 byte),
        // the step armed on the live boss fight. The client cannot derive it: a
        // death, a reload or a change of activity ends an attempt silently.
        //
        // Modul: characters 2 and 3 at work, 811 -> 855 (2026-10-08). Per slot:
        // health, its maximum, the monster, its health and maximum, and the
        // job's progress - 22 bytes each. Fight and work as the PICKED
        // character needs the other two characters' bars on the stream.
        //
        // Modul: the seasonal event, 855 -> 863 (2026-10-09). EventCurrency
        // (uint), EventCurrencyEarnedToday (ushort), SeasonalEventId and
        // SeasonalEventPhase (a byte each). The balance changes on kills, so
        // it is stream state like Gold, not a REST poll.
        //
        // Modul: the seasonal boss, 863 -> 865 (2026-10-10). SeasonalBossTier
        // (the armed tier, so the combat screen can name The Cailleach) and
        // SeasonalBossClearedMask (so the ladder unlocks the moment a tier
        // falls), a byte each.
        // Modul: the skill tree's node levels left the stream, 865 -> 845
        // (2026-10-29, rework slice 2.1b): twenty bytes, now
        // GET /api/v1/skilltree/state.
        // Modul: the potion shelf, 845 -> 866 (2026-10-31, herbs and potions
        // step 3). The gathering slot's id and countdown (int each), three
        // shelves of item id and count (ushort each) and the auto-drink mask
        // (byte): 21 bytes. A drink changes them on the tick.
        // Modul: 866 -> 882 (2026-12-23). WalletGainGold and WalletGainDiamonds
        // (a long each): the header shows a reward the moment it is paid.
        public const int ExpectedStateUpdateSize = 882;
        public const int ExpectedAuthHandshakeSize = 530;

        // Modul: Full-Stack Social Layer, Part 3. 131 -> 139: Whisper
        // channel routing added TargetPlayerId (8 bytes, long).
        public const int ExpectedRequestChatMessageSize = 139;
        public const int ExpectedResponseChatMessageSize = 147;

        // Modul: Loot Event Feed. 30 bytes: PlayerId(8) + ItemId(4) +
        // Quantity(4) + MonsterId(4) + QualityTier(1) + DropKind(1) +
        // InstanceId(8). Was 22 until task 49 (2026-09-28) added InstanceId so
        // the loot list can wear the exact piece that dropped.
        // Deliberately nowhere near any other packet size on this wire, so
        // the size-based demultiplexing in both receive loops stays
        // unambiguous.
        public const int ExpectedResponseLootDropSize = 30;

        // Modul: Combat Event Feed. 26 bytes: PlayerId(8) + MonsterId(4) +
        // Amount(4) + MonsterHpAfter(4) + Sequence(4) + EventKind(1) +
        // Flags(1).
        //
        // Without Sequence it would be 22 and collide exactly with the loot
        // drop above as it was before task 49, which the binary receive loops - demultiplexing on length
        // alone - could not tell apart. The check below is what caught that.
        // Modul: 26 -> 27 (2026-10-29): Proc, the skill that fired (rework
        // slice 2.3). 27 collides with no other packet.
        public const int ExpectedResponseCombatEventSize = 27;

        public static void Validate()
        {
            int stateSize = Unsafe.SizeOf<StateUpdatePacket>();
            if (stateSize != ExpectedStateUpdateSize)
            {
                throw new InvalidOperationException($"StateUpdatePacket byte layout mismatch. Expected {ExpectedStateUpdateSize}, got {stateSize}.");
            }

            int commandSize = Unsafe.SizeOf<ClientCommandPacket>();
            if (commandSize != ExpectedClientCommandSize)
            {
                throw new InvalidOperationException($"ClientCommandPacket byte layout mismatch. Expected {ExpectedClientCommandSize}, got {commandSize}.");
            }

            int authSize = Unsafe.SizeOf<AuthHandshakePacket>();
            if (authSize != ExpectedAuthHandshakeSize)
            {
                throw new InvalidOperationException($"AuthHandshakePacket byte layout mismatch. Expected {ExpectedAuthHandshakeSize}, got {authSize}.");
            }

            int requestChatSize = Unsafe.SizeOf<RequestChatMessagePacket>();
            if (requestChatSize != ExpectedRequestChatMessageSize)
            {
                throw new InvalidOperationException($"RequestChatMessagePacket byte layout mismatch. Expected {ExpectedRequestChatMessageSize}, got {requestChatSize}.");
            }

            int responseChatSize = Unsafe.SizeOf<ResponseChatMessagePacket>();
            if (responseChatSize != ExpectedResponseChatMessageSize)
            {
                throw new InvalidOperationException($"ResponseChatMessagePacket byte layout mismatch. Expected {ExpectedResponseChatMessageSize}, got {responseChatSize}.");
            }

            int lootDropSize = Unsafe.SizeOf<ResponseLootDropPacket>();
            if (lootDropSize != ExpectedResponseLootDropSize)
            {
                throw new InvalidOperationException($"ResponseLootDropPacket byte layout mismatch. Expected {ExpectedResponseLootDropSize}, got {lootDropSize}.");
            }

            if (ExpectedResponseLootDropSize == ExpectedClientCommandSize || ExpectedResponseLootDropSize == ExpectedStateUpdateSize ||
                ExpectedResponseLootDropSize == ExpectedAuthHandshakeSize || ExpectedResponseLootDropSize == ExpectedRequestChatMessageSize ||
                ExpectedResponseLootDropSize == ExpectedResponseChatMessageSize)
            {
                throw new InvalidOperationException("Packet size collision detected - the WS receive loops on both sides distinguish inbound message types by exact byte size, so every packet type must have a unique size.");
            }

            int combatEventSize = Unsafe.SizeOf<ResponseCombatEventPacket>();
            if (combatEventSize != ExpectedResponseCombatEventSize)
            {
                throw new InvalidOperationException($"ResponseCombatEventPacket byte layout mismatch. Expected {ExpectedResponseCombatEventSize}, got {combatEventSize}.");
            }

            if (ExpectedResponseCombatEventSize == ExpectedClientCommandSize || ExpectedResponseCombatEventSize == ExpectedStateUpdateSize ||
                ExpectedResponseCombatEventSize == ExpectedAuthHandshakeSize || ExpectedResponseCombatEventSize == ExpectedRequestChatMessageSize ||
                ExpectedResponseCombatEventSize == ExpectedResponseChatMessageSize || ExpectedResponseCombatEventSize == ExpectedResponseLootDropSize)
            {
                throw new InvalidOperationException("Packet size collision detected - the WS receive loops on both sides distinguish inbound message types by exact byte size, so every packet type must have a unique size.");
            }

            if (ExpectedRequestChatMessageSize == ExpectedClientCommandSize || ExpectedRequestChatMessageSize == ExpectedStateUpdateSize || ExpectedRequestChatMessageSize == ExpectedAuthHandshakeSize ||
                ExpectedResponseChatMessageSize == ExpectedClientCommandSize || ExpectedResponseChatMessageSize == ExpectedStateUpdateSize || ExpectedResponseChatMessageSize == ExpectedAuthHandshakeSize ||
                ExpectedRequestChatMessageSize == ExpectedResponseChatMessageSize)
            {
                throw new InvalidOperationException("Packet size collision detected - the WS receive loops on both sides distinguish inbound message types by exact byte size, so every packet type must have a unique size.");
            }
        }
    }
}
