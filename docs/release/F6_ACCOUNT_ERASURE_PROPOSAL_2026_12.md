# F6 - Complete account erasure: proposal (2026-12-10)

Status: **PROPOSAL, not merged into the release candidate.** Branch
`proposal/f6-complete-erasure` (worktree `IdleHra-f6`), built on
`rc/prerelease-2026-12-11`. Nothing here has been run against production,
and no production row has been deleted.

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
| `server/FolkIdle.Server.Tests/AccountErasureTests.cs` | 6 tests (below). |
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

**Open: a legal hold.** If a penalty ever becomes part of an appeal or a
legal claim, the account must not be erased until the matter is
resolved. That needs a "hold" flag that makes the purge refuse. It does
not exist today, and nothing has needed it.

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

**Residual risk.** A rare item traded on a given day is still visible as
a trade, as it was on the public chart before. Anyone who saw that trade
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

## R8 (new, for the owner) - backups and logs

The owner asked how an erasure shows in backups and logs.

- **Backups.** The box keeps 7 nightly dumps and the PC keeps 30
  (`backup-db.sh`, `pull-backups.ps1`). So an erased account is still in
  the backups for up to 30 days, then rotates out. That is acceptable if
  it is stated, and if a restore cannot bring an erased account back to
  life.
- **Proposal.** Keep an erasure journal: player id and erasure date only,
  for 30 days (the backup retention), then delete it. After any restore,
  re-run the erasure for every id in the journal newer than the backup.
  Add that step to the runbook's restore section. **Not built: owner
  decision.**
- **Logs.** The purge writes the player id to the container log (for
  example "GDPR purge for player N"). The id is the only personal data
  there. The Docker log retention on the box was not checked in this
  round.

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
| R2 legal hold, if ever needed | Owner |
| R3 row-level generalisation (done) or daily aggregation | Owner (recommended: row-level) |
| R8 erasure journal and restore rule | Owner |
| Approval to merge the branch into a candidate | Owner, after the full suite |
| Running the orphan cleanup | Owner, after steps 1-4 above |
