# Post-1.149.0 stabilization report

Sprint of 2026-12-17: stabilise the release that is live, make CI more
reliable, and add one small player-facing improvement. It continues
`RELEASE_149_POST_DEPLOYMENT_REPORT.md`, which covers the deployment
itself.

No production deployment, production SQL, Caddy, Compose or economy change was
made in this sprint. Nothing was pushed to main.

## Summary

| Item | State |
|---|---|
| Production 1.149.0 | Healthy at 06:13 UTC: 0 restarts, 0 exceptions, smoke 36/36 |
| Day-long check (24 h) | **PASS** on 2026-12-18 at 00:45 UTC: 0 restarts, 0 exceptions, smoke 36/36. See section 2 |
| Forge | Verified on an isolated fixture of the shipped code (30/0). Not verified on a production account |
| `NetworkBroadcastSystem.Stop()` | Fixed, regression test added, CI green: PR #536 |
| Docker Hub sign-in in CI | Prepared in PR #536. It takes effect once the owner adds two secrets |
| Set goal badge | Built and tested: PR #537, client 1.150.0 |

## 1. Production state after 1.149.0

The check ran on 2026-12-17 at 06:13 UTC, 5.5 hours after the deployment. It
was read-only: HTTP requests, `docker ps`, `docker inspect`, `docker stats`
and counts of log lines. No log line was printed, so no player data appears
here.

| Check | Result |
|---|---|
| `/healthz`, both hostnames | 200 |
| `/version.json` | 1.149.0, build `20261217T004114Z` |
| Box HEAD | `6a7f4374`, the same as `main` |
| Containers | app, caddy, postgres (healthy), redis (healthy): all up 6 hours, `RestartCount` 0, started 00:42:23-00:42:29 UTC |
| App log since 00:42 UTC | 1,346 lines; 0 `Exception`, 0 `42703`, 0 `Split-brain`, 0 `Equip moved` |
| Lines with "fail" | 994, all from routine counters: `N failed cycles` (Missions, Funnel), `N failed` (Loot), the erasure journal. Every one of them reads 0 |
| Resources | app 203 MiB / 7% CPU, postgres 76 MiB, redis 7 MiB, caddy 19 MiB; disk 13% of 96 GB |
| Nightly backup | `folkidle-20261217T031701Z.dump`, 1,287,794 B, written at 03:17 by cron after the deployment |
| Chronicle claim | `POST /api/v1/chronicle/claim` without a token: 401 |
| Chronicle season | Season 2 "Morana's Chronicle", 50 levels, keepsakes at 25, 40 and 50 |
| `smoke:screens` against production | 36/36 screens rendered clean |
| Set planner, production guest, 390 and 1440 px | 10/10 sets open with pieces and a step; it comes back after a reload; 0 page errors |
| Client errors | 0 page errors in all production browser runs above |

Assets: the smoke run and the probes loaded every screen with no failed
request reported as a page error. No separate asset audit was made.

## 2. Day-long stability

**PASS.** The deployment finished on 2026-12-17 at 00:42 UTC. The check ran
on 2026-12-18 at 00:45:03 UTC, 24 hours and 3 minutes later, with the same
read-only commands as section 1. No log line was printed: only counts, and
the shapes of the "fail" lines with every number masked.

| Check | Result |
|---|---|
| `/healthz`, both hostnames | 200; `/` answers 200 `text/html` on both |
| `/version.json` | 1.149.0, build `20261217T004114Z` |
| Phone bundle manifest | 1.0.2429, the zip of the deployment |
| Box HEAD | `6a7f4374`, no change to a tracked file |
| Containers | all four running since 2026-12-17 00:42:23-00:42:29 UTC, `RestartCount` 0; postgres and redis healthy |
| App log, whole run | 5,882 lines; 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`, 0 split-brain, 0 `Equip moved` |
| Lines with "fail" | 4,330. None carries a non-zero count. They are the Missions, Funnel and Loot counters (about 1,440 each) and one erasure journal line |
| One send fault | `State broadcast send failed for player N: A task was canceled.` once in 24 hours: a state send cancelled while a player's socket closed. The handler only logs it, by design, and the code is older than 1.149.0. Not a defect |
| Caddy | 70 log lines, 0 at error level. **Caddy keeps no access log**, so the number of HTTP 500 answers over the day cannot be counted; the app log and the browser runs stand in for it |
| Resources | app 273 MiB / 6.7% CPU, postgres 78 MiB, redis 7 MiB, caddy 22 MiB; disk 13% |
| Nightly backup | `folkidle-20261217T031701Z.dump`, 1,287,794 B; `pg_restore -l` lists 491 entries; 7 kept on the box; the owner's PC holds 30 copies (pull task OK on 2026-12-17) |
| Chronicle claim without a token | 401 |
| `smoke:screens` against production | 36/36 |
| Set planner, production guest, 390 and 1440 px | 10/10 sets open with pieces and a step; back after a reload; 0 page errors |
| Chronicle season | Season 2 "Morana's Chronicle", 50 levels, keepsakes at 25, 40 and 50 |
| Forge | Not checked: the production guest is level 1, so the Forge is locked for it (2 of 18 probe checks, the same as at 06:13) |

A test run of the same script at 22:41 UTC, before the 24-hour mark, gave the
same picture; it is not counted as the day-long check.

## 3. Forge verification

The Forge opens at level 5. The production smoke guest is level 1, so the
Forge cannot be checked with it. That account was not levelled up, and no
production data was changed to get around this.

What was done instead:
- The `forge` section of `exercise.mjs` ran against an isolated local stack:
  a fresh database, its own Redis container, the dev fixture, and the code of
  `main` at `6a7f4374`. That is the code running in production. Result: **30
  passed, 0 failed.** The stack was removed afterwards.

What is still open: a check on production itself. The production database has
no dev fixture, and there is no test account above level 5. Safe options, in
order of preference:
1. The owner opens the Forge once on their own account. Nothing is pressed:
   the check is only that the tabs and the copy counter render. It takes about
   a minute and touches no data.
2. A dedicated test account that reaches level 5 by ordinary play. This needs
   the owner's consent, because it creates a real account in production.

I did not sign in to any player's account.

## 4. `NetworkBroadcastSystem.Stop()`

**The diff is correct.** `git show c90bd91f` shows `-_httpListener.Stop();`
as the line taken out. The earlier listing only looked as if the call ran
twice. The method now reads:

```csharp
public void Stop()
{
    _isRunning = false;
    try
    {
        _httpListener.Stop();
    }
    catch (ObjectDisposedException ex)
    {
        Console.WriteLine($"Network: listener stop met a closed connection ({ex.ObjectName}); aborting the rest.");
        try { _httpListener.Abort(); } catch (ObjectDisposedException) { }
    }
}
```

What this means:
- There is exactly one normal `Stop()` call, and it is inside the `try`.
- Only `ObjectDisposedException` is caught. Any other exception still escapes
  as before.
- `Abort()` is the fallback. It closes the listener without writing to any
  connection and releases the port.
- On the normal path nothing changes. `Stop()` succeeds, so the `catch`
  block never runs.

**Data safety.** Production calls `networkSystem.Stop()` in `Program.cs`
only after three steps: `ShutdownGracefully`, `DrainForShutdownAsync` and
the Redis write-behind flush. This change does not touch that order. The
deployment log on 2026-12-17 shows "Graceful shutdown and state flush
complete" before the stop.

**Regression test** `NetworkStopTests` (commit `0e8c2d89`). The CI race needs
a peer to close its socket at the exact moment of the stop, so it cannot be
replayed on demand. What can be replayed is the same exception from the same
call: `HttpListener.Stop()` on a closed listener throws
`ObjectDisposedException` on every platform.
- `Stop_OnAnAlreadyDisposedListener_DoesNotThrow_AndThePortIsFreeAfterwards`
- `Stop_OnARunningListener_ReleasesThePort_AndASecondStopIsHarmless`

| Run | Result |
|---|---|
| `NetworkStopTests` without the fix (`NetworkBroadcastSystem.cs` from `6a7f4374`) | 1 failed: `System.ObjectDisposedException: Cannot access a disposed object.` |
| `NetworkStopTests` + `ErasedAccountTokenTests` with the fix, 5 runs in a row | 3/3 each time |
| Every test class that uses `NetworkBroadcastSystem` (29) + SessionSupersede + SplitBrain | 415 passed, 0 failed |
| GitHub CI, PR #536 at `6a86c8d6` | Build and Test: 2,747 tests, 2,743 passed, 4 skipped, 0 failed. Both `NetworkStopTests` passed on Linux. Client Checks: pass |

## 5. Tests and CI

| Change | Local | GitHub CI |
|---|---|---|
| PR #536 (fix, test, CI, reports) | See section 4; `actionlint` 0 findings | Green at `6a86c8d6`: run 49992541536 |
| PR #537 (goal badge, 1.150.0) | See sections 7 and 8 | Green at `cb7bbfd2`, run 50000147693: Build and Test 2,745 tests, 2,741 passed, 4 skipped, 0 failed; Client Checks pass |

## 6. Docker Hub sign-in in CI

**Where Docker Hub is used** (`.github/workflows/deploy.yml`):
- `test`: Testcontainers pulls `testcontainers/ryuk`, `postgres:16`,
  `postgres:16-alpine` and `redis:7-alpine`. The 429 errors came from here.
- `build-and-push`: `docker/setup-buildx-action` pulls `moby/buildkit`.
  The server image is built from `mcr.microsoft.com`, which is not Docker Hub.
- `client` uses no Docker.
- `migrate` and `deploy` only run when `KUBE_CONFIG` is set, which it is
  not.

**The change** (commit `6a86c8d6`) affects the `test` and `build-and-push` jobs.
- Each job has a new step "Log in to Docker Hub (read-only, pull quota)". It
  runs `docker/login-action@v4` straight after checkout, so it comes before
  any pull.
- Testcontainers reads the login from `~/.docker/config.json`.
- The step runs only when `DOCKERHUB_USERNAME` is set. A secret cannot be
  tested in a step's `if:`, so the job copies the username into `env`.
- Without the secrets the step is skipped, and the pulls stay anonymous, as
  they are today. This also covers a pull request from a fork, which never
  receives the secrets.
- Proof: on PR #536 the step shows as **skipped**, and the run is green.

**Validation:**
- `actionlint` reports 0 findings, the same as on the base file.
- The YAML parses, and the step order was checked.

**The owner sets it up as follows.** No token is in the repository, in a log
or in this report. Do not send the token in a conversation.
1. Create the token on hub.docker.com:
   - go to Account settings, Personal access tokens, Generate new token;
   - description: `folkidle-ci`;
   - access permissions: **Public Repo Read-only**.
2. Add two repository secrets on GitHub. Go to Settings, Secrets and
   variables, Actions, New repository secret:
   - `DOCKERHUB_USERNAME`: the Docker Hub username;
   - `DOCKERHUB_TOKEN`: the token from step 1.
3. Check the next CI run. The login step must show as run, not skipped.

## 7. Set goal badge

**What the player sees.** The Character screen has one slim row between the
person and the tabs, and it stays on every tab:

`GOAL  Linen  ■□□□▢  1/5  3 owned · 1 to find  ›`

- **Pips:** filled means worn, an outlined tint means owned but not worn,
  empty means still to find.
- **Count:** the pieces this person wears.
- **Rest:**
  - the owned pieces count both the bag and pieces another person wears;
  - "to find" means no copy exists;
  - a full set reads "complete".
- **A tap** opens the Gear tab and the planner on that set, scrolled below the
  sticky person switcher.
- **Without a goal** the row is a quiet dashed prompt, "No set goal yet ·
  choose one in the set planner", which opens the planner.
- **Screen readers** get the full sentence. For example: "Set goal Linen: 1
  of 5 pieces worn, 3 owned but not worn, 1 still to find. Open it in the set
  planner."

**One source of truth.**
- The goal stays where the planner already kept it: the
  `folkidle.setPlanner.goal.<character id>` pref, per person, on this device.
- The new `setGoal.ts` wraps that key in a store. The planner and the badge
  both read the store, and nothing else writes the key.
- Before the badge, the planner read the key directly. A second direct reader
  would not have seen the planner's writes until something re-rendered.
- The counts come from the planner's own `planSet()`, so the badge cannot
  disagree with the planner.

**Unchanged:**
- no server change;
- no new wire field;
- no table and no migration;
- no economy change.

**Known limit.** This limit existed before the badge. The goal is stored per
device, so a player who uses the web and the APK sets it twice.

Commits: `61b2bd15` (feature), then the release notes, the `exercise.mjs` check
and the 1.150.0 bump.

## 8. Mobile and desktop tests

All runs used an isolated local stack: a fresh database, a separate Redis
container and the dev fixture. Each stack was removed afterwards.

| Test | Result |
|---|---|
| vitest: whole client suite | 1,164 passed, 3 skipped |
| vitest: new cases | `goalSummary` with no pieces, partly worn, all owned, complete, and per person; `goalRest`; `goalAriaLabel`; the goal store (stored goal, invalid values, a write seen by every reader, per person, focus requests) |
| `npm run check:ratchet` | 4 errors, baseline 4 |
| `exercise.mjs` character (planner Wear, Move here, Wear all, goal) | 87 passed, 0 failed |
| `exercise.mjs` character with the new badge check | 88 passed, 0 failed; the badge step: set Linen, 4/5, "1 to find", the tap opened the planner on Linen |
| `check:clipping`, `check:overlap`, `check:touch` | exit 0 |
| Badge probe, behaviour, 390 px | No goal (prompt), nothing worn (0/5, "5 to find"), complete (5/5), wearing a bag piece moves the count (0/5 to 1/5, "4 owned" to "3 owned"), change of goal, another tab, a tap from the Work tab opens the planner on the goal below the switcher, reload, another person has their own goal, clearing the goal |
| Badge probe, geometry, 320, 360, 390 and 1440 px, with and without a goal | Inside the viewport, no horizontal overflow, every part inside the badge, above the tabs, at least 44 px tall (54 px at 320 px, where it wraps to two lines); 0 page errors |

**The badge probe.** The first two runs each failed one step: a goal toggle
was clicked before the planner showed the newly chosen set. After the probe
waited for that set's detail, three runs in a row passed 24/24. The third of
those logged the selected person at every step, and the person never changed.

All four checks marked as skipped or conditional in the probe ran in at least
one run.

## 9. PRs and commits

| PR | Branch | Commits | State |
|---|---|---|---|
| #536 | `dev/after-149` | `c90bd91f` fix, `0e8c2d89` test, `6a86c8d6` CI, `10f23497` + this report | Open, CI green on `6a86c8d6`; awaits merge approval |
| #537 | `feat/set-planner-goal-badge` | `61b2bd15` feature, `5ada23c8` exercise check, `cb7bbfd2` release notes and 1.150.0 | Open; awaits review and merge approval |

- Both branches start from `main` at `6a7f4374`. Neither touches the other's
  files.
- Neither is deployed.
- No new worktree was created. The 29 uncommitted files in the main
  checkout and the 21 worktrees are unchanged.

## 10. Open issues

| Issue | Owner action |
|---|---|
| The day-long production check | Done: PASS at 2026-12-18 00:45 UTC (section 2) |
| Forge on a production account | Option 1 or 2 in section 3 |
| Docker Hub secrets | Section 6, steps 1-3 |
| Merge of #536 and of the badge PR | Approval. The badge ships to players with the next deployment |
| F2 compensation | Unchanged, by the owner's decision |
| The set goal is per device | See section 11 |

## 11. Recommended next step

**"Hunt this piece": from a missing set piece straight to the fight.**

The planner already names the monsters that drop each missing piece, but the
name is plain text. The player has to remember it, open Combat, find the
region and pick the monster. A missing piece's monster names would become
buttons. Each one opens Combat with that monster selected. A monster in a
locked region is shown as locked, using the same rule as the region gate.
The death card already opens Combat on a chosen monster: it writes
`PREF_LAST_MONSTER` and calls `requestScreen('combat')`. The buttons would
reuse that path.

Why this one:
- **It closes the loop the badge opens.** The badge says what is still to find
  and the planner says where, but neither one gets the player there.
- **It extends existing systems only:**
  - the planner;
  - Combat's monster choice;
  - the region lock.
- **What it does not need:**
  - a server change;
  - a schema change;
  - an economy change.
- **Estimate:** half a day to one day, with an `exercise.mjs` check that the
  tap lands on the right monster.

The evaluation behind it:
- **Does the Character screen show the player's goal?** Yes. It is on every
  tab, and one tap opens the plan.
- **Is the planner a natural part of progress?** Mostly. The step that is
  still manual is from "drops from X" to fighting X.
- **Does the new UI behave consistently?** Yes. The planner and the badge read
  one store and one plan.

A second candidate is a lower priority. Moving the goal from the device to the
server would keep the goal on the web and the APK. It needs a column and a
command, which means a migration. It should wait until a player asks for it.
