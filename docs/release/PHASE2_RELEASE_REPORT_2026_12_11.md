# Release phase 2 report (2026-12-10/11)

This phase follows the overnight hardening sprint
(`OVERNIGHT_HARDENING_REPORT_2026_12.md`). The owner reviewed that sprint on
2026-12-10 and approved:

- the income-window fix F1 with its transparent release note;
- proposal A (a fishing order for a new account's first character);
- proposal B (Fight drawn quiet on an empty larder when the fight is lethal);
- the "Fortune" to "Dolya" rename and the other fixes already in the
  candidate.

They asked for work on F18, F6 (proposal only), F13 (check only), F12, F9 and
F17. They also asked for a new local candidate with full tests and a report.

**What was not done, by the owner's rules.** Nothing was pushed or merged
into `main`, and nothing was deployed. No production database, environment
variable or account was touched. No paid API was called. No economy, drop,
XP or combat balance was changed. No mass deletion (F6) was run, and no key
was rotated (F13).

### Owner review of 2026-12-10 (second)

The owner approved:
- the new F18 behaviour: one active session per account, with the older
  tab showing "Playing somewhere else" and "Play here";
- F7 and F8 (proposals A and B), F9, F17, and F12 (`Caching.Memory`
  8.0.1);
- keeping every fix and its regression tests.

F18 still has to pass the full night run and the comparison with `main`
before final integration. F6 stays separate. The owner decided R1-R7 and
set blockers; that work is on the proposal branch (section 2). The
`System.Text.Json` update is held until it is documented; the evidence is
in the audit under F12. A new finding, F20, came out of that check.

## 1. The candidate

`rc/prerelease-2026-12-11`, local, in the worktree `IdleHra-rc`. It branches
from `3b0f9c18`, the previous candidate `rc/prerelease-2026-12-10`, which is
kept unchanged.

| Commit | What |
|---|---|
| `24fe9cb7` | Merges the approved proposals A and B (`9d3a9ff6`, `5c395343`) |
| `86c9ac97` | F18: a superseded session can no longer take down its successor |
| `63468450` | F12: `Microsoft.Extensions.Caching.Memory` pinned 8.0.1 |
| `68855874` | F9: the dev fixture records its boss clear and founds its guild |
| `17cf1621` | F17: the mobile checks tell decoration and side scrollers apart from content |
| `ce26d251` | Release notes 1.148.0: a safer first day, the session fix |
| `0b34c5cd` | F18 follow-up: a superseded tab stays down and offers "Play here" |
| `30ba24f4` | Release notes 1.148.0: what a second tab or device does now |
| *(this document's commit)* | Release documents for phase 2 |

Against `origin/main` `0e36c63b`, the candidate has **no migration** and
**no packet change**. The one new piece of state is a Redis key per player,
`lock:player:{id}:gen`, with no expiry.

Separate, not in the candidate: `proposal/f6-complete-erasure` (`4da19c1e`,
worktree `IdleHra-f6`). It merges cleanly onto the candidate.

## 2. What each task came to

### F18 - late eviction notice (P1 in the owner's list)

Fixed, in two steps. The second step was found only by a browser test, and
it is the more visible one.

1. **The server (`86c9ac97`).** Every login takes a generation from Redis.
   A notice from an older login is ignored, and the server logs "ignored a
   late notice". Session registration and removal for one player run under
   one gate. Removal is conditional, so a retired session cannot remove its
   successor. The old session's Logout reaches the simulation before the
   new Login. The measured symptom, "logged in but no state arrived" (194
   reconnects for one bot), was the old order: Login, Login, then a late
   Logout that took the new session's player out of the simulation.
2. **The client (`0b34c5cd`).** A two-browser test (one account, two
   browsers) failed on step 1 alone. The older tab read the "Superseded"
   close as a dropped connection and reconnected at once. The two tabs then
   took the session from each other: 13 takeovers, and the newer tab got 0
   frames in 10 s. Now every "a newer login took over" path closes with one
   reason. The client shows **"Playing somewhere else"** with a **Play
   here** button, and it does not reconnect on its own.

**Behaviour change to know about:** a second tab or device now wins, and
the first one waits for the player instead of fighting back. The 1.148.0
notes say so.

**F19 (new, pre-existing on `main`).** The same two-browser test on `main`
logged two split-brains in 60 s. Each mailed 1000 gold of compensation and
discarded the session's unsaved state. The candidate logged none.

Tests: `SessionSupersedeTests`, 4 tests, which include out-of-order notices
and six concurrent logins. With the old code restored, 3 of the 4 fail.
`session-recovery.mjs` passes 9 of 9 on the candidate.

### F6 - complete account deletion (proposal only)

On `proposal/f6-complete-erasure`.

- **Coverage.** Deletion covers every table that names a person: 64 deleted
  by player id and 13 handled separately.
- **Allow-list.** Four tables are kept on purpose: the purchase ledgers
  (`PrimaryPurchaseLedgers`, `ProcessedTransactions`,
  `EventHorizonPremiumLedgers`) and `account_penalties`.
- **Guard.** A schema test fails when a future table with a person column
  is in none of the lists.
- **Leftovers.** The rows left behind by past deletions are only counted
  by a dry-run SQL. Its delete part ends in `ROLLBACK`, and it was never
  run against real data.

The owner's decisions R1-R7 are in
`docs/release/F6_ACCOUNT_ERASURE_PROPOSAL_2026_12.md` on that branch. They
cover retention of the ledgers, penalties, the market archive, chat and
the guild treasury.

**Round 2, after the owner's decisions (`cbb06767`, same branch).**
- **R1:** the payment rows stay, without the player; wallet movements
  are deleted.
- **R2:** penalties are deleted.
- **R3:** the market archive is generalised, not just re-keyed.
- **R7:** no code writes a player's name into another inbox.
- **Blocker 1:** the purge refuses while a guild membership is left.
- **Blocker 2:** the guild notice is sent only after a commit, never
  twice.
- **Blocker 3:** ten Redis key categories are cleared, up from four.

There are three new tests, each shown to fail without its fix. 52
targeted tests pass, and the branch's full suite is queued after the
night run. The decisions still open are the payment retention period
(accountant), the backup rule (R8, new) and a legal hold. Exact fields
and periods are in the F6 proposal document on that branch.

### F13 - key-shaped string

Checked without printing it: two free, read-only Google APIs answered
`API_KEY_INVALID`. **It is not an active key, so no rotation is needed.**
Replacing it with a placeholder is optional.

### F12 - dependency

`Microsoft.Extensions.Caching.Memory` 8.0.1 is a patch release on the same
major. The high advisory is gone.

**`System.Text.Json` (not updated, as the owner asked).**
- **Advisory.** CVE-2026-128145, published today: a CPU denial of service
  on crafted JSON, unauthenticated, CVSS 7.5.
- **Version in use.** The server really loads the affected 10.0.9.
- **Where it comes from.** It arrives through
  `Microsoft.Extensions.Configuration.Json` 10.0.9 and through EF Core
  Design.
- **Reachable.** The sign-in routes parse untrusted bodies.
- **Fix.** 10.0.16 has a `net8.0` build.
- **Recommendation.** A one-line pin, in its own commit with a full suite
  and an exercise run. Details and options are in the audit under F12.

### F20 - .NET 8 is out of support (new)

.NET 8 reached end of support on 2026-11-10 (Microsoft's release
metadata). Production builds on `sdk:8.0` and runs on `aspnet:8.0`, so its
runtime gets no more security fixes. Recommendation: a separate move to
.NET 10 LTS after this release.

### F9 - dev fixture

A clean database now gets, through `--seed-dev`, the region-1 boss clear
that the fixture's gear needs, and a guild founded through the normal guild
engine. Nothing is skipped: the boss clear is the same codex row the game
writes on a kill.

### F17 - mobile checks during the Yule event

`check:safearea` skips decorative layers (`aria-hidden` plus
`pointer-events: none`). `check:mobile` signs in like the other checks.
Fixing it exposed two false reports, which were corrected: a side scroller,
and padding counted as content. Both checks pass on a clean database. A
forced wrap is still caught.

## 3. Tests

Raw commands and counts are in `RELEASE_TEST_RESULTS_2026_12.md`, section
"Phase 2".

Day results, all on the candidate:

- **Server:** targeted session, fixture, registration and migration tests
  PASS.
- **Client:** 983 vitest PASS, typecheck at the 4-error baseline, wire up
  to date, build PASS.
- **Clean-database checks:** the mobile and safe-area checks PASS, and the
  two-browser session test PASS.

### Night run

_To be filled in after the night run of 2026-12-10/11 (starts 22:00):_

- full server suite;
- `exercise.mjs` on clean isolated databases, candidate against baseline;
- every geometry and mobile check;
- three two-browser session runs;
- the section comparison.

## 4. Open problems

| | Problem | Blocks push? | Blocks deploy? |
|---|---|---|---|
| F6 | Account deletion leaves game data behind; the fix waits for R1-R7 | No | No (pre-existing) |
| F12 | `System.Text.Json` 10.0.16 bump held for the owner's decision (evidence ready); client tooling advisories | No | No |
| F20 | .NET 8 out of support since 2026-11-10 | No | No (same as production today); next project |
| F10 | Server tests bind fixed ports | No | No |
| F15 | Intermittent 401s in the browser console, not traced | No | No |
| Product | A second tab no longer reconnects by itself. The owner may want a different rule, such as asking before taking over | No | Owner's call |
| Night | Full suite and exercise not yet run on this candidate | **Yes, until they pass** | **Yes, until they pass** |

## 5. Verdict

_Provisional, until the night run reports._

**Push:** READY FOR PUSH WITH KNOWN ISSUES if the night run shows no
regression against `main`.

**Deploy:** not before the night results, and then with the runbook. The
release now changes how sessions are handled, so the manual check in
runbook section 5 includes a two-tab check and a new account. Closed
testing with a few real players, as the owner planned, fits this
candidate. Public release and Google Play stay out of scope.
