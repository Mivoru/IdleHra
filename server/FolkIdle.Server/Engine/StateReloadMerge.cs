namespace FolkIdle.Server.Engine
{
    // Modul: what a mid-session reload must NOT throw away, 2026-09-12.
    //
    // Every engine that writes the database out-of-band - AffixRerollEngine,
    // ForgeSplicingEngine, the market, the village, crafting - suspends the
    // player, does its work, and finishes by enqueuing ReloadState so the live
    // payload picks the change up. The drain then replaces the live payload with
    // one StateCheckpointManager.LoadPlayerState built from the database.
    //
    // That is right for everything the database holds and wrong for everything
    // it does not. The command result ring is the case that was reported: the
    // engine's answer to the command is written into the live payload's ring,
    // the player is suspended so no broadcast carries it, and then the reload
    // replaces the payload and the answer is gone. A reroll changed the affix,
    // took the gold, and said nothing - in a browser, for a single reroll, a
    // fifty-attempt run and an impossible stop condition alike.
    //
    // Deliberately narrow. The payload has a whole family of runtime-only
    // fields that this same reload also zeroes - the victory and death cards,
    // the offline summary, the live monster and its health, gathering progress -
    // and every one of them is a separate judgement about what a mid-command
    // reload should mean. They are recorded in
    // StateUpdatePacketFieldCoverageTests.RuntimeOnlyByDesign and in the
    // backlog; carrying them all over blind would be trading a known defect for
    // an unknown one. What is carried here is only what the command being
    // answered needs in order to be answerable - plus, since task 24
    // (2026-09-23), the in-flight activity of each slot whose character is
    // unchanged; see CarryLiveActivity for why that judgement came out "carry".
    public static class StateReloadMerge
    {
        /// <summary>
        /// Copies the live payload's runtime-only command feedback onto a
        /// freshly loaded payload, so the reload that follows a command does not
        /// erase the server's reply to it.
        ///
        /// The COUNTER matters as much as the slots. The client's
        /// CommandResultFeed holds a high-water mark of result ticks it has
        /// already shown and discards anything at or below it, so a counter that
        /// restarts at zero leaves every later result in the session below the
        /// mark - silence that looks exactly like a server with nothing to say.
        /// </summary>
        public static void CarryLiveOnlyFields(in TickStatePayload live, ref TickStatePayload reloaded)
        {
            // Modul: F1. A reload is the same connection's payload rebuilt
            // from the database; it stays that connection's.
            reloaded.OwnerSessionId = live.OwnerSessionId;

            reloaded.CommandResultSlot0 = live.CommandResultSlot0;
            reloaded.CommandResultSlot1 = live.CommandResultSlot1;
            reloaded.CommandResultSlot2 = live.CommandResultSlot2;
            reloaded.CommandResultSlot3 = live.CommandResultSlot3;
            reloaded.CommandResultRingWriteIndex = live.CommandResultRingWriteIndex;
            reloaded.CommandResultTickCounter = live.CommandResultTickCounter;

            // Modul: A FORGE VISIT KILLED THE PLAYER A SECOND TIME (run G,
            // 2026-11-24). LastDeathTick and LastVictoryTick are EDGES: the
            // client shows a card whenever the byte CHANGES. A reload put them
            // back to zero, which is a change, so the first reroll, equip or
            // upgrade after a death raised the death card again - naming
            // monster 0, with the death sound. The bots logged it 23 times in
            // one week as "died to monster 0". The inverse loses a real card:
            // a death answered by a reload before the next broadcast was never
            // reported at all. The edges belong to the connection, like the
            // result ring above, so they cross a rebirth too.
            reloaded.LastDeathTick = live.LastDeathTick;
            reloaded.LastDeathMonsterId = live.LastDeathMonsterId;
            reloaded.LastVictoryTick = live.LastVictoryTick;
            reloaded.LastVictoryMonsterId = live.LastVictoryMonsterId;
            reloaded.LastVictoryDurationSeconds = live.LastVictoryDurationSeconds;
            reloaded.LastVictoryGold = live.LastVictoryGold;
            reloaded.LastVictoryXp = live.LastVictoryXp;

            // What the header has announced, and may still be about to, is the
            // connection's too: the client shows how far these rose.
            reloaded.WalletGainGold = live.WalletGainGold;
            reloaded.WalletGainDiamonds = live.WalletGainDiamonds;

            // Modul: A REBIRTH CARRIES NOTHING OF THE OLD LIFE BUT ITS
            // BOOKKEEPING (task 88). The flushes in flight and the epoch are
            // facts about the writer, not the character, so they cross. The
            // fight does not - a level-1 character set down in the middle of a
            // region-5 one dies on the next tick - and neither does any coin or
            // village delta still owed: it was earned by a life whose gold the
            // reset has just zeroed.
            if (live.RebirthPending)
            {
                reloaded.FlushesInFlight = live.FlushesInFlight;
                reloaded.GoldHandedToWriter = live.GoldHandedToWriter;
                reloaded.DiamondsHandedToWriter = live.DiamondsHandedToWriter;
                if (live.LogicEpochCounter > reloaded.LogicEpochCounter)
                {
                    reloaded.LogicEpochCounter = live.LogicEpochCounter;
                }
                return;
            }

            CarryCheckpointBookkeeping(in live, ref reloaded);
            CarryLiveActivity(in live, ref reloaded);
        }

        /// <summary>
        /// Modul: CHECKPOINTS OFF THE TICK THREAD (task 43). The reload flush
        /// used to commit synchronously, so the live payload had nothing in
        /// flight and nothing owed by the time its replacement was built. Now
        /// flushes finish on CheckpointWriter and report back later, so three
        /// things on the live payload belong to no table and must survive the
        /// swap:
        /// - FlushesInFlight: acks for those flushes are still coming, and each
        ///   one decrements it;
        /// - the epoch, which may only go up (the loaded row already counts
        ///   every committed flush, so the live one is at most equal);
        /// - RedisPendingGoldDelta: coins earned since the last request, or
        ///   handed back by a failed flush's ack. They are in no row the reload
        ///   read, so they are added to the balance as well as carried as
        ///   still owed - otherwise the next flush would bank coins the screen
        ///   never showed, or the reload would drop them outright.
        /// </summary>
        private static void CarryCheckpointBookkeeping(in TickStatePayload live, ref TickStatePayload reloaded)
        {
            reloaded.FlushesInFlight = live.FlushesInFlight;
            if (live.LogicEpochCounter > reloaded.LogicEpochCounter)
            {
                reloaded.LogicEpochCounter = live.LogicEpochCounter;
            }
            // Modul: THE ROW IS NOT THE WHOLE BALANCE (2026-12-23). Coins earned
            // while the reload read the rows are in Redis or on a newer checkpoint.
            // The marks say how many; see TickStatePayload.GoldHandedToRedis.
            long goldElsewhere = Domain.Shared.WalletTickCoordinator.NotInTheRow(in live,
                reloaded.GoldMarkUnknown ? live.GoldHandedToRedis : reloaded.GoldHandedToRedis, reloaded.GoldHandedToWriter);
            // GoldLedger: carried coins, not new income - their tally is
            // carried just below.
            reloaded.RedisPendingGoldDelta += live.RedisPendingGoldDelta;
            reloaded.AddGold(live.RedisPendingGoldDelta + goldElsewhere);
            long diamondsElsewhere = live.DiamondsHandedToWriter - reloaded.DiamondsHandedToWriter;
            reloaded.GoldHandedToRedis = live.GoldHandedToRedis;
            reloaded.GoldHandedToWriter = live.GoldHandedToWriter;
            reloaded.DiamondsHandedToWriter = live.DiamondsHandedToWriter;
            // Task 79: the income tally is in no row either (the reload flush
            // took what it had; this is what arrived since, or came back).
            reloaded.PendingGoldIncome.Add(in live.PendingGoldIncome);
            // Weapon Mastery's kills, on the same terms.
            reloaded.PendingWeaponKills.Add(in live.PendingWeaponKills);

            // Village production not yet banked (Redis down, or handed back by
            // a failed flush's ack) is in no row the reload read either: carry
            // it as still owed AND onto the stock the tick caps against and the
            // screen shows, exactly as the gold delta is added to the balance.
            reloaded.PendingWoodDelta += live.PendingWoodDelta;
            reloaded.CachedWoodStock += live.PendingWoodDelta;
            // Unbanked diamond drops: in no row the reload read, so owed AND shown.
            if (live.PendingDiamondDelta + diamondsElsewhere != 0L)
            {
                reloaded.PendingDiamondDelta += live.PendingDiamondDelta;
                reloaded.SetPremiumCurrency((int)System.Math.Clamp((long)reloaded.PremiumCurrency + live.PendingDiamondDelta + diamondsElsewhere, 0L, int.MaxValue));
            }
            if (live.WalletReadSequence > reloaded.WalletReadSequence)
            {
                // A wallet read made after this load has already been applied.
                reloaded.WalletReadSequence = live.WalletReadSequence;
                // GoldLedger: display only - the live balance, kept.
                reloaded.AddGold(live.CurrentGold - reloaded.CurrentGold);
                reloaded.SetPremiumCurrency(live.PremiumCurrency);
            }
            reloaded.PendingStoneDelta += live.PendingStoneDelta;
            reloaded.CachedStoneStock += live.PendingStoneDelta;
            reloaded.PendingIronDelta += live.PendingIronDelta;
            reloaded.CachedIronOreStock += live.PendingIronDelta;

            // Modul: EVERY RELOAD THREW AWAY UP TO A MINUTE OF THE VILLAGE
            // (2026-11-25). The Lumberjack's and the Mine's output waits on
            // the payload and is handed to VillageProductionQueue once every
            // 600 ticks. No table holds it and no flush writes it, so a reload
            // dropped what was waiting AND restarted the minute: a player who
            // reached any reload - a reroll, an equip, a claim - more often
            // than once a minute was paid nothing at all while online. The
            // fractions of the Town Hall's gold went the same way.
            reloaded.LumberjackProductionAccumulator = live.LumberjackProductionAccumulator;
            reloaded.MineProductionAccumulator = live.MineProductionAccumulator;
            reloaded.VillageLogUnitsProduced = live.VillageLogUnitsProduced;
            reloaded.VillageOreUnitsProduced = live.VillageOreUnitsProduced;
            reloaded.PendingVillageLog = live.PendingVillageLog;
            reloaded.PendingVillageRareLog = live.PendingVillageRareLog;
            reloaded.PendingVillageOre = live.PendingVillageOre;
            reloaded.PendingVillageRareOre = live.PendingVillageRareOre;
            reloaded.VillageProductionTicksSinceGrant = live.VillageProductionTicksSinceGrant;
            reloaded.TownHallGoldAccumulator = live.TownHallGoldAccumulator;
        }

        /// <summary>
        /// Modul: A MARKET LISTING ENDED THE FIGHT (task 24, 2026-09-23).
        ///
        /// The single-character ChangeActivity path (TargetGuid empty) and the
        /// death reset change ActiveActivityId in memory only, and no flush
        /// writes it to the characters row LoadPlayerState reads it from. So
        /// every ReloadState put a fighting or gathering player back on whatever
        /// the row last said - usually idle - with a fresh monster and a full
        /// health bar. SustainedLoadTests measured 40 of 40 sessions landing
        /// nothing when each touched the market every few seconds; it needs no
        /// load, one player and one listing will do it.
        ///
        /// Carried per slot, and ONLY while the same character still holds that
        /// slot. The Hall of Ancestors rewrites slot membership out-of-band and
        /// benches the displaced character idle before its reload; carrying by
        /// slot position alone would put the benched character's fight onto
        /// whoever replaced it. It is also why this is not a write-back in the
        /// flush: the flush runs before that reload, and would write the stale
        /// activity over the bench reset the Hall had just committed.
        ///
        /// Equipment is deliberately NOT carried - a reload is how a fresh
        /// equip reaches the live session. Only what exists in memory and in no
        /// table: the activity, its progress, the monster and the health bar,
        /// which also stops a market listing from being a free full heal.
        /// </summary>
        private static void CarryLiveActivity(in TickStatePayload live, ref TickStatePayload reloaded)
        {
            if (live.Slot1_CharacterId != System.Guid.Empty && live.Slot1_CharacterId == reloaded.Slot1_CharacterId)
            {
                reloaded.ActiveActivityId = live.ActiveActivityId;
                reloaded.CurrentProgressTicks = live.CurrentProgressTicks;
                reloaded.RequiredProgressTicks = live.RequiredProgressTicks;
                reloaded.CurrentMonsterId = live.CurrentMonsterId;
                reloaded.CurrentMonsterHp = live.CurrentMonsterHp;
                reloaded.PlayerHp = live.PlayerHp;
                reloaded.CachedEffectiveMaxHp = live.CachedEffectiveMaxHp;
                reloaded.RestedHpPending = live.RestedHpPending;
                reloaded.CombatTargetTickAccumulator = live.CombatTargetTickAccumulator;
                reloaded.TargetStatusEffectBitmask = live.TargetStatusEffectBitmask;
                reloaded.SunderStacks = live.SunderStacks;
                reloaded.KillStreak = live.KillStreak;
                reloaded.BleedSecondsLeft = live.BleedSecondsLeft;
                reloaded.BleedMilliPool = live.BleedMilliPool;
                reloaded.GatheringProgressTicks = live.GatheringProgressTicks;
                reloaded.HarvestLoopCount = live.HarvestLoopCount;
                reloaded.ActivityHaltReason = live.ActivityHaltReason;
                reloaded.OrderReturnMonsterId = live.OrderReturnMonsterId;
                reloaded.OrderFishingTicks = live.OrderFishingTicks;

                // The fight's counters (2026-11-25). In no table either, so a
                // reload reset Golden Fleece's hundred kills to nothing, and
                // also handed out a fresh Last Stand, an instant bite and a
                // boss "fought without eating" after a meal.
                reloaded.KillsSinceFleece = live.KillsSinceFleece;
                reloaded.LastStandCooldownRemaining = live.LastStandCooldownRemaining;
                reloaded.AutoEatCooldownTicks = live.AutoEatCooldownTicks;
                reloaded.AteThisFight = live.AteThisFight;
                reloaded.RationTicksSinceMeal = live.RationTicksSinceMeal;
                reloaded.Hungry = live.Hungry;
                reloaded.WarSwingCount = live.WarSwingCount;
                reloaded.WarHitCount = live.WarHitCount;

                // Modul: A FUSION ENDED THE ASCENSION ATTEMPT (run E2,
                // 2026-11-24). The armed step and the seasonal boss tier are
                // runtime-only like the fight above, so every reload zeroed
                // them while the fight itself was carried: the character went
                // on hitting the boss at its plain strength and the kill
                // cleared nothing. Bots that fused, equipped or upgraded right
                // after Start failed 63 steps in a week with no death and no
                // halt; a player who starts a step and then rerolls or opens
                // the Forge got the same silent nothing. The attempt is pinned
                // to its character (AscensionCharacterId), so it crosses only
                // with the fight it belongs to.
                reloaded.AscensionStep = live.AscensionStep;
                reloaded.AscensionRegion = live.AscensionRegion;
                reloaded.AscensionCharacterId = live.AscensionCharacterId;
                reloaded.AscensionWardQuarters = live.AscensionWardQuarters;
                reloaded.AscensionWardUntilTenths = live.AscensionWardUntilTenths;
                reloaded.AscensionPendingResult = live.AscensionPendingResult;
                reloaded.SeasonalBossTier = live.SeasonalBossTier;
                reloaded.SeasonalBossCharacterId = live.SeasonalBossCharacterId;
                reloaded.SeasonalBossReturnActivityId = live.SeasonalBossReturnActivityId;
            }

            if (live.Slot2_CharacterId != System.Guid.Empty && live.Slot2_CharacterId == reloaded.Slot2_CharacterId)
            {
                CarrySlot(in live.Slot2Activity, ref reloaded.Slot2Activity);
            }

            if (live.Slot3_CharacterId != System.Guid.Empty && live.Slot3_CharacterId == reloaded.Slot3_CharacterId)
            {
                CarrySlot(in live.Slot3Activity, ref reloaded.Slot3Activity);
            }
        }

        private static void CarrySlot(in CharacterActivityState live, ref CharacterActivityState reloaded)
        {
            reloaded.ActiveActivityId = live.ActiveActivityId;
            reloaded.CurrentProgressTicks = live.CurrentProgressTicks;
            reloaded.RequiredProgressTicks = live.RequiredProgressTicks;
            reloaded.CurrentMonsterId = live.CurrentMonsterId;
            reloaded.CurrentMonsterHp = live.CurrentMonsterHp;
            reloaded.PlayerHp = live.PlayerHp;
            reloaded.CachedEffectiveMaxHp = live.CachedEffectiveMaxHp;
            reloaded.RestedHpPending = live.RestedHpPending;
            reloaded.CombatTargetTickAccumulator = live.CombatTargetTickAccumulator;
            reloaded.SunderStacks = live.SunderStacks;
            reloaded.KillStreak = live.KillStreak;
            reloaded.BleedSecondsLeft = live.BleedSecondsLeft;
            reloaded.BleedMilliPool = live.BleedMilliPool;
            reloaded.TargetStatusEffectBitmask = live.TargetStatusEffectBitmask;
            reloaded.GatheringProgressTicks = live.GatheringProgressTicks;
            reloaded.HarvestLoopCount = live.HarvestLoopCount;
            reloaded.ActivityHaltReason = live.ActivityHaltReason;
            reloaded.OrderReturnMonsterId = live.OrderReturnMonsterId;
            reloaded.OrderFishingTicks = live.OrderFishingTicks;
        }
    }
}
