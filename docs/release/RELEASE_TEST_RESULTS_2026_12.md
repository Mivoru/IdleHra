# Release test results (2026-12)

Evidence for the local candidate `rc/prerelease-2026-12-10`, collected on the
owner's PC during the night of 2026-12-10. Raw logs, the `.trx` file and the
harness table are kept outside the repository in
`C:\Users\promi\skola2025\IdleHra-rc-evidence\` (they contain local paths and
fixture data, not secrets, but they are not source).

Statuses follow the brief exactly: PASS, FAIL, BLOCKED, SKIPPED,
BASELINE FAILURE, NOT VERIFIED. "Baseline" means `origin/main` `0e36c63b`
built in the worktree `IdleHra-rcbase` and run the same way.

## Environment

| Item | Value |
|---|---|
| OS | Windows 11, Git Bash and PowerShell 5.1 |
| .NET | net8.0, VSTest 17.11.1 |
| Node | 24.18.0, Playwright 1.62.1 |
| Postgres | local `folk-idle-db` 16.14 (dev and test databases); throwaway `folkidle-rc-pg17` 17 (restores of production backups) |
| Redis | `folk-idle-redis`, database 15 for the candidate stack, 14 for the baseline |
| Running alongside | bot measurement `measure-vw` (server on 8091, Redis db 11), not touched |

## Server

| Check | Command | Status | Detail |
|---|---|---|---|
| Release build | `dotnet build -c Release server/FolkIdle.Server/FolkIdle.Server.csproj` | PASS | 0 errors (run in the first half of the sprint) |
| Full suite | `dotnet test server/FolkIdle.Server.Tests/FolkIdle.Server.Tests.csproj --no-build` | PASS after re-run: first pass 2,536 PASS, 3 BLOCKED (port), 4 SKIPPED of 2,543; 10 min 37 s | The 3 failures are all `HttpListenerException: Failed to listen on prefix 'http://localhost:8095/' (or 8091) because it conflicts with an existing registration` - the tests bind fixed ports, and the candidate's own exercise server was on 8095 and the bot measurement on 8091. Environmental (finding F10). The 4 skips are the build harness without its variable, by design. |
| Port-conflict re-run | the same, filtered to `HardenedEngineIntegrationTests`, `SustainedLoadTests`, `VillageDecorationsStoreTests`, after stopping the 8095 server | PASS | `Test_ChatEngine_RateLimiter_DropsExcessMessagesWithoutDisconnecting` and `Test_SustainedLoad_NoDroppedLootNoStarvedQueueBoundedCheckpointAge` PASS once 8095 was free. `Test_Auth_ExpiredAndTamperedJwt_RejectedAtHandshakeAndHttp` needs 8091; re-run at 03:30 after the bot measurement ended: PASS. **Every test of the suite has now passed on the candidate.** |
| Village tests | `--filter FullyQualifiedName~Village` | 203 PASS | Includes builders, queue, layout, decorations, paths, the concurrency tests |
| New: income window | `GoldRewardScaleWindowTests` | 9 PASS | 00:00 / 12:00 / 23:00 / 23:30, midnight rollover, young account and floor, a known ledger end to end |
| New: decoration races | `VillageDecorationsStoreTests.Concurrent*` | 2 PASS | 4 buys for one purchase's gold; limit + 3 buys at a kind limit |
| New: path stroke | `APathStroke_TheGoldCoversOnlyInPart_IsRefusedWhole_AndRacesChargeOnce` | PASS | |
| Build diversity harness | `FOLKIDLE_BUILD_HARNESS=1 dotnet test ... --filter BuildDiversityHarnessTests` | 4 PASS, 66 s | Executed, not skipped. The 130-row table it writes is identical, row for row, to the one in `docs/design/LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md`. Ran in `IdleHra-audit` (`fa14d480`, same harness code) while the candidate's server held its build output. |

### Build harness: parameters, results, limits

- **Parameters.** Attribute splits (Human growth 29/29/29/14, All Might, Might
  70/Fin 30, Might 55/Fin 25/Vig 20, Might 40/Fin 30/Vig 30, Finesse 70/Might
  30, Vigour 60/Might 40, Fortune 50/Might 30/Fin 20), the same attribute
  budget as a real character (175 + 7 a level); War tree archetypes; gear
  quality shifts -3, -1, 0, +2; situations: first-clear wall (2 seeds x 1 h,
  food 20k), rank-2 grind without food (3 seeds x 1 h), region-5 grind and
  boss farm (2 seeds; boss 2 seeds x 2 h). Fought with `CombatSimulator`, the
  live tick's code.
- **Confirmed (unchanged from the earlier report).** Might 70 / Finesse 30 is
  the strongest farming split (region 5, no tree: 1,992,060 XP/h against
  1,392,300 for Human growth); Vigour is what passes walls (region 3 first
  clear: only splits with 20-30 Vigour or more survive); the tree wins in its
  own situation; the attribute split moves results more than a gear quality
  shift (region 5: -3 to +2 quality is about +31% for Human growth, the split
  is +43%).
- **Not included.** Potions, pets, lineage aptitudes and traits, the Shrine,
  inheritance, Renown, guild buffs, codex multipliers (held at 1), set
  bonuses beyond the required gear, and any player behaviour (switching
  monsters, eating policy). No balance was changed because of it.

## Client

| Check | Command | Status | Detail |
|---|---|---|---|
| Protocol up to date | `node scripts/generate-protocol.mjs --check` | PASS | `protocol.generated.ts is up to date` |
| Production build | `npm run build` (protocol, sprites, ratcheted check, vite build) | PASS | 31 s; vite 10.6 s; largest chunks `pixi` 362.7 kB (107.7 kB gzip), `Game` 322.4 kB (108.8 kB gzip), `Village` 93.3 kB (35.2 kB gzip) |
| Unit tests | `npx vitest run` | 976 PASS, 3 SKIPPED | The 3 skips are `live.integration`, which needs a running server by design |
| Typecheck | `npm run check` / `check:ratchet` | 4 errors = baseline | The four known `GuildOps.svelte` handlers (`defend`, `attackShard`, `takeTurn`, `damageDelta`); the ratchet passes. Compared by name, not only by count. |

## Exercise (`exercise.mjs`)

Never pointed at production. Run against an isolated local stack: candidate
server on its own port, its own database, Redis db 15, vite on 5179, with
`FOLKIDLE_E2E_BASE` and `FOLKIDLE_E2E_API` set.

| Run | Database | Status | Detail |
|---|---|---|---|
| 1 | fresh, migrated and seeded (`folkidle_rc`) | FAIL | aborted after 182 ok, 10 FAIL, then a 30 s click timeout. Every failure traced to the fixture having no guild (finding F9). |
| 2 | the same, after founding a guild for the fixture | FAIL | aborted after 215 ok, 1 FAIL, then aborted at the Ascension ladder: the fixture has defeated no boss on a fresh database (F9). The one FAIL ("the fixture gets its own piece back after the loot-row Wear") is the same cause: the server refuses to re-equip the fixture's region-2 helmet, `Equip rejected: ... has not unlocked the region`. |
| 3 | copy of the long-lived `folkidle_dev` (`folkidle_rc2`) | NOT VERIFIED | Abandoned: failures there came from state earlier runs had spent, and a copy cannot be compared fairly once two runs have touched it. Replaced by runs 4 and 5. |
| 4 | fresh database per section (`run-sections.sh`), candidate and `main` run one after the other | PASS | No regression; table below |
| 5 | re-run of `village`, `potions`, `new-player` on both | PASS | 0 FAIL on both sides |

### Method of runs 4 and 5

- `run-sections.sh` (kept with the evidence) creates a fresh database,
  migrates it with the build under test, seeds the fixture, starts that
  build's server and its own vite, founds the fixture's guild over HTTP, then
  runs `exercise.mjs` once per section with `EXERCISE_ONLY`, so one abort
  cannot hide the sections after it.
- It waits 65 s between sections: each section signs in again, and
  `AuthThrottle` allows 15 authentication requests a minute from one
  address. Without the pause the later sections stopped at the sign-in
  screen (first attempt, discarded).
- The two sides ran **one after the other**, not side by side. Run in
  parallel next to the bot measurement, both sides failed checks at random
  (pages not rendered within the script's timeouts); those runs were
  discarded.
- `new-player` was run on both sides with the fix in commit `643ac3e6`:
  without it the section aborted on both before the first fight (finding
  F16).

### Results by section (candidate | baseline)

| Section | Candidate | Baseline (`main`) | Note |
|---|---|---|---|
| combat | ok=40 fail=1 aborted=0 | ok=40 fail=1 aborted=0 | BASELINE FAILURE: "the fixture gets its own piece back after the loot-row Wear" (fixture has no boss clear, F9) |
| forge | ok=27 fail=0 aborted=0 | ok=26 fail=1 aborted=0 | baseline run had one intermittent console-401 FAIL (F15) |
| market | ok=31 fail=0 aborted=0 | ok=30 fail=1 aborted=0 | baseline run had one intermittent console-401 FAIL (F15) |
| community | ok=25 fail=0 aborted=0 | ok=25 fail=0 aborted=0 |  |
| home | ok=27 fail=0 aborted=0 | ok=27 fail=0 aborted=0 |  |
| gathering | ok=32 fail=0 aborted=0 | ok=32 fail=0 aborted=0 |  |
| auto-eat | ok=24 fail=0 aborted=0 | ok=23 fail=1 aborted=0 | baseline run had one intermittent console-401 FAIL (F15) |
| potions | ok=25 fail=0 aborted=0 | ok=25 fail=0 aborted=0 | re-run; the first runs aborted on both at different steps (timing under load) |
| dungeon | ok=37 fail=0 aborted=0 | ok=37 fail=0 aborted=0 |  |
| crafting | ok=28 fail=0 aborted=0 | ok=28 fail=0 aborted=0 |  |
| guild | ok=45 fail=0 aborted=0 | ok=45 fail=0 aborted=0 |  |
| chest | ok=49 fail=0 aborted=0 | ok=49 fail=0 aborted=0 |  |
| wiki | ok=23 fail=0 aborted=0 | ok=23 fail=0 aborted=0 |  |
| world-boss | ok=39 fail=0 aborted=0 | ok=39 fail=0 aborted=0 |  |
| the-delve | ok=59 fail=0 aborted=1 | ok=59 fail=0 aborted=1 | BASELINE FAILURE: aborts on both at `ascension-step-1-2` (the fixture has beaten no boss, F9) |
| character | ok=57 fail=2 aborted=0 | ok=57 fail=2 aborted=0 | BASELINE FAILURE on both: "a drafted Hearth level is priced by the server in craft points" (no open Hearth node), "a found pet opens a window naming it" |
| inheritance | ok=25 fail=1 aborted=0 | ok=25 fail=1 aborted=0 | BASELINE FAILURE: intermittent console-401 check (F15) |
| village | ok=28 fail=0 aborted=0 | ok=28 fail=0 aborted=0 | re-run; the first candidate run failed 3 checks because the building rows had not rendered within 10 s, the re-run passed all on both |
| breeding | ok=43 fail=0 aborted=0 | ok=43 fail=0 aborted=0 |  |
| progress | ok=34 fail=1 aborted=0 | ok=33 fail=1 aborted=0 | BASELINE FAILURE on both: "unfinished deeds carry a live counter"; the candidate has one more check (the Book's "still to claim" line), PASS |
| ancestors | ok=58 fail=1 aborted=0 | ok=59 fail=0 aborted=0 | candidate only: the intermittent console-401 check (F15); it failed on the baseline in other sections instead |
| nav | ok=36 fail=0 aborted=0 | ok=36 fail=0 aborted=0 |  |
| new-player | ok=55 fail=0 aborted=0 | ok=55 fail=0 aborted=0 | with commit `643ac3e6` on both sides; includes "a brand-new account wins its first fight with the starter kit" |
| **Total** | **ok=847 fail=6 aborted=1** | **ok=844 fail=8 aborted=1** | |

**Verdict: no regression.** Every check that fails on the candidate also
fails on `main`, or is the intermittent console-401 check (F15) that failed
on `main` in other sections of the same run. Status of the failing checks:
BASELINE FAILURE.

## Mobile and geometry checks (candidate, then `main` where one failed)

Run with `run-sections.sh` (`SECTIONS=none CHECKS=...`): fresh database,
the fixture signed in, 390 px phone viewport unless the check says otherwise.

| Check | Candidate | `main` | Status | Detail |
|---|---|---|---|---|
| `check:touch` | 0 undersized controls | not run | PASS | |
| `check:overlap` | 0 overlapping pairs | not run | PASS | |
| `check:clipping` | 0 clipped elements, 33 screens x 3 widths | not run | PASS | |
| `check:perf` (CPU throttled 4x) | within budget on every screen measured | not run | PASS | Village busiest: 15 long tasks, longest 67 ms, 6.9% busy. Measured while the bot measurement ran. A real device is not covered (TASK_BOARD A2). |
| `check:village-map` | first run aborted at `decor-confirm` after 19 ok; re-run 30 ok, exit 0 | 30 ok, exit 0 | PASS | the first run was a timing failure under load |
| `check:safearea` | 33 of 66 pairs with findings, all portrait | identical, 33 of 66 | BASELINE FAILURE | the Yule snow layer (decorative, `pointer-events: none`) sits under the status bar; finding F17 |
| `check:mobile` | aborted: the Menu click is covered by the event introduction | identical | BASELINE FAILURE | the script never closes the introduction; F17 |

## Bot measurement `measure-vw` (owner's run, read only)

168 game hours, 10 bots, code `5a3cb4c9` (in `main`), lockstep. Not started
or stopped by the sprint. Results in `summary.md` of the run folder; the
first-player reading is in the overnight report, section 3. One defect
signal: repeated "no state arrived" reconnects for one bot, finding F18.

## Database

| Scenario | Status | Detail |
|---|---|---|
| Fresh database from zero | PASS | candidate `--migrate`: 145 migrations, 101 tables, 9 s |
| Upgrade from the previous production schema (2026-12-06 backup, 142 migrations) | PASS | to 145; 98 tables' row counts unchanged; 3 village tables created empty |
| Re-run on the current production schema (2026-12-09 backup, 145) | PASS | no-op; exact row counts of all 101 tables identical before and after |
| Restore of an off-box dump | PASS on Postgres 17; FAIL on the local 16 | `unsupported version (1.16) in file header`; runbook corrected (F11) |
| Upgrade with village, decorations, paths, active queues | PASS (identity) | the candidate has no migration; the restored backup's village rows survive the re-run unchanged |
| Account deletion after feature usage | PASS for village tables; finding F6 for the rest | |
| Migration down / rollback | NOT VERIFIED | not attempted; the runbook treats restore-from-backup as the only rollback for a migration that touched data |

## Security and dependencies

| Check | Status | Detail |
|---|---|---|
| Secret scan, tracked files and history | PASS with one owner check | F13 |
| `npm audit --omit=dev` | 1 high (`devalue`, not in the bundle) | F12 |
| `npm audit` (all) | 18 (6 moderate, 7 high, 5 critical), tooling only | F12 |
| `dotnet list package --vulnerable --include-transitive` | 1 high (`Microsoft.Extensions.Caching.Memory` 8.0.0) | F12 |

## Phase 2: `rc/prerelease-2026-12-11` (2026-12-10)

Same environment. The candidate stack runs on 8130/5330 with Redis db 13
and the baseline on 8140/5340 with db 14. Each run used a fresh database,
`folkidle_sec_<label>`, migrated and seeded by `run-sections.sh` and
dropped afterwards. Day runs were targeted; the full runs are in the night
run (below).

### Day (targeted)

| Check | Command | Status | Detail |
|---|---|---|---|
| F18 regression tests | `--filter SessionSupersedeTests` | PASS, 4 of 4, 3 runs | With the old cleanup restored: 3 of 4 FAIL (negative control) |
| Session paths | `--filter Session\|NetworkBroadcast\|Evict\|WebSocket\|Login\|Kick` | 99 PASS | after `86c9ac97` |
| Session paths after the follow-up | `--filter SessionSupersedeTests\|Session\|Evict\|WebSocket` | 56 PASS | after `0b34c5cd`; close reason asserted |
| After the package pin | `--filter DevFixture\|Register\|Migration\|AutomationRules\|SessionSupersede` | 51 PASS | `63468450` |
| Dev fixture | `DevFixtureInvariantTests` | 9 PASS | two new |
| `dotnet list package --vulnerable --include-transitive` | | `Caching.Memory` gone; `System.Text.Json` 10.0.9 remains | F12 |
| Client unit tests | `npx vitest run` | 983 PASS, 3 SKIPPED | after `0b34c5cd` |
| Typecheck ratchet | `node scripts/typecheck-ratchet.mjs` | PASS | 4 errors = baseline |
| Wire | `generate-protocol.mjs --check` | PASS | up to date; no packet change |
| Client build | `npm run build` | PASS | after `17cf1621` |
| `check:safearea`, fresh DB | | PASS | 66 pairs, 0 findings (it was 33 before F17) |
| `check:mobile`, fresh DB | | PASS | "nothing overflows at 320, 360 or 414px"; a forced wrap is still flagged |
| Two browsers, one account (`session-recovery.mjs`) | candidate at `86c9ac97` | **FAIL** 3 of 6 | newer tab got 0 frames in 10 s; 13 takeovers; 1 split-brain. Led to `0b34c5cd` |
| the same | baseline `main` | PASS 6 of 6 | but 2 split-brains, each mailing 1000 gold (F19) |
| the same, extended to 9 checks | candidate at `0b34c5cd` | PASS 9 of 9 | 0 split-brains; old tab reconnects 0 times in 30 s; "Play here" moves the game back; reload recovers |
| F6 proposal | `AccountErasureTests`, `CompliancePurge`, `LostRaceRecovery`, `VillageDecorations` on `proposal/f6-complete-erasure` | 38 PASS | not in the candidate |
| F13 key check | two free read-only Google APIs | key INVALID | value not printed or stored |
| Migrations | `git diff 0e36c63b..HEAD -- server/FolkIdle.Server/Migrations` | none | |

### Night run (started 22:00)

Script: `IdleHra-rc-evidence/night-1210.sh`, log `night-1210.log`. In order:

1. The full server suite on the candidate (`suite-1210.trx`).
2. `exercise.mjs`, 23 sections, each on a fresh database (run `rc6`, with
   65 s pauses for the login throttle). Then `check:safearea`,
   `check:mobile`, `check:touch`, `check:overlap`, `check:clipping`,
   `check:perf` and `check:village-map`, and three `session-recovery.mjs`
   runs.
3. The same on the baseline (run `base4`), with one session run.
4. `compare-sections.sh rc6 base4` writes `compare-rc6-base4.txt`.

Results: see `PHASE2_RELEASE_REPORT_2026_12_11.md`, section "Night run".
