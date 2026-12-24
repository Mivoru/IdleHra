using System;
using System.Collections.Concurrent;
using System.Data;
using System.Linq;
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
    public struct KillEvent
    {
        public long PlayerId;
        public int MonsterId;
        public int RaceId;
        public long GainedXp;

        // Modul: how many kills this event carries. ZERO MEANS ONE, the same
        // convention as CombatLootDropRequest.Kills, so every live-tick site
        // that builds a KillEvent without naming it still counts one kill. The
        // offline catch-up sends its whole window as ONE event (owner rule
        // 2026-09-30: offline codex progress equals online), rather than
        // thousands of rows through a queue whose batches are lost whole on a
        // failed commit. GainedXp is then the window's total, not one kill's.
        public int Kills;
    }

    public class CodexEngine
    {
        public static readonly ConcurrentQueue<KillEvent> KillEventQueue = new();
        
        private readonly IServiceProvider _serviceProvider;
        private readonly PlayerSessionRegistry _playerRegistry;
        private CancellationTokenSource _cts = new();

        public CodexEngine(IServiceProvider serviceProvider, PlayerSessionRegistry playerRegistry)
        {
            _serviceProvider = serviceProvider;
            _playerRegistry = playerRegistry;
        }

        public void StartCron()
        {
            _cts = new CancellationTokenSource();
            Task.Run(() => ExecuteAsync(_cts.Token));
        }

        // Level = KillCount / 10: linear per-monster codex mastery curve, uncapped.
        public const int KillsPerLevel = 10;

        internal static int CalculateLevelFromKillCount(int killCount)
        {
            return killCount / KillsPerLevel;
        }

        // Modul 13: XP required for a Race Mastery record currently at
        // 'currentLevel' to reach currentLevel+1. Single source of truth shared
        // by the level-up loop below and the /api/v1/mastery/snapshot endpoint.
        public static long GetRaceMasteryRequiredXp(int currentLevel)
        {
            return (long)(500 * currentLevel * System.Math.Pow(1.32, currentLevel));
        }

        /// <summary>
        /// The most the codex may multiply a harvest or a material drop by.
        ///
        /// Modul: IT WAS 71.9x ON THE LIVE ACCOUNT, 2026-09-06.
        ///
        /// This multiplier is the ROLL COUNT for gathering (SimulationEngine's
        /// gathering block), for combat material drops, and for the offline
        /// catch-up's projection. +0.5% per codex level reads as a small
        /// flourish; a codex level is ten kills of one monster and nothing
        /// bounded the sum, so the account that reported 2.3 million logs had
        /// 14,178 codex levels and every harvest paid out SEVENTY-TWO times.
        ///
        /// Measured against what the game actually charges: every village
        /// upgrade in the game costs about 24,000 units of material and every
        /// recipe in the crafting tree about 384,000. That account was earning
        /// half a million an hour PER CHARACTER - the entire sink of the game,
        /// twice over, in an hour. The runaway was never the axe.
        ///
        /// 2.0x keeps the codex worth filling (it doubles, which is a real
        /// reward) and reaches its ceiling at 200 codex levels - about two
        /// thousand kills, which is a region's worth of play rather than a
        /// rounding error. The cap is on the MULTIPLIER, not on the codex: kill
        /// counts and codex levels are untouched.
        ///
        /// A HARD CAP HERE AND A CURVE FOR DAMAGE, deliberately. This one is a
        /// roll count feeding an economy whose sinks are FIXED - every recipe in
        /// the game costs 383,553 units and no amount of play raises that - so a
        /// ceiling is the honest shape. DamageMultiplierFor feeds a monster
        /// ladder that keeps climbing, so it diminishes instead of stopping.
        ///
        /// See docs/gathering_balance_2026_09_06.md for the tables.
        /// </summary>
        public const float MaxYieldMultiplier = 2.0f;

        internal static async Task<(float YieldMultiplier, float DamageMultiplier)> CalculateActiveMultipliersAsync(long playerId, FolkIdleDbContext db)
        {
            int levelSum = await db.MonsterCodexEntries
                .Where(c => c.PlayerId == playerId)
                .SumAsync(c => c.Level);

            return (YieldMultiplierFor(levelSum), DamageMultiplierFor(levelSum));
        }

        /// <summary>What the codex multiplies a harvest's rolls by, up to <see cref="MaxYieldMultiplier"/>.</summary>
        public static float YieldMultiplierFor(int codexLevelSum)
        {
            if (codexLevelSum <= 0) return 1.0f;
            return Math.Min(MaxYieldMultiplier, 1.0f + (codexLevelSum * 0.005f));
        }

        /// <summary>
        /// How hard the codex makes a player hit, as a multiplier on every
        /// connecting swing.
        ///
        /// Modul: IT WAS 142x, AND IT WAS THE WHOLE OF COMBAT, 2026-09-06.
        ///
        /// `1 + 0.01 * levelSum`, linear and uncapped, against a level sum with
        /// no ceiling - a codex level is ten kills of one monster. On the
        /// reporting account that is 14,178 levels and **142.8x**, so a raw
        /// swing of about 690 landed as 73,500 and did the same 73,500 to every
        /// monster in the game. Gear, affixes, set bonuses and the entire
        /// fourteen-tier rarity ladder - which had just been rebuilt to be worth
        /// a whole region step - were together contributing **0.7%** of the
        /// player's damage. Nothing else in combat could be felt underneath it.
        ///
        /// A CURVE, NOT A CEILING, chosen deliberately over a hard cap: unlike
        /// the yield multiplier beside it, this one does not feed an economy
        /// with fixed sinks. It feeds a monster ladder that keeps climbing, so
        /// a player who has killed a hundred thousand monsters should keep
        /// getting stronger - just not geometrically faster than the ladder.
        ///
        ///   level sum      10     100     500   2,000   14,178   50,000
        ///   old           1.1x    2.0x    6.0x   21.0x   142.8x   501.0x
        ///   new          1.13x   1.40x   1.89x   2.79x    5.76x    9.94x
        ///
        /// Square root, the same shape as the gathering mastery curve, and for
        /// the same reason: the first codex levels are worth MORE than they were
        /// (a first level pays 4% against 1%) and the top is bounded in
        /// practice without ever being closed.
        ///
        /// 5.76x at the live account's level sum is deliberate and was picked
        /// from the fight it produces, not from the shape: at that multiplier
        /// Malakor takes about seventy seconds and a region-4 regular about
        /// three - a boss fight and a skirmish, where both used to be one swing.
        /// Rarity, armour and dodge are all legible again underneath it.
        /// </summary>
        public const float DamagePctPerRootLevel = 4.0f;

        public static float DamageMultiplierFor(int codexLevelSum)
        {
            if (codexLevelSum <= 0) return 1.0f;
            return 1.0f + (DamagePctPerRootLevel / 100f) * (float)Math.Sqrt(codexLevelSum);
        }

        public static async Task RecalculateAndSyncMultipliersAsync(long playerId, FolkIdleDbContext db, PlayerSessionRegistry registry)
        {
            (float yieldMultiplier, float damageMultiplier) = await CalculateActiveMultipliersAsync(playerId, db);

            registry.CodexMultiplierUpdateQueue.Enqueue(new CodexMultiplierUpdateNotification
            {
                PlayerId = playerId,
                YieldMultiplier = yieldMultiplier,
                DamageMultiplier = damageMultiplier
            });
        }

        // Modul: ONE THROW USED TO END THE CODEX FOR THE WHOLE PROCESS.
        //
        // The cycle below had an inner try, but it began AFTER the three calls
        // that acquire a database connection - CreateScope,
        // GetRequiredService<FolkIdleDbContext> and BeginTransactionAsync. Any
        // of those could throw straight through this loop, out of StartCron's
        // bare Task.Run, and end the worker: no log, no restart, no other
        // symptom, with kills piling up in KillEventQueue for the rest of the
        // process's life. That is exactly how CombatLootEngine lost its drain
        // and took every equipment drop on the live server with it - production
        // runs against Supabase's session pooler, which refuses the sixteenth
        // client outright, and a refused connection lands on whichever
        // operation happened to ask for one.
        //
        // The blast radius here is quieter than loot's and just as total: no
        // codex level, no yield or damage multiplier, no race unlock and no
        // region-completion flag would ever be granted again, while kills, XP
        // and drops all carried on looking healthy.
        //
        // The rollback in the inner catch is inside this guard too - rolling
        // back over a connection that has just failed throws again, and that
        // second throw escaped the catch that was handling the first.
        private async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(5000, stoppingToken);
                    await ProcessKillBatchAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    // Shutdown, not a fault - the one clean way out of the loop.
                    return;
                }
                catch (Exception ex)
                {
                    // Modul: the delay is INSIDE the try, so a failure that
                    // repeats cannot spin - the next cycle still waits its five
                    // seconds before asking for a connection again.
                    Console.WriteLine($"Codex worker cycle failed; the loop continues: {ex.Message}");
                }
            }
        }

        // Modul: A LOST RACE NO LONGER LOSES THE BATCH (audit 2026-11-02). The
        // kills are dequeued before the transaction opens, so a batch that
        // fails is gone - and one batch is every player's kills for five
        // seconds. What rides on it is durable: the codex counts that
        // LoadPlayerState derives DefeatedRegionBossMask and the unlocked
        // regions from, the first-clear trophy and chest, race unlocks. A
        // Serializable conflict (40001) is an ordinary outcome for it, so the
        // persist is retried a bounded number of times (TransientDbConflict);
        // anything else is still dropped, with a count in the log, so a batch
        // that always fails cannot spin. The post-commit work runs once,
        // outside the retry - re-running it after a commit would count every
        // kill twice.
        internal async Task ProcessKillBatchAsync(CancellationToken stoppingToken)
        {
            var killsToProcess = new System.Collections.Generic.List<KillEvent>();
            while (KillEventQueue.TryDequeue(out var killEvent))
            {
                killsToProcess.Add(killEvent);
            }

            if (killsToProcess.Count == 0) return;

            KillBatchOutcome outcome;
            try
            {
                outcome = await TransientDbConflict.RetryAsync(() => PersistKillBatchAsync(killsToProcess, stoppingToken));
            }
            catch (Exception ex) when (!(ex is OperationCanceledException && stoppingToken.IsCancellationRequested))
            {
                Console.WriteLine($"Failed to process Codex entries - {killsToProcess.Count} kill event(s) dropped: {ex.Message}");
                return;
            }

            using var scope = _serviceProvider.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await PublishKillBatchAsync(killsToProcess, outcome, dbContext, stoppingToken);
        }

        /// <summary>What a committed kill batch has to tell the tick and the client.</summary>
        internal sealed class KillBatchOutcome
        {
            public System.Collections.Generic.HashSet<long> CodexLeveledUpPlayerIds { get; } = new();
            public System.Collections.Generic.Dictionary<long, int> NewRegionFlagsByPlayer { get; } = new();
            public System.Collections.Generic.List<RaceUnlockNotification> RaceUnlocks { get; } = new();
            public System.Collections.Generic.List<MasteryUpdateNotification> MasteryLevelUps { get; } = new();
        }

        /// <summary>
        /// One attempt at a kill batch: its own scope and transaction, and
        /// nothing outside the database before the commit, so a rerun after a
        /// conflict starts from what is committed.
        /// </summary>
        internal async Task<KillBatchOutcome> PersistKillBatchAsync(System.Collections.Generic.List<KillEvent> killsToProcess, CancellationToken stoppingToken)
        {
            var outcome = new KillBatchOutcome();
            using var scope = _serviceProvider.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();

            await using var transaction = await dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, stoppingToken);
            {
                var playerIds = killsToProcess.Select(k => k.PlayerId).Distinct().ToList();

                var codexEntries = await dbContext.MonsterCodexEntries
                    .Where(c => playerIds.Contains(c.PlayerId))
                    .ToDictionaryAsync(c => new { c.PlayerId, c.MonsterId }, stoppingToken);

                var masteries = await dbContext.PlayerRaceMasteries
                    .Where(m => playerIds.Contains(m.PlayerId))
                    .ToDictionaryAsync(m => new { m.PlayerId, m.RaceId }, stoppingToken);

                var codexLeveledUpPlayerIds = outcome.CodexLeveledUpPlayerIds;

                // Modul: race unlocks. A region boss's FIRST kill unlocks a
                // playable race. Detected here rather than in the combat
                // tick because this is the one place that already knows
                // whether a monster had ever been killed before - the codex
                // entry's prior KillCount. Recording it in the tick would
                // mean either a second per-kill DB read on the hot path or a
                // duplicate first-kill ledger.
                var newlyUnlockedRaces = new System.Collections.Generic.List<(long PlayerId, byte RaceId, int MonsterId)>();
                // Modul: race unlock feedback. Staged before the commit,
                // published after it - see the enqueue site below.
                var pendingUnlockNotifications = outcome.RaceUnlocks;

                foreach (var group in killsToProcess.GroupBy(k => new { k.PlayerId, k.MonsterId }))
                {
                    var key = new { group.Key.PlayerId, group.Key.MonsterId };
                    int kills = group.Sum(k => k.Kills > 0 ? k.Kills : 1);

                    // Captured BEFORE the increment below: a boss whose
                    // codex entry did not exist, or existed at zero, has
                    // never been killed by this player.
                    byte raceUnlockedByThisMonster = RaceUnlockRegistry.GetRaceUnlockedByBoss(key.MonsterId);
                    bool firstKillOfThisMonster =
                        !codexEntries.TryGetValue(key, out var priorEntry) || priorEntry.KillCount == 0;

                    if (raceUnlockedByThisMonster != 0 && firstKillOfThisMonster)
                    {
                        newlyUnlockedRaces.Add((key.PlayerId, raceUnlockedByThisMonster, key.MonsterId));
                    }

                    // Modul: THE FIRST-CLEAR TROPHY, 2026-09-12. One Demonic
                    // piece of the boss's own gear, once per region boss, ever.
                    //
                    // Granted HERE for the same reason the race unlock above is:
                    // this is the one place that already knows whether a monster
                    // had ever been killed before, and it knows it from a durable
                    // row inside the transaction that changes it. The payload's
                    // DefeatedRegionBossMask would have been the easy signal and
                    // the wrong one - it is a cache a reconnecting session
                    // re-presents, so granting from it pays a trophy per relogin.
                    //
                    // Written as a row in THIS transaction rather than handed to
                    // the loot worker: a queue can lose the grant if the process
                    // dies between the commit and the drain, and a trophy you can
                    // only earn once is not something to make best-effort.
                    if (firstKillOfThisMonster
                        && Domain.Combat.BossFirstClearTrophy.TryChooseItemId(
                            key.MonsterId, System.Random.Shared.Next(), out int trophyItemId))
                    {
                        int trophyRegion = ContentRegistry.GetMonsterRegionTier(key.MonsterId);
                        string trophyBaseId = ContentRegistry.GetItemBaseId(trophyItemId);

                        var trophy = new Models.EquipmentInstance
                        {
                            PlayerId = key.PlayerId,
                            BaseItemId = trophyBaseId,
                            QualityTier = Domain.Combat.BossFirstClearTrophy.QualityTier,
                            AffixPayload = Domain.Combat.BossFirstClearTrophy.BuildAffixPayload(trophyItemId, trophyRegion),
                            IsAffixLocked = false
                        };
                        dbContext.EquipmentInstances.Add(trophy);

                        // Modul: the drop record (task 26). A trophy is always
                        // notable - it is the one Demonic a player is given
                        // rather than rolls, and must not be mistaken for a drop.
                        await DropRecord.RecordOneAsync(dbContext, key.PlayerId, DropSource.FirstClearTrophy, trophyRegion,
                            trophy, trophyBaseId, trophy.QualityTier, trophy.QualityTier, alwaysNotable: true);

                        Console.WriteLine(
                            $"First-clear trophy: player {key.PlayerId} earned a Demonic {trophyBaseId} for beating monster {key.MonsterId}.");

                        // Loot chests (owner L1, 2026-10-30): the first clear also
                        // pays a chest, staged in this same transaction for the
                        // trophy's reason - once ever, never a lost grant.
                        Domain.Economy.LootChestEngine.Stage(dbContext, key.PlayerId,
                            Domain.Economy.LootChestEngine.BossFirstClearChest(trophyRegion), trophyRegion,
                            Domain.Economy.LootChestSource.BossFirstClear, GameClock.UtcNow);
                    }

                    if (codexEntries.TryGetValue(key, out var entry))
                    {
                        entry.KillCount += kills;
                    }
                    else
                    {
                        entry = new MonsterCodexEntry
                        {
                            PlayerId = key.PlayerId,
                            MonsterId = key.MonsterId,
                            KillCount = kills,
                            FirstDrawnRarity = 1
                        };
                        dbContext.MonsterCodexEntries.Add(entry);
                        codexEntries[key] = entry;
                    }

                    int newLevel = CalculateLevelFromKillCount(entry.KillCount);
                    if (newLevel > entry.Level)
                    {
                        entry.Level = newLevel;
                        codexLeveledUpPlayerIds.Add(key.PlayerId);
                    }
                }

                // Modul 13.4.3: region completion check, by the same
                // RegionCompletionRules StateCheckpointManager.LoadPlayerState
                // uses for the login-time CompletedAreaFlags recompute. Only newly-completed
                // regions (not already in PlayerRegionCompletions) grant the
                // permanent +1% Luck via CompletedAreaFlags; already-completed
                // regions are skipped so the bonus is never re-granted.
                var existingCompletions = await dbContext.PlayerRegionCompletions
                    .Where(r => playerIds.Contains(r.PlayerId))
                    .Select(r => new { r.PlayerId, r.RegionId })
                    .ToListAsync(stoppingToken);
                var existingCompletionSet = new System.Collections.Generic.HashSet<(long PlayerId, int RegionId)>(
                    existingCompletions.Select(e => (e.PlayerId, e.RegionId)));

                var newRegionFlagsByPlayer = outcome.NewRegionFlagsByPlayer;

                // Modul: task 26 (H5) - the five canonical regions, 1,000 kills
                // of each regular and 100 of the boss, by RegionCompletionRules.
                // This loop used to group by GetMonsterRegionTier and so
                // demanded kills of legacy monsters nobody can fight.
                foreach (long touchedPlayerId in playerIds)
                {
                    for (int region = 1; region <= ContentRegistry.LocationCount; region++)
                    {
                        if (existingCompletionSet.Contains((touchedPlayerId, region))) continue;

                        long regionPlayerId = touchedPlayerId;
                        bool allKilled = RegionCompletionRules.IsComplete(region, monsterId =>
                            codexEntries.TryGetValue(new { PlayerId = regionPlayerId, MonsterId = monsterId }, out var regionEntry)
                                ? regionEntry.KillCount
                                : 0);

                        if (!allKilled) continue;

                        dbContext.PlayerRegionCompletions.Add(new PlayerRegionCompletion
                        {
                            PlayerId = touchedPlayerId,
                            RegionId = region,
                            CompletedAtEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds()
                        });

                        newRegionFlagsByPlayer.TryGetValue(touchedPlayerId, out int existingFlags);
                        newRegionFlagsByPlayer[touchedPlayerId] = existingFlags | (1 << region);
                    }
                }

                // Modul: race unlocks. Persist the milestone and hand the
                // player an actual character of the race - an "unlock" that
                // grants nothing playable is just a line in a menu, and
                // there is no other way to obtain a non-Human character:
                // accounts are created Human and BreedingEngine refuses
                // cross-race pairs.
                if (newlyUnlockedRaces.Count > 0)
                {
                    long unlockEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds();

                    var unlockPlayerIds = newlyUnlockedRaces.Select(u => u.PlayerId).Distinct().ToList();
                    var alreadyUnlocked = await dbContext.PlayerRaceUnlocks
                        .Where(u => unlockPlayerIds.Contains(u.PlayerId))
                        .Select(u => new { u.PlayerId, u.RaceId })
                        .ToListAsync(stoppingToken);
                    var alreadyUnlockedSet = new System.Collections.Generic.HashSet<(long, int)>(
                        alreadyUnlocked.Select(u => (u.PlayerId, u.RaceId)));
                    // F5: who signs a new blood's arrival - the Head of each
                    // player's life now, or the founder when none is named.
                    var signers = await dbContext.PlayerRecords.AsNoTracking()
                        .Where(p => unlockPlayerIds.Contains(p.Id))
                        .Select(p => new { p.Id, Head = p.HeadCharacterId ?? p.PlayerGuid, p.RebirthCount })
                        .ToDictionaryAsync(p => p.Id, stoppingToken);
                    // A duplicate key would fail this whole codex batch, so a
                    // blood already signed (an unlock row lost and replayed) is
                    // skipped here rather than left to the unique index.
                    short newBloodKind = (short)ChronicleEventKind.NewBlood;
                    var signedBlood = (await dbContext.FamilyChronicleEvents.AsNoTracking()
                            .Where(e => unlockPlayerIds.Contains(e.PlayerId) && e.Kind == newBloodKind)
                            .Select(e => new { e.PlayerId, e.Value })
                            .ToListAsync(stoppingToken))
                        .Select(e => (e.PlayerId, e.Value ?? 0)).ToHashSet();

                    for (int i = 0; i < newlyUnlockedRaces.Count; i++)
                    {
                        (long unlockPlayerId, byte unlockRaceId, int unlockMonsterId) = newlyUnlockedRaces[i];

                        // The codex-entry probe above says "never killed
                        // before"; this says "never unlocked before". They
                        // can disagree if a codex row was ever pruned, and
                        // the composite primary key would throw on the
                        // duplicate rather than silently skipping.
                        if (!alreadyUnlockedSet.Add((unlockPlayerId, unlockRaceId)))
                        {
                            continue;
                        }

                        dbContext.PlayerRaceUnlocks.Add(new PlayerRaceUnlock
                        {
                            PlayerId = unlockPlayerId,
                            RaceId = unlockRaceId,
                            UnlockedAtEpoch = unlockEpoch,
                            UnlockedByMonsterId = unlockMonsterId
                        });

                        // F5: the new blood, signed in the chronicle in the same
                        // SaveChanges as the unlock. The race-grant births that
                        // follow say who joined; this row says when and under whom.
                        if (signers.TryGetValue(unlockPlayerId, out var signer) && signedBlood.Add((unlockPlayerId, unlockRaceId)))
                        {
                            FamilyChronicle.RecordNewBlood(dbContext, unlockPlayerId, signer.Head,
                                FamilyChronicle.LifeOf(signer.RebirthCount), unlockRaceId, unlockEpoch);
                        }

                        // Modul: breeding pairs. A male AND a female, so the
                        // unlocked race is a founding population rather than
                        // a single character the player can never propagate.
                        await CharacterGrantEngine.GrantRacePairAsync(dbContext, unlockPlayerId, unlockRaceId, stoppingToken);

                        // Modul: race unlock feedback. Staged here, published
                        // only after the transaction below commits - a player
                        // must never be told they unlocked a race that a
                        // rollback then took away. Same ordering rule
                        // CombatLootEngine follows for loot drops.
                        pendingUnlockNotifications.Add(new RaceUnlockNotification
                        {
                            PlayerId = unlockPlayerId,
                            RaceId = unlockRaceId
                        });
                    }
                }

                foreach (var group in killsToProcess.GroupBy(k => new { k.PlayerId, k.RaceId }))
                {
                    if (group.Key.RaceId <= 0) continue;

                    var key = new { group.Key.PlayerId, group.Key.RaceId };
                    long totalXp = group.Sum(k => k.GainedXp);
                    
                    if (masteries.TryGetValue(key, out var mastery))
                    {
                        mastery.CumulativeXp += totalXp;
                    }
                    else
                    {
                        mastery = new PlayerRaceMastery
                        {
                            PlayerId = key.PlayerId,
                            RaceId = key.RaceId,
                            MasteryLevel = 1,
                            CumulativeXp = totalXp
                        };
                        dbContext.PlayerRaceMasteries.Add(mastery);
                        masteries[key] = mastery;
                    }

                    long requiredXp = GetRaceMasteryRequiredXp(mastery.MasteryLevel);
                    bool leveledUp = false;
                    while (mastery.CumulativeXp >= requiredXp)
                    {
                        mastery.CumulativeXp -= requiredXp;
                        mastery.MasteryLevel++;
                        leveledUp = true;
                        requiredXp = GetRaceMasteryRequiredXp(mastery.MasteryLevel);
                    }

                    if (leveledUp)
                    {
                        // Staged, published after the commit (it used to be
                        // enqueued here, so a rolled-back batch still told the
                        // client about a level it never got).
                        outcome.MasteryLevelUps.Add(new MasteryUpdateNotification
                        {
                            PlayerId = group.Key.PlayerId,
                            RaceId = group.Key.RaceId,
                            MasteryLevel = mastery.MasteryLevel
                        });
                    }
                }

                await dbContext.SaveChangesAsync(stoppingToken);
                await transaction.CommitAsync(stoppingToken);
                return outcome;
            }
        }

        /// <summary>The work after a kill batch commits: run once, never retried.</summary>
        private async Task PublishKillBatchAsync(System.Collections.Generic.List<KillEvent> killsToProcess, KillBatchOutcome outcome, FolkIdleDbContext dbContext, CancellationToken stoppingToken)
        {
            foreach (var levelUp in outcome.MasteryLevelUps)
            {
                _playerRegistry.MasteryUpdateQueue.Enqueue(levelUp);
            }

            try
            {
                // The Vault lock's marker: the highest region this life has
                // killed in (PlayerRecord.LifeHighestRegion). After the commit
                // and outside the batch's transaction, so it can never abort a
                // codex batch; guarded so it only writes when it RAISES, which
                // happens at most five times a life.
                foreach (var reached in killsToProcess
                    .GroupBy(k => k.PlayerId)
                    .Select(g => (PlayerId: g.Key, Region: g.Max(k => ContentRegistry.GetMonsterRegionTier(k.MonsterId)))))
                {
                    if (reached.Region <= 0) continue;
                    try
                    {
                        await dbContext.Database.ExecuteSqlInterpolatedAsync(
                            $"UPDATE \"PlayerRecords\" SET \"LifeHighestRegion\" = {reached.Region} WHERE \"Id\" = {reached.PlayerId} AND \"LifeHighestRegion\" < {reached.Region}",
                            stoppingToken);
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"Codex: life region update failed for player {reached.PlayerId}: {ex.Message}");
                    }
                }

                foreach (long leveledUpPlayerId in outcome.CodexLeveledUpPlayerIds)
                {
                    await RecalculateAndSyncMultipliersAsync(leveledUpPlayerId, dbContext, _playerRegistry);
                }

                foreach (var regionCompletionKvp in outcome.NewRegionFlagsByPlayer)
                {
                    _playerRegistry.RegionCompletionUpdateQueue.Enqueue(new RegionCompletionNotification
                    {
                        PlayerId = regionCompletionKvp.Key,
                        CompletedRegionFlags = regionCompletionKvp.Value
                    });
                }

                // Modul: race unlock feedback. Post-commit, so the client is
                // only ever told about a race that is durably granted.
                for (int i = 0; i < outcome.RaceUnlocks.Count; i++)
                {
                    _playerRegistry.RaceUnlockQueue.Enqueue(outcome.RaceUnlocks[i]);
                }
            }
            catch (Exception ex) when (!(ex is OperationCanceledException && stoppingToken.IsCancellationRequested))
            {
                // The batch is committed; a failure here costs a stale display
                // until the next login recomputes it, never a kill.
                Console.WriteLine($"Codex: post-commit sync failed: {ex.Message}");
            }
        }
    }
}
