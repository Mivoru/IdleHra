# F6 - Complete account erasure: proposal (2026-12-10)

Status: **PROPOSAL, not merged into the release candidate.** Branch
`proposal/f6-complete-erasure` (worktree `IdleHra-f6`), built on
`rc/prerelease-2026-12-11`. Nothing here has been run against production,
and no production row has been deleted.

**Round 4 (2026-12-10, owner review of round 3).** The owner asked for three
checks before approval. Each now has an answer on the branch:

| Check | Answer |
|---|---|
| The journal must be on lasting storage, outside the image and outside the restored database | A bind mount of `ops/oracle/erasure/` on the box's own disk. A rebuild, a `docker compose down -v` and a `pg_restore` leave it alone. In production the server **refuses to start** if `FOLKIDLE_ERASURE_JOURNAL` is unset or cannot be written (`ErasureJournal.FromEnvironment`), and three tests pin that. The fallback file inside the container exists only outside production. |
| An old JWT must not write again, also after a restart | `ErasedAccountTokenTests`: a player with a REST call and a game session behind them (both caches warm) is erased. The same token then gets 401 from an authenticated route, and "Unknown account" from the WebSocket handshake, with no session lock, login generation or push-token key in Redis. A second, freshly started server answers the same. With `ForgetErasedAccount` disabled the route answers 503, not 401: the token got through. |
| Production log rotation not checked | Rotation is now in the repository: `x-logging` in `docker-compose.yml`, five files of 10 MB per container, on all four services. It takes effect when the containers are recreated at the next deploy. The box's `daemon.json` is still unread, because reading it is a production action; the README gives the one command to check after the deploy. **This part stays open until that check.** |

Also from the review: the round-3 start smoke used the shared local Redis
db 12, which held another run's keys. Further smoke starts run against a
Redis of their own.

**Round 3 (2026-12-10, afternoon).** The owner accepted R1 (with a
condition), R2-R7, and the two-step guild leave. They asked for four more
things. Each is now on the branch:
- R8: an erasure journal and a restore rule. Section "R8".
- A log inventory. Section "Logs".
- An answer to late Redis writes. Section "Late writes".
- A narrow legal-hold proposal. Section "Legal hold".

Still open: the payment retention period (accountant) and the decision to
merge.

**Round 2 (2026-12-10, afternoon).** The owner approved the approach in
principle, but not for merge. They decided R1-R7, set five technical
blockers, and asked for the exact retained fields and retention periods.
This document now records those decisions and what the branch does about
each one. Three items still need the owner or their accountant: the
payment retention period (R1), the backup rule (R8, new), and whether a
legal hold is needed (R2).

## The problem (finding F6)

`CompliancePurgeEngine.ExecuteGdprPurgeAsync` deleted 13 named tables and
then `PlayerRecords`. The schema has no foreign key to `PlayerRecords`, so
nothing cascaded. 59 tables with a `PlayerId` column, and several that name
a player through another column, were never touched. In the 2026-12-09
backup, 66 deleted accounts still had characters, gear, larders and income
history. Orphaned rows cannot be reached by any login, so this is a
data-protection completeness problem, not a security hole.

## What the branch changes

| File | Change |
|---|---|
| `server/FolkIdle.Server/Engine/AccountErasurePlan.cs` | New. The single list of what an erasure does: 66 tables deleted by `PlayerId`, 13 handled by their own statement, 2 kept without the player (R1), and the Redis key inventory. |
| `server/FolkIdle.Server/Engine/CompliancePurgeEngine.cs` | Leaves the guild, refuses to erase a player who is still a guild member, deletes or rewrites every planned table in one Serializable transaction, then clears every Redis key in the inventory. |
| `server/FolkIdle.Server/Engine/TelemetryStreamer.cs`, `LeaderboardCronEngine.cs`, `RedisPlayerSessionLock.cs` | Name their Redis keys so the erasure uses the same names. Behaviour unchanged. |
| `server/FolkIdle.Server/Program.cs` | Passes the session registry to the purge, so guild members hear about the leave. |
| `server/FolkIdle.Server.Tests/AccountErasureTests.cs`, `ErasureJournalTests.cs` | 10 + 4 tests (below). |
| `server/FolkIdle.Server/Engine/ErasureJournal.cs`, `ErasureJournalSweeper.cs` | R8: the journal, and its start-up and hourly pass. |
| `server/FolkIdle.Server/Network/NetworkBroadcastSystem.Auth.cs` | `ForgetErasedAccount`: an erased account leaves the auth caches at once. |
| `ops/oracle/docker-compose.yml`, `ops/oracle/README.md`, `.gitignore` | The journal's volume and path, the restore rules, and the journal kept out of git. |
| `ops/maintenance/f6-orphan-cleanup.sql` | The one-time cleanup of rows already orphaned. Dry run, then a transaction that ends in `ROLLBACK`. **Not run.** |

## Owner decisions R1-R7, and what the branch does

### R1 - Payment records: keep only what accounting needs, without the account

**Decision.** Keep only records strictly needed for accounting, refunds,
payment reconciliation and receipt replay protection. Remove the link to
the game account. An orphaned numeric `PlayerId` is not proof of anonymity.

**Done.**

| Table | Columns kept | Purpose | On erasure |
|---|---|---|---|
| `PrimaryPurchaseLedgers` | `TransactionId` (store order id), `ProductId`, `PurchaseState` (completed or refunded), `TimestampProcessed` | Accounting record of a sale; a later store refund notice is matched by order id | `PlayerId` set to 0 |
| `ProcessedTransactions` | `TransactionId`, `ProductId`, `PremiumDiamondsGranted`, `ProcessedAtEpoch` | Replay protection: the same receipt can never credit diamonds twice; the refund path reads the granted amount | `PlayerId` set to 0 |
| `EventHorizonPremiumLedgers` | none | It holds balance movements of the game wallet. It is not an accounting record, because the store's order is. | **Deleted** |

- **Price.** No table stores the price paid. The store (Google Play or
  Apple) is the record of money, and the order id is the link to it.
- **Refunds.** A refund notice after the erasure still marks the purchase
  refunded. `HandleRefundAlertAsync` treats a missing player as nothing to
  claw back.
- **What still identifies.** The store's order id can lead to the payer
  only through the store's own records. Keeping it is the point of the
  record (GDPR Art. 17(3)(b), a legal obligation).
- **Owner's condition (round 3).** These rows are **pseudonymised, not
  anonymous**, and must be treated that way:
  - Keep them only for the accountant's period.
  - Restrict who can read them. Today that means anyone with database
    access, which is the owner alone.
  - Never join them back to game data.

**Retention period: open, for the owner's accountant.** Czech accounting
law sets 5 years for accounting records (10 for financial statements). It
is the accountant's call which of these rows are accounting records. When
the period is known, a daily sweep should delete `PlayerId = 0` rows older
than it. That sweep is not built, because the period is not known.

**Production data.** Store purchases are not live: Google Play is not
published and Stripe (L5) is blocked. These tables are expected to be
empty in production. This was not checked against a backup in this round.

### R2 - `account_penalties`: no unlimited retention

**Decision.** Do not keep penalty records indefinitely. Keep them at most
12 months, and only with a documented purpose and legal basis. Data for an
active appeal or legal claim may be kept separately with restricted
access. Otherwise delete.

**Done: deleted on erasure.** The table had two purposes: judging an
appeal, and recognising a repeat offence. Both need the account.
- After erasure, no account exists to appeal for.
- Nothing kept could link a new account to the erased one, so a repeat
  offence could not be recognised either.

So no purpose survives the erasure, and the 12-month option has nothing to
serve.

**Legal hold.** Under the owner's round-3 direction, a dispute never blocks the erasure. Specific evidence is exported beforehand under a written case record; see "Legal hold" below.

### R3 - `historical_market_archives`: only in a genuinely anonymised form

**Decision.** Setting `BuyerId` and `SellerId` to 0 is not proof of
anonymisation. Review timestamps, rare items, quantities and other fields,
and aggregate if needed.

**Done: the erased player's trades are generalised.**

| Column | Before | After, on a trade the erased player was part of |
|---|---|---|
| `SellerId` / `BuyerId` | player ids | the erased side set to 0, the other side kept |
| `OriginalOrderId` | the sell order | 0 when the erased player sold. Kept when they bought, because it is the other player's order and that player's "sold" check reads it. |
| `EquipmentInstanceId`, `CommodityId` | row ids that lead to whoever holds the item | cleared |
| `ExecutionTimestampEpoch` | milliseconds | cut to the start of the UTC day |
| `BaseItemId`, `QualityTier`, `ExecutionPrice`, `FeeBurned`, `OrderType`, `IsQuarantined` | | kept |

What is left of each trade (item, quality, price and day) is what the
public price chart already shows to every player. Prices are unchanged.
The price history and the 7-day rolling average move only by where these
trades fall within a day.

**Residual risk, accepted by the owner (round 3) as stated, not as absolute
anonymity.** A rare item traded on a given day is still visible as a
trade, as it was on the public chart before. Anyone who saw that trade
in chat could still connect it to a name. Aggregating the archive into
daily price buckets would remove even that, but it would change how
price history is stored for everyone. I recommend the row-level version
above. Aggregation is a possible later step if the owner wants it.

### R4 - `conversation_messages`: delete the whole 1:1 conversation

**Done.** Every row where the erased player is one of the pair is deleted.
The table stores a pair (`LowPlayerId`, `HighPlayerId`), so group
conversations cannot exist in it.

### R5 - `chat_channel_messages`: delete what the player wrote

**Done.** Messages by `SenderPlayerId` are deleted. Other players' messages
in the same channel stay.

### R6 - Analytics and diagnostics

**Done.** `player_funnel_events`, `split_brain_incidents` and
`GuildContributionLedgers` are deleted per player.

**Derived data checked.**
- `GuildContributionLedgers` is read only by `GuildLogisticsDepotEngine`,
  for a member's own running total. The guild's depot stock is a separate
  row and does not change, so guild totals stay consistent.
- No stored aggregate is built from `player_funnel_events`. The funnel
  report counts rows when it runs, so an erased player drops out of later
  reports.
- `split_brain_incidents` only stops compensation for the same incident
  from being paid twice.

### R7 - Mail the player sent to others: no original sender name

**Decision.** Do not keep the erased player's `SenderName` in another
player's inbox. Replace it with a neutral value, and check the body and
attachments.

**Finding: no code path writes a player's name into another player's
inbox.** All nine writers of `MailboxInstances` were read. Their senders:

| Writer | Sender name |
|---|---|
| Seasonal boss rewards | the boss's name |
| World boss forge and ledger (×3) | the boss's name |
| Market sale | none |
| Split-brain compensation | the system |
| Ascension reset | the system |
| Pet found | the pet's name; the mail goes to the owner, whose inbox is deleted with them |
| Admin mail | typed by the admin |

There is no player-to-player mail and no gift mail between players. So
there is nothing to rewrite today, and the branch adds no rewrite. Matching
on a name would risk renaming a boss's mail if a player had picked the
same name.

**Guard for the future.** If player-to-player mail is ever added, it must
store the sender's player id. The schema guard test already treats a
`SenderPlayerId` column as one that names a person. It would then fail
until the erasure decides what to do with it, which is where "Deleted
player" belongs.

## The owner's technical blockers

| # | Blocker | What the branch does | Test |
|---|---|---|---|
| 1 | A failed `LeaveAsync` must not be logged and ignored | The purge transaction first checks that the player has no `GuildMembers` row. If one remains, it rolls back and erases nothing. `LeaveAsync` reports its own failure as "not left", the same as for a player in no guild, so this check is the reliable gate. Each retry leaves again first. | `AFailedGuildLeave_StopsTheErasure_AndKeepsEverything` |
| 2 | Guild notices only after a commit; none repeated by a retry | The erasure is two committed steps, and each is a state the game already knows (below). The leave notice is queued only after the leave's own commit. A rolled-back erasure leaves a player who really left their guild, which is what the notice said. A retry finds no membership and sends nothing. | `ARolledBackErasure_SendsOnlyTheNoticeOfTheCommittedLeave_AndARetryAddsNone` |
| 3 | Audit all Redis player data | Every Redis write in the server was listed (below). Each category is erased, and the erasure can run twice safely. If Redis fails after the database commit, the purge retries three times, then logs the player id and how to finish by hand. | `TheErasureClearsEveryRedisKeyOfThePlayer_SparesOthers_AndCanRunAgain` |
| 4 | Regression tests for 1-3 | The three tests above. Each was checked to fail when its fix is removed: with the membership check disabled, test 1 fails; with one Redis key left out, test 3 fails and names the key. | |
| 5 | Orphan cleanup stays dry-run / `ROLLBACK` | It does. It now follows R1 and R3 too: payments set to 0 instead of deleted, archive rows generalised. | Syntax-checked on a throwaway empty database (79 count queries, then `ROLLBACK`); never run on real data |

**Why two steps and not one transaction (blocker 2).** The guild leave
lives in `GuildManagementEngine` with its own retrying transaction. That is
the same path as the Leave button, with succession and guild closing. One
transaction would mean a second copy of that logic inside the purge.
Instead:
- Step 1, leave the guild. It commits, then notifies.
- Step 2, erase. One Serializable transaction that refuses if a membership
  row exists.

Every intermediate state is one the game already produces: a player who
left their guild. If the owner prefers one transaction, `LeaveAsync` can
be refactored to run inside a caller's transaction, with its notice moved
after the outer commit. That is a larger change to a live path.

## Redis inventory (blocker 3)

Found by listing every Redis write call in the server:

| Key | Holds | Erasure |
|---|---|---|
| `player:{id}:session_state` | the session's live state | deleted |
| `player:{id}:gold_buffer`, `wood_buffer`, `stone_buffer`, `iron_ore_buffer` | pending deltas | deleted (before this round, only gold was) |
| `player:{id}:push_tokens` | device push tokens | deleted |
| `lock:player:{id}`, `lock:player:{id}:gen` | session lease, login generation (F18) | deleted |
| `telemetry:last_event:{id}` | last telemetry event | deleted |
| `telemetry:hot_counts`, fields `{id}:*` | event counters | fields removed |
| `players:dirty_session_state`, member `{id}` | write-behind queue | removed |
| `global:delayed_push_triggers`, members `{id}\|*` | scheduled pushes | removed |
| `leaderboard:mastery`, member `{id}` | the player board | removed; the next rebuild reads the database, where the player is gone |
| `boss:*:contributions`, field `{id}` | world boss damage | removed |

The purge's own "erasure done" telemetry event no longer carries the
player id, because it would have written `telemetry:last_event:{id}` back.

These hold nothing about the player:
- pub/sub channels (chat, session eviction), which store nothing;
- `migration:{token}`, which expires after 30 seconds;
- guild boards, locks and world-first keys, which name no player.

In-process memory caches (for example leaderboard responses) expire on
their own within minutes. A Redis write that was already in flight at the
moment of erasure could recreate a buffer key. The session is closed and
its flushes are awaited before the erasure starts, so this needs a write
that outlives both. It is a residual risk, not a reproduced one.

## R8 - backups: the erasure journal (round 3, implemented)

The box keeps 7 nightly dumps and the PC keeps 30, so a restore could bring
back an account erased up to 30 days earlier. The owner set the rules; this
is how the branch meets each one.

| Owner's rule | On the branch |
|---|---|
| Keep only a stable, opaque id and the erasure date | `ErasureJournal` writes one line, `{playerId} {UTC time}`. No email, name, IP or account guid. |
| Store it outside the database backups, where an older version cannot overwrite it | A file: `FOLKIDLE_ERASURE_JOURNAL`, mounted from `ops/oracle/erasure/` on the box (`docker-compose.yml`). Git ignores it, and the push-to-deploy only updates tracked files. The ops README forbids restoring or copying over it. |
| Apply every journaled erasure after a restore, before the app accepts logins | `ErasureJournalSweeper.RunAtStartupAsync` runs in `Program.cs` before cold recovery and before the gateway opens. A journaled account that exists again is erased again through the full purge, and its Redis keys are cleared. The restore procedure itself is unchanged: stop, `pg_restore`, start. |
| Remove an entry only after every backup with the account has expired | 40 days: the PC's 30, plus a margin for a late pull or a drill copy. Configurable with `FOLKIDLE_ERASURE_JOURNAL_DAYS`. Pruned by an atomic rewrite. |
| An automated restore test | `ARestoredBackupFromBeforeTheErasure_DoesNotBringTheAccountBack`, with the real tools (below). |

**Write-ahead.** The journal entry is written before anything is
erased, so an erasure that fails or is cut short is finished by the next
pass. If the journal cannot be written, the erasure still goes ahead,
because the player asked for it. That one id is reported loudly, since it
is then unprotected against a restore.

**The automated restore test** works in its own database:
1. Migrate it and add two players with a character each.
2. Back it up with `pg_dump -Fc`.
3. Erase one player.
4. Restore with `pg_restore --clean --if-exists --no-owner`, the
   runbook's command. The test asserts the account really came back.
5. Run the start-up pass and assert the account and its character are
   gone again, while the other player is intact.

With the journal write disabled, this test fails.

**What this does not cover:**
- A dump older than 40 days. The README says not to restore one without
  the owner's decision.
- Loss of the box's disk. If the box is rebuilt from the PC's dumps, the
  journal is gone with the disk. Proposal, not built: let the PC's backup
  pull also copy the journal as dated files, and treat the union of those
  copies as the journal.

## Logs (round 3): what they hold, why, how long

| Where | What it holds about a player | Why | How long |
|---|---|---|---|
| Server stdout (`docker compose logs app`) | Player ids, in about 120 log lines (kicks, purges, split-brain, failures). No email, name, IP, chat text or password-reset link in production: the console mail sender that prints a link is registered outside Production only. | Diagnosis | Docker's default `json-file` driver, and compose sets no `logging:` options. That means **no rotation unless the box's `daemon.json` sets one: not checked**, because it would mean reading production. Proposal: `logging: {driver: json-file, options: {max-size: 10m, max-file: 5}}` on every service, which keeps days to weeks. |
| Caddy (reverse proxy) | No access log: the Caddyfile has no `log` directive, so Caddy writes no per-request lines with IPs. Runtime messages go to its stdout. | TLS and certificates | As above |
| Postgres container log | Errors and connection problems; no statements, by default | Diagnosis | As above |
| Telemetry | Redis only (`telemetry:*`, erased with the player) and stdout | Hot counters | Erased with the player |
| `AccountAnalyticsLogs`, `player_funnel_events` | Per-account events | Analytics | Erased with the player |
| Database dumps | Everything | Restore | 7 days on the box, 30 on the PC; the R8 journal covers them |
| Resend (password-reset mail) | The recipient address and the message | Delivering the mail | Resend's own retention; outside this repo |
| Firebase Cloud Messaging | Push tokens | Push delivery | Google's retention; the tokens are erased here |
| External logging or error tracking | None in use (no Sentry, Application Insights, OpenTelemetry, Serilog sinks) | | |

## Late writes (round 3)

The owner asked for either proof that every write path is closed once
the erasure starts, or a lasting marker against late writes. The branch
does both parts that are possible, and states what is left.

**Found, and fixed.** The network layer caches account id to player id,
and each account's session nonce, for the whole life of the process. A
token issued before the erasure (JWTs live 24 hours) still resolved to
the erased player from that cache. So for up to a day:
- REST routes would accept it and write rows for a player who no longer
  existed;
- a WebSocket handshake would write the session lock and the login
  generation key, which never expires, back into Redis.

The purge now raises `AccountErased` after its commit. `Program.cs`
wires it to `NetworkBroadcastSystem.ForgetErasedAccount`, which drops
both cache entries. The next lookup reads the database, finds no account,
and refuses with "Unknown account".

**Every Redis writer, and what it needs.**
- These need a live session: session state, the four buffers, world boss
  damage, telemetry, the dirty set. The session is closed and its flushes
  are awaited before the erasure.
- These need a signed-in request: push tokens, the session lock, the
  login generation. After the commit, no request can resolve the erased
  account any more.

**What is left is a window of milliseconds.** A request that passed its
auth check just before the commit can still write a moment after it. The
journal's hourly pass covers that, for 40 days:
- It runs the Redis erasure again for every journaled id.
- It deletes any row written for an erased id after the erasure
  (`EraseLateRowsAsync`). A leader's guild membership row is reported for
  a hand fix, not guessed.

Test: `LateWritesAfterTheErasure_AreRemovedByTheNextPass_AndOthersAreUntouched`
writes a character row, a title row and both session keys after an
erasure; one pass removes them, and another player's rows stay. With the
late-row pass disabled, it fails. A second test,
`AccountErased_FiresAfterTheCommit_Only`, checks the event fires once on a
commit and never on a rollback.

**Cost.** The hourly pass runs about 75 small statements per journaled
id. With today's handful of erasures that is nothing. At hundreds of
erasures a month it is still well under a second an hour.

## Legal hold (round 3): a narrow proposal, not built

The owner's direction: ordinary erasure always runs, and a specific legal
dispute may justify keeping exactly defined evidence, with a recorded
reason, scope, people with access and a review date, deleted when the
reason ends. Penalties are not kept for hypothetical repeat offences.

The proposal, none of it built:
1. **No flag on the account and no blocking of the erasure.** The
   erasure runs as for anyone else.
2. **Evidence is exported before the erasure, only when a dispute already
   exists.** The owner exports the specific rows the dispute concerns,
   for example the penalty rows, or the purchase and its refund. They go
   to a restricted place outside the game database (an encrypted folder),
   never back into the game.
3. **A record per case**, kept with the evidence: the reason (which
   dispute or claim), the scope (which tables and rows), who may access
   it, the date it was taken, and a review date (at most 12 months, then
   reviewed again).
4. **Deletion when the reason ends**: the dispute is resolved, or the
   review finds no further need. The deletion date is written into the
   same record.
5. **The erasure journal is unaffected.** The evidence lives outside the
   game, so a restore or a sweep never touches it.

This is a written procedure for the owner, not code. Nothing in the game
needs to know about a hold, which is what keeps it from becoming a general
"do not erase" switch. Today there is no dispute, so there is nothing to
hold.

## Tests (2026-12-10, local Docker Postgres and Redis)

| Test | What it proves | Result |
|---|---|---|
| `EveryTableThatNamesAPlayer_HasAnAnswerInTheErasurePlan` | Every table with a column that names a person is in the plan. No table is in two sections. Every planned table exists. The delete and keep sections have a `PlayerId` column. | PASS |
| `APurgeEmptiesEveryPlannedTable_KeepsTheAllowList_AndSparesOtherPlayers` | A row in every table for the erased player and another player. After the purge: the erased player's rows are gone, the payment rows remain with `PlayerId` 0, the other player's rows are intact, and both archive cases come out exactly as R3 says. | PASS |
| `AnErasedGuildLeader_HandsTheGuildOn` | Succession | PASS |
| `AFailedGuildLeave_StopsTheErasure_AndKeepsEverything` | Blocker 1 | PASS; FAILS with the check removed |
| `ARolledBackErasure_SendsOnlyTheNoticeOfTheCommittedLeave_AndARetryAddsNone` | Blocker 2: three rolled-back attempts, then a good one; exactly one notice throughout | PASS |
| `TheErasureClearsEveryRedisKeyOfThePlayer_SparesOthers_AndCanRunAgain` | Blocker 3: 15 entries for the erased player and the same for a player whose id starts with the same digits | PASS; FAILS with one key left out |
| Filter `AccountErasureTests\|CompliancePurge\|Guild` | Existing purge and guild tests still hold | 52 PASS |
| `TheJournalIsWrittenFirst_SoAFailedErasureIsFinishedByTheSweep` | R8 write-ahead | PASS; FAILS without the journal write |
| `ARestoredBackupFromBeforeTheErasure_DoesNotBringTheAccountBack` | R8 restore, with `pg_dump` / `pg_restore` | PASS; FAILS without the journal write |
| `LateWritesAfterTheErasure_AreRemovedByTheNextPass_AndOthersAreUntouched` | Late writes, database and Redis | PASS; FAILS without the late-row pass |
| `AccountErased_FiresAfterTheCommit_Only` | The cache eviction trigger | PASS |
| `ErasureJournalTests` (7) | Format, retention, a damaged line, a missing file; in production a missing or unwritable path stops the start | PASS |
| `ErasedAccountTokenTests` | An old JWT after the erasure: 401 and "Unknown account" on the erasing server and after a restart; no Redis key written | PASS; FAILS (503, token accepted) without the cache eviction |
| Filter `Erase\|Erasure\|CompliancePurge\|Guild\|Session\|Auth` | Round 4 with the auth and session paths | 148 PASS |
| Filter `AccountErasureTests\|ErasureJournalTests\|CompliancePurge\|Guild\|Session` | Round 3, with session and guild paths | 115 PASS |
| Start-up smoke | The F6 server, a throwaway database and a journal with one entry | "Erasure journal: 1 entries ..." printed before "Gateway is now open"; the server started |

The full server suite on this branch is queued for the night of
2026-12-10/11, after the release candidate's run.

## The one-time cleanup of existing orphans

`ops/maintenance/f6-orphan-cleanup.sql` was regenerated from the plan as
decided above. Its default run deletes nothing:

- **PART 1, dry run (read only).** Counts orphaned rows per table,
  including payments, chat, conversations, listings, the archive,
  relationships and lineage. It lists guilds whose leader no longer
  exists.
- **PART 2.** One transaction that ends in `ROLLBACK`.

The order to run it in, by the owner's rule:

1. Take a fresh backup and confirm it restores.
2. Run PART 1 on production (read only) and keep the counts.
3. Restore the backup into a throwaway database. Run PART 2 there with
   `COMMIT`. Compare its counts with PART 1, and play a surviving account
   on that copy.
4. Promote a successor by hand in any guild whose leader is gone.
5. Only with the owner's explicit approval: run PART 2 on production in a
   maintenance window, with `COMMIT`.

Rollback: restore the backup from step 1. A delete has no other undo.

## What remains open

| Item | Who |
|---|---|
| R1 retention period for the two payment tables | Owner's accountant |
| Legal hold procedure (written above, no code) | Owner |
| R3 row-level generalisation (done) or daily aggregation | Owner (recommended: row-level) |
| R8: copy the journal off the box (PC pull), against disk loss | Owner |
| Log rotation: compose `logging:` is on the branch; confirm on the box after the deploy (`docker inspect`), and read `daemon.json` | Owner (a production read) |
| Approval to merge the branch into a candidate | Owner, after the full suite |
| Running the orphan cleanup | Owner, after steps 1-4 above |
