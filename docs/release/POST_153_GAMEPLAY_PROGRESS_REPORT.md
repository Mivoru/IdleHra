# Post-1.153.0 gameplay progress report

Started 2026-12-19. This is a living report: sections marked PENDING are filled
in when the step actually happens. Nothing here is marked done before it ran.

## A. Starting point (2026-12-19, 16:16 UTC)

| What | Value |
|---|---|
| Production commit | `c8d081734ea7988a72c56a05efcbf887ab711ac7` (client 1.151.0, OTA 1.0.2444, deployed 2026-12-19 08:07:48 UTC) |
| main before #540 | `3c37b27474910fc0fa9929e8ccbf435957f94581` (client 1.152.0, Recommended Hunt, never deployed) |
| PR #540 | head `45e4838fc1509547b48f59dd16a8f65bcd2296f2`, Build and Test + Client Checks SUCCESS, MERGEABLE / CLEAN, unchanged since its CI |
| Main checkout | 29 uncommitted files, preserved |
| Worktrees | 21, preserved |
| F2 compensation | unchanged |

## B. Release 1.153.0

### B.1 Merge (owner-approved 2026-12-19)

- PR #540 merged with `gh pr merge 540 --merge --match-head-commit 45e4838f`.
- New main: `ece8d10b9b49b74fa0cfe6fe523202a4f58c4b1a`, client 1.153.0.
- Main CI run 50509903259 (workflow "Build, Test, and Deploy", head
  `ece8d10b`), finished 2026-12-19 about 16:32 UTC:

  | Job | Result |
  |---|---|
  | Build and Test | PASS: 2747 total, 2743 passed, 0 failed, 4 skipped |
  | Client Checks | PASS |
  | Build and Push Docker Image | PASS |
  | Run Migrations | SKIP (by design: this workflow does not deploy) |
  | Deploy to Cluster | SKIP (by design) |
  | Android APK | PASS: a step inside Client Checks ("Assemble the Android debug APK", "Keep the APK"), not a separate workflow |

- Image: `ghcr.io/mivoru/idlehra:ece8d10b9b49b74fa0cfe6fe523202a4f58c4b1a`
  (also `latest`), manifest list digest
  `sha256:a8aeccb67d55e6eca4d4705f6f18adca4808ac341d136811fe5f900a671aaf1d`.
  The image is evidence only: production builds on the box with `deploy.sh`.

### B.2 What 1.153.0 changes against production (`c8d08173..ece8d10b`)

The release is cumulative: it carries 1.152.0 (never deployed on its own, owner
decision 2026-12-19) and 1.153.0.

| Commit | What |
|---|---|
| `10e27b59` | docs: 1.150.0 day check, 1.151.0 deploy plan, Recommended Hunt design |
| `bdbcf0a5` | feat(set-goal): Recommended Hunt - the goal badge names one monster to hunt next |
| `fa8cb540` | docs: drop-chance note in the overnight report |
| `9f6665d1` | docs: post-1.151.0 report |
| `3c37b274` | merge #539 |
| `0b4c035b` | fix(planner): keep the picked set while snapshots arrive (live bug since 1.149.0) |
| `45e4838f` | feat(combat): goal drop labels on monster cards (client 1.153.0) |
| `ece8d10b` | merge #540 |

Changed files: 13, all client or docs.

- Server files changed: **0**. Migrations: **0**. Compose, Caddy, `.env`,
  `GameData`: **0**. Assets: **0**.
- Client: `Character.svelte`, `Combat.svelte`, `SetPlanner.svelte`, `hunt.ts`,
  `setGoal.ts`, `releaseNotes.ts`, `package.json`, `package-lock.json`.
- Tests and tools: `hunt.test.ts`, `goalDropLabels.test.ts`, `exercise.mjs`.
- Docs: two release reports.

So the deploy replaces the server image with one whose server code is
identical to production's, and ships a new web bundle. No economy value,
drop rate, combat rule or saved-state shape changes.

### B.3 1.151.0 day check (2026-12-20 08:09 UTC)

Run 2026-12-20 from 08:09:03 to about 08:13 UTC (09:09-09:13 local), 24 h 1 min after
the deploy, read-only. Evidence file times: day-check output 08:09:12, smoke
08:10:35, planner probe 08:12:31 UTC; the main/CI/script recheck ran right
after. (The first version of this section said "08:09-08:20"; the end time
was an estimate written before 08:20, corrected at 08:20 UTC.)
Nothing on the box was changed. Smoke and the probe signed in as
the throwaway smoke guest only. No player data was read, and no player
identity was printed or recorded. Raw output: `scratchpad/ev/daycheck-151-1220.txt`,
`ev/smoke-prod-1220.txt`, `ev/hunt-prod-1220.txt`.

**Verdict: PASS.** No WARNING. Two items are NOT VERIFIED by design.

| # | Check | Result | Class |
|---|---|---|---|
| 1 | `/healthz` and `/`, both hostnames | 200 / 200 (text/html) | PASS |
| 2 | Version | `version.json` 1.151.0, build `20261219T080700Z`; bundle 1.0.2444; chronicle claim without auth 401 | PASS |
| 3 | Production commit | box HEAD `c8d08173`, 0 tracked changes | PASS |
| 4 | Containers | all 4 running; app and caddy since 2026-12-19 08:07:33 UTC, postgres and redis since 2026-12-17 00:42 (healthy); every `RestartCount` 0 | PASS |
| 5 | App log since container start (5,807 lines) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 split-brain, 0 unhandled, 0 crit, 0 warn | PASS |
| 6 | Error counters | 4,327 counter lines (1,442 each for Missions, Loot, Funnel; 1 erasure journal); 0 lines with a non-zero failed count | PASS |
| 7 | Caddy | 64 lines; 3 × 5xx and 3 error lines, at 2026-12-19 08:07:34, :37, :39 UTC only (the deploy restart window); none since | PASS |
| 8 | Resources | app 245 MiB, 8.7 % CPU; disk 13 %; host 10.4 GB available | PASS |
| 9 | Backups on the box | newest `folkidle-20261220T031701Z.dump` (nightly 03:17), 1,287,674 B, 491 `pg_restore -l` entries (same as the pre-deploy dump); `backup.log` OK; 7 kept | PASS |
| 10 | PC copy | `D:\FolkIdleBackups\dumps\folkidle-20261220T031701Z.dump`, same size, SHA-256 equal (`d1a0b906…1cbf`); task "FolkIdle backup pull" last run 09:00:01 local, result 0 | PASS |
| 11 | `smoke:screens` against production | 36/36 screens rendered clean, 0 FAIL | PASS |
| 12 | Set planner + Hunt this piece (guest probe, 320/390/1440) | 30/30: planner links open Combat on the right card, nothing fought, back to the planner with the goal kept, goal cleared at the end, 0 page errors | PASS |
| 13 | O-1 Redis session lock takeovers since the deploy | **0 new events** (0 lock-renewal kicks, 0 kicks of any kind) | PASS |
| 14 | Recommended Hunt | not in production (ships with 1.153.0) | NOT VERIFIED |
| 15 | Goal Drop Labels | not in production (ships with 1.153.0) | NOT VERIFIED |

**Baseline, NOT the day check** (read-only, 2026-12-19 16:51 UTC, 8 h 43 min
after the deploy), so the day check has something to compare with:

| Check | Result |
|---|---|
| `/healthz`, `/`, both hostnames | 200 |
| `version.json`, bundle | 1.151.0, build `20261219T080700Z`; 1.0.2444 |
| Box | HEAD `c8d08173`, 0 tracked changes, 13 untracked (kept) |
| Containers | app and caddy since 08:07:33; postgres and redis since 2026-12-17 00:42, healthy; every `RestartCount` 0 |
| App log (2,125 lines) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 unhandled, 0 crit, 0 warn, 0 split-brain; every failed counter 0 |
| O-1 | 0 lock-renewal kicks, 0 kicks at all |
| Caddy | 3 × 502 and 3 error lines, all at 08:07:34-39 (the restart window of the deploy); none since |
| Resources | app 225 MiB, 7 % CPU; disk 13 %; host 10.5 GB available |
| Backups | newest `folkidle-20261219T080316Z.dump` (the pre-deploy one), 491 `pg_restore -l` entries; the 03:17 nightly logged OK; 7 kept |

### B.4 Deploy approval request (sent 2026-12-20 after the passing day check)

1.153.0 is NOT approved for deployment until the owner confirms it
separately. Rechecked at about 08:13 UTC: `origin/main` is still `ece8d10b`, CI
run 50509903259 is still the run of that head, and the box's `deploy.sh` and
`backup-db.sh` are still byte-identical to the release's.

| Item | Value |
|---|---|
| Production now | `c8d081734ea7988a72c56a05efcbf887ab711ac7`, client 1.151.0, OTA 1.0.2444 |
| Release | `ece8d10b9b49b74fa0cfe6fe523202a4f58c4b1a`, client 1.153.0, OTA **1.0.2452** (`rev-list --count`) |
| Push | fast-forward `c8d08173..ece8d10b` (8 commits) |
| CI | run 50509903259, see B.1: all PASS |
| Image (evidence) | digest `sha256:a8aeccb67d55e6eca4d4705f6f18adca4808ac341d136811fe5f900a671aaf1d`; production builds its own |
| Scope | see B.2: client and docs only; 0 server, 0 migrations, 0 ops |
| Scripts | `deploy.sh` and `backup-db.sh` on the box are byte-identical to the release's (SHA-256 prefixes `5ebc8ad5eaf53c13`, `6fc1e2c2d5b2059d`) |

**Steps, in order** (the same as 1.150.0 and 1.151.0):

1. Preflight: `origin/main` is still `ece8d10b`; the box HEAD is still
   `c8d08173` with 0 tracked changes; health 200.
2. Backup: `ops/oracle/backup-db.sh` on the box. Then `pg_restore -l` must
   list about 491 entries, and the dump is copied to
   `D:\FolkIdleBackups\dumps` with an equal SHA-256. No deploy without a
   verified backup.
3. Push: `git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle
   ece8d10b:refs/heads/main`. The box HEAD must be `ece8d10b`, count 2452,
   0 tracked changes, the 13 untracked files kept.
4. Deploy: `bash ~/folkidle/ops/oracle/deploy.sh`. Postgres and redis are
   not recreated (no config change). It must end with `deploy: OK -
   manifest answers 1.0.2452`.
5. Verify at once: health, `version.json` 1.153.0, the bundle, containers
   and restarts, the new log, `smoke:screens` (36/36), and the production
   probes as a guest: Set planner, Hunt this piece, Recommended Hunt, Goal
   Drop Labels, and the planner pick that must stay put.
6. Thirty minutes later: the same checks again. The 24-hour check is a
   separate step later.

**Expected outage:** about 10 s, as the last two deploys measured: 1.150.0
took 10-15 s and 1.151.0 about 9 s. The only cause is the app container
restart. Clients reconnect on their own.

**Rollback** (only with the owner's explicit approval):

- Preferred (`DEPLOYMENT_RUNBOOK_2026_12.md` section 6): revert the release
  merges on `main` through a pull request, then deploy that as an ordinary
  release. It rewrites no history, but CI makes it a few minutes slower.
- Fast path, when players are affected now (runbook section 6):
  `git push --no-verify --force-with-lease
  ssh://folkidle-server/home/ubuntu/folkidle c8d08173:main`, then
  `deploy.sh`. This moves only the box's branch back; GitHub `main` is not
  touched. The commit count goes back to 2444, so the manifest offers an
  older OTA number than installed apps may already run. Whether the
  Android app then goes back to 1.0.2444 is NOT VERIFIED. The web client
  does go back, because it is served by the box. A revert PR avoids the
  question: its count is higher.
- The chronicle back-fill note in runbook section 6 does not apply: both
  builds write the chronicle.
- No database restore is needed: 1.153.0 writes nothing new and changes
  no schema. The backup is insurance only.
- Players lose only the new client features. The goal a player set
  stays in their browser storage, and 1.151.0 reads the same key.

**Risks:**

- Low. No server code changes, so the simulation, saves, economy and
  sessions are those of 1.151.0, which passed its 24-hour check (B.3).
- The client risk is covered by local tests on the exact release SHA (see
  B.5) and by the production probes in step 5.
- O-1 is unrelated to this release: no session code changes.

### B.5 Local verification of the exact release SHA (`ece8d10b`)

Run 2026-12-19, 17:51-18:13 local (16:51-17:13 UTC), on the worktree detached at `ece8d10b`.
The server DLL dates from the last server commit (`0e8c2d89`). No server file
changed since, so it is the release's server. Each run had a fresh
throwaway database, the dev fixture seeded on it, and its own Redis
container. The two runs did not share state.

| Run | Check | Result |
|---|---|---|
| rel1 | `exercise` combat | 43 ok, 0 fail |
| rel1 | `exercise` character | 94 ok, 0 fail; includes "a set picked in the planner stays on screen" (picked 2, shown after 3 s: 2), Recommended Hunt (3 checks) and goal drop labels (monsters 91, 93, 95 labelled "Goal Linen Sandals") |
| rel1 | `check:clipping` | 0 clipped elements, 36 screens × 3 widths |
| rel1 | `check:overlap` | 0 overlapping control pairs |
| rel1 | `check:touch` | 0 undersized controls |
| rel2 | Hunt this piece probe | 47 ok, 0 fail |
| rel2 | Recommended Hunt probe (320/360/390/1440) | 60 ok, 0 fail |
| rel2 | Goal drop labels probe (320/360/390/1440, incl. a piece landing in the bag) | 91 ok, 0 fail; 0 page errors at every width |

Nothing failed, nothing was skipped, and nothing was retried. The probes ran
in the order hunt, Recommended Hunt, labels. The labels probe is the only
one that makes items (`/dev/sets/partial`), and it ran last.

#### Overnight full run (night153)

Run 2026-12-20, 00:55-01:45 local (23:55-00:45 UTC), same worktree at
`ece8d10b`, one pass of each check, no retries. The isolated stack had a
fresh throwaway database, the dev fixture seeded on it, and its own Redis
container, all removed at the end.

| Check | Result |
|---|---|
| Server suite (`dotnet test`) | 2747 total, 2743 passed, 0 failed, 4 skipped (15 min); same counts as main CI |
| Client unit tests (`vitest run`) | 1206 tests: 1203 passed, 3 skipped; 130 files passed, 1 skipped |
| `check:ratchet` | 4 svelte-check errors (baseline 4) |
| `exercise`, all 23 sections incl. `new-player` | 961 ok, 0 fail, 0 aborted; every section exit 0 |
| `smoke:screens` | 36/36 screens rendered clean |
| `check:clipping` | 0 clipped elements, 36 screens × 3 widths |
| `check:overlap` | 0 overlapping control pairs |
| `check:touch` | 0 undersized controls |
| `check:safearea` | 72 screen/orientation pairs, 0 with findings |
| `check:perf` (390×844, CPU 4× throttled) | within budget on every screen measured; longest task 79 ms (Chest scrolling) |
| Server log of the run | 0 exception/unhandled lines |

Evidence: `scratchpad/ev/night-153/` and `scratchpad/ev/sections-night153/`.

### B.6 Deploy of 1.153.0 (owner-approved 2026-12-20)

The owner approved the deploy after the day check, on the condition that the
day check's completion was confirmed first. It was: every step had finished
by about 08:13 UTC (B.3; the first "08:20" end time was an estimate and is
corrected there).

| Step | Time (UTC) | Result |
|---|---|---|
| Preflight | 08:20 | `origin/main` `ece8d10b`, CI run 50509903259 success; box HEAD `c8d08173`, 0 tracked changes, 13 untracked; health 200 on both hosts |
| Backup | 08:20:48 | `folkidle-20261220T082048Z.dump`, 1,293,361 B, `backup: OK`; `pg_restore -l` 491 entries; SHA-256 `a70f6a8c279fdac72ce170dcfaa1a699bb89533173cee03e14fa2b01f1a729d1` |
| PC copy | 08:21 | `D:\FolkIdleBackups\dumps\folkidle-20261220T082048Z.dump`, same size, SHA-256 equal |
| Push | 08:21 | `c8d08173..ece8d10b` fast-forward; box HEAD `ece8d10b`, count 2452, 0 tracked changes, 13 untracked kept |
| `deploy.sh` | 08:21:04-08:25:04 | app and caddy recreated, postgres and redis kept running; `deploy: OK - manifest answers 1.0.2452 and .../updates/1.0.2452.zip serves 200`; pruned, disk 13 % |

**Outage:** the new app container started at 08:24:50.96. Caddy logged two
5xx answers, at 08:24:51 and 08:24:56, and none after. So players saw at
most about 6 s of failed requests.

#### Verification right after the deploy (t0, 08:25-08:45 UTC)

| Check | Result | Class |
|---|---|---|
| `/healthz` and `/`, both hosts | 200 | PASS |
| Version | `version.json` 1.153.0 (build `20261220T082409Z`); bundle 1.0.2452 | PASS |
| Box | HEAD `ece8d10b`, 0 tracked changes | PASS |
| Containers | all 4 running, every `RestartCount` 0; app and caddy since 08:24:50 | PASS |
| App log | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 split-brain, 0 warn, 0 crit; failed counters 0 | PASS |
| O-1 | 0 events | PASS |
| `smoke:screens` | 36/36 | PASS |
| Hunt this piece and back to the planner (`prod-hunt.mjs`, 320/390/1440) | 30/30 | PASS |
| 1.153.0 probe (`prod-153.mjs`, 320/360/390/1440): planner pick stays, Recommended Hunt, Goal Drop Labels, RH and Hunt this piece round trips, goal cleared, nothing fought, no page errors | 52/52 (second run, see below) | PASS |

In every width the planner kept the picked set (picked 2, still 2 after
3 s). Recommended Hunt named monster 91 ("can drop 3 of 5 missing pieces").
The labelled Combat cards (91, 92, 93, 94, 95) each carried exactly the
missing pieces the planner links to them.

**Probe defect, and five guest accounts created by mistake.** The first run
of `prod-153.mjs` reported 44/52. All 8 failures were "nothing was fought".
Cause, in the probe:

1. It read the fight banner on Character, where the banner does not exist,
   so "before" was always "(none)".
2. It called `signInAsGuest(page)` without `SMOKE_DEVICE_ID`, so each of the
   four widths signed in as a NEW guest. A new guest fights Field Mouse from
   the start, with nothing clicked: a separate read-only sign-in confirmed it,
   and was itself a fifth new guest.

Recommended Hunt does not start a fight: `huntMonster()` only calls
`requestScreen`. The probe was fixed (reused smoke guest, banner read on
Combat) and run once more: 52/52, "(none) -> (none)" at every width.

The five extra guest accounts in production are an unintended side effect of
this check. They hold nothing but a guest's default state. They were NOT
deleted, because that is a production database change, which needs the owner's
approval.

#### 30-minute recheck (t30, 08:57-09:10 UTC)

Read-only, the same checks as t0. Both probes signed in as the reused smoke
guest (`SMOKE_DEVICE_ID`), so no new account was created.

| Check | Result | Class |
|---|---|---|
| `/healthz` and `/`, both hosts | 200 | PASS |
| Version | 1.153.0 (build `20261220T082409Z`); bundle 1.0.2452 | PASS |
| Box | HEAD `ece8d10b`, 0 tracked changes | PASS |
| Containers | all 4 running, every `RestartCount` 0, same start times as t0 | PASS |
| App log (159 lines) | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 split-brain, 0 unhandled, 0 crit, 0 warn; 0 counter lines with a non-zero failed count | PASS |
| O-1 | 0 events since the deploy | PASS |
| Caddy | 2 x 5xx, at 08:24:51 and 08:24:56 only (the restart); none since | PASS |
| Resources | app 211 MiB, 7.4 % CPU; disk 13 %; host 10.5 GB available | PASS |
| `smoke:screens` | 36/36 | PASS |
| `prod-hunt.mjs` | 30/30 | PASS |
| `prod-153.mjs` | 52/52 | PASS |

**Release 1.153.0: deployed and verified.** No WARNING, no FAIL. Evidence:
`scratchpad/ev/post153-t0.txt`, `ev/post153-t30.txt`, `ev/smoke-prod153-t*.txt`,
`ev/hunt-prod153-t*.txt`, `ev/p153-t0.txt` (the defective first run),
`ev/p153-t0b.txt`, `ev/p153-t30.txt`.

Note: `backup.log` still ends with the 03:17 nightly line, because a manual
`backup-db.sh` run prints to the terminal and the nightly cron appends to the
log. The pre-deploy dump is on disk and was verified (B.6).

The 24-hour check is PENDING, due about 2026-12-21 08:25 UTC.

## C. Gameplay development

### C.1 Selection (time-boxed, about 40 minutes)

The candidates were checked against the code, not only the documents.
Several roadmap documents are older than the code they describe.

| Candidate | Source | State in code | Verdict |
|---|---|---|---|
| Forge "units to next rarity" | Variant A | built (`fusionRows.ts`) | done |
| Rebirth preview of Legendary+ gear | Variant A | built (`rebirthVault.ts`, `RebirthPanel`) | done |
| Set panel, signposts | Variant A | built (Set planner chain) | done |
| Pursuit weighting | Variant B | not built | drop-rate change: needs owner, excluded |
| Identity hunts, monster traits | Variant C, G3 | not built | combat balance: needs owner, excluded |
| R2 return screen | Retention | built (`OfflineSummary.svelte`, `/offline/return`) | done |
| G5 situational presets | Roadmap P1 | built (`BuildPresetsPanel`) | done |
| Collections | R7 | built (`CollectionLog`, Codex) | done for monsters and items |
| **F10 blood collection** | Family spec 5.4 | **not built** | **selected** |

### C.2 Decision: "Blood goals" (F10 blood collection, vertical slice)

- **The player's problem.** Breeding is the veterans' main system
  (production evidence in the family spec), and its vertical climb ends at
  50/50/50/50 by design. After that there is no goal in the bloodline. The
  traits a family has carried are invisible as a whole, and nothing says how
  a missing one could be bred.
- **What the player gets.**
  1. A blood collection: every heritable trait, the epic form and each race,
     with a silhouette until the family has carried it. "Carried" means any
     member the family tree knows, living or remembered.
  2. For a trait not yet carried: how it can arrive (a parent who has it, a
     mutation at the Breeding Grounds, a newcomer at the Inn), from the
     server's own rules.
  3. One action: mark a trait as the blood goal. Breeding then marks the
     living members who carry it, and when a pair is chosen, the goal
     trait's row in the existing server odds preview (`BreedingPreview.
     TraitOdds`, `ChildPreview`) is highlighted. The client computes no odds
     of its own: a second copy of the inheritance rule would be two sources
     of truth. It is the Set planner pattern applied to the bloodline: goal,
     plan, the place to act.
- **Existing systems used.** The trait catalogue (`fetchTraits`,
  `TraitRegistry`), the family tree with `TraitMask` on every member
  (`FamilyTree.cs`), the breeding odds preview (`BreedingTraits`,
  `ChildPreview.svelte`), the goal store pattern (`setGoal.ts`).
- **Minimum scope.** The collection view in the Bloodline screen, the "how
  to get it" line, the blood goal and its marks on Breeding.
- **Not included.** Any reward, any change to trait odds, mutation or
  newcomer rates, race traits (spec: needs measurement), family records.
- **Server (checked 2026-12-19).** A client-only version would read the
  whole tree. But `/api/v1/family/members` is paged at 50 (max 100), and a
  veteran family has hundreds of members, so it would take many requests.
  `/api/v1/family/summary` already aggregates the tree (`ByRace`,
  `DeepestGeneration`). The slice adds two fields to `SummaryView`:
  `CarriedTraitMask`, the OR of every member's and newcomer's `TraitMask`,
  and `CarriedEpic`, whether any member had `IsEpicMutation`.
  - It is additive JSON on a read-only route: no migration, no write, no
    packet.
  - An older client ignores the fields. A newer client facing an older
    server sees them missing and shows "not known yet", never "none".
  - "Carried" means known to the family tree. A long-dead ancestor whose row
    predates the chronicle may be missing; the screen says "known to your
    family tree", not "ever".
- **Data checked** (`TraitRegistry`, `BreedingTraits`). The catalogue has 14
  traits: 4 Common, 4 Rare, 3 Legendary and 3 Flaws. The "how to get it"
  line comes straight from the rarity and the server's sources:
  - Every non-Flaw trait can pass from a parent who carries it (50 %, or
    90 % when both parents carry it), and can come from a mutation.
  - Rare and Legendary can also come from an epic child.
  - A newcomer at the Inn brings Common or Rare traits. A Legendary trait
    needs Inn level 6 or higher.
  - A Flaw comes from a related pair. It is shown as a warning and can
    never be a goal.

  The line names sources only, never percentages. The exact odds for a
  chosen pair stay in the server's preview.
- **Where.** A "Blood" section in the Family tab of the Bloodline screen
  (no new tab, no new menu). The goal marks appear on the Breeding partner
  lists and in `ChildPreview`'s odds list (`Breeding.svelte:588`).
- **Tests.** Unit: the carried set from masks (53-bit arithmetic, not `&`),
  silhouettes, the source line, the goal per account, which members are
  marked. Browser: open the collection, mark a goal, see the pair marks on
  Breeding, reload, unmark (round trip, restores what it touched). Widths
  320, 360, 390, 1440; clipping, overlap, touch, keyboard.
- **When.** After 1.153.0 is deployed and verified (owner: "Další větší
  vývoj začni až po jeho nasazení a ověření"). No branch exists for it yet.

## D. Git

| What | Value |
|---|---|
| Branches created this sprint | none yet |
| `feat/goal-drop-labels` | merged as #540; the local worktree is detached at `ece8d10b` |
| Pending approvals | 1.153.0 deploy |

## E. Next step

- 1.153.0 is live and verified (B.6). Its 24-hour check is PENDING, due
  about 2026-12-21 08:25 UTC.
- The Blood goals sprint proposal is in `BLOOD_GOALS_SPRINT_PROPOSAL.md`
  (same folder), with four decisions for the owner (D1-D4). No branch
  until it is approved.
- The five guest accounts the first post-deploy probe created by mistake
  (B.6) are left in place; removing them is the owner's decision.
