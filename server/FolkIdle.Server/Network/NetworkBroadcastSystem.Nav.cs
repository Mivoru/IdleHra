using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Network
{
    // The Descent into Nav (2026-11-19): /api/v1/nav* - see NavRules, NavSimulator
    // and NavEngine. REST like the dungeon: a run is one request the server
    // decides and writes. Every route answers 404 unless FOLKIDLE_NAV=on, which
    // is how production stays closed until the owner decides on Souls and the
    // gold research - and how the client knows to hide the screen.
    public partial class NetworkBroadcastSystem
    {
        private async Task<bool> TryHandleNavAsync(HttpListenerContext context, string requestPath)
        {
            if (!requestPath.StartsWith("/api/v1/nav", StringComparison.Ordinal)) return false;
            string method = context.Request.HttpMethod;
            try
            {
                if (!NavRules.Enabled()) { context.Response.StatusCode = 404; return true; }
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return true; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();

                if (requestPath == "/api/v1/nav" && method == "GET")
                {
                    // Last week's board pays first, in its own transaction.
                    // Modul: it reads every runner's row, so players opening Nav as the
                    // week turns collide; a lost race runs again.
                    var notices = await RetryOnFreshContextAsync("Nav week settle",
                        fresh => NavEngine.SettleWeekAsync(fresh, playerId, now, GameClock.UtcNow));
                    // Depths reached before every depth paid: once, here or on the next descent.
                    var (backlog, backPayout) = await RetryOnFreshContextAsync("Nav back-pay",
                        fresh => NavEngine.SettleBacklogAsync(fresh, playerId, GameClock.UtcNow));
                    notices.AddRange(backlog);
                    await NotifyNavPayoutAsync(db, playerId, backPayout);
                    var row = await NavEngine.LoadAsync(db, playerId, now);
                    await db.SaveChangesAsync();
                    var snapshot = await NavSnapshotAsync(playerId);
                    bool open = snapshot == null || NavOpenFor(playerId, snapshot.Value.Payload.DefeatedRegionBossMask);
                    var bench = await NavEngine.LoadBenchAsync(db, playerId);
                    var bonuses = NavEngine.BonusesOf(row, bench, now);
                    int highest = row.HighestCircle;
                    int highestRecord = NavEngine.BestDepth(row, highest);
                    var roster = snapshot == null ? Array.Empty<object>() : Enumerable.Range(0, 3)
                        .Where(slot => SlotHoldsCharacter(snapshot.Value.Payload, slot))
                        .Select(slot =>
                        {
                            var power = DungeonRunner.ChampionPower(snapshot.Value.Payload, slot);
                            // What a descent of the highest Circle should reach, so
                            // the pick says which character to send before a charge
                            // is spent (NavSimulator.ExpectedDepth, five seeds).
                            int expected = open ? NavSimulator.ExpectedDepth(snapshot.Value.Payload, slot, highest, bonuses, highestRecord) : 0;
                            return (object)new { Slot = slot, power.Dps, power.MaxHp, power.Worn, ExpectedDepth = expected, ExpectedCircle = highest };
                        }).ToArray();
                    var board = await NavBoardAsync(db, playerId);
                    var weekBoard = await NavWeekBoardAsync(db, playerId, NavRules.WeekOf(now));
                    var frameIds = NavRules.Frames.Select(f => f.Id).ToList();
                    var owned = await db.CosmeticItems.AsNoTracking()
                        .Where(c => c.PlayerId == playerId && frameIds.Contains(c.DefinitionId))
                        .Select(c => c.DefinitionId).ToListAsync();
                    await WriteJsonAsync(context, NavEngine.View(row, now, roster, open, open ? string.Empty : NavRules.LockedReason, board, bench, weekBoard, owned, notices));
                    return true;
                }

                if (requestPath == "/api/v1/nav/descend" && method == "POST")
                {
                    int slot, circle;
                    try
                    {
                        using var parsed = JsonDocument.Parse(await ReadBodyOrEmptyAsync(context));
                        slot = Math.Clamp(IntOf(parsed.RootElement, "Slot"), 0, 2);
                        circle = Math.Max(1, IntOf(parsed.RootElement, "Circle"));
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    var snapshot = await NavSnapshotAsync(playerId);
                    if (snapshot == null) { await WriteJsonAsync(context, new { Result = NavDescendResult.Offline.ToString() }); return true; }
                    if (!NavOpenFor(playerId, snapshot.Value.Payload.DefeatedRegionBossMask)) { await WriteJsonAsync(context, new { Result = NavDescendResult.Locked.ToString() }); return true; }
                    if (!SlotHoldsCharacter(snapshot.Value.Payload, slot)) { await WriteJsonAsync(context, new { Result = NavDescendResult.NoCharacter.ToString() }); return true; }

                    var bench = await NavEngine.LoadBenchAsync(db, playerId);
                    var (result, run, _, payout, view) = await DescendWithRetryAsync(playerId, snapshot.Value.Payload, slot, circle, now, bench);
                    await NotifyNavPayoutAsync(db, playerId, payout);
                    if (result == NavDescendResult.Ran) FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.NavDescent);
                    await WriteJsonAsync(context, new { Result = result.ToString(), Run = run == null ? null : view });
                    return true;
                }

                // Modul: DESCEND WITH EVERY CHARGE (owner, 2026-12-09: "with full
                // charges I have to click them one by one"). This is the single
                // descent repeated, each its own run, seed and transaction, so it
                // pays exactly what that many clicks would - no multiplier, no
                // bonus, nothing an economy pass has to account for. It stops at
                // the first refusal (out of charges, the slot emptied) and
                // reports the batch as one summary instead of N replays.
                if (requestPath == "/api/v1/nav/descend-all" && method == "POST")
                {
                    int slot, circle;
                    try
                    {
                        using var parsed = JsonDocument.Parse(await ReadBodyOrEmptyAsync(context));
                        slot = Math.Clamp(IntOf(parsed.RootElement, "Slot"), 0, 2);
                        circle = Math.Max(1, IntOf(parsed.RootElement, "Circle"));
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    var snapshot = await NavSnapshotAsync(playerId);
                    if (snapshot == null) { await WriteJsonAsync(context, new { Result = NavDescendResult.Offline.ToString() }); return true; }
                    if (!NavOpenFor(playerId, snapshot.Value.Payload.DefeatedRegionBossMask)) { await WriteJsonAsync(context, new { Result = NavDescendResult.Locked.ToString() }); return true; }
                    if (!SlotHoldsCharacter(snapshot.Value.Payload, slot)) { await WriteJsonAsync(context, new { Result = NavDescendResult.NoCharacter.ToString() }); return true; }

                    var bench = await NavEngine.LoadBenchAsync(db, playerId);
                    var first = NavDescendResult.NoCharges;
                    int runs = 0, deepest = 0, shallowest = int.MaxValue;
                    long souls = 0;
                    var payout = NavPayout.None;
                    var lines = new List<string>();
                    object? lastView = null;
                    // The cap is generous: the Well's top level holds 18 charges.
                    while (runs < MaxDescentsPerBatch)
                    {
                        NavDescendResult result;
                        NavRunResult? run;
                        List<string> rewards;
                        NavPayout runPayout;
                        object? view;
                        try
                        {
                            (result, run, rewards, runPayout, view) = await DescendWithRetryAsync(playerId, snapshot.Value.Payload, slot, circle, now, bench);
                        }
                        catch (Exception ex) when (runs > 0)
                        {
                            // The runs before this one are committed and paid: report
                            // them. This one rolled back and kept its charge.
                            Console.WriteLine($"Nav batch for player {playerId} stopped after {runs} runs: {ex.Message}");
                            break;
                        }
                        if (runs == 0) first = result;
                        if (result != NavDescendResult.Ran || run == null) break;
                        runs++;
                        souls += run.Souls;
                        deepest = Math.Max(deepest, run.DeepestCleared);
                        shallowest = Math.Min(shallowest, run.DeepestCleared);
                        payout += runPayout;
                        foreach (var line in rewards)
                        {
                            if (!lines.Contains(line)) lines.Add(line);
                        }
                        lastView = view;
                        FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.NavDescent);
                    }
                    await NotifyNavPayoutAsync(db, playerId, payout);
                    await WriteJsonAsync(context, new
                    {
                        Result = runs > 0 ? NavDescendResult.Ran.ToString() : first.ToString(),
                        Runs = runs,
                        Souls = souls,
                        Deepest = deepest,
                        Shallowest = runs > 0 ? shallowest : 0,
                        Rewards = lines,
                        Last = lastView,
                    });
                    return true;
                }

                if (requestPath == "/api/v1/nav/workshop" && method == "POST")
                {
                    string key;
                    int levels;
                    try
                    {
                        using var parsed = JsonDocument.Parse(await ReadBodyOrEmptyAsync(context));
                        key = parsed.RootElement.TryGetProperty("Key", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? string.Empty : string.Empty;
                        levels = Math.Max(1, IntOf(parsed.RootElement, "Levels"));
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    if (!await NavOpenNowAsync(playerId)) { await WriteJsonAsync(context, new { Result = "Locked", Level = 0 }); return true; }
                    var (result, level) = await NavEngine.BuyAsync(db, playerId, key, levels, now);
                    if (result == NavBuyResult.Bought) FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.NavWorkshopBought);
                    await WriteJsonAsync(context, new { Result = result.ToString(), Level = level });
                    return true;
                }

                if (requestPath == "/api/v1/nav/research" && method == "POST")
                {
                    string key;
                    try
                    {
                        using var parsed = JsonDocument.Parse(await ReadBodyOrEmptyAsync(context));
                        key = parsed.RootElement.TryGetProperty("Key", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? string.Empty : string.Empty;
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    // Gold for a bonus that only counts in Nav: a player who cannot
                    // descend yet must not be able to pour 50M into it.
                    if (!await NavOpenNowAsync(playerId)) { await WriteJsonAsync(context, new { Result = "Locked", Gold = 0L }); return true; }
                    var (result, gold) = await NavEngine.ResearchAsync(db, playerId, key, now);
                    if (result == NavResearchResult.Started)
                    {
                        // The gold left the database; the live wallet follows on reload.
                        CommandQueue.Enqueue(new PlayerCommand { PlayerId = playerId, Packet = new ClientCommandPacket { Command = CommandType.ReloadState } });
                    }
                    await WriteJsonAsync(context, new { Result = result.ToString(), Gold = gold });
                    return true;
                }

                if (requestPath == "/api/v1/nav/frame" && method == "POST")
                {
                    string id;
                    try
                    {
                        using var parsed = JsonDocument.Parse(await ReadBodyOrEmptyAsync(context));
                        id = parsed.RootElement.TryGetProperty("Id", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? string.Empty : string.Empty;
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    if (!await NavOpenNowAsync(playerId)) { await WriteJsonAsync(context, new { Result = "Locked" }); return true; }
                    var result = await NavEngine.BuyFrameAsync(db, playerId, id, now, GameClock.UtcNow);
                    await WriteJsonAsync(context, new { Result = result.ToString() });
                    return true;
                }

                if (requestPath == "/api/v1/nav/dev/open" && method == "POST")
                {
                    if (!DevToolsEnabled()) { context.Response.StatusCode = 404; return true; }
                    _devNavOpen[playerId] = 1;
                    await WriteJsonAsync(context, new { Ok = true });
                    return true;
                }

                if (requestPath == "/api/v1/nav/dev/hurry" && method == "POST")
                {
                    if (!DevToolsEnabled()) { context.Response.StatusCode = 404; return true; }
                    await NavEngine.DevHurryAsync(db, playerId, now);
                    await WriteJsonAsync(context, new { Ok = true });
                    return true;
                }

                context.Response.StatusCode = 404;
                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Nav error: {ex}");
                context.Response.StatusCode = 500;
                return true;
            }
            finally
            {
                context.Response.Close();
            }
        }

        // Modul: DEV ONLY - Nav counted as open for this player, in memory and
        // never written. The dev fixture has not beaten Malakor; exercise.mjs
        // opens it here, as it opens the dungeon (_devDungeonBossMask).
        private static readonly System.Collections.Concurrent.ConcurrentDictionary<long, byte> _devNavOpen = new();

        /// <summary>
        /// One descent, run again when it loses a race with a checkpoint. The
        /// seed is drawn once, so a second attempt is the same run and not a new
        /// roll of the dice.
        /// </summary>
        private Task<(NavDescendResult Result, NavRunResult? Run, List<string> Rewards, NavPayout Payout, object? View)> DescendWithRetryAsync(
            long playerId, TickStatePayload payload, int slot, int circle, long now, IReadOnlyList<NavRules.Spirit> bench)
        {
            int seed = Random.Shared.Next();
            return RetryOnFreshContextAsync("Nav descent",
                fresh => NavEngine.DescendAsync(fresh, playerId, payload, slot, circle, now, GameClock.UtcNow, seed, bench));
        }

        /// <summary>Open for this player right now; offline counts as closed (spending needs the live mask).</summary>
        /// <summary>Safety cap on one descend-all batch; the most charges a player can hold is 18.</summary>
        private const int MaxDescentsPerBatch = 30;

        /// <summary>
        /// Nav's depth rewards moved gold and diamonds in the database, off the
        /// tick: the live wallet reloads and the diamond balance syncs, or the
        /// next checkpoint would write the old balances back (the login week's rule).
        /// </summary>
        private async Task NotifyNavPayoutAsync(FolkIdleDbContext db, long playerId, NavPayout payout)
        {
            if (payout.Gold > 0)
                CommandQueue.Enqueue(new PlayerCommand { PlayerId = playerId, Packet = new ClientCommandPacket { Command = CommandType.ReloadState } });
            if (payout.Diamonds > 0)
            {
                int balance = await db.PlayerRecords.Where(p => p.Id == playerId).Select(p => p.PremiumDiamonds).FirstAsync();
                _playerSessionRegistry?.BillingSyncQueue.Enqueue(new BillingSyncNotification { PlayerId = playerId, PremiumDiamondsBalance = balance });
            }
        }

        private async Task<bool> NavOpenNowAsync(long playerId)
        {
            var snapshot = await NavSnapshotAsync(playerId);
            return snapshot != null && NavOpenFor(playerId, snapshot.Value.Payload.DefeatedRegionBossMask);
        }

        private static bool NavOpenFor(long playerId, byte defeatedRegionBossMask)
            => NavRules.IsOpen(defeatedRegionBossMask) || (DevToolsEnabled() && _devNavOpen.ContainsKey(playerId));

        /// <summary>
        /// The deepest accounts: ranked by the deepest Circle with a record,
        /// then the depth in it. Read straight from nav_progress - the whole
        /// table is one row per account that ever opened Nav, so the top 200
        /// by Circle is a cheap, honest superset of the top ten.
        /// </summary>
        private static async Task<object> NavBoardAsync(FolkIdleDbContext db, long playerId)
        {
            var rows = await db.NavProgress.AsNoTracking()
                .Where(n => n.PlayerId == playerId || !db.PlayerRecords.Any(p => p.Id == n.PlayerId && p.IsTest))
                .OrderByDescending(n => n.HighestCircle).ThenByDescending(n => n.SoulsLifetime)
                .Take(200)
                .Select(n => new { n.PlayerId, n.BestDepths })
                .ToListAsync();
            var ranked = rows
                .Select(r =>
                {
                    var best = NavRules.Unpack(r.BestDepths);
                    int circle = best.Where(kv => kv.Value > 0).Select(kv => int.TryParse(kv.Key, out int c) ? c : 0).DefaultIfEmpty(0).Max();
                    int depth = circle > 0 ? best.GetValueOrDefault(circle.ToString()) : 0;
                    return (r.PlayerId, Circle: circle, Depth: depth);
                })
                .Where(r => r.Circle > 0)
                .OrderByDescending(r => r.Circle).ThenByDescending(r => r.Depth)
                .ToList();
            var top = ranked.Take(10).ToList();
            var ids = top.Select(t => t.PlayerId).Append(playerId).Distinct().ToList();
            var names = await db.PlayerRecords.AsNoTracking()
                .Where(p => ids.Contains(p.Id))
                .Select(p => new { p.Id, p.Username })
                .ToDictionaryAsync(p => p.Id, p => string.IsNullOrWhiteSpace(p.Username) ? $"Player #{p.Id}" : p.Username!);
            int mine = ranked.FindIndex(r => r.PlayerId == playerId);
            return new
            {
                Top = top.Select((t, i) => new { Rank = i + 1, Name = names.GetValueOrDefault(t.PlayerId, $"Player #{t.PlayerId}"), t.Circle, t.Depth, Me = t.PlayerId == playerId }).ToArray(),
                MyRank = mine >= 0 ? mine + 1 : 0,
            };
        }

        /// <summary>
        /// "Deepest this week": every row whose current week is this one, by
        /// Circle then depth. The top three are paid when the week is over
        /// (NavEngine.SettleWeekAsync).
        /// </summary>
        private static async Task<object> NavWeekBoardAsync(FolkIdleDbContext db, long playerId, int week)
        {
            var rows = await db.NavProgress.AsNoTracking()
                .Where(n => n.WeekId == week && n.WeekDepth > 0)
                .Where(n => n.PlayerId == playerId || !db.PlayerRecords.Any(p => p.Id == n.PlayerId && p.IsTest))
                .OrderByDescending(n => n.WeekCircle).ThenByDescending(n => n.WeekDepth).ThenBy(n => n.PlayerId)
                .Take(10)
                .Select(n => new { n.PlayerId, n.WeekCircle, n.WeekDepth })
                .ToListAsync();
            var ids = rows.Select(r => r.PlayerId).ToList();
            var names = await db.PlayerRecords.AsNoTracking()
                .Where(p => ids.Contains(p.Id))
                .Select(p => new { p.Id, p.Username })
                .ToDictionaryAsync(p => p.Id, p => string.IsNullOrWhiteSpace(p.Username) ? $"Player #{p.Id}" : p.Username!);
            return new
            {
                Top = rows.Select((r, i) => new { Rank = i + 1, Name = names.GetValueOrDefault(r.PlayerId, $"Player #{r.PlayerId}"), Circle = r.WeekCircle, Depth = r.WeekDepth, Me = r.PlayerId == playerId }).ToArray(),
                EndsInSeconds = Math.Max(0, NavRules.WeekEndsEpoch(week) - GameClock.UtcNowOffset.ToUnixTimeSeconds()),
                MinRunners = NavRules.WeeklyMinRunners,
            };
        }

        private static async Task<string> ReadBodyOrEmptyAsync(HttpListenerContext context)
        {
            string body = await ReadBodyAsync(context);
            return string.IsNullOrWhiteSpace(body) ? "{}" : body;
        }

        /// <summary>A copy of the live payload, slots untouched, or null offline.</summary>
        private async Task<PayloadSnapshot?> NavSnapshotAsync(long playerId)
        {
            if (_playerSessionRegistry == null) return null;
            var order = new PayloadSnapshotOrder { PlayerId = playerId };
            _playerSessionRegistry.PayloadSnapshotQueue.Enqueue(order);
            var finished = await Task.WhenAny(order.Completion.Task, Task.Delay(3000));
            return finished == order.Completion.Task ? order.Completion.Task.Result : null;
        }
    }
}
