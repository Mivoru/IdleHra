# Village builders and the build queue (2026-12-07)

The first step of the visual village (a Clash-of-Clans-like 2.5D village,
painted in the game's own style, fixed building positions, four looks per
building). This document covers the server half: builders and the queue. The
art and the map come after the measurement.

## What was true before

- Upgrade timers already existed: 45 s at level 0, ×1.6 per level, capped at
  6 h (`VillageManagementEngine.CalculateUpgradeDurationSeconds`). They are
  **unchanged**.
- **The village had exactly one builder.** `UpgradeBuildingOnceAsync` refused
  any upgrade while another building upgraded (the "single, village-wide
  upgrade slot"), and the wire carries one pending upgrade
  (`PendingUpgradeBuildingId`).
- A matured upgrade was finished lazily: on the next upgrade press, at login,
  or in memory by the tick for an online player.

So more builders and a queue **speed the village up**. Neither is a new limit.

## Owner decisions (2026-12-07)

| Topic | Decision |
|---|---|
| Builders at the start | 2, a third from Town Hall 6 (live 2026-12-09) |
| Further builder | a third at Town Hall 6, earned by play, never bought (provisional) |
| A fourth builder | not promised |
| Timers | unchanged; any rebalancing is decided from the measurement |
| Build queue | yes, server-run, starts the next upgrade by itself, also while the player is offline |
| Diamond rush | not now; only after its price is worked out |
| Production | stays on one builder and no queue until the owner picks the numbers |

## The rules as built

1. **A builder is freed at the moment its upgrade completes.** The queue
   worker finds every player with a matured upgrade or a queue entry every 5 s
   (a sim cron under lockstep). `ProcessBuildsAsync` replays completions in
   order and starts the next entry **at the completion time**, not at the time
   the pass ran. A chain that finished several upgrades while nobody looked is
   replayed in order in one pass.
2. **The queue is server-run.** The worker, an Upgrade press and a queue edit
   all go through one locked pass.
3. **Nothing is charged until a builder starts an entry.** Removing an entry
   refunds nothing because nothing was taken.
4. **An entry the player cannot afford waits** and does not block the entries
   behind it. An entry over the Town Hall ceiling also waits (a queued Town
   Hall level may lift it). A maxed entry is dropped.
5. **No double start, no double charge.** Every pass takes a per-player
   advisory lock (`pg_advisory_xact_lock`) inside a Serializable transaction,
   and affordability is read before any row is touched.
   `VillageBuildersTests.ConcurrentPassesAndAPress_StartEachEntryOnce` runs four
   passes and a press at once.
6. **The client shows every running upgrade and the queue**:
   `GET /api/v1/village/builds` (its own endpoint, because pricing and the
   builders' state are two different answers). Nothing rides the 10 Hz snapshot.

Also:
- One queue entry per building, never for a building that is upgrading, at most
  `VillageBuilders.QueueCapacity` (5) entries.
- With every builder busy, an Upgrade press queues the upgrade (when the queue
  is on). `POST /api/v1/village/queue` queues explicitly, also while short of
  materials. `POST /api/v1/village/queue/remove` takes an entry out. A refusal
  answers 200 with a `Refusal` code.
- Login settles the queue before the gold balance is loaded, so the payload
  never shows gold a builder has already spent.
- The table is `village_build_queue` (additive migration
  `AddVillageBuildQueue`), purged with the account.

## The flags

| Flag | Values | Default |
|---|---|---|
| `FOLKIDLE_VILLAGE_BUILDERS` | `1`, `2`, `3`, `2,3@6` (two, three from Town Hall 6) | `1` |
| `FOLKIDLE_VILLAGE_QUEUE` | `on` / `off` | `off` |

An unreadable value means one builder. A typo must not hand out builders.

## The measurement

The queue's benefit is separated from the extra builders' benefit:

| Variant | Builders | Queue | Tells us |
|---|---|---|---|
| A | 1 | off | today, the baseline |
| B | 1 | on | what the queue alone adds |
| C | 2 | on | what the second builder adds |
| D | 3 | on | what the third builder adds (comparison only) |
| E | 2, 3 from TH 6 | on | **the planned system** |

Same mix, seed and bot behaviour in every variant (optimal 4, casual 4,
idle 2, 168 game hours, seed 1, production flags). Casual and idle bots log
out between check-ins, so the queue runs while they are away.

```powershell
server/FolkIdle.Bots/measure.ps1 -Repo <worktree> -Tag va -VillageBuilders 1 -VillageQueue off -Port 8091
server/FolkIdle.Bots/measure.ps1 -Repo <worktree> -Tag vb -VillageBuilders 1 -VillageQueue on -Port 8092
server/FolkIdle.Bots/measure.ps1 -Repo <worktree> -Tag vc -VillageBuilders 2 -VillageQueue on -Port 8093
server/FolkIdle.Bots/measure.ps1 -Repo <worktree> -Tag vd -VillageBuilders 3 -VillageQueue on -Port 8094
server/FolkIdle.Bots/measure.ps1 -Repo <worktree> -Tag ve -VillageBuilders "2,3@6" -VillageQueue on -Port 8095
python server/FolkIdle.Bots/analyze-village.py <the five run folders>
```

`analyze-village.py` reports per persona: Town Hall 3-7 hours, upgrades
finished, builder utilisation, idle builder time while the queue held work
(waiting for materials, gold or the ceiling) and while nothing was planned
(the time an away player loses), and the average and largest queue.

Results: see the section below once the runs are in.

## Results

Analysed 2026-12-09 from the first set (`va`-`ve`, 168 h, seed 1) with
`analyze-village.py`; medians over the bots that got there.

| run | casual TH3 / TH5 | idle TH3 | optimal TH5 | builders busy |
|---|---|---|---|---:|
| A: 1, queue off | 84 h / 100 h | never | 31 h | 1% |
| B: 1, queue on | 48 h / 72 h | 120 h | 29 h | 2% |
| C: 2, queue on | 44 h / 68 h | 108 h | 32 h | 1% |
| D: 3, queue on | 40 h / 68 h | 96 h | 33 h | 1% |
| E: 2,3@6, queue on | 44 h / 68 h | 108 h | 31 h | 1% |

- The queue is the effect: a casual player reaches TH3 in about half the
  time and an idle player progresses at all. An optimal player is unchanged.
- The builder count barely matters: builders sit idle 98-99% of the time with
  work queued, waiting for resources and gold, not for a free builder.
- Caveat: B-E ran on the login-settle defect (`4062d1ec`), so the queue did
  not start builds on login; the real queue effect is the same or larger. The
  re-runs (`ra`-`re`) were stopped by the owner as not worth a day.

**Decision (owner, 2026-12-09):** production runs `FOLKIDLE_VILLAGE_BUILDERS=2,3@6`
and `FOLKIDLE_VILLAGE_QUEUE=on` (set in `ops/oracle/.env`, app restarted; log
"Village: builders 2, 3 from Town Hall 6, queue on."). Revert = remove the two
lines and `docker compose up -d app`.
