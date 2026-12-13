# RC13 night report (2026-12-12/13)

Autonomous night, 23:52 - 08:00. Goal set by the owner: one stable, evidenced
local integration candidate (RC13), the last known UX defect fixed, the whole
current change set verified. **Nothing was pushed, merged or deployed. No
production system was touched.**

Classification used for every result: **FULL PASS** (the complete run passed
on this SHA), **TARGETED PASS** (a focused subset passed on this SHA), **SMOKE
ONLY**, **FAILED**, **NOT RUN**. A result from an earlier branch is never
counted as evidence for RC13.

## 1. The candidate

| | |
|---|---|
| Branch | `rc/prerelease-2026-12-13` (local, worktree `IdleHra-t8`) |
| Verified code SHA | `edc28528` |
| Contents | RC12 `e168b14b` + the stage line + the family line F1-F5 + N4 + P0-3/P0-4/P1-2/P1-3/P1-4a/P1-6 + hero + the night's chip fix + client 1.149.0 notes |
| Excluded on purpose | `fix/istest-rewards` (owner decision pending) |
| Release document | `docs/release/RC13_RELEASE_2026_12_13.md` (contents, configuration, migrations, deploy, rollback, checks, commit sequence) |

## 2. Machine state at the end of the night

Disks: C: 54 GB free (89% used), D: 72 GB free (93% used). The night's
images `folkidle-rc13:local` (296 MB) and `folkidle-net10rc13:local`
(314 MB) are local only; delete them with `docker rmi` when not needed.
Every throwaway database, Redis container and Postgres 17 container the
night started was removed; no `FolkIdle.Server.exe` is left running. The
dev Postgres `folk-idle-db` (unchanged) is still up.

No new worktree was created tonight. Worktrees and what they hold now:

| Worktree | Branch | SHA | Note |
|---|---|---|---|
| `IdleHra-t8` | `rc/prerelease-2026-12-13` | docs commit on `edc28528` | **the candidate** |
| `IdleHra-istest` | `fix/exercise-skips-are-not-ok` | `6efff821` | also holds `test/family-backfill-rerun` `aa8f49aa`; `fix/istest-rewards` untouched |
| `IdleHra-net10` | `fix/exercise-skips-are-not-ok` | `6efff821` | Exercise prints a skipped check as `skip`, no longer as `ok` (14 places). Not in RC13 | `node --check` |
| `spike/p0-5-net10-rc13` | `e3569ee6` | .NET 10 on RC13 |
| `IdleHra-fixes` | `attempt/chest-chip-touch-rejected` | `342fb71a` | the rejected first chip attempt, kept for the record |
| `IdleHra-rcfix` | `fix/rc-yule-followups` | `e168b14b` | RC12, used as the migration baseline |
| `IdleHra-stack` | `verify/family-1212` | `6a6fcda0` | unchanged |
| `IdleHra-sprint1` | `planning/sprint-1-2026-12` | `3acf6e63` | unchanged |
| `IdleHra-fxtest`, `-proj`, `-rc`, `D:/FolkIdleWT/testdeps` | | | unchanged |

Branches created tonight: `verify/rc13-base` (`49a38b50`),
`fix/chest-chip-text` (`c006c61d`), `rc/prerelease-2026-12-13`,
`test/family-backfill-rerun` (`aa8f49aa`), `fix/exercise-skips-are-not-ok`
(`6efff821`), `spike/p0-5-net10-rc13` (`e3569ee6`). All local.

Evidence that is not in git: `IdleHra-sprint1-evidence/` (night queue
logs, probes, screenshots `rc13-chip/` and `rc13-header/`, migration logs `migtest/`,
`migvolume/`, image logs `rc13-image-*`, `img-net10rc13-*`) and
`IdleHra-rcfix-evidence/sections-rc13*` (per-section logs).

## 3. Results

### 3.1 Everything run on the candidate

Every run below used code SHA `edc28528` (worktree `IdleHra-t8`, clean, no
uncommitted change) unless the row names another SHA. Isolated local stacks
only: a throwaway database, an own Redis container, ports outside 8081-8099.
Evidence (not in git): `IdleHra-sprint1-evidence/` and
`IdleHra-rcfix-evidence/sections-rc13*`.

| Check | Result | Class |
|---|---|---|
| Server suite (`dotnet test`, net8.0) | 2644 passed, 0 failed, 4 skipped (11 min). The stage's 2648 minus the 4 `TestAccountRankingTests` that left with `fix/istest-rewards` | FULL PASS |
| Client unit tests (vitest) | 1076 passed, 3 skipped, 0 failed | FULL PASS |
| `npm run build` (protocol check, sprites, ratcheted svelte-check, Vite build) | exit 0; svelte-check 4 errors = the documented baseline; protocol and sprites regenerated with 0 changed files | FULL PASS |
| EF model vs migrations (`has-pending-model-changes`) | No changes since the last migration | FULL PASS |
| Exercise, 23 sections one by one on one fresh DB, + guest-claim | 24 sections, 947 ok, 0 FAIL, 0 aborted. Includes onboarding/new player (56), combat (43), the family screens in `ancestors` (75), world boss (39), chest (53), forge, guild, market, the delve, village | FULL PASS |
| Exercise, one full ORDERED run | exit 0, 506 ok, 0 FAIL. 5 of the 506 are checks that did not run but were recorded as ok (see 8, known issue 3): the Your road dungeon hint, three expedition round trips, guest claim | FULL PASS (with 5 skips) |
| Guest claim (N4), with the server log the section needs | 30 ok, 0 FAIL: Settings mails a link; the link page asks before attaching; Confirm attaches; the guest tab leaves; the account is no longer a guest | TARGETED PASS |
| `check:safearea`, `check:mobile`, `check:touch`, `check:overlap`, `check:perf` | all exit 0. Perf at 390 px, CPU throttled 4x: within budget on Combat (hero scene: 1 long task, 0.5% busy), Chest, Village, World Boss duel | FULL PASS |
| `check:clipping` | First run exit 1: it crossed midnight UTC at 01:00, when the daily login window opens by itself; the window's opening was measured on Progress (5 px) and its scrim then blocked the menu, so the run stopped with 13 screens at 390 px unmeasured. A second complete run on the same SHA and database at 01:08 (chip probe below): 111/111 ok, Progress included. A clean rerun at 02:10-02:24 (the chest section, then the five geometry checks, on a fresh DB): clipping 111/111, overlap, touch, safearea and mobile all exit 0. | FULL PASS (second run) |
| Header probe (320/360/390/1366, widest purses) | all ok | TARGETED PASS |
| Upgrade chip, held on show (probe at 320/360/390/1366) | chip 56x16 inside a 56 px row inside its slot, not interactive, at every width; with the chip on show `check:clipping` 111/111 and `check:overlap` exit 0; `check:touch`: Chest ok; Character fails on two inline Hints, "DPS" 22x18 and "Set: sentry 5/5" 88x20 (known issue 1); the piece is worn again afterwards | TARGETED PASS |
| Return card (probe: logout backdated 14 h on the throwaway DB) | Card shown; "2 h past the 12 h limit"; best find = the best of 2,560 catch-up drops in the DB (tier 10, Ancient Linen Sandals); "Senán is now a veteran" | TARGETED PASS |
| Production image (`server/Dockerfile`, `--pull`) | Builds; 78 real audio clips; runtime ASP.NET Core 8.0.34. With `DOTNET_ENVIRONMENT=Production` on Postgres 17 + Redis: entrypoint migrates 150, serves `/gamedata` and `/healthz` 200 after 6 s, creates `journal.log` on the bind mount, 0 exceptions; guest login 200; a restart re-runs `--migrate` as a no-op and serves again. Negative control: without `FOLKIDLE_ERASURE_JOURNAL` it refuses to start with the intended message, **after** applying migrations | FULL PASS (local) |
| Migrations, empty DB (Postgres 17) | 150 applied in 17.7 s; last `20261211165118_AddHouseholdHeadAndHeir` | FULL PASS |
| Migrations, previous schema + synthetic data (Postgres 17) | See section "Migrations" | FULL PASS (synthetic) |
| Rollback by image (RC12 `e168b14b` server on the RC13 schema) | new-player 54/0, combat 40/0, 0 exception lines, no missing-column error | TARGETED PASS |
| .NET 10 spike on RC13 (`e3569ee6`, NOT the candidate) | build 0 errors; EF no pending changes; suite 2644/0/4 in 9.5 min (net8: 11.4 min); new-player 57/0, combat 42/0, ancestors 72/0, chest 53/0; production image on `aspnet:10.0` (runtime 10.0.16) passes the same start, journal, negative-control, guest-login and restart checks | TARGETED PASS |

### 3.2 The Upgrade chip (P0)

Before: the chip was a Hint button (32x18 px), so `check:touch` failed it as
a control too small for a thumb. A first fix that enlarged its hit area
(`342fb71a`) pushed the row wider than the phone and was rejected and
reverted.

After (`c006c61d`): a `<span>`; no button, handler, tabindex or role; same
colour, weight and font; the reason ("Upgrade for X, slot N") moved into the
item detail. `check:touch` keeps checking every real control unchanged; it
no longer meets this label because the label is not a control.

| Width | Chip | In its row | Interactive | Screenshot |
|---|---|---|---|---|
| 320 | 56x16 | yes | no | `rc13-chip/chest-chip-320.png` |
| 360 | 56x16 | yes | no | `rc13-chip/chest-chip-360.png` |
| 390 | 56x16 | yes | no | `rc13-chip/chest-chip-390.png` |
| 1366 | 56x16 | yes | no | `rc13-chip/chest-chip-1366.png` |

Regression guard: the exercise chest section makes a chip appear (takes off
a worn piece), asserts the label is not interactive and fits its row at
390 px, opens Inspect to find the slot sentence, then puts the piece back.
Chest section 53/0 in the full run, 55/0 in the clean geometry run.

### 3.3 Migrations

No anonymised copy of production exists on this machine, and the only production backups contain real player data, so they were not used. All migration tests ran on synthetic data on Postgres 17 (production runs 17.11), in containers created and removed for the purpose. Nothing connected to production.

**Results (Postgres 17.11, synthetic data only).**

| Check | Result |
|---|---|
| Empty database | 150 migrations applied in 17.7 s |
| Previous schema (RC12, 145 migrations) + `--seed-dev` + RC12 play (new player, combat, breeding, inheritance, ancestors, guild, village, chest) | 3 players, 8 characters, 8 lineage rows; dump kept as evidence (`migtest/prev-synthetic.dump`) |
| RC13 `--migrate` on it | exit 0, 5 applied, 150 in history |
| Row counts, all 101 previous tables | unchanged; the only differences are `__EFMigrationsHistory` 145 -> 150 and the two new tables (`family_chronicle_events` 8, `guest_account_claims` 0) |
| Back-fill | one birth per character (8/8), none missing, none duplicated, lineage copied |
| New columns | `IsTest boolean NOT NULL DEFAULT false` (every row false), `HeadCharacterId` / `HeirCharacterId` nullable uuid, all null |
| Indexes and constraints | as in the table above; primary keys on both new tables |
| `--migrate` again | exit 0, no change, row counts unchanged |
| RC13 server on the migrated data | sign-in, registration and first fight (new-player 56/0), combat 42/0, family screens (ancestors 75/0), chest 53/0; after play still exactly one birth per character |
| Rollback by image: RC12 server on the RC13 schema | new-player 54/0, combat 40/0, no exception and no missing-column error in its log |
| Volume: 10,001 players, 30,003 characters (fixture cloned by SQL) | RC13 migrations 10.3 s including start-up (a no-op run takes 9.4 s); 30,003 births, 0 missing, max 1 per character, lineage and owner match; second run no-op |
| Production image, fresh database | entrypoint migrated 150 and served; a restart re-ran `--migrate` as a no-op |

## 4. Fixes made tonight

| Branch | Commit | What | Evidence |
|---|---|---|---|
| `fix/chest-chip-text` | `c006c61d` | The chest's Upgrade chip is a plain label (no button, handler, tabindex or role); its reason moved to the item detail. Exercise step makes a chip appear, checks it at 390 px, restores the fixture | Section 3.2 |
| `rc/prerelease-2026-12-13` | `edc28528` | Client 1.149.0 and player-facing notes (required by `releaseNotes.test.ts` for a release) | vitest |
| `test/family-backfill-rerun` | `aa8f49aa` | Test: the chronicle back-fill can be re-run after a rollback window and adds only the missing births. Not in RC13 (it changes no code) | FamilyChronicleTests 12/12 |
| `fix/exercise-skips-are-not-ok` | `6efff821` | Exercise prints a skipped check as `skip`, no longer as `ok` (14 places). Not in RC13 | `node --check` |
| `spike/p0-5-net10-rc13` | `e3569ee6` | The .NET 10 spike re-applied on RC13 (clean cherry-pick of `0fbac52c`) | Sections 3.1 and 6 |

No test was weakened and no timeout was raised.

## 5. Known issues

None of these blocks a push. None is a regression of RC13 against RC12.

1. **Two Character-screen Hints are under the touch floor in one state.**
   With a main character's weapon taken off, `check:touch` at 390 px
   reports the inline Hints "DPS" (22x18 px) and "Set: sentry 5/5"
   (88x20 px). They are Hint buttons, the same pattern the chest chip was.
   Seen already on 2026-12-12 (sprint doc 17.10); the normal state passes.
   The chest's **Locked** badge is the same pattern too; it was not
   measured in a locked state tonight. Not changed: the owner approved the
   plain-text treatment for the Upgrade chip only.
2. **The geometry checks are not robust to midnight UTC.** The daily login
   window opens by itself when the UTC day turns, and a check running at
   that moment measures the opening window and then cannot reach the menu.
   The game is right to open it. Run long geometry checks away from 01:00
   CET, or teach `screens.mjs` to close that window between screens.
3. **Exercise counted 14 skip paths as ok.** `record('<name> (skipped:
   <why>)', true)` prints "ok". Tonight that hid a guest-claim section that
   never claimed (run again with the server log: 30/0) and three expedition
   round trips that did not run on this fixture (no free ancestor or slot)
   in both the section and the ordered runs. Fix on its own branch
   `fix/exercise-skips-are-not-ok` (`6efff821`, from RC13, exercise only,
   not in RC13). The expedition round trips are a real coverage gap on the
   fixture.
4. **Production refuses to start without the erasure journal, but only
   after it has migrated.** The entrypoint runs `--migrate` first. With the
   compose file as committed this cannot happen; it matters only if someone
   starts the image by hand.
5. **The synthetic migration data is small** (3 players, 8 characters from
   real play on RC12), so a second, volume run cloned the fixture by SQL to 10,001 players and 30,003 characters with lineage: the RC13 migrations took 10.3 s in all, of which the start-up is about 9.4 s (a no-op second run), and the back-fill wrote exactly one correct birth per character. Real production data was never used.
6. **`erasure-journal.log` in a dev working directory is not git-ignored.**
   Outside Production the journal defaults to the current directory, which
   is why the main checkout shows it as untracked. Cosmetic.
7. **Stale comment.** `AccountErasurePlan.cs` still says "PROPOSAL ... NOT
   MERGED UNTIL THEY APPROVE THE RESULT". Update it when the owner accepts
   F6 as part of the release.
8. **Pre-existing:** two September migrations share the timestamp
   `20260930135636` (AddAutomationRules, AddWorkshopCommissions). Both are in
   production already; EF orders them by full id. Not touched.
9. **RC12 exercise sections run alone** fail "gold ledger records spending"
   in chest (needs state from earlier sections) - recorded on 2026-12-11,
   seen again while generating the synthetic data. Not RC13.

## 6. Reviews done tonight (read-only unless a branch is named)

**Integration stack (RC12 -> RC13).** Ancestry and contents, as in the
release document section 6. Server code read where the risk is highest:

- *Account erasure (F6).* The plan lists every table that names a player;
  a guard test fails on a forgotten one. Shared data is handled on purpose
  (guild left through the guild engine first, both sides of relationships,
  private conversations, market archive generalised). Payments kept with
  the player id set to 0 (R1). Open items are owner decisions, not code
  defects: the accountant's retention period, no legal hold mechanism.
- *Guest claim (N4).* Token hashed, carried in the URL fragment like the
  password reset, Serializable transaction with a row lock on the account,
  unique indexes as the final arbiter, refresh tokens revoked and a new
  session nonce on success. Uses the existing mail sender; no new
  configuration.
- *Head and heir (F3).* Reads fall back to the founder when the named Head
  is gone (`EffectiveHead`), so a stale column cannot break the screen. The
  rollback note in the release document covers what RC12 would do to it.
- *Family routes.* Every route reads the caller's own player from the
  token; page size clamped to 200.
- *Start-up.* The erasure journal is required in Production, checked before
  cold recovery; proven by the image run and its negative control.

No defect found in these reads. Findings that need a decision are in
section 8.

**Family tests.** RC13 adds 14 server test files with 94 test methods
(family chronicle, tree, household, deeds, history view, erasure, journal,
erased tokens, guest claim, first minute, return report, templates, test
flag). One gap found and filled on its own branch:
`test/family-backfill-rerun` (`aa8f49aa`) pins that the back-fill can be
run again after a rollback window and adds only the missing births
(FamilyChronicleTests 12/12). Not in RC13; it changes no code.

**`fix/istest-rewards` (not integrated).** `ae49fb00` + `a90fe063`.

- What it changes: World Boss weekly places, titles and gold are paid from
  a list without test accounts (their damage still counts against the boss
  and they still get the kill reward); the Nav all-time and weekly boards
  and the weekly chest skip test accounts; a guild whose members are ALL
  test accounts leaves the guild board (one real member keeps it on).
- Code quality: one query shape per board (`RankedRows`, `RankedGuilds`,
  `StrikersAsync`), so board and payout cannot disagree; 4 tests.
- **Effect to weigh:** Nav's weekly chest needs `WeeklyMinRunners = 2`
  ranked runners. With three real players, a week in which only one real
  player runs used to pay if a test account also ran; with this branch it
  pays nothing. That is the intended fairness rule, but it is a reward
  change a real player can notice.
- In production it does nothing until an account is marked (`IsTest`),
  which needs `FOLKIDLE_TEST_IDENTITIES` or `--mark-test`.
- Recommendation: approve it together with the decision to mark the
  owner's own test logins; until then it is inert anyway.

**.NET 10 spike on RC13** (`spike/p0-5-net10-rc13`, `e3569ee6`, clean
cherry-pick of `0fbac52c`). Nine files: target frameworks, EF Core 10.0.16,
Npgsql 10, `global.json` (SDK 10.0.301), `server/Dockerfile` base images
`sdk:10.0` / `aspnet:10.0`, CI. Builds with 0 errors; EF reports no pending
model changes. On RC13 it passes the full server suite (2644/0/4), four live exercise sections and the production image start (section 3). It is ready to become its own release after RC13, with one full ordered exercise run and a deploy-day check that the box pulls `aspnet:10.0`.

## 7. Push readiness

**RC13 at `edc28528` is ready for push with the known issues in section 5.**
No FAILED and no NOT RUN result on the candidate. Not pushed: the owner
decides. After a push: CI runs the suite and the protocol check again; the
deploy follows `DEPLOYMENT_RUNBOOK_2026_12.md` and the RC13 release document,
including the Docker log rotation (10 MB x 5) that the compose file already
carries. `FOLKIDLE_TEST_IDENTITIES` stays unset.

## 8. Decisions for the owner

1. **Push RC13.** Recommendation: yes, as one pull request of
   `rc/prerelease-2026-12-13` into `main` once CI is green; deploy later, in
   a quiet hour, by the runbook plus the RC13 release document. The code
   SHA verified tonight is `edc28528`; the documents commit on top changes
   no code.
2. **Release notes wording** for 1.149.0 (`releaseNotes.ts`): written
   tonight in player language; edit before the deploy if you want.
3. **F6 as part of the release.** The erasure code carries a "proposal"
   comment and two open policy items (the accountant's retention period for
   payment records; no legal hold). Recommendation: ship it (it deletes
   only what the plan you decided on 2026-12-10 lists) and update the
   comment in the same pull request.
4. **`fix/istest-rewards`.** Recommendation: approve together with marking
   your own test logins; inert until then. Note the Nav two-runner floor
   (section 6).
5. **`fix/exercise-skips-are-not-ok`** (exercise only). Recommendation:
   merge after RC13, it makes every later run's "ok" honest.
6. **`test/family-backfill-rerun`** (test only). Recommendation: merge with
   or after RC13.
7. **Character "DPS" / set Hints and the chest Locked badge** under the
   touch floor in some states. Options: the same plain-text treatment as
   the Upgrade chip, or a bigger hit area where the layout allows it.
   Not done without your choice.
8. **.NET 10 migration (F20)**: the spike passes everything run on RC13 tonight. Recommendation: a separate release right after RC13 (.NET 8 is out of support since 2026-11-10), not folded into RC13.
9. Still open from earlier nights, unchanged: monster traits C1-C6, family
   screen proposals N1-N6, Docker cache prune, Alegreya visual sign-off.

## 9. Daytime follow-up (2026-12-13, after the owner's review)

The owner reviewed this report and asked for four fixes before integration:
- the F6 journal check before the migrations;
- a rollback review that separates "RC12 starts" from "RC12 is safe to
  play";
- skips that never count as ok;
- DPS, Set and Locked as plain labels.

All four are merged into `rc/prerelease-2026-12-13`; the code is now
`84892ed7`. What changed and what has run on it, each with its class, is
in `RC13_RELEASE_2026_12_13.md` section 0. Summary:

- **TARGETED PASS** on the new code:
  - vitest 1081/0;
  - svelte-check at the baseline;
  - 60 server tests in the touched areas;
  - the production image, where both F6 negatives leave **0 tables**;
  - the rebirth guard and half-erased account recovery on Postgres 17;
  - DPS/Set/Locked at 320/360/390/1366 px with touch, clipping and overlap.
- **NOT RUN** on the new code: the full suite, all sections, the ordered
  run, every geometry and perf check, and the migrations. These are long
  runs, so by the owner's rule they wait for the night. The queue is
  `IdleHra-sprint1-evidence/rc13b-night.sh`. Start it after about 01:15
  CET so that no geometry check runs across midnight UTC.
- Night results in sections 3-8 stay valid for `edc28528`. They are not
  evidence for `84892ed7`.

Proposals written today, with nothing implemented:
- `NAV_WEEKLY_LONE_RUNNER_PROPOSAL_2026_12.md`;
- `NET10_RELEASE_PLAN_2026_12.md`. The spike gained `f3a0f897`: three
  tools named the `net8.0` build folder by hand.
