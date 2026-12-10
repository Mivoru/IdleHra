# F6 - Complete account erasure: proposal (2026-12-10)

Status: **PROPOSAL, not merged into the release candidate.** Branch
`proposal/f6-complete-erasure` (worktree `IdleHra-f6`), built on
`rc/prerelease-2026-12-11`. Nothing here has been run against production,
and no production row has been deleted.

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
| `server/FolkIdle.Server/Engine/AccountErasurePlan.cs` | New. The single list of what an erasure does to every table that names a player: delete by `PlayerId` (64 tables), handled by its own statement (13), kept on purpose (4). |
| `server/FolkIdle.Server/Engine/CompliancePurgeEngine.cs` | Leaves the guild first (through `GuildManagementEngine.LeaveAsync`, so a leader hands the guild on and a last member closes it), then deletes every planned table in the existing Serializable transaction. |
| `server/FolkIdle.Server/Program.cs` | Passes the session registry to the purge, so the guild's other members hear about the leave. |
| `server/FolkIdle.Server.Tests/AccountErasureTests.cs` | New, 3 tests (below). |
| `ops/maintenance/f6-orphan-cleanup.sql` | New. The one-time cleanup of rows already orphaned. **Not run.** |

## Tests (run 2026-12-10, local Docker Postgres)

| Test | What it proves | Result |
|---|---|---|
| `EveryTableThatNamesAPlayer_HasAnAnswerInTheErasurePlan` | Reads the live schema for every column that names a player, a character or an account (`PlayerId`, `CharacterId`, `AccountId`, `SellerId`, `BuyerId`, sender, recipient and target ids, the lineage parents). Every such table must be in the plan, no table in two sections, every planned table must exist, and every "delete by PlayerId" table must have that column. A table added later fails this test until someone decides what an erasure does to it. | PASS |
| `APurgeEmptiesEveryPlannedTable_KeepsTheAllowList_AndSparesOtherPlayers` | Puts one row of the erased player and one of another player into every planned table, plus the cross-player tables. After the purge: the erased player's rows are gone, the other player's rows are all still there, the allow-list rows are kept, and the market history is anonymised rather than deleted. | PASS |
| `AnErasedGuildLeader_HandsTheGuildOn` | Erasing a guild's chieftain makes the next member chieftain and resyncs the member count. | PASS |
| Existing `CompliancePurgeTests`, `LostRaceRecoveryTests`, `VillageDecorationsTests` | The old behaviour still holds. | PASS (38 with the new ones) |

Sanity check of the test itself: with `characters` dropped from the delete
loop, the second test fails with "characters kept the erased player's row".

## The allow-list - DECISIONS FOR THE OWNER

Each line is my recommendation. Nothing ships until you confirm or change it.

| # | Table(s) | Recommendation | Why |
|---|---|---|---|
| R1 | `PrimaryPurchaseLedgers`, `ProcessedTransactions`, `EventHorizonPremiumLedgers` | **Keep** | Payment records: accounting, refunds, and replay protection for store receipts. After erasure they hold only a number that no longer leads to a person. Czech accounting law generally requires keeping tax documents for years; confirm the period with whoever does your accounting. |
| R2 | `account_penalties` | **Keep** (or keep for 12 months, then delete) | Anti-cheat history, needed to judge an appeal or a repeat offence. It has a free-text `Note`; keep notes factual. |
| R3 | `historical_market_archives` | **Keep, anonymised** (buyer/seller id set to 0) | It is market price history that other players' trades also depend on. After anonymising, it names no one. |
| R4 | `conversation_messages` | **Delete the whole conversation** (both sides) | Half of every message there is the erased player's. The other player loses the thread, which already happens when the account disappears. Alternative: delete only the erased player's own messages. |
| R5 | `chat_channel_messages` | **Delete** what the player wrote | Free text written by the player. |
| R6 | `player_funnel_events`, `split_brain_incidents`, `GuildContributionLedgers` | **Delete** | Analytics, diagnostics and guild history keyed to the person. If you want funnel totals kept, aggregate them first; per-person rows go. |
| R7 | Mail the player SENT to others (`MailboxInstances.SenderName` in another player's inbox) | **Leave as is** (not part of the branch) | The mail belongs to the recipient's inbox. If you want it scrubbed, the name can be replaced by a neutral sender name; say so and I will add it. |

## The one-time cleanup of existing orphans

`ops/maintenance/f6-orphan-cleanup.sql` was generated from the plan and
checked for syntax against a freshly migrated throwaway database. Its default
run deletes nothing:

- **PART 1, dry run (read only).** Counts the orphaned rows per table, the
  orphaned relationships and lineage rows, and lists guilds whose chieftain
  no longer exists.
- **PART 2, delete.** Runs in one transaction that ends in `ROLLBACK`. It
  deletes nothing until someone changes that line to `COMMIT` by hand.

The order to run it in, once approved:

1. Take a fresh backup with `ops/oracle/backup-db.sh` and confirm it restores.
2. Run PART 1 on production (read only) and keep the counts.
3. Restore the backup into a throwaway database and run PART 2 there first,
   with `COMMIT`. Compare the deleted counts with PART 1 and play-test a
   surviving account.
4. Promote a successor by hand in any guild whose leader is gone. The script
   reports them but does not choose a successor.
5. Run PART 2 on production in a maintenance window, with `COMMIT`.

Rollback: restore the backup from step 1. A delete has no other undo, which
is why steps 2-4 come first.

## Risks and what was checked

- **Wrong table name.** The guard test compares every name with the live
  schema, and the purge test writes and deletes a row in each table.
- **Another player's data.** Every delete is keyed on the erased player's id.
  The purge test puts a second player's row beside each one and checks that
  it survives.
- **Guild left leaderless.** Leaving goes through the same engine as the
  Leave button. A failure there is logged, and the membership row is still
  deleted by the purge.
- **Transaction size.** One account is at most a few thousand rows. The purge
  keeps its 60-second timeout and its 3 retries.
- **Redis.** As before, the purge deletes the session state, gold buffer and
  push-token keys. Leaderboard snapshots and other Redis-only caches were
  **not reviewed** in this change. That is the one place left to check
  before calling the erasure complete.

## What remains open

- Your decisions R1-R7.
- After approval: merge into the next candidate, run the full suite, and
  rerun the 2026-12-09 backup check, which should show no orphans for an
  account deleted after the change.
