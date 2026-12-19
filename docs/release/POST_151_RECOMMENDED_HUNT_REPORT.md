# Post-1.151.0 report: release and Recommended Hunt

## Summary

| Item | State |
|---|---|
| 1.150.0 day check | PASS WITH WARNINGS (2026-12-19 06:31 UTC); details in `OVERNIGHT_SPRINT_REPORT_2026-12-19.md` |
| 1.151.0 (Hunt this piece) | **deployed** 2026-12-19 08:07:48 UTC with the owner's approval; verified; 30-minute check clean |
| `NetworkBroadcastSystem.Stop()` | **verified in production** at the first stop of a 1.150.0 container |
| Recommended Hunt (client 1.152.0) | built and tested; PR #539 (https://github.com/Mivoru/IdleHra/pull/539), CI watched; **not merged** |
| Economy, drop rates, server, schema | unchanged |
| Merges, pushes to main | none, except the approved push of `c8d08173` to the production box |

## A. Production 1.150.0

Day check run 2026-12-19 06:31-06:37 UTC, 24 h 3 min after the
deployment. Read-only.

| Check | Result |
|---|---|
| Health | `/healthz` 200 on both hostnames |
| Version | 1.150.0, bundle 1.0.2439, box HEAD `08c256f2` |
| Containers | 4 running, every `RestartCount` 0 |
| Logs (5,822 lines) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 "Unhandled", 0 `crit`, 0 `warn`, 0 split-brain, every "N failed" counter 0 |
| Caddy | the two 502s were `deploy.sh`'s own polls on 2026-12-18 06:27 |
| Backups | nightly `folkidle-20261219T031701Z.dump`, 491 entries; its copy on the PC (pulled at 09:00 local) has the same SHA-256 `f797932c...cd498cf1` |
| Browser | smoke 36/36, planner 10/10 sets, goal badge 27/27, Chronicle season 2 (keepsakes 25/40/50) |
| Not verifiable | Forge as a guest (level 1, locked), as at the 1.149.0 check |

**O-1 (open observation):** two `[kick] ... RunRedisLockRenewalAsync`
disconnects of one player (2026-12-18 11:53 and 13:07 UTC), each followed by a
"State broadcast send failed" for that player's closed socket. By the code,
renewal fails only when Redis holds a different token, which means another
session of the same account took the lock. That second session cannot be
shown from the logs, so the cause is unproven. No sign of data loss. It is
tracked by count only (no player identity in reports): 0 at the 30-minute check of 1.151.0 (new container). The check script now prints the count of lock-renewal kicks, all kicks and distinct players kicked, never who.

## B. Release 1.151.0

| Item | Value |
|---|---|
| Commit | `c8d081734ea7988a72c56a05efcbf887ab711ac7` (merge of #538), a fast-forward of `08c256f2` |
| CI | run 50304699461: Build and Test 2,743 passed, 0 failed, 4 skipped; Client Checks pass; Android APK assembled; Build and Push pass |
| Image | `ghcr.io/mivoru/idlehra:c8d08173...`, digest `sha256:08f16b0b25c0c0a71690efed6da6cc43b6805a16eacdafca73fc16212ef5228c` (CI evidence; production builds its own) |
| Scope | 12 files: client, client tests, docs. No server file, no migration, no `ops/`, Compose, Caddy or `.env` change |

### Preflight (08:03 UTC)

- `origin/main` = `c8d08173`, CI green, digest unchanged.
- Box HEAD `08c256f2`, 0 changed tracked files, 13 untracked files kept.
- `deploy.sh` on the box is byte-identical to main's (same SHA-256). Its order
  is unchanged: stamp the bundle, `docker compose up -d --build`, poll the
  manifest, prune only after success.

### Backup

| Backup | Size | `pg_restore -l` | SHA-256 | Off-box |
|---|---|---|---|---|
| `folkidle-20261219T080316Z.dump` | 1,276,221 B | 491 entries | `f1e0958bd62e8cfb397ef4b3471bfac7c5971997212a8e99f4a860b584894324` | copied to `D:\FolkIdleBackups\dumps`, SHA-256 equal |

`backup-db.sh` keeps 7 dumps on the box (its own rotation); the PC holds 31.

### Deployment

| Time (UTC) | Step | Result |
|---|---|---|
| 08:03:31 | follow the old app container's log to `~/shutdown-1.150.0-20261219.log` | started |
| 08:03:33 | `git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle c8d08173:refs/heads/main` | `08c256f2..c8d08173`; box HEAD `c8d08173`, `rev-list --count` 2444, 0 tracked changes, 13 untracked kept |
| 08:03:37 | `ops/oracle/deploy.sh` | `app Built`, `caddy Built`; postgres and redis `Running` (not recreated); app and caddy recreated; `deploy: OK - manifest answers 1.0.2444 and .../1.0.2444.zip serves 200`; pruned, disk 13 %; exit 0 at 08:07:48 |

Outage: the old container stopped at 08:07:31 and the new one answered by
08:07:40. Caddy logged three 502s in that window (08:07:34 and 08:07:39 on
`/api/v1/app/bundle`, `deploy.sh`'s polls; 08:07:37 on `/`). About 9 s.

### `Stop()` in a real shutdown

The container that stopped ran 1.150.0, the first build with the fixed
`NetworkBroadcastSystem.Stop()`. Its shutdown, 23 lines kept:

- `[SimulationEngine] Initiating graceful shutdown...` and `Graceful shutdown
  and state flush complete.` at 08:07:31.4;
- `Loot worker STOPPED`, `Loot: queues drained for shutdown in 0 cycles (1 ms)`;
- 0 `ObjectDisposedException`, 0 `Exception`, no listener error.

**Verified.** No extra restart was made for it.

### Verification after the deployment (08:08 UTC)

| Check | Result |
|---|---|
| `/healthz`, `/`, both hostnames | 200 |
| `version.json` | 1.151.0, build `20261219T080700Z` |
| Bundle manifest | 1.0.2444, zip 200 |
| Box | HEAD `c8d08173`, 0 tracked changes |
| Containers | app and caddy started 08:07:33; postgres and redis since 2026-12-17 00:42, healthy; every `RestartCount` 0 |
| New app log | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 warn, every failed counter 0; "Database migrations applied successfully" (nothing new) |
| Resources | app 144 MiB, disk 13 % |
| `smoke:screens` | 36/36 |
| Set planner (390, 1440) | 10/10 sets, reload OK, 0 page errors |
| Goal badge (320, 390, 1440) | 27/27 |
| Chronicle | season 2, keepsakes 25/40/50 |
| **Hunt this piece** (guest, 320/390/1440; tap, tap on the second link, keyboard Enter) | **30/30**: a missing piece of Linen lists monsters 92 and 94; the link opens Combat on that card, highlighted (exactly one), region unfolded, in view below the sticky strip, focus on Fight, drops open; nothing fought; "Back to the set" lands on Gear with the planner on Linen and the goal kept; Combat re-entered shows no stale highlight; the goal is cleared again; 0 page errors |
| Forge (guest) | not verifiable (level 1, locked), as before |

### 30 minutes later

Run at 08:39 UTC, 31 minutes after `deploy.sh` finished.

| Check | Result |
|---|---|
| Health, version, bundle | 200 on both hostnames; 1.151.0; 1.0.2444; box HEAD `c8d08173`, 0 tracked changes |
| Containers | every `RestartCount` 0; app 212 MiB |
| App log (152 lines) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 warn, 0 split-brain, every failed counter 0 |
| O-1 | 0 lock-renewal kicks, 0 kicks at all |
| Caddy | no new error; only the three 502s of the restart window |
| `smoke:screens` | 36/36 |
| Hunt this piece (guest, 320/390/1440) | 30/30 |

The 24-hour check of 1.151.0 is due 2026-12-20 08:08 UTC. It is **not done**
in this sprint.

## C. Recommended Hunt

### What the player gets

Under the goal badge on the Character screen, a second row joined to it:

```
GOAL  Linen  □□□□□  0/5  4 owned · 1 to find          ›
HUNT NEXT  Field Mouse  can drop the missing piece     ›
First on the Combat map of 3 that drop as many
```

- **One monster**, as the owner decided. The planner still lists every
  source per piece.
- **The reason is a count, nothing more:** "can drop the missing piece",
  "can drop all 2 missing pieces" or "can drop 2 of 3 missing pieces". It
  never says best, fastest, easiest or likeliest.
- **A tie says so:** "First on the Combat map of N that drop as many".
  In today's catalogue this line always shows (see below).
- **A tap or Enter** opens the card through Hunt this piece: the region
  unfolds, the card is highlighted with its drops open, and focus lands on
  Fight. Nothing is fought. "Back to the set" returns to the planner on the
  goal set.
- **Next region** (listed on Combat, Fight disabled): the row is still a
  button and adds "opens after the {region} boss". The card opens with
  Fight disabled.
- **Further regions:** plain text, no button: "Its pieces drop in {region},
  still locked."
- **No row** when there is no goal, the set is complete, every missing piece
  is in the bag or on another person, no listed monster drops what is left,
  or the content registry has not loaded yet. Missing data never produces a
  guess.

### The rule (`recommendHunt` in `client_web/src/lib/ui/hunt.ts`)

1. **Pieces:** those the planner marks `missing`, meaning nobody owns a copy.
   This is the planner's own classification (`setPlanner.planSet`); no second
   ownership rule was written. A base listed twice counts once.
2. **Map:** monster to the distinct missing pieces it drops, from the set
   catalogue's `MonsterIds` (`GET /api/v1/sets/sources`). A monster listed
   twice for a piece counts once.
3. **Candidates:** monsters on the Combat map, via the existing `huntPlace`.
   Unknown or invalid ids are dropped.
4. **Order:** most distinct missing pieces, then the earliest card on the
   Combat map (region, then position in the registry's region list), then
   the lower id. The id is a determinism guard only: two ids never share a
   map position.

**Catalogue check (live, 2026-12-19):**
- Every set is 5 pieces dropped by the 5 monsters of its own region.
- Each monster drops 2 or 3 pieces.
- In all 310 combinations of missing pieces, the top count is tied, so the
  map order always decides.
- Because each set lives in one region, the open/locked state is the same
  for every candidate of a set. So, as the owner said, it is not a ranking
  criterion.

**What the rule deliberately leaves out:** Combat's drop table shows a chance
per item (`/api/v1/monsters/loot`, `CombatLootEngine.EquipmentDropChance`
0.15 divided by the monster's table size). A regional boss rolls a second,
guaranteed time, so per kill it is much likelier to drop a given piece. Per
minute it may not be, since its health is about 10-16 times a region's first
card (`monsters.json` `MaxHp`). The rule makes no such claim and does not weigh it. Weighing by
chance and kill time is a separate decision for the owner (see section F).

### Files

| File | Change |
|---|---|
| `client_web/src/lib/ui/hunt.ts` | `recommendHunt`, `huntReason`, `huntTieNote` (+94 lines) |
| `client_web/src/routes/Character.svelte` | the `goal` derived also returns the pick; the row under the badge in `.goal-wrap`; its CSS |
| `client_web/tests/hunt.test.ts` | 15 new tests |
| `client_web/scripts/exercise.mjs` | 3 new checks in the character section |
| `client_web/src/lib/ui/releaseNotes.ts`, `package.json`, `package-lock.json` | 1.152.0 |
| `docs/release/OVERNIGHT_SPRINT_REPORT_2026-12-19.md` | the overnight report, with a correction about drop chances |

No server file, no wire type, no store, no navigation change. It reuses
`planSet`, the set catalogue query, the content registry, `huntPlace`,
`huntMonster` and the existing Combat hunt landing.

### Tests

| Test | Result |
|---|---|
| `tests/hunt.test.ts` | 25 passed (10 existing + 15 new) |
| All client unit tests | 1,189 passed, 3 skipped (was 1,174) |
| `check:ratchet` | 4 (baseline) |
| `npm run build` | exit 0, no generated file changed |
| `exercise` character (isolated, fresh DB) | 93 passed, 0 failed (90 before + 3 Recommended Hunt checks) |
| `exercise` combat | 43 passed, 0 failed |
| `check:clipping` / `check:overlap` / `check:touch` | 0 / 0 / 0 (after the layout fix) |
| Recommended Hunt probe (fixture at 320/360/390/1440, fresh guest at 320/390) | 60/60 in the final run |
| Hunt this piece probe (regression) | 43/43 after the layout fix (run rh2). In the final run it stopped at its first step; see "Open" below: the same happens on 1.151.0 itself |

The 15 unit tests cover:
- no missing piece: none planned, all worn, in the bag, on another person;
- one piece, several pieces, two against one, three against two;
- ties broken by map position rather than id, and earlier region first;
- the id guard;
- duplicate monster ids and duplicate pieces;
- a piece with no source;
- off-map and invalid ids;
- open, locked and unlisted places;
- the plan changing: a piece found, a new goal, the set completed;
- data order (three shuffles give the same answer);
- all 31 subsets of a catalogue-shaped set.

The probe checks:
- the expected monster and the reason text;
- the row is joined to the badge (shared border), at least 44 px, on
  screen, with no sideways scroll and clear of the tabs;
- a tap at 320/390 and Enter at 360/1440 open the right card: highlighted
  (exactly one), in view, focused, drops open, nothing fought;
- the way back keeps the row;
- a reload brings the same row;
- Combat re-entered shows no stale highlight;
- another person shows their own state and switching back restores the row;
- a goal change makes the row follow the new set, and clearing the goal
  removes it;
- as a guest: a next-region goal gives a button with "opens after the ...
  boss" whose card has Fight disabled, and a far-region goal gives text only.

### Two defects found by testing and fixed

1. **The row overlapped the badge by 3.4 px at 320-390.** A negative margin
   sized to the desktop grid gap was wrong on a phone, where `.page`'s gap is
   smaller. The badge and the row now sit in one wrapper (`.goal-wrap`) and
   share a 1 px border at every width (measured gap -1 px at all four).
2. **The probe switched to the wrong person.** It clicked the first person
   button, which can be the current person. This was a probe fault, not a
   product one. Fixed by choosing a person who is not selected and switching
   back to the original.

### Open: probe steps that lose the planner

**The Hunt this piece probe after `exercise` (explained, pre-existing,
probe-side).** In the final run the probe stopped at its first step. It was
waiting for Linen's missing piece, which was no longer missing. To check, I
ran the same sequence on **1.151.0's own code** (`c8d08173`, without
Recommended Hunt): `exercise` character and combat, then the probe three
times. It failed in all three runs in the same way. The server log of both
runs shows the cause: `exercise` leaves fixture characters fighting, and
equipment kept dropping during the probes (4 and 3 loot cycles with
equipment). The fixture's one missing Linen piece can arrive in the bag, and
the probe assumes it stays missing. The product behaves correctly, since a
piece in the bag is not to be hunted. The probe's assumption is wrong. The
production probe (a guest who fights nothing) is not affected and passed
30/30 twice. Fix for the probe, not done here: stop the fixture's fights
before it runs, or pick the piece freshly at each step as the Recommended
Hunt probe does.

**An intermittent failure at 390 px (unexplained).**

In 5 of the first 7 runs at 390 px, the probe lost the planner shortly after
selecting a set:
- once the row did not follow a goal change;
- twice the row was absent right after the goal was set;
- twice the set's detail was gone before the goal toggle was read.

Every failure came in the second or later run against the same server, never
in the first. With diagnostics added, the next 7 runs in a row all passed
(21/21 each), and so did the final full run above. Those runs had no kills at all (0 loot cycles with kills), so the loot
explanation above does not cover them, and the cause is unknown. It is
recorded here rather than called flaky and forgotten.

**Update 2026-12-19, explained and fixed.** The Goal Drop Labels probe's
diagnostics caught it at every width: the planner's detail went back to the
default set about 0.3 s after a chip was tapped, with no remount and no change
of person. `SetPlanner` reset its pick in an effect that re-ran on every
snapshot carrying the same person. This is a product bug, live since 1.149.0,
not a probe fault. The fix and an `exercise` check that fails on the old code
are in the Goal Drop Labels PR (client 1.153.0).

## D. Git and CI

| Item | Value |
|---|---|
| `origin/main` | `c8d081734ea7988a72c56a05efcbf887ab711ac7`, unchanged, live in production |
| Feature branch | `feat/recommended-hunt`, from `c8d08173`, in the existing `IdleHra-session` worktree |
| Commits | `10e27b59` the overnight report; `bdbcf0a5` Recommended Hunt (client 1.152.0); `fa8cb540` the drop-chance correction; then this report |
| PR | #539 (https://github.com/Mivoru/IdleHra/pull/539) |
| Diff against main | client (`hunt.ts`, `Character.svelte`, `releaseNotes.ts`, `package*.json`), client tests (`hunt.test.ts`, `exercise.mjs`) and two docs under `docs/release/`. No server file, no generated file, no foreign change; a scan for secrets found only prose |
| Local tests on the branch | unit 1,189 passed / 3 skipped; `check:ratchet` 4; build exit 0; exercise character 93/0, combat 43/0; clipping/overlap/touch 0/0/0; probe 60/60 |
| Main checkout | 29 uncommitted files, untouched |
| Worktrees | 21, none added; the session worktree was detached to `c8d08173` once for the baseline run and switched back |
| Branches | the local `docs/overnight-2026-12-19` was deleted after its only commit was carried onto the feature branch (identical content); no other branch made |

## E. Open items

| Item | Kind | State |
|---|---|---|
| O-1: lock-renewal kicks of one player (2026-12-18) | observation | open, unproven cause; 0 since the 1.151.0 restart; counted by the check script, no identities |
| Hunt this piece probe after `exercise` | probe fault, pre-existing (reproduced 3/3 on 1.151.0) | explained (live loot fills the probe's "missing" piece); probe fix not done |
| Intermittent planner loss at 390 px in the Recommended Hunt probe | unexplained | 5 of the first 7 runs, then 8 passes in a row; not reproduced |
| Forge as a guest | not verifiable | level 1 guest; same as earlier checks |
| 24-hour check of 1.151.0 | not done | due 2026-12-20 08:08 UTC |
| Docker Hub secrets | owner | not set; CI skips the login step |
| **Waiting for the owner** | | merge of the Recommended Hunt PR; deployment of 1.152.0 (after the 1.151.0 day check) |

## F. Next

**Mark the goal's monsters on the Combat cards.** A player browsing Combat
cannot tell which cards drop a piece their goal set still lacks. The Combat
card of each such monster would carry a small "Goal: Linen Sandals" tag. It
reads the same plan and catalogue as the hunt row, is client-only, changes no
number, and answers the question where the player actually picks a fight.

A separate idea, not proposed for now, because it needs the owner's word:
weighing the pick by drop chance and kill time. Those numbers exist (see
section C), but the result would be a claim about speed, and the owner asked
for none.
