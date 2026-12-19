# Overnight sprint report, 2026-12-19

Release 1.150.0 stability closure, 1.151.0 delivery preparation, and the
Recommended Hunt design.

## Summary

| Item | State |
|---|---|
| 1.150.0 day check | **PASS WITH WARNINGS** (2026-12-19 06:31 UTC): 0 restarts, 0 exceptions, backups readable, smoke 36/36, badge 27/27; one open observation (O-1), two items not verifiable yet |
| 1.151.0 release | prepared; **deployment not approved, not done** |
| Recommended Hunt | design ready (section D); implementation waits until 1.151.0 ships, as the owner asked |
| Economy, drop rates, server schema | unchanged |
| Merges, pushes to main, deploys, rollbacks | none |

Two facts in the sprint brief were out of date and are corrected here:

- **Production runs `08c256f2` (1.150.0), not `6a7f4374`.** `6a7f4374` is
  1.149.0. The rollback target for 1.151.0 is therefore `08c256f2`.
- **The behaviour the brief describes under "C1" is Hunt this piece**, which
  is already on main in 1.151.0 (PR #538). Recommended Hunt is the next step
  the owner described on 2026-12-18: the goal badge names the one monster to
  hunt next. Section D designs that.

## A. Starting state (2026-12-19 00:50 local, 2026-12-18 23:50 UTC)

| Item | Value |
|---|---|
| `origin/main` | `c8d081734ea7988a72c56a05efcbf887ab711ac7` (merge of #538), client 1.151.0 |
| Production | 1.150.0, box HEAD `08c256f2`, OTA bundle 1.0.2439, deployed 2026-12-18 06:27:58 UTC |
| CI on `c8d08173` (run 50304699461) | Build and Test 2,747 tests: 2,743 passed, 0 failed, 4 skipped. Client Checks pass, Android debug APK assembled. Build and Push pass. Run Migrations and Deploy to Cluster skipped (gated off, as always) |
| GHCR | `ghcr.io/mivoru/idlehra:c8d081734ea7988a72c56a05efcbf887ab711ac7`, digest `sha256:08f16b0b25c0c0a71690efed6da6cc43b6805a16eacdafca73fc16212ef5228c`. Production does not run this image; the box builds its own from `server/Dockerfile` |
| Main checkout | 29 uncommitted files, untouched |
| Worktrees | 21, untouched; work happened in the existing `IdleHra-session` worktree |
| Relevant branches | `feat/hunt-this-piece` (merged as #538); `docs/overnight-2026-12-19` (this report, local only) |

## B. 1.150.0 day check

Run at **2026-12-19 06:31-06:37 UTC**, 24 h 3 min after the deployment
finished. Read-only: health and version over HTTPS, `docker inspect`/`logs`/
`stats` over SSH, the reused smoke guest in a browser. Log output was reduced
to counts and masked message shapes, so no player data was read.

| Check | Result | Verdict |
|---|---|---|
| `/healthz` and `/`, both hostnames | 200, 200 | PASS |
| `version.json` | 1.150.0, build `20261218T062715Z` | PASS |
| Bundle manifest | 1.0.2439 | PASS |
| Box checkout | HEAD `08c256f2`, 0 changed tracked files | PASS |
| Containers | app and caddy up since 2026-12-18 06:27:46, postgres and redis since 2026-12-17 00:42 (healthy); every `RestartCount` 0 | PASS |
| Resources | app 240 MiB, postgres 84 MiB, redis 5 MiB, caddy 19 MiB; host 1.5 of 11.9 GiB used; disk 13 % | PASS |
| App log (5,822 lines, the whole life of the container) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 "Unhandled", 0 `crit`, 0 `warn`, 0 split-brain, 0 non-zero "N failed" counters in 1,443-1,444 Loot, Missions and Funnel cycles and the erasure journal | PASS |
| Caddy log | 2 errors, both `502` on `/api/v1/app/bundle` at 2026-12-18 06:27:47 and 06:27:52: `deploy.sh`'s own manifest polls while the app started. Nothing since | PASS |
| Backup | nightly `folkidle-20261219T031701Z.dump`, 1,275,736 B, `pg_restore -l` 491 entries, `backup.log` OK, 7 kept; SHA-256 `f797932c...cd498cf1` | PASS |
| Off-box copy of that backup | not there yet: "FolkIdle backup pull" runs at 09:00 local; yesterday's 03:17 dump and both 2026-12-18 manual dumps are in `D:\FolkIdleBackups\dumps` | NOT VERIFIED (not due yet) |
| `smoke:screens` | 36/36 | PASS |
| Set planner (390, 1440 px) | 10 chips; 10/10 sets open with pieces and a bonus step; it comes back after a reload; 0 page errors | PASS |
| Goal badge (320, 390, 1440 px) | 27/27: no-goal state, it opens the planner, a goal shows name and count, a tap from another tab opens Gear on the goal, it fits (44 px, no overflow), it survives a reload, it is cleared again; 0 page errors | PASS |
| Chronicle | season 2 "Morana's Chronicle", 50 levels, keepsakes at 25, 40 and 50 | PASS |
| Forge tabs (guest) | 0 tabs, at both widths: the reused guest is level 1 and Forge is locked for it; the same result at the 1.149.0 day check | NOT VERIFIED (cannot be seen as a guest) |

**Verdict: PASS WITH WARNINGS.** Nothing failed.

**Observation O-1 (open, not a blocker): one player's session was superseded
twice.** At 11:53:19 and 13:07:34 UTC the log says `[kick] player N
force-disconnected by RunRedisLockRenewalAsync <- RenewAsync`, both for the
same player. Each is followed about 15 s later by "State broadcast send
failed ... A task was canceled." for that player, and the same player had one
"... Aborted" at 11:36:00. What the code says: `RenewAsync` returns false
only when the Redis script finds a **different token** for the player.
Redis being unreachable fails open, and Redis has 0 restarts. So each kick
means another session of the same account held the lock: the "newer login
wins" rule (F18) doing its job, for example a second device or tab. The log
does not record logins by player, so the second session itself cannot be
shown, and the cause stays unproven. The signs of the earlier defect are
absent: 0 split-brain lines and 0 failed save or loot cycles. The three
broadcast failures belong to those closed sockets. 1.151.0 changes no server
code, so it neither causes nor fixes this. Recommended: watch the count at
the next day check, and if it grows, log the superseding login by session
generation (a server change, separate approval).

## C. Release 1.151.0

### Candidate

Re-checked at 06:38 UTC, after the day check:

| Item | Value |
|---|---|
| `origin/main` | `c8d081734ea7988a72c56a05efcbf887ab711ac7`, unchanged since the merge of #538 |
| Ancestry | a fast-forward of production `08c256f2` (merge commit of #538 on top of it) |
| CI | run 50304699461 on `c8d08173`: Build and Test 2,747 tests (2,743 passed, 0 failed, 4 skipped); Client Checks pass; Android debug APK assembled; Build and Push pass |
| Image | `ghcr.io/mivoru/idlehra:c8d081734ea7988a72c56a05efcbf887ab711ac7`, digest `sha256:08f16b0b25c0c0a71690efed6da6cc43b6805a16eacdafca73fc16212ef5228c` (re-read with `docker buildx imagetools inspect`) |
| Box | HEAD `08c256f2`, 0 changed tracked files |

### Scope against production

`git diff 08c256f2 c8d08173`: 12 files, 745 insertions, 26 deletions. All of
it is client code, client tests and docs:

| Area | Files |
|---|---|
| Feature | `client_web/src/lib/ui/hunt.ts` (new), `SetPlanner.svelte`, `Combat.svelte`, `Character.svelte`, `lib/stores/navigation.ts` |
| Tests | `client_web/tests/hunt.test.ts` (new), `client_web/scripts/exercise.mjs` |
| Release | `client_web/package.json`, `package-lock.json` (1.151.0), `releaseNotes.ts` |
| Docs | `docs/release/POST_149_STABILIZATION_REPORT.md`, `POST_150_DEVELOPMENT_REPORT.md` |

Nothing under `server/`, `ops/`, `server/GameData/`, no migration, no
Compose, Caddy or `.env` change. No economy value moves: Hunt this piece
reads the existing set catalogue and opens a screen; it sends no command.

The OTA bundle becomes **1.0.2444** (`git rev-list --count c8d08173`).

### Why it is safe

- The server code is byte-identical between production and the candidate, so
  the 1.151.0 client talks to the same server as today.
- Hunt this piece stores nothing on the server and starts no fight.
- It was verified before the merge: 1,174 client unit tests, `exercise`
  character 90/0 and combat 43/0, clipping/overlap/touch clean, a 43/43
  browser probe at 320, 360, 390 and 1440 px, and green CI on the PR and on
  main.

### Risks

| Risk | Size | Mitigation |
|---|---|---|
| App container restart drops live WebSocket sessions | about 10-15 s, as on 2026-12-18 | the client reconnects; deploy at a quiet hour |
| First stop of a 1.150.0 container exercises the `Stop()` fix for the first time | low; the old path also stopped clean | capture the old container's shutdown log and check it for `ObjectDisposedException` |
| A navigation edge the probes did not reach | low | client-only, rollback is quick |
| 5xx not measurable | known | Caddy has no access log; the app log and the Caddy error log are read instead |

### Deployment plan (needs approval)

The procedure is the one used for 1.150.0. `deploy.sh` already builds before
it recreates, recreates only changed services, stamps the bundle, polls the
manifest for up to 3 minutes and fails with exit 1 if the new bundle never
answers, and prunes the build cache only after success. Nothing is added to
it.

1. `git ls-remote origin refs/heads/main` returns `c8d08173`; CI run
   50304699461 is green (re-check if main moved).
2. On the box: `git status --porcelain --untracked-files=no` is empty and
   HEAD is `08c256f2`. The untracked files stay.
3. Backup: `ops/oracle/backup-db.sh` on the box.
4. Verify it: `pg_restore -l` lists the usual entry count; copy it to
   `D:\FolkIdleBackups\dumps` and compare SHA-256.
5. Capture the running app container's log to a file on the box (the
   shutdown lines of the first 1.150.0 container).
6. `git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle c8d08173:refs/heads/main`
   (the box accepts pushes with `updateInstead`); box HEAD becomes `c8d08173`.
7. `ops/oracle/deploy.sh` on the box; expect `deploy: OK - manifest answers 1.0.2444`.
8. `/healthz` 200 on both hostnames.
9. `version.json` 1.151.0; bundle manifest 1.0.2444, zip 200.
10. Containers: app and caddy new, postgres and redis not recreated, all
    restart counts 0.
11. Logs: new app log with 0 `Exception`; the old container's shutdown log
    with "Graceful shutdown and state flush complete" and 0
    `ObjectDisposedException`.
12. `smoke:screens` against production (36/36 expected).
13. Goal badge probe in production at 320/390/1440 px, plus a read-only
    Hunt this piece check as the guest (a planner monster opens Combat on
    its card; nothing is fought).
14. A stability check 30 minutes later, and a day check 24 hours later.

Expected outage: about 10-15 seconds while the app container restarts.

### Rollback (only with the owner's approval)

On the box: `git -C ~/folkidle checkout --detach 08c256f2`, then
`ops/oracle/deploy.sh` (bundle 1.0.2439). No migration lies between the two
commits and the server code is identical, so data needs nothing. Before the
next deployment, `git checkout main` on the box. Nothing on GitHub is
rewritten.

### Approval and deployment

Requested from the owner on 2026-12-19 after the day check. **Not approved and not done** at the time of writing.

## D. Recommended Hunt

Not implemented in this sprint. The owner asked for 1.151.0 to ship first,
so nothing was written that could reach production ahead of it. This is the
design, precise enough to build without another research pass.

### What the player gets

The goal badge on the Character header (1.150.0) says how far a set is:
"GOAL Doom 3/5 · 2 to find". Under it, one more line says where to go:

```
GOAL  Doom  ●●●○○  3/5  2 to find            ›
Hunt Ghoul ›  drops 2 of your 2 pieces to find
```

- The second line is its own button (a button cannot sit inside the badge
  button), at least 44 px tall, in the same accent style as the planner's
  hunt links.
- A tap uses Hunt this piece as it is: Combat opens with the region unfolded,
  the card highlighted, its drop table open, and focus on Fight. Nothing is
  fought. "Back to the set" returns to the planner on the goal set.
- The line shows only while a goal has a piece that **nobody** owns and some
  monster drops it. A piece in the bag or worn by another person needs Wear
  or Move, not a hunt, so it does not count. A complete set shows no line.

### The rule

Pure function `recommendHunt(plan, regions, unlockedRegion)` in
`client_web/src/lib/ui/hunt.ts`, beside `huntPlace`:

1. Take the plan's pieces in state `missing` (nobody owns a copy).
2. For each monster in their `MonsterIds`, count how many of those pieces it
   drops.
3. Place each monster with the existing `huntPlace`; drop `unknown`.
4. Rank by, in this order:
   1. **where it is**: an open region first, then the next region (listed
      on Combat, Fight disabled), then regions further on;
   2. **how many missing pieces it drops**, more first;
   3. **the earliest on the Combat map** (lower region, then the card's
      position in that region), so a tie goes to the easiest monster that
      does the job.
5. Return the winner, the pieces it drops, its place, and the monsters it
   tied with on (1) and (2).

The reason line says only what is known, so it never says "best" or
"fastest". (Correction, 2026-12-19: the set catalogue the badge reads carries
no odds, but Combat's per-monster drop table does show a chance per item,
fetched one monster at a time. The rule leaves it out on purpose; see the
post-1.151.0 report.)

| Case | Line |
|---|---|
| one winner | "Hunt Ghoul › drops 2 of your 3 pieces to find" |
| tie (always, today) | "Hunt Ghoul › drops 2 of your 3 pieces to find · Wraith does too" |
| winner in the next region | "Hunt Ghoul › drops 2 of your 2 pieces to find · opens after the Marsh boss" |
| only regions further on | not a button: "Your pieces drop in the Peaks, still locked" |

### Measured against the live catalogue

The set catalogue (`GET /api/v1/sets/sources`, captured read-only from
production during the day check) decides what the rule can actually do:

- Every set is 5 pieces dropped by the 5 monsters of **its own region**
  (Linen and Steel by 91-95, ..., Doom and Dread by 111-115). Every piece has
  at least one source.
- Each monster drops 2 or 3 of a set's 5 pieces.
- Over all 310 combinations of missing pieces (10 sets x 31 subsets), the
  highest count is **never unique**: at least two monsters always drop the
  same number of the missing pieces.

Two consequences:

1. **"Open region first" never conflicts with "more pieces"** in today's
   content, because all candidates of one set share a region. The order
   only matters if content ever spreads a set across regions; open first is
   still the safe default.
2. **The tie-break always decides**, so it must be honest and visible.
   Proposed: the earliest monster on the Combat map. Inside a region the
   cards climb in `MaxHp` from `monsters.json` (region 1: Field Mouse 465,
   Horned Rabbit 675, Meadow Viper 885, Wild Boar 1,175, then the boss
   Alpha Wolf 7,605; every region has the same shape). So the earliest card
   is the easiest kill that does the job, and the boss is picked only when
   nothing else drops the missing pieces.
   The line names the others: "Hunt Ghoul › drops 2 of your 2 pieces ·
   Wraith does too".

**Decision for the owner:** with the counts always tied, show **one**
monster (the earliest, with "X does too") as above, or **all tied monsters**
as separate links ("Ghoul › Wraith › drop 2 of your 2 pieces")? I recommend
one: it is the "where do I go next" answer the badge is for, it stays one line
at 320 px, and the planner already lists every source per piece. Both are the
same amount of work.

### Files and size

| File | Change |
|---|---|
| `client_web/src/lib/ui/hunt.ts` | `recommendHunt` and `huntReason`, about 50 lines |
| `client_web/src/routes/Character.svelte` | the `goal` derived also returns `recommendHunt(plan, registry.regions, unlockedRegion)`; one button under the badge; CSS for it |
| `client_web/tests/hunt.test.ts` | unit tests for the rule |
| `client_web/scripts/exercise.mjs` | a step after the hunt step |
| `releaseNotes.ts`, `package.json` | 1.152.0 |

No new store, no navigation change (it calls `huntMonster(id, goal.setId)`),
no server change, no wire change.

### Tests

- Unit tests:
  - the most pieces wins;
  - an open monster beats a locked one with more pieces;
  - a tie goes to the earlier card and names the others;
  - every subset of every set in the captured catalogue gives a winner that
    drops the maximum count (a table test over the real data shape);
  - bag and worn-elsewhere pieces are ignored;
  - unknown ids are ignored;
  - no line for a complete set, a set with nothing to find, or pieces no
    monster drops;
  - only unlisted monsters give the text-only line.
- `exercise` (dev fixture): set a goal, read the hunt line, compare its
  monster with the rule applied to the catalogue, tap it, and assert the
  hunted card, its focus, that nothing was fought, and the way back. Then
  clear the goal so the step round-trips.
- Browser probe at 320, 390 and 1440 px: the line fits without overflow and
  is at least 44 px tall. A fresh guest covers the locked and unlisted lines.
  Then reload, and Combat left and re-entered with no re-hunt.
- `check:clipping`, `check:overlap`, `check:touch`; `check:ratchet` stays at
  4; `npm run build`.

### Known limits

- The goal lives in the browser (per device), as in 1.150.0.
- The rule knows which monsters drop a piece, not how often. That is
  deliberate: the rule makes no drop-rate claim.

## E. Next work

| Item | State |
|---|---|
| 1.150.0 stability | closed: day check PASS WITH WARNINGS, O-1 open as an observation |
| 1.151.0 (Hunt this piece) | on main, CI green, deploy plan ready; **waits for the owner's approval** |
| `Stop()` fix | first exercised when the 1.150.0 container stops at the 1.151.0 deployment (step 11 of the plan) |
| Off-box copy of `folkidle-20261219T031701Z.dump` | due with the 09:00 pull; checked again before any deployment (a fresh backup is taken anyway) |
| Recommended Hunt | design ready (section D), one decision open (one monster or all tied) |
| Docker Hub secrets | still not set; CI skips the login step; not a release blocker |

**Nearest sensible task:** deploy 1.151.0 (with approval), then build
Recommended Hunt as 1.152.0, client-only, about half a day including the
exercise step and browser checks.

**One small follow-up, only after that:** on Combat, mark the cards that drop
a missing piece of the person's goal set ("Goal: Doom Crown"). It stays
within the planner and Combat, reads the same plan and catalogue, and changes
no number. It is optional and does not start without the owner.

## F. Git

| Item | Value |
|---|---|
| Worktree | `IdleHra-session` (existing; no worktree created) |
| Branch | `docs/overnight-2026-12-19`, from `origin/main` `c8d08173` |
| Local commits | this report only |
| Pushed / PR | **no**; pushing the branch and opening a docs PR waits for the owner's word |
| Main checkout | 29 uncommitted files, untouched |
| Worktrees | 21, untouched |
| Destructive git commands | none |
| Waiting for the owner | (1) 1.151.0 deployment; (2) Recommended Hunt: one monster or all tied; (3) push of this report branch |
