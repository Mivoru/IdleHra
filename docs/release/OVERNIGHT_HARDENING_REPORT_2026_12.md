# Overnight hardening report (2026-12-10)

The summary of the pre-release hardening sprint run on the owner's PC during
the night of 2026-12-09/10. It answers the five things the owner asked to
have in the morning and ends with a verdict. Details live in the four
documents beside this one:

| Document | What it holds |
|---|---|
| `PRE_RELEASE_AUDIT_2026_12.md` | Findings F1-F18 with severity, evidence and status; database and security sections; proposals waiting for the owner |
| `INTEGRATION_REPORT_2026_12.md` | Which branches were integrated, which were not and why, the commit table |
| `RELEASE_TEST_RESULTS_2026_12.md` | Every command run and its raw result |
| `DEPLOYMENT_RUNBOOK_2026_12.md` | Backup, deploy, health checks, rollback, restore drill |

> **Superseded on 2026-12-10 by phase 2.** The owner approved this sprint
> and asked for a second phase. Its candidate is `rc/prerelease-2026-12-11`
> and its report is `PHASE2_RELEASE_REPORT_2026_12_11.md`. This document is
> kept as the record of the night of 2026-12-09/10.

**What was not done, by the brief's rules.** Nothing was pushed. Nothing was
merged into the real `main`. Nothing was deployed. No production database,
environment variable or player account was touched. No paid API was called.
No balance, economy, drop rate, XP or gold curve, onboarding or death rule
was changed in the candidate. Production data was only read as the owner's
own nightly backup dumps, restored into a throwaway local container.

## 1. The five deliverables

1. **A local integration branch with every approved change, real `main`
   untouched.** `rc/prerelease-2026-12-10` in the worktree
   `C:\Users\promi\skola2025\IdleHra-rc`: `origin/main` (`0e36c63b`, what
   production runs) plus the audit branch (`claude/audit-fixes-2026-12-09`,
   10 commits, a fast-forward) plus two test commits from this sprint. The
   four village branches named in the brief were already in `main` and
   deployed, so there was nothing to merge from them. `main` and
   `origin/main` are unchanged.
2. **Critical defects fixed, each with a regression test.** No P0 was found.
   The P1 code defect (F1: income-sized rewards measured income up to 14%
   too high) was fixed on the audit branch with tests; this sprint added the
   tests the brief asked for at UTC midnight, for young accounts and for
   concurrent purchases. The other P1 items are design decisions or
   pre-existing data-retention gaps that need the owner (section 4).
3. **Complete test results.** Section 2 below; raw numbers in
   `RELEASE_TEST_RESULTS_2026_12.md`.
4. **A deployment runbook with backup and rollback.** Written and partly
   rehearsed: the restore of a real off-box backup and the migration re-run
   on it were executed locally (both PASS on Postgres 17). Two errors in the
   procedure were found by doing it and corrected (F11).
5. **A verdict on what can be pushed and what can be deployed.** Section 5.

## 2. Release-readiness matrix

Statuses use exactly the brief's words. "Blocks deploy" is judged for
deploying this candidate over what production runs today.

| Category | Status | Evidence | Blocks push? | Blocks deploy? |
|---|---|---|---|---|
| Git / worktrees | PASS | `main` = `origin/main` = `0e36c63b`, untouched; the owner's main checkout (uncommitted hooks, CLAUDE.md, art) not touched; candidate, baseline and proposal each in their own worktree | No | No |
| Branch integration | PASS | Village chain already in `main`; audit branch fast-forwarded; WIP ambience and stale docs branch excluded with reasons (integration report) | No | No |
| Server build | PASS | Debug and Release, 0 errors | No | No |
| Full server suite | PASS | 2,543 tests: 2,536 PASS on the first pass, the 3 port-blocked tests PASS on re-run, 4 SKIPPED by design (harness without its variable); harness itself run separately: 4 PASS | No | No |
| Client build | PASS | `npm run build` incl. protocol, sprites and the ratcheted check; `generate-protocol.mjs --check` up to date | No | No |
| Client tests | PASS | vitest 976 PASS, 3 SKIPPED (live integration, needs a server) | No | No |
| Typecheck | BASELINE FAILURE | the 4 known `GuildOps.svelte` errors, identical by name; ratchet passes | No | No |
| Exercise | PASS | Per-section runs on fresh databases, candidate and `main` one after the other: candidate 847 ok / 6 fail, `main` 844 ok / 8 fail; every candidate failure also fails on `main` or is the intermittent console-401 check (F15). No regression. Remaining failures: BASELINE FAILURE (fixture state F9, F15) | No | No |
| First-player experience | PASS | Guided path verified on both: coach, larder, claymore, first fight won (`new-player` 55 ok, 0 fail, after test fix F16). Unguided death (F7) and idle-after-death (F8) unchanged from production and awaiting owner decision A/B | No | No (decide before public promotion) |
| Combat and progression | PASS | exercise `combat`, `dungeon`, `the-delve` (up to the fixture's missing boss clear), `progress`; build harness 4 PASS; bot run: every bot reached region 2, 1 death in 168 h, no stall | No | No |
| Economy integrity | PASS | F1 fixed with tests (income window, UTC midnight, young accounts); concurrent decoration purchases and path strokes charge once and never below zero; no balance number changed | No | No |
| Database migrations | PASS | Candidate adds none. Fresh 145 migrations; upgrade 142 to 145 from the 12-06 backup; re-run on the 12-09 backup with identical row counts in all 101 tables | No | No |
| Village | PASS | 203 Village server tests; exercise `village` 28 ok on both; `check:village-map` 30 ok | No | No |
| Mobile UX | BASELINE FAILURE | touch, overlap, clipping, perf PASS; `check:safearea` and `check:mobile` red identically on `main` during the Yule event (F17: test gaps, not layout defects) | No | No |
| Security | BASELINE FAILURE | Secret scan: no live secret, one owner check (F13); dependency advisories documented, none in the shipped bundle except as noted (F12); account deletion leaves data (F6) and session eviction race (F18) - all pre-existing on `main` | No | No |
| Performance | PASS | `check:perf` within budget at 4x CPU throttle; full server suite incl. sustained-load test PASS. Real-device GPU, memory and battery: NOT VERIFIED (needs a device) | No | No |
| Backup and recovery | PASS | A real off-box backup restored into a throwaway Postgres 17 and migrated; the runbook's drill corrected (F11) | No | No |
| Deployment runbook | PASS | `DEPLOYMENT_RUNBOOK_2026_12.md`: backup first, env check, deploy, health and smoke, rollback by revert PR or box-only reset, restore drill. The deploy steps themselves: NOT VERIFIED (not run, by the brief) | No | No |

## 3. The first player (the owner's third concern)

The brief: the first player must not die in the first fight without
understanding why, or stall afterwards - fixed, or an explicitly approved
decision.

**What was verified tonight (candidate and `main` alike).**

- A brand-new account registered in its own browser is met by the
  onboarding coach. The first instruction is to stock the larder, the guided
  step takes the player to the larder, loading the starter fish completes
  it, wearing the starter claymore completes the second, and the third
  points at the Field Mouse. While guided, only the lit control can be
  pressed. The account then **wins its first fight** (codex kills 0 -> 1).
  `exercise.mjs` section `new-player`: 55 ok, 0 fail on both sides.
- On the first day of the Yule event the event's introduction comes after
  the guided minute, then the login week. Nothing covers the guided steps.
  (The test did not know this order and aborted before the first fight;
  fixed, F16.)
- The bot measurement (`measure-vw`, 10 bots over 168 game hours): every
  bot reached level 2 within 0.25-0.6 game hours. Bots are not humans: all
  of them load the larder and set the "fish when the larder runs dry" order
  in their first game minute, so their survival says nothing about a player
  who skips the tutorial. Full run results: 168 game hours in 310 wall minutes (lockstep), 10 bots
(4 optimal, 4 casual, 2 idle), code `5a3cb4c9` (an ancestor of `main`).
Median level 2 at 0.25 h (casual, idle) and 0.45 h (optimal); level 10 at
2.1 h (optimal), 16 h (casual), 48 h (idle); every bot opened region 2 and
beat its boss. One death in the whole run (optimal3 at 63 h, to an Ascension
boss step), and that bot was fighting again within the same game minute. No
bot stalled after a death. Idle bots hit the 12 h offline cap 6 times each,
by design. The only real problem it found is not about onboarding:
repeated reconnects for one bot (F18).

**What is not fixed, and needs the owner (both P1, design, pre-existing).**

- **F7 - a player who skips the guided minute can die in the first fight.**
  Fight at level 1 with an empty larder: dead in about 18 s, the Field Mouse
  at about 300 of 465 HP (measured 2026-12-09). The row says "you would
  die", but Fight stays the filled button. Proposal B makes Fight quiet and
  "Stock the larder" the filled button while the larder is empty and the
  fight is lethal (client only, advice not a gate).
- **F8 - after a death a new character stands idle until the player
  returns.** Proposal A gives the first character of a new account the order
  "fish when the larder runs dry"; existing characters are untouched and no
  migration is needed.

Both proposals are implemented and tested on the local branch
`proposal/new-player-safety`, **not** in the candidate, because the brief
reserves onboarding and death behaviour for the owner.

**Status:** the guided path is verified safe (PASS). The unguided path is a
known, documented risk awaiting decision A/B (owner). It does not block the
push or the deploy of this candidate, which changes neither path; it should
be decided before any public promotion.

## 4. Decisions waiting for the owner

| | Proposal | Where | Blocks push? | Blocks deploy? |
|---|---|---|---|---|
| A | New accounts start with the order "fish when the larder runs dry" (F8) | `proposal/new-player-safety`, commits `9d3a9ff6`, `5c395343`; tests PASS | No | No (the candidate ships today's behaviour) |
| B | While the larder is empty, a fight the character would not survive draws Fight quiet and "Stock the larder" filled (F7) | same branch, client only; tests PASS | No | No |
| C | Account deletion removes the player's game data; keep payment and penalty ledgers on purpose (F6) | not implemented; 59 tables listed in the audit appendix | No | No (pre-existing) |
| D | `--seed-dev` records the boss clears that match the fixture's gear (F9) | not implemented | No | No |
| E | Patch bump of `Microsoft.Extensions.Caching.Memory` 8.0.0 (F12) | not implemented | No | No |
| F | Owner check: a Google-API-key-shaped string in `IdleHraGDD/CombinedGDD.txt` (F13) | not touched, not printed | No | No |
| G | A late session-eviction notice must not disconnect a newer session (F18) | not implemented | No | No (pre-existing) |

The proposal branch is cut from the candidate's commit `e3d1bdbb` and is
local only. It is not merged into the candidate on purpose: onboarding and
death behaviour are owner decisions under the brief.

## 5. Verdict

**Push: READY FOR PUSH WITH KNOWN ISSUES.**

The candidate `rc/prerelease-2026-12-10` builds, passes every server and
client test, adds no migration and no wire change, and shows no regression
against `main` in `exercise.mjs`. The known issues are all pre-existing on
`main` or test infrastructure: F6, F7, F8, F9, F12, F13, F15, F17, F18. None
is made worse by the candidate.

What a push means here is the owner's call: the candidate is a local branch
built on `origin/main`. A pull request from it (or from the audit branch
plus the sprint's three test commits) is the expected route. No push was
made.

**Deploy: ready to deploy, following the runbook, once the owner confirms the income change.**

- It is a small release: the income-window fix (rewards and two prices go
  down by up to 12.5%, average about 6.5%, announced in the 1.148.0 release
  notes), a quest counter, and names. No migration, no packet change, no
  new feature switch.
- Before deploying: take the backup in runbook section 3, compare the
  production environment against the previous deploy (runbook item 7), and
  confirm the income change. It corrects a verified measurement defect
  (F1), but its effect is that players receive less, and the sprint found
  no record of the owner approving that effect explicitly. If the owner
  wants it held back, deploy without `95129fe3` (and the release note
  paragraph about it in `c8d5c84a`).
- Nothing about it should wait for decisions A-G; those are separate
  changes.

**Not ready (and not part of this candidate):** the first-player proposals
A and B are tested but need the owner's yes. The new-player unguided path
(F7) should be decided before any public promotion of the game.

## 6. Commits created in this sprint

On `rc/prerelease-2026-12-10` (the candidate):

| Commit | Subject |
|---|---|
| `e3d1bdbb` | test: pin the income window at UTC midnight and decoration purchase races |
| `8d2aeb73` | test: a path stroke the gold covers only in part lays nothing |
| `643ac3e6` | test(exercise): a new player meets the live event before the login week |
| `d5652919` | docs(release): pre-release audit, integration, tests, runbook, verdict |

On `proposal/new-player-safety` (local, not in the candidate):

| Commit | Subject |
|---|---|
| `9d3a9ff6` | proposal: new accounts start with a fishing order; quiet Fight on an empty larder |
| `5c395343` | proposal: quietFight takes the verdict tone as the row builds it |

Integrated from the audit branch (made on 2026-12-09, fast-forwarded):
`a8f6c7e5`, `95129fe3`, `785596ca`, `98a96622`, `c8d5c84a`, `26aabcc8`,
`6389e123`, `7bcaff28`, `88702a07`, `fa14d480`.

## 7. Changed file groups (candidate against `origin/main`)

| Group | Files |
|---|---|
| Server code | `Engine/GoldRewardScale.cs` (income window), `Domain/Economy/LootChestEngine.cs`, `Engine/AttributeRegistry.cs`, `Engine/TraitRegistry.cs`, `Engine/BreedingAptitudes.cs`, `Domain/Combat/CharacterStatSheet.cs` (names) |
| Server tests | `GoldRewardScaleWindowTests.cs`, `VillageDecorationsTests.cs` (class `VillageDecorationsStoreTests`), `PermanentBonusNameTests.cs`, `BuildDiversityHarnessTests.cs` (runs only with `FOLKIDLE_BUILD_HARNESS=1`), small updates in `AttributeSystemTests.cs`, `ChestIncomeMeasureTests.cs`, `DailyLoginStreakTests.cs` |
| Client | `commands.ts`, `aptitudes.ts`, `questLine.ts`, `releaseNotes.ts` (1.148.0 notes), `BookOfDeeds.svelte`, `RebirthPanel.svelte`, `PersonPicker.svelte`, `VillageFolk.svelte`, `Nav.svelte`, `Wiki.svelte`, `wikiData.ts` |
| Client tests | `questLine.test.ts`, `serverMirrors.test.ts`; `exercise.mjs` assertions updated for the renamed aptitude and the Book's counter |
| Documentation | eight 2026-12 audit documents in `docs/design/`; `docs/architecture/STATS_REFERENCE.md`, `CURRENT_IMPLEMENTATION_STATE.md`; `docs/breeding_model.md`; the five `docs/release/` documents |
| Migrations | none |
| Wire (packets) | none |

## 8. Uncommitted and left-over state

After the documents commit the candidate worktree has no uncommitted
change. What else exists, and what to do with it:

| Item | State | Suggested action |
|---|---|---|
| `IdleHra-rc` (`rc/prerelease-2026-12-10`) | the candidate, local only | open a PR from it, or keep it as the reference |
| `IdleHra-proposal` (`proposal/new-player-safety`) | proposals A and B, committed, local only | merge into a release only after the owner's yes |
| `IdleHra-rcbase` | detached at `0e36c63b`, used only as the baseline, no changes | `git worktree remove` when no longer needed |
| `IdleHra-audit` (`claude/audit-fixes-2026-12-09`) | already contained in the candidate | keep until the candidate is merged |
| `C:\Users\promi\skola2025\IdleHra-rc-evidence\` (outside git) | logs, `.trx`, harness table, the section scripts `run-sections.sh` and `compare-sections.sh`, the withdrawn auto-guild script | keep for reference; contains fixture data and row counts only, no player data |
| Main checkout `IdleHra` | the owner's own uncommitted edits (hooks, CLAUDE.md, untracked art), on `claude/docs-design-waves` | not touched by the sprint |
| Drill container `folkidle-rc-pg17` (restored production backups) | **removed** at the end of the sprint | - |
| Local test databases (`folkidle_rc*`, `folkidle_rcbase*`, `folkidle_sec_*`) | **dropped**; Redis databases 13-15 flushed | - |
| Bot measurement `measure-vw` (database `folkidle_measure_vw`, Redis db 11) | finished on its own at 03:25, results in its run folder; not touched | the owner's |
| Processes started by the sprint | none left running | - |

**One process the sprint stopped by mistake:** its own exercise server on
8130 was killed by the cleanup of a second run from the same worktree (the
cleanup matched by executable path). Only the sprint's own runs were
affected, and they were repeated. `run-sections.sh` now stops only the
process it started.
