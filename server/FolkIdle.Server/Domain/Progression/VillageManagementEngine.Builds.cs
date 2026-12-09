using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// Builders and the build queue (2026-12-07). See <see cref="VillageBuilders"/>
    /// for the rules and the measurement variants.
    /// </summary>
    /// <remarks>
    /// Modul: ONE PASS OWNS COMPLETION AND STARTS. <see cref="ProcessBuildsAsync"/>
    /// finishes every matured upgrade in completion order and, after each one,
    /// hands the freed builder to the queue AT THE MOMENT IT WAS FREED - not at
    /// the moment the pass happened to run. A player away for a night therefore
    /// loses no time between two queued upgrades, which is the whole point of the
    /// queue; a chain that finished several upgrades while nobody looked is
    /// replayed in order in one pass.
    ///
    /// Every caller holds the village's advisory lock
    /// (<see cref="LockVillageAsync"/>) inside a Serializable transaction, so the
    /// worker, an Upgrade press and a queue edit can never both start the same
    /// entry or both charge for it.
    ///
    /// Nothing is charged until a builder starts an entry, and an entry the
    /// player cannot afford yet waits without blocking the entries behind it.
    /// </remarks>
    public sealed partial class VillageManagementEngine
    {
        public enum StartOutcome
        {
            Started,
            Maxed,
            CeilingBlocked,
            InsufficientMaterials,
            InsufficientGold,
            AlreadyUpgrading,
        }

        public readonly record struct BuildStart(int BuildingId, int TargetLevel, long StartEpoch, long CompletesAtEpoch, bool FromQueue);

        public sealed class BuildPassResult
        {
            public bool Changed;
            public long GoldSpent;
            public readonly List<BuildStart> Started = new();
            public int Completed;
        }

        /// <summary>Serialises everything that completes, starts or queues one player's builds.</summary>
        internal static Task LockVillageAsync(FolkIdleDbContext db, long playerId)
            => db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(hashtextextended('village-builds:' || {0}::text, 0))", playerId);

        /// <summary>
        /// Validates, charges and starts one upgrade at <paramref name="startEpoch"/>.
        /// Charges nothing unless it returns <see cref="StartOutcome.Started"/>.
        /// </summary>
        internal static async Task<(StartOutcome Outcome, long GoldSpent, VillageInfrastructure? Row)> TryStartUpgradeAsync(
            FolkIdleDbContext db, long playerId, int buildingId, long startEpoch)
        {
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO \"VillageInfrastructures\" (\"PlayerId\", \"BuildingId\", \"CurrentLevel\") VALUES ({0}, {1}, 0) ON CONFLICT (\"PlayerId\", \"BuildingId\") DO NOTHING",
                playerId, buildingId);

            var row = await db.VillageInfrastructures
                .FromSqlRaw("SELECT * FROM \"VillageInfrastructures\" WHERE \"PlayerId\" = {0} AND \"BuildingId\" = {1} FOR UPDATE", playerId, buildingId)
                .SingleOrDefaultAsync();
                // Modul: THE FIRST UPGRADE BUILDS IT, 2026-09-01.
                //
                // This used to roll back and return when a player had no row
                // for the building, and the ONLY place a VillageInfrastructure
                // row was ever created was DevFixtureSeeder. Real accounts were
                // therefore born with no rows at all, and every building they
                // had never somehow acquired a row was permanently
                // unupgradable - silently, because the rollback said nothing.
                //
                // That included the TOWN HALL, which gates the level ceiling of
                // every other building, so the whole village was frozen behind
                // a building that could not be started. Measured on the live
                // account that reported it: rows for Forge and Inn only, both
                // at the level-0 Town Hall ceiling of 2, nothing else buildable
                // and no way to raise the cap.
                //
                // A missing row now means "not built yet" rather than "does not
                // exist": it is created at level 0 inside this same transaction
                // and the upgrade proceeds to level 1. The row still has to be
                // paid for and still has to clear the ceiling.
            if (row == null)
            {
                row = new VillageInfrastructure { PlayerId = playerId, BuildingId = buildingId, CurrentLevel = 0 };
                db.VillageInfrastructures.Add(row);
            }

            if (row.UpgradeTargetLevel > 0) return (StartOutcome.AlreadyUpgrading, 0L, row);

            // Village 2: a building at its own last level is maxed, whatever the Town Hall says.
            if (row.CurrentLevel >= AbsoluteMaxLevelFor(buildingId)) return (StartOutcome.Maxed, 0L, row);

            if (!IsStructuralBuilding(buildingId))
            {
                int townHallLevel = await db.VillageInfrastructures
                    .Where(v => v.PlayerId == playerId && v.BuildingId == TownHallBuildingId)
                    .Select(v => (int?)v.CurrentLevel)
                    .SingleOrDefaultAsync() ?? 0;
                if (row.CurrentLevel + 1 > MaxLevelFor(buildingId, townHallLevel)) return (StartOutcome.CeilingBlocked, 0L, row);
            }

                // Modul: STRUCTURAL BUILDINGS NEVER LEFT TIER 0.
                //
                // GetTierMaterials(currentLevel) clamps currentLevel / 5, which is
                // right for a building whose level keeps climbing past 5 (a
                // production/service building's ceiling reaches 12 at a maxed
                // Town Hall) - level bands 0-4/5-9/10-12 walk tiers 0/1/2 exactly
                // as CalculateProductionUpgradeCost's own "resets every five
                // levels" comment describes.
                //
                // Town Hall and the Crafting Workshop are DIFFERENT: they hard-cap
                // at MaxStructuralBuildingLevel (5), so infrastructure.CurrentLevel
                // is only ever 0-4 for every upgrade either one will ever make -
                // currentLevel / 5 is therefore always 0, and the two buildings
                // that gate the whole village (Town Hall raises every other
                // building's ceiling; the Workshop feeds crafted-item rarity)
                // could be maxed on copper_ore/birch_log alone. A level-5 Town
                // Hall unlocking the third character slot had never once asked
                // for anything past the cheapest region's materials.
                //
                // ONE TIER PER TWO LEVELS, so the five structural levels span
                // tiers 0,0,1,1,2 - reusing the same clamped table by passing
                // (currentLevel / 2) * 5.
                //
                // A tier PER level was the other candidate and is deliberately
                // not what this does. It would price the final Town Hall level
                // in ebon_log/darksteel_ore, and Town Hall 5 is what unlocks the
                // THIRD CHARACTER SLOT and raises every other building's ceiling
                // to 12 - so the third character would become an endgame reward
                // gated behind region 5, which is a re-pacing of the game rather
                // than a fix to this bug. The comment on BaseUpgradeCost records
                // a pass that deliberately CUT village costs because a wall had
                // formed here; this is the smallest change that makes the tier
                // ladder real without rebuilding that wall.
                //
                // The tier rule above lives in QuoteUpgrade now, which is also
                // what /api/v1/village/quote shows - see its remarks.
            var quote = QuoteUpgrade(buildingId, row.CurrentLevel);

            // Modul: CHECK EVERYTHING BEFORE TAKING ANYTHING. The command path
            // could roll its whole transaction back on a shortfall; the queue
            // pass cannot, because the same transaction may already hold other
            // starts and completions. So affordability is read first, under the
            // same Serializable transaction, and only a start that can be paid
            // in full touches a row.
            var wanted = new HashSet<string>();
            long goldCost = 0L;
            foreach (var line in quote)
            {
                if (line.ItemId == GoldItemId) goldCost += line.Quantity;
                else wanted.Add(line.ItemId);
            }
            if (wanted.Count > 0)
            {
                var held = new Dictionary<string, long>();
                var backpack = await db.CommodityRecords.AsNoTracking()
                    .Where(c => c.PlayerId == playerId && wanted.Contains(c.ItemId))
                    .Select(c => new { c.ItemId, c.Quantity }).ToListAsync();
                var stash = await db.VillageStashInstances.AsNoTracking()
                    .Where(v => v.PlayerId == playerId && wanted.Contains(v.ItemId))
                    .Select(v => new { v.ItemId, v.Quantity }).ToListAsync();
                foreach (var r in backpack) held[r.ItemId] = held.GetValueOrDefault(r.ItemId) + r.Quantity;
                foreach (var r in stash) held[r.ItemId] = held.GetValueOrDefault(r.ItemId) + r.Quantity;
                foreach (var line in quote)
                {
                    if (line.ItemId == GoldItemId) continue;
                    if (held.GetValueOrDefault(line.ItemId) < line.Quantity) return (StartOutcome.InsufficientMaterials, 0L, row);
                }
            }

                // Modul: GOLD IS PART OF EVERY UPGRADE NOW, 2026-09-01.
                //
                // It used to fund only the four service buildings, which left
                // the production half priced in ore alone - and ore is the
                // scarce half of the economy while gold is the abundant one.
                // The account that reported the village as unupgradable was
                // sitting on ELEVEN MILLION gold with no sink for it and 25 ore.
                //
                // Charging both means an upgrade is paid for out of the thing a
                // player has too much of AND the thing they have to go and get,
                // rather than gating everything on the scarcer one alone.
                // Structural buildings keep their rare-log component above
                // instead; they are the ones the whole village is gated behind
                // and doubling their price would deepen the very wall this
                // change exists to remove.
            FolkIdle.Server.Models.CommodityRecord? goldRecord = null;
            if (goldCost > 0L)
            {
                goldRecord = await db.CommodityRecords
                    .FromSqlRaw("SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {0} AND \"ItemId\" = 'gold' FOR UPDATE", playerId)
                    .SingleOrDefaultAsync();
                if (goldRecord == null || goldRecord.Quantity < goldCost) return (StartOutcome.InsufficientGold, 0L, row);
            }

            foreach (var line in quote)
            {
                if (line.ItemId == GoldItemId) continue;
                if (!await InventoryAndStashSystem.TryConsumeUnifiedAsync(db, playerId, line.ItemId, line.Quantity))
                {
                    // Read above under the same transaction, so this is a defect, not a shortfall.
                    throw new InvalidOperationException($"Village upgrade: {line.ItemId} was affordable a moment ago and is not now.");
                }
            }

            if (goldRecord != null)
            {
                goldRecord.Quantity -= goldCost;
                await GoldLedger.RecordSpendAsync(db, playerId, GoldSpendCategory.Village, goldCost);
            }

            row.UpgradeTargetLevel = row.CurrentLevel + 1;
            row.UpgradeCompletesAtEpoch = startEpoch + CalculateUpgradeDurationSeconds(DurationLevelFor(buildingId, row.CurrentLevel));
            await db.SaveChangesAsync();
            return (StartOutcome.Started, goldCost, row);
        }

        /// <summary>
        /// Finishes every matured upgrade in completion order and gives each freed
        /// builder the next queue entry it can start, at the moment it was freed.
        /// Then fills any builder still free at <paramref name="nowEpoch"/>.
        /// The caller holds <see cref="LockVillageAsync"/> in a Serializable transaction.
        /// </summary>
        /// <summary>
        /// Tests only: runs after a queued start has been charged and saved, inside
        /// the pass's transaction, so a test can fail the pass at its worst moment
        /// and prove the charge is rolled back. Always null in the server.
        /// </summary>
        internal static Func<int, Task>? AfterQueueStartForTests;

        internal static async Task<BuildPassResult> ProcessBuildsAsync(FolkIdleDbContext db, long playerId, long nowEpoch)
        {
            var result = new BuildPassResult();
            var rows = await db.VillageInfrastructures.Where(v => v.PlayerId == playerId).ToListAsync();
            var queue = VillageBuilders.QueueEnabled
                ? await db.VillageBuildQueue.Where(q => q.PlayerId == playerId).OrderBy(q => q.QueuedAtEpoch).ThenBy(q => q.Id).ToListAsync()
                : new List<VillageBuildQueueEntry>();

            // A guard, not a rule: no real village chains this many upgrades in one pass.
            for (int guard = 0; guard < 500; guard++)
            {
                VillageInfrastructure? next = null;
                foreach (var r in rows)
                {
                    if (r.UpgradeTargetLevel <= 0 || r.UpgradeCompletesAtEpoch > nowEpoch) continue;
                    if (next == null || r.UpgradeCompletesAtEpoch < next.UpgradeCompletesAtEpoch
                        || (r.UpgradeCompletesAtEpoch == next.UpgradeCompletesAtEpoch && r.BuildingId < next.BuildingId))
                    {
                        next = r;
                    }
                }
                if (next == null) break;

                long freedAt = next.UpgradeCompletesAtEpoch;
                next.CurrentLevel = next.UpgradeTargetLevel;
                next.UpgradeTargetLevel = 0;
                next.UpgradeCompletesAtEpoch = 0;
                result.Completed++;
                result.Changed = true;
                LogBuild("done", playerId, next.BuildingId, next.CurrentLevel, freedAt, freedAt, "-");
                await db.SaveChangesAsync();

                await FillBuildersAsync(db, playerId, rows, queue, freedAt, result);
            }

            await FillBuildersAsync(db, playerId, rows, queue, nowEpoch, result);
            return result;
        }

        private static async Task FillBuildersAsync(FolkIdleDbContext db, long playerId, List<VillageInfrastructure> rows,
            List<VillageBuildQueueEntry> queue, long atEpoch, BuildPassResult result)
        {
            if (queue.Count == 0) return;
            for (int i = 0; i < queue.Count;)
            {
                int townHall = rows.FirstOrDefault(r => r.BuildingId == TownHallBuildingId)?.CurrentLevel ?? 0;
                int active = rows.Count(r => r.UpgradeTargetLevel > 0);
                if (active >= VillageBuilders.BuildersFor(townHall)) return;

                var entry = queue[i];
                long start = Math.Max(atEpoch, entry.QueuedAtEpoch);
                var (outcome, gold, row) = await TryStartUpgradeAsync(db, playerId, entry.BuildingId, start);
                if (row != null && !rows.Contains(row)) rows.Add(row);

                if (outcome == StartOutcome.Started)
                {
                    db.VillageBuildQueue.Remove(entry);
                    queue.RemoveAt(i);
                    await db.SaveChangesAsync();
                    result.Changed = true;
                    result.GoldSpent += gold;
                    result.Started.Add(new BuildStart(entry.BuildingId, row!.UpgradeTargetLevel, start, row.UpgradeCompletesAtEpoch, FromQueue: true));
                    LogBuild("start", playerId, entry.BuildingId, row.UpgradeTargetLevel, start, row.UpgradeCompletesAtEpoch, "queue", entry.QueuedAtEpoch);
                    if (AfterQueueStartForTests != null) await AfterQueueStartForTests(entry.BuildingId);
                    continue;
                }

                if (outcome == StartOutcome.Maxed)
                {
                    // It can never start; keeping it would hold a queue place for ever.
                    db.VillageBuildQueue.Remove(entry);
                    queue.RemoveAt(i);
                    await db.SaveChangesAsync();
                    result.Changed = true;
                    LogBuild("dropped", playerId, entry.BuildingId, row?.CurrentLevel ?? 0, start, start, "maxed", entry.QueuedAtEpoch);
                    continue;
                }

                // Short of materials or gold, or over the Town Hall's ceiling (a
                // Town Hall level further on may lift it): it waits, and the
                // entries behind it may still start.
                NoteWait(playerId, entry.BuildingId, outcome, row?.CurrentLevel ?? 0, start);
                i++;
            }
        }

        /// <summary>
        /// Adds a building's next level to the queue. Returns null on success, or
        /// why not. The caller holds <see cref="LockVillageAsync"/>.
        /// </summary>
        internal static async Task<string?> EnqueueAsync(FolkIdleDbContext db, long playerId, int buildingId, long nowEpoch)
        {
            if (!VillageBuilders.QueueEnabled) return "queue_disabled";
            if (buildingId <= 0 || !IsValidBuildingId((uint)buildingId)) return "unknown_building";

            var row = await db.VillageInfrastructures.AsNoTracking()
                .FirstOrDefaultAsync(v => v.PlayerId == playerId && v.BuildingId == buildingId);
            if (row != null && row.UpgradeTargetLevel > 0) return "upgrading";
            if ((row?.CurrentLevel ?? 0) >= AbsoluteMaxLevelFor(buildingId)) return "maxed";

            var entries = await db.VillageBuildQueue.AsNoTracking().Where(q => q.PlayerId == playerId).Select(q => q.BuildingId).ToListAsync();
            if (entries.Contains(buildingId)) return "already_queued";
            if (entries.Count >= VillageBuilders.QueueCapacity) return "queue_full";

            db.VillageBuildQueue.Add(new VillageBuildQueueEntry { PlayerId = playerId, BuildingId = buildingId, QueuedAtEpoch = nowEpoch });
            await db.SaveChangesAsync();
            LogBuild("queued", playerId, buildingId, (row?.CurrentLevel ?? 0) + 1, nowEpoch, nowEpoch, "-", nowEpoch);
            return null;
        }

        /// <summary>
        /// Login: brings the village up to date before the payload reads it - with
        /// the queue on, that includes the starts a builder made while the player
        /// was away, charged before the gold balance is loaded.
        /// </summary>
        public static async Task SettleVillageOnLoadAsync(FolkIdleDbContext db, long playerId, long nowEpoch)
        {
            if (!VillageBuilders.QueueEnabled)
            {
                await ResolveMaturedUpgradesAsync(db, playerId, nowEpoch);
                return;
            }
            if (db.Database.CurrentTransaction != null)
            {
                await LockVillageAsync(db, playerId);
                await ProcessBuildsAsync(db, playerId, nowEpoch);
                return;
            }
            try
            {
                // Modul: THROUGH THE EXECUTION STRATEGY (2026-12-08). The login
                // context is built with EnableRetryOnFailure, and Npgsql's
                // retrying strategy refuses a transaction opened outside it:
                // every login settle threw "does not support user-initiated
                // transactions" (thousands a run in the builder measurements),
                // so offline starts waited for the worker's next cycle instead
                // of landing before the payload. The strategy owns the retry of
                // transient failures; RetryAsync still owns serialization
                // conflicts, which the strategy does not retry.
                var strategy = db.Database.CreateExecutionStrategy();
                await TransientDbConflict.RetryAsync(() => strategy.ExecuteAsync(async () =>
                {
                    db.ChangeTracker.Clear();
                    await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
                    await LockVillageAsync(db, playerId);
                    await ProcessBuildsAsync(db, playerId, nowEpoch);
                    await tx.CommitAsync();
                }), operation: "Village settle on load");
            }
            catch (Exception ex)
            {
                // The worker settles it within a cycle; a login must not fail over this.
                db.ChangeTracker.Clear();
                Console.WriteLine($"Village settle on load failed for {playerId}: {ex.Message}");
            }
        }

        /// <summary>
        /// One locked pass for one player, committed, with the live payload told.
        /// Used by the queue worker and after a queue edit.
        /// </summary>
        public async Task<BuildPassResult> RunBuildPassAsync(long playerId, Func<FolkIdleDbContext, long, Task>? beforePass = null)
        {
            BuildPassResult result = new();
            await TransientDbConflict.RetryAsync(async () =>
            {
                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
                long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();
                await LockVillageAsync(db, playerId);
                if (beforePass != null) await beforePass(db, now);
                result = await ProcessBuildsAsync(db, playerId, now);
                if (!result.Changed && beforePass == null)
                {
                    // Every builder busy, or the queue waits for materials: nothing to tell anybody.
                    await tx.SafeRollbackAsync();
                    return;
                }
                var notification = await BuildInfrastructureNotificationAsync(db, playerId);
                notification.GoldSpent = result.GoldSpent;
                await tx.CommitAsync();
                _playerRegistry?.InfrastructureUpdateQueue.Enqueue(notification);
            }, operation: "Village build pass");
            return result;
        }

        /// <summary>
        /// One line per build event, for the bot measurement (analyze-village.py)
        /// and for reading a player's village history out of the server log.
        /// </summary>
        // Modul: WHY A QUEUED BUILD WAITS (2026-12-09). The A-E measurement
        // found builders idle 98% of the time with work queued, but not whether
        // gold, materials or the Town Hall ceiling held it - which is the whole
        // question for tuning the village economy. A "wait" line is written
        // when an entry's reason changes (not every pass, which would flood the
        // log); any other logged event of the entry forgets it (LogBuild).
        private static readonly System.Collections.Concurrent.ConcurrentDictionary<(long, int), StartOutcome> Waiting = new();

        private static void NoteWait(long playerId, int buildingId, StartOutcome outcome, int level, long atEpoch)
        {
            var key = (playerId, buildingId);
            if (Waiting.TryGetValue(key, out var last) && last == outcome) return;
            Waiting[key] = outcome;
            string reason = outcome switch
            {
                StartOutcome.InsufficientGold => "gold",
                StartOutcome.InsufficientMaterials => "materials",
                StartOutcome.CeilingBlocked => "ceiling",
                _ => outcome.ToString(),
            };
            LogBuild("wait", playerId, buildingId, level + 1, atEpoch, atEpoch, reason);
        }

        internal static void LogBuild(string kind, long playerId, int buildingId, int level, long startEpoch, long endEpoch, string via, long queuedAtEpoch = 0)
        {
            // Any other event of the entry (queued, start, dropped, unqueued) ends its wait.
            if (kind != "wait") Waiting.TryRemove((playerId, buildingId), out _);
            Console.WriteLine($"[village-build] {kind} p={playerId} b={buildingId} lvl={level} start={startEpoch} end={endEpoch} via={via} queued={queuedAtEpoch}");
        }
    }
}
