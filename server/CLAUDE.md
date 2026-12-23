# FolkIdle server

Loaded when working under `server/`. Cross-cutting rules, and the ones that
must always be in view, stay in the root `CLAUDE.md`.

## Rules that are load-bearing

**Raw SQL must match the table name.** EF defaults to PascalCase
(`"PlayerRecords"`, double-quoted), but a set of entities carry `[Table(...)]`
snake_case overrides — `characters`, `character_lineage_registry`,
`player_achievements`, `monster_codex_entries` and others. The full table is in
`docs/architecture/CURRENT_IMPLEMENTATION_STATE.md` §3. Getting this wrong
throws a relation-does-not-exist at runtime, never at compile time.

**Two gold paths, and mixing them pays the player twice.** Gold earned where no
database row was written (combat, auto-salvage) goes on the payload's
`CurrentGold` *and* `RedisPendingGoldDelta`, and the checkpoint banks it. Gold
earned where an engine already credited `CommodityRecords["gold"]` (any chest
sale, chest, claim or payout) must touch neither: after its commit it calls
`PlayerSessionRegistry.AnnounceWalletChange(player, gold, diamonds)`. The
balance is then read back from the row and the header shows "+1 250"
(`WalletTickCoordinator`). Adding it to the pending delta double-pays one
checkpoint later, where nothing connects the two; telling nobody leaves the
header wrong until something unrelated reloads the player, which is how an
opened chest shipped.

**The row is not the whole balance.** Kill gold waits in Redis for up to five
minutes. `GoldHandedToRedis` / `GoldHandedToWriter` on the payload say how much
left it, so a read of the row can tell what it is missing (`NotInTheRow`). Before
anything spends, `BankBufferedGoldAsync` puts the buffer into the row: the router
does it for every POST, `SafeDispatchAsync` and `RequestFlush(Command)` for every
command. Whatever claims a gold buffer must hold `RedisWriteBehindEngine._gate`;
two claimants at once pay the same gold twice (`WalletSyncTests`).

**A Redis frame is not a checkpoint, and the server's own Logout is not a
client.** `TrackState` used to return whenever `RedisSessionCache.TryStoreFrame`
took a frame - including at the boundary - so with Redis up (dev and production
both) the periodic path never reached `FlushState`. The frame is eleven fields
(level, xp, lineage, logout stamp, epoch, quarantine, gold, three
counters); the checkpoint writes everything else on `PlayerRecords` - the four
attributes, `UnspentAttributePoints`, diamonds, skill points, the larder,
potions, quests, the chronicle pass. None of that was durable on a live session.
The safety net was broken the same day: no client sends opcode 6, so the only
`Logout` is the one `NetworkBroadcastSystem`'s socket-closure block enqueues with
`LogicEpochCounter` at 0, and the epoch gate answered it with
`TerminateSessionForSecurity` - a disconnect that skips the flush. Ask which of
the two paths carries a new field; adding to the frame alone is adding to a cache.
Since task 43 the checkpoint itself is **asynchronous**: `RequestFlush` snapshots
the payload onto `CheckpointWriter` (4 partitions, FIFO per player) and the
commit comes back as a `FlushAck`. The snapshot's epoch is `LogicEpochCounter +
FlushesInFlight` and the gold delta moves onto the job - so never stamp or flush
a payload by hand around it, and never call `FlushStateAndAdvance` on the tick
(`CheckpointOffTickGuardTests`; only login may). Engine work that must read the
flushed rows goes in the `then:` continuation; a failed flush un-suspends with
`CheckpointFailed` (44). A login awaits `WaitForPendingFlushesAsync` so it never
reads the row a logout is still writing.

**Check which material namespace a feature needs before writing code.** Several
string spaces share one `CommodityRecords` table: gathering slugs (`raw_log`,
`wood`) with no `items.json` entry, catalogued items, and a `*_crafting_material`
space. Anything keyed on `ItemDefinitionId` silently rejects the first. ORE is
settled — one per region, common and rare, listed in
`VillageManagementEngine.TierMaterials` and matched by the gathering loot tables
and the guild's buff tiers. Six defects in one day came from confusing these.

**A field on `StateUpdatePacket` must be loaded at login or declared
runtime-only.** `WorldBossAttemptCount` was written by one notification and
loaded by nothing, so after a relogin it read as zero and the screen offered
three spent attempts to a server that silently refused them.
`StateUpdatePacketFieldCoverageTests` now checks the whole wire both ways: every
field is copied into the packet AND either hydrated or on
`RuntimeOnlyByDesign` with a reason. Adding a wire field forces that decision.

**Silent rollback is this server's favourite way to lie.** `ExecuteAttackAsync`
alone had three: the attempt cap, an empty larder, and a five-minute battle
session nothing put on the wire - so the button stayed enabled and did nothing
for the rest of a seven-day encounter. When a handler rolls back, ask what the
player sees. If the answer is "nothing", that is the defect, not the rollback.
(Task 25 made each of those answer with a result code, 38-42, and dropped the
larder rule.) The inverse lie is a **disconnect for an honest client**. A
validator that returns false gets `TerminateSessionForSecurity`, and a phone
reconnects quietly, so "the window closed a moment ago" and a double-tap inside
`ValidateCommand`'s 100 ms rule both read as "I pressed it and nothing
happened". Terminate a protocol violation. Answer a state race. The epoch
gate was the biggest instance: a stale `LogicEpochCounter` (a phone back from
the background, more than five checkpoints behind) terminated the session 556
times on the owner's account alone, and because `ForceDisconnect`'s close
reason says "token" the client read each one as signed out and restarted the
session. It answers `StaleClientState` (45) now. Every forced disconnect also
logs a `[kick]` line naming its handler and counts in
`folkidle_forced_disconnects_total` - grep the app log before guessing.

**Mutating REST handlers run concurrently; the router's striped lock is what
serialises them per account.** `ListenLoopAsync` used to await every handler
inline, so one trickled body at the unauthenticated asset handshake froze the
whole server — and that same one-at-a-time loop was, by accident, the only
thing stopping a double-tapped sale from racing itself. Now each request runs
on its own task (`RouteAsync`), and every non-GET request with a valid bearer
token holds `AccountStripes[hash(accountId) & 1023]` for its whole handler
(10 s wait, then a 429 with `Reason: AccountBusy`). **A GET is never locked,
so a new handler that mutates on GET must say so and take the lock itself.**
Bodies are read only through `ReadBodyAsync` (64 KB cap → 413, 30 s deadline →
socket aborted); `HttpRouterConcurrencyTests` greps for any `ReadToEndAsync`
that comes back. Caddy's `@api` handle buffers bodies before the app sees them.

**A calendar-gated feature needs a way to open it, or it is untested most of
the month.** The world boss window is the 1st-7th and 15th-22nd, and
`exercise.mjs` struck only `if (active)`, so on 13-16 days a month nothing
pressed Strike. A SQL poke does not help either, because LiveOps finalises an
out-of-calendar window within one 60 s tick. `POST /api/v1/dev/worldboss/window`
(404 unless `FOLKIDLE_DEV_TOOLS=1`, which `run-dev.ps1` sets) is the way in,
and LiveOps respects it.

**A background worker that can throw is a feature that can vanish.** Every
`StartCron` loop runs in a bare `Task.Run`, so an exception anywhere in the loop
ends the task - no log, no restart, no other symptom. `CombatLootEngine` lost
its whole drain that way and equipment stopped dropping for every player on the
live server while kills, XP, gold, the codex and gathering all kept working; it
never reproduced locally because the trigger was Supabase's session pooler
refusing the sixteenth client (`EMAXCONNSESSION`, `pool_size: 15`) against
Npgsql's default pool of 100. Isolate every dequeued item in its own try/catch,
and bound the pool below the server's limit (`ConnectionStringDefaults
.WithBoundedPool`) so back-pressure is a queue rather than a throw. `CodexEngine`
had the same shape and is guarded now, and `GuildMatchmakingEngine` - the last
unguarded one - was guarded on 2026-09-10.

**That count was wrong, and counting it by hand is what made it wrong.** This
paragraph used to say "the other eleven `StartCron` loops do wrap their bodies,
checked 2026-09-09". There are **fourteen**, and seven of them had never
appeared in any audit. All seven turned out to be guarded, which was luck rather
than process. `CronWorkerGuardTests` is that audit made mechanical: it finds
every `StartCron` in the tree, fails on any that is not in a named inventory,
and fails on any with no `catch (Exception` at all. A new background loop cannot
now be added without somebody deciding about it.

A guard that starts AFTER `CreateScope`/`BeginTransactionAsync` is not a guard -
that is where the connection is acquired and where the throw comes from. See
`docs/drop_rates_investigation_2026_09_05.md`.

**An unbounded drain in a worker loop is a starvation bug.** `CombatLootEngine`
drains two queues in one loop; the gathering half was `while (queue.TryDequeue)`
with an `await` inside, which terminates only when the producer pauses. It does
not: a harvest enqueues one grant PER ROLL, the roll count is scaled by the
codex yield multiplier, and that multiplier was **71.9x** on a live account -
about 290 grants a second against a worker that could write thirty. Equipment
stopped for everyone with a gatherer online and only arrived at a relogin, when
the queue finally emptied. Take a BUDGET (the depth read once at the top of the
cycle), coalesce what can be added up, and report every queue's depth in the
heartbeat. `GatheringGrantStarvationTests` guards the shape.

**Every multiplier declares a cap or a curve, and `PowerCeilingTests` is the
ledger.** Nothing had ever computed what a maxed character multiplies up to, so
two runaways (codex yield 71.9x, codex damage 142.8x) were both found by a
player rather than by CI. The ledger prints every lever against its documented
maximum and asserts three things: total headroom stays within 0.5x-10x of the
monster ladder it has to climb, no single lever exceeds the product of all the
others, and any lever without a hard cap is a measurably diminishing curve.
Linear-and-uncapped is the one shape that is never allowed. It found uncapped
crit chance on its first run.

**Three paths grow a level, and each one has to be told separately.**
`ProgressionEngine` (a kill), `SimulationEngine.ApplyBulkExperience` (warp) and
`OfflineSimulationEngine.ApplyCombatXp` (away). That file's comments record the
XP formula diverging, then the skill point diverging - and the attributes were
the third: offline levels granted no STR/DEX/CON/LCK at all, which in an idle
game is most levels. The live account sat at level 86 with a fresh
registration's 50/50/50/25. `AttributeGrowthTests` guards all three.

**A stat that scales with the same term as its own constant is inert.** Monster
armour was `10 * regionTier` and its halving constant `30 * regionTier`, so the
tier cancelled out of `raw * K / (K + armour)` and every monster in the game
mitigated exactly 25% - authored, validated at start-up, read on every swing,
and incapable of distinguishing a Field Mouse from Malakor. Beside it,
`DodgeRating` was 0 on all 25 canonical monsters (the 68 legacy ones they
replaced had real values), so `HitChance` sat on its 0.95 ceiling and DEX bought
nothing. Both are derived from a monster's rank in its region now
(`MonsterDefenceCurve`, applied in `ContentRegistry.Initialize`), and
`CombatIdentityTests` fails if the canon ever goes flat again.

**`ProcessSubTick`'s three activity branches must each end in their own
`return`, or the next branch runs too.** The crafting branch had none, unlike
gathering right below it — so a character assigned to craft fell through into
full combat resolution against `fallbackId` (always 1, since every crafting
`ActivityId` lives in `ActivityIdBands.CraftingBand`, 5000+, always past
`ContentRegistry.Monsters.Length`). The craft completed correctly and gave no
sign anything else was happening; the character was also silently fighting
monster 1 every tick — real damage, XP, gold, loot, kills — for as long as it
had ever been assigned a crafting job. Found reading the file for an unrelated
refactor, not from a symptom, and live in production for an unknown length of
time before the fix (PR #7). `ProcessSubTickDispatchTests` pins the
exclusivity now.

**A number a test PRINTS is not a number a test CHECKS.**
`ProgressionRateTests` had been printing "the strongest regular takes 104% of
the geared health bar per second" in region 5 for months. Player HP was linear
in level, monster attack is geometric per region, and the curves crossed in
region 3 - a region-5 regular two-shot a fully geared character and the boss's
single blow exceeded the whole bar. The fix is
`ProgressionEngine.BaseMilliHpForLevel`; the guard is that the same block now
asserts the share stays in a band. When you add a measurement to a test, assert
on it or it is decoration.

**A multiplier with no ceiling becomes the economy.** `CachedCodexYieldMultiplier`
is +0.5% per codex level, a codex level is ten kills, and nothing bounded the
sum - it reached 71.9x and made one character out-earn the entire material sink
of the game twice an hour. It is capped at 2.0x now
(`CodexEngine.MaxYieldMultiplier`). The DAMAGE multiplier beside it was the same
linear formula and reached 142.8x on the reporting account - fixed 2026-09-06
(`CodexEngine.DamageMultiplierFor`) to `1 + 0.04 * sqrt(levelSum)`, a curve
rather than a hard cap, because unlike yield it feeds a monster ladder that
keeps climbing rather than an economy with fixed sinks. That account now reads
5.76x. `GatheringEconomyTests` prints supply and every sink in the same units -
read it before touching a yield or speed curve.

**Do not edit multi-line C# initialisers by blind string replacement.** One
such edit inserted a field into the middle of a four-term sum and silently
re-parented three bonuses onto the wrong field. It compiled and every test
passed. Read the surrounding lines first.

**A test that starts a background worker must stop it, because the queues are
STATIC.** `CombatLootEngine.DropRequestQueue` (and the other worker queues) are
static fields, so one worker drains every test's requests. A test that calls
`StartCron()` and never `StopCron()` leaves a worker running into later tests,
where it takes another test's loot and writes it through ITS OWN service
provider, into the wrong database. The victim fails with "no loot arrived",
nowhere near the test that caused it (PR #15, commit `1ef5318`). Start and
stop inside a `try/finally`, as `DropRecordTests.RunAsync` does.

**A leaderboard that pays diamonds needs a population floor, and the ranked
count is not the registered count.** Measured live: 29 registered accounts, one
above level 5, and the board carried `exercise######` throwaways left by
`exercise.mjs`. `LeaderboardTierRegistry` therefore gates twice — a tier pays
nothing unless the *ranked* population clears `MinimumRankedPopulation` **and**
is at least as large as the tier itself, because "top 100 of 40" is the bottom
half. `MinimumRankedLevel` keeps the throwaways off the board in the first
place. First place is capped at the Delve's own 60-a-week ceiling so the
leaderboard cannot quietly demote the game's calibrated diamond tap;
`LeaderboardRewardTests` asserts that against `DelveRegistry.MaxDiamondsPerWeek`
rather than trusting the comment.

**Don't touch the monster ladder or the balance curve casually.** Both are
measured by tests that print their tables (`ProgressionRateTests`,
`GatheringShareTests`, `MonsterLadderTests`), and the reasoning behind every
number is recorded in the backlog. `MonsterLadderTests` pins the *shape*, not
the values — retune freely, but the ladder may never descend.
