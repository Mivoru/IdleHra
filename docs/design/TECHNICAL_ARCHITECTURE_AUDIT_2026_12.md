# FolkIdle - technical architecture audit (2026-12, phase 2)

Deliverable B. It covers:

- the engineering foundation;
- confirmed issues;
- risks;
- recommendations;
- scaling.

Evidence labels as in F: **Code**, **Prod** (read-only, 2026-12-09),
**Measured** (a test or command run during this audit), **Doc**,
**Judgement**. Phase-1 items D6 (REST types), D7 (slot register) and D8
(inventory bloat) are referenced. They are not repeated except where there
is new evidence.

---

## 1. Summary

- **The foundation is sound for its size.** The server owns the
  simulation, and the client is a peer. Specifically:
  - one tick thread with queue-drain results;
  - a generated wire;
  - 2,010 server tests and 976 client tests;
  - parity tests between the live and offline simulations;
  - a power ledger and wall benchmarks;
  - hooks that guard against stale builds, packet drift and invalid
    content.

  Do not rewrite any of it.
- **The biggest structural risk is duplicated combat.** The swing is
  implemented, or mirrored, in at least seven places, kept in step by parity
  tests. Every combat feature costs five to seven edits. It is the reason
  that monster traits (A, G3) are expensive. T2 proposes one shared kernel,
  extracted incrementally.
- **The second risk is hand-mirrored data across the wire.**
  - REST types are hand-written (phase-1 D6).
  - `serverMirrors.test.ts` holds 67 tests that pin client copies of
    server tables.
  - The mirrors are guarded, which is good. Each one is still a place where
    a new field can be forgotten.
- **Operations are thin for a live game:**
  - no logging framework (531 `Console.WriteLine`, 0 `ILogger`);
  - no external alerting;
  - one 2-vCPU box for app, database and cache;
  - test accounts mixed into production analytics.
- **Confirmed in this phase:**
  - production inventory bloat (14,557 item rows on one account);
  - a stale architecture document (the XP invariant);
  - placeholder content fields that are overwritten at load;
  - the income window defect (fixed in `95129fe3`).
- **Scaling.** 100 concurrent players is comfortable today. 1,000 needs
  measurement and probably a bigger box. 10,000 needs sharding of the tick
  by player, and that is not a near-term problem.

---

## 2. Architecture as it is

| Layer | Implementation | Assessment |
|---|---|---|
| Simulation | `SimulationEngine`: a partial class over 10 files, 2,859 + 1,636 + ... lines. A single dedicated thread at 10 Hz. `Dictionary<long, TickStatePayload>` mutated by `ref` | Sound. Single-writer design, no locks on the hot path (Code) |
| Per-player state | `TickStatePayload`, a large struct (1,123 lines) carrying three characters through a register swap | Fragile (D7). Works, guarded by tests |
| Results from off-tick work | 46 `ConcurrentQueue<>` on `PlayerSessionRegistry`, drained each frame | Sound pattern. The queue count grows with every system, which is coupling by convention |
| Persistence | EF Core + Npgsql, 106 entities, 60 indexes, 145 migrations. Asynchronous checkpoint with per-player FIFO, and flush before login | Sound. 111 `Serializable` transactions and 234 `FOR UPDATE` show careful money paths (Code) |
| Offline | `OfflineSimulationEngine`: a per-swing simulator, a 12 h cap, parity tests | Sound, and expensive to keep in parity |
| Network | HttpListener, hand-rolled WebSocket deflate, a fixed-layout `StateUpdatePacket` with a size guard, dirty-only broadcast plus keepalive | Sound. Dirty broadcast exists (`SimulationEngine.Broadcast.cs:21-51`), which answers the old 7 KB/s concern |
| REST | About 220 routes in `NetworkBroadcastSystem` (4,727 lines plus partials) | Large. Hand-mirrored types (D6) |
| Client | Svelte 5, 160 components, 90k lines. `rest.ts` is 3,699 lines and `Game.svelte` 1,913 | Fine. Typecheck ratchet at 4 |
| Content | `server/GameData/*.json` plus 137 C# registry, engine and rules classes | Most content is code, not data (see 4.4) |
| Tests | 2,010 server tests (Postgres in Docker) and 976 client tests. `exercise.mjs` plays the real game | Strong. `exercise.mjs` is the most valuable guard |
| Deploy | One Oracle Ampere box: Caddy, app, Postgres, Redis. Migrations on the container entrypoint. Nightly backup plus a pull to the owner's PC | Adequate for 3 players. Single point of failure |

---

## 3. Confirmed issues

| # | Issue | Evidence | Impact | Fix |
|---|---|---|---|---|
| B1 | **Income window overstated by up to 14.3%** | Code; fixed in `95129fe3`, not deployed | Rewards and prices | Done; deploy with the 1.148.0 patch note |
| B2 | **Inventory bloat in production.** One account holds 14,557 `EquipmentInstances` rows. Tiers 9-12 are never salvaged | Prod | Login, checkpoint and list load. The 2026-09-03 lag came from 17,836 rows | T3, together with A G2 |
| B3 | **The architecture document's XP invariant is stale.** It says `XP = MaxHp / 5`; the data pays 0.200 down to 0.118 per HP by region | Code against `CURRENT_IMPLEMENTATION_STATE.md` section 15 | Balance work built on a false premise | Update the document now (T9). Pin the real rule with a content test (A G4) |
| B4 | **Placeholder content fields.** `monsters.json` Armor and DodgeRating are overwritten at load by `MonsterDefenceCurve`. A reader of the JSON sees "dodge 0" | Code | Misleading data, and a trap for content edits | T8 |
| B5 | **Test accounts in production analytics.** The smoke guest returns on every deploy, and `--fresh-guest` runs create guests | Prod, Code (`smoke-screens.mjs`) | The funnel is unusable | T5, part of C R4 |
| B6 | **Funnel history is deleted with purged guests.** 66 of 82 registrants are gone, along with their funnel rows | Prod | No cohort analysis is possible later | C R4(d) |
| B7 | **No log levels or structure.** 531 `Console.WriteLine`, 0 `ILogger`, 359 `catch (Exception`, 6 bare `catch {}` | Code | Errors hide in noise; nothing can alert on them | T4 |

Not confirmed, and left open:

- **Where away combat gold comes from.** It is 97.6% of combat gold (Prod).
  It is unclear whether characters parked while the player is online are
  tallied as away gold. Check `SimulationEngine.Slots` against the
  `CombatAway` tally before using the split for design.
- **The flaky chat test** (`Test_ChatEngine_BlockedListener...`) seen once
  in CI (Doc). It was not reproduced.

---

## 4. Risks and fragile patterns

### 4.1 Combat implemented many times (highest structural risk)

These places implement or mirror the swing or its expected value (Code):

1. `SimulationEngine.CombatTick` (live).
2. `OfflineSimulationEngine` (away).
3. `HuntingProjection` (the advisor, plus survival).
4. `CombatSimulator` (tests and tools).
5. `DungeonSimulator` / `DungeonRunner`.
6. `NavSimulator`.
7. `BossGearBenchmark` (walls).
8. `WorldBossStrike` / `GuildCombatSimulationEngine`.
9. `CombatDamageModel`, which is shared by some of the above.

**Seven parity test files** keep these in step:

- `OfflineCombatParityTests`
- `OfflineDefenceParityTests`
- `OfflineLootParityTests`
- `CombatGoldParityTests`
- `WarMechanicParityTests`
- `AutomationRuleParityTests`
- `OfflineParityBaselineHarness`

This works. The memory notes and documents record the parity bugs it
caught. It makes every combat change an N-way edit.

### 4.2 Hand-mirrored data across the wire

- `rest.ts` hand-writes about 196 response interfaces (phase-1 D6).
- `commands.ts` and `aptitudes.ts` copy:
  - milestone tables;
  - aptitude names;
  - rarity names and odds;
  - affix ids, by index (CLAUDE.md "an index on the wire").
- `serverMirrors.test.ts` pins 67 of these by regex over C# source.

A regex mirror test breaks when the C# formatting changes. It does not
catch a new field that nobody mirrors. Generation (T1) is the structural
answer.

### 4.3 The slot register swap

Phase-1 D7, unchanged. Three characters share one active register,
swapped field by field (`SimulationEngine.Slots.cs`). Every new
per-character field must be added to the swap. Its absence is a silent
cross-character bug: the documents record several of these.
`StateReloadMerge` has the same shape for reloads: it lists fields to
carry, for example `SunderStacks`.

### 4.4 Content as code

- Of 137 registries, engines and rules, most hold content tables in C#:
  - War and Hearth trees;
  - deeds, missions and titles;
  - affixes, traits and milestones;
  - Ascension, seasonal bosses and Great Works;
  - pets and cosmetics.
- Only monsters, items, gathering nodes and balance constants are JSON.

This is defensible: type safety and tests. It means a content change is a
code change, a build and a deploy. A designer cannot tune without a
developer.

### 4.5 Off-tick work and coupling by convention

- 73 `Task.Run` calls and 46 result queues.
- Each new system adds a queue and a drain on the tick thread.
- `ReloadState` after out-of-band database writes has lost state more than
  once:
  - the armed Ascension step (#483);
  - death edges and village output (#486).

The pattern is "every engine that writes the DB out of band ends with
`ReloadState`, and `StateReloadMerge` must know every field that should
survive". It is a list, not a mechanism.

### 4.6 Operations

| Area | State | Risk |
|---|---|---|
| Logging | `Console.WriteLine`, no levels, no structure | High for incident diagnosis |
| Monitoring and alerting | A tick-duration histogram exists in the heartbeat (`TickDurationBucketCount*`). No external uptime check or alert was found in `ops/`. The Prometheus scripts are for local k8s only | Outages are noticed by players |
| Backups | Nightly dump and a pull to `D:\FolkIdleBackups`. A restore was done during the Supabase move | Good. Schedule a restore drill (quarterly) |
| Capacity | 2 vCPU, 11.6 GB. App at 8.4% CPU and 234 MB with about 2 players online (Prod `docker stats`) | Ample for now |
| Single point of failure | App, Postgres and Redis on one box | Acceptable at 3 players. Document an RTO |
| Migrations | Run on the container entrypoint. Some are not additive | Correct pattern. Keep the "backup first" step in the deploy skill |
| Security | PBKDF2, `AuthThrottle` on credential routes, revocable sessions with step-up, CSP enforced by a test. No secrets in git (checked: none tracked) | Good. No penetration test |

---

## 5. Scaling: 100 / 1,000 / 10,000 concurrent players

**Measured.**

- Production: 2 vCPU, app at 8.4% CPU with about 2 online players. That
  figure includes background crons and the idle baseline.
- `SustainedLoadTests`: 40 concurrent sessions in the test suite (Doc).
- The broadcast is dirty-only plus keepalive (Code). The old 7 KB/s per
  player figure (Doc, NEXT_STEPS) predates it.

**Projected** (Judgement, not measured):

| Scale | Tick thread | Database | Network | Verdict |
|---|---|---|---|---|
| 100 | One thread at 10 Hz has 100 ms a frame. Per-player tick work is microseconds plus queue drains | Checkpoints are FIFO per player. Ledgers are daily rows | Dirty broadcast | **Comfortable on the current box** |
| 1,000 | Likely within budget. **Measure** with the existing heartbeat histogram under a 1,000-bot lockstep-off load | Checkpoint write rate and `EquipmentInstances` size (B2) matter. Item compaction (T3) first | About 1-7 MB/s depending on the dirty rate | **Probably needs 4+ vCPU** and Postgres tuning. Measure first |
| 10,000 | One thread is the ceiling. `_activePlayers` is process-local | One Postgres is fine for writes if item rows are compacted | Fine | **Needs the tick partitioned by player id across processes.** Shared systems (market, world boss, guild, chat) need a coordinator. This is the "horizontal blocker" `CURRENT_IMPLEMENTATION_STATE` section 10 already names. **Not a near-term problem** |

**Recommendation.** Do nothing for scale now. Add a load test at 1,000
simulated sessions, using the bot harness without lockstep, before any
marketing push.

---

## 6. Technical proposals

Same 14-point form as A section 11.

### T1 - Generate REST types

1. **Current.** `rest.ts` hand-writes about 196 interfaces. About 50 REST
   responses are anonymous objects.
2. **Problem.** It is the largest two-sources-of-truth surface left
   (phase-1 D6).
3. **Why it hurts.** Field drift is the codebase's dominant bug class
   (CLAUDE.md).
4. **Solution.**
   - Extend `--dump-protocol` to the REST response records.
   - Generate `rest.generated.ts`.
   - Convert anonymous responses to records as their endpoints are touched.
   - Add a CI `--check`.
5. **Player-facing behaviour.** None.
6. **Client.** Import the generated types; delete the hand-written ones as
   endpoints move.
7. **Server.** The record types; the dump tool.
8. **Data.** None.
9. **Economy and balance.** None.
10. **Dependencies.** None.
11. **Complexity.** M, done incrementally.
12. **Expected impact.** High for maintainability.
13. **Success measure.** The number of hand-written REST interfaces left,
    trending to zero.
14. **Test.** The CI check, like `generate-protocol.mjs --check`.

### T2 - One swing kernel

1. **Current.** Seven or more combat implementations, held together by
   parity tests (4.1).
2. **Problem.** Every combat feature is an N-way edit.
3. **Why it hurts.**
   - It blocks monster traits (G3) and any new mechanic.
   - Each copy can drift between test runs.
4. **Solution.**
   - Extract a pure `SwingKernel`: inputs are the attacker stats, the
     defender stats, war effects and an RNG. Outputs are the outcome and
     damage.
   - The kernel takes structs and allocates nothing, which keeps it
     tick-safe.
   - Move the copies onto it one at a time, in this order:
     `CombatSimulator` → `HuntingProjection` (expected value mode) →
     `OfflineSimulationEngine` → the live tick.
   - Keep every parity test during the move. They become the proof that
     the move changed nothing.
5. **Player-facing behaviour.** None.
6. **Client.** None.
7. **Server.** As above.
8. **Data.** None.
9. **Economy and balance.** None. Parity tests prove identical outcomes
   under the same dice.
10. **Dependencies.** None. Do it before G3.
11. **Complexity.** L, done incrementally. Each step can ship alone.
12. **Expected impact.** High for development speed on combat.
13. **Success measure.** Edits per combat mechanic, today 5-7, target 1-2.
    The parity tests stay green.
14. **Test.**
    - The existing parity suites.
    - A new kernel unit suite.
    - A bot week before and after shows the same numbers on the same seed.

### T3 - Compact the item store

1. **Current.** Every drop above the salvage line is one
   `EquipmentInstances` row. One account holds 14,557 rows.
2. **Problem.** Unbounded growth; the 2026-09-03 lag was 17,836 rows.
3. **Why it hurts.** Login, checkpoint, chest view and market projections
   all scan these rows.
4. **Solution.**
   - **(a)** G2's smart salvage, with an undo hold.
   - **(b)** Optionally, stack identical unaffixed materials and feeders as
     counted rows.
   - **(c)** A soft cap with a warning in the Chest view.
5. **Player-facing behaviour.** See G2.
6. **Client.** Chest paging, which may already exist (not checked).
7. **Server.** The salvage queue; stack rows.
8. **Data.** Additive migrations. Any stacking migration is not reversible
   without care, so a backup comes first.
9. **Economy and balance.** Auto-salvage gold rises (G2).
10. **Dependencies.** G2.
11. **Complexity.** M.
12. **Expected impact.** Medium now, high at scale.
13. **Success measure.** p95 item rows per account; checkpoint duration.
14. **Test.** Purge and salvage unit tests; `exercise.mjs` chest checks.

### T4 - Structured logging and alerting

1. **Current.** `Console.WriteLine` only. No alerts.
2. **Problem.** Incidents are found by players.
3. **Why it hurts.** With three players, one bad night is a third of the
   community.
4. **Solution.**
   - Introduce `Microsoft.Extensions.Logging` with JSON console output, as a
     thin `Log` facade so call sites change mechanically.
   - Export the heartbeat (tick histogram, queue depths, online count) as a
     log line every minute.
   - Add an external uptime check on `/gamedata`, plus an alert to the
     owner's e-mail or phone on failure, on tick p99 above 50 ms, and on an
     error-rate spike.
5. **Player-facing behaviour.** None.
6. **Client.** None.
7. **Server.** The logging facade; the heartbeat line.
8. **Data.** None.
9. **Economy and balance.** None.
10. **Dependencies.** The choice of uptime service is the owner's
    (outward-facing).
11. **Complexity.** S for the uptime check and heartbeat; M for the logging
    migration.
12. **Expected impact.** High for operations.
13. **Success measure.** Time from an incident to the owner knowing.
14. **Test.** A unit test for the log format; trigger a test alert.

### T5 - Mark test accounts

Part of C R4(a): an `IsTest` flag that the smoke guest, `--fresh-guest`,
`exercise` and the dev fixture set, and that every analytics query
excludes. XS-S. It is the first step of R4.

### T6 - Restore drill and RTO

1. **Current.** Nightly backups and a PC pull. One documented restore,
   during the move.
2. **Problem.** Restores are not exercised.
3. **Why it hurts.** A backup that has not been restored recently is a
   hope.
4. **Solution.**
   - A quarterly scripted restore of the latest dump into a scratch
     database, with a row-count comparison.
   - Write the RTO and RPO in `ops/oracle/README.md`.
5. **Player-facing behaviour.** None.
6. **Client.** None.
7. **Server.** A script in `ops/oracle`.
8. **Data.** None.
9. **Economy and balance.** None.
10. **Dependencies.** None.
11. **Complexity.** S.
12. **Expected impact.** Medium; it insures against the worst event.
13. **Success measure.** A drill passed in the last 90 days.
14. **Test.** The drill itself.

### T7 - Slot register to slot array

Phase-1 D7: `CharacterSimState[3]` passed by `ref`, with nothing to swap.
**Not now.** Do it when the tick is next restructured, ideally together
with T2's live-tick step. Complexity L.

### T8 - Content data that means what it says

1. **Current.** `monsters.json` Armor and DodgeRating are placeholders
   overwritten at load. 90 legacy monster rows sit unused.
2. **Problem.** The data lies to its reader.
3. **Why it hurts.** A content edit to dodge does nothing, silently.
4. **Solution.**
   - Remove the overwritten fields from the canonical rows, or have
     `validate_content.py` refuse a non-placeholder value there.
   - Mark legacy rows with an explicit `"Legacy": true`.
5. **Player-facing behaviour.** None.
6. **Client.** None.
7. **Server.** `ContentRegistry` validation.
8. **Data.** JSON.
9. **Economy and balance.** None.
10. **Dependencies.** None.
11. **Complexity.** XS-S.
12. **Expected impact.** Low-medium; it prevents a future silent bug.
13. **Success measure.** Not applicable.
14. **Test.** The content validation hook.

### T9 - Documentation drift

Update `CURRENT_IMPLEMENTATION_STATE.md` section 15 (the XP invariant) now.
Add a content test that pins the real reward rule, so the document can cite
a test instead of a claim. XS.

### T10 - A load test before growth

Run the bot harness without lockstep at 100, 500 and 1,000 sessions against
a production-sized box. Record the tick histogram, the checkpoint queue
depth and the database CPU. Do it before any marketing push, not before.
M.

---

## 7. What not to do

- **Do not rewrite the tick for Redis or statelessness.** The reasons in
  `CURRENT_IMPLEMENTATION_STATE` section 10 still hold.
- **Do not replace the market's serializable matching.**
- **Do not move all content to JSON in one pass.** Move a table when a
  designer needs to tune it.
- **Do not split the server into services.** One process with clear
  domains is right at this size.
