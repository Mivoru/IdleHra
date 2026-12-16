# Integration candidate 2026-12-15b

Branch `integration/rc-candidate-2026-12-15b` (worktree `IdleHra-session`).
Status: **NO-GO** until a real GitHub CI run is green on this exact commit
and the owner approves. Not pushed, not merged, not deployed, not published.

## 1. What is in it

Base: the 2026-12-14 candidate `1bde14b2` (RC13 line, 136 commits over
production `0e36c63b`; Morana's Chronicle season 2 is in it, including the
rollover check `9b8ab674`). Over that base, in order:

| commit | what | approved by |
|---|---|---|
| `13d3b2de` | STATS_TABLES regenerated on the candidate base (the Snow Owl row; the stale file broke CI) | owner 2026-12-15 |
| `a47d4354` | R2: a future logout stamp is clamped to now and logged, the login proceeds | owner 2026-12-15b, after review of the integrated code |
| `7e1cf960` | R1: a server fault closes 1011 "Server error - reconnecting", retries are capped, then a 1008 security close | same |
| `168ea5f3` | the session branch's takeover fix; superseded in the merge by F18's, see section 2 | same |
| `8c7382c8` | merge of the session branch, conflicts resolved by hand (section 2) | same |
| `330e4dcb` | a refused account (unknown, blacklisted) or failed asset check stops the client retrying | owner 2026-12-15 (part of the session work) |
| `8507d858` | R-1 guard: the rollback runbook's chronicle back-fill must stay the migration's statement | owner 2026-12-15b ("R-1 as a separate small change") |
| `b01fa83d` | D7: the Ancestors provisioning check reads the spend ledger, exactly 108,000 | owner 2026-12-15b ("fix deterministically, keep the 108,000 check") |
| `70d47d49` | runbook: re-run the chronicle back-fill once after returning from a rollback | same as R-1 |

Not in it, on purpose: `feat/endgame-signposts` (Variant A signposts; the
owner asked for it not to be merged automatically, and its browser check
is reported separately), Variant B w=2, tiers 6-10, Nav, any new sink or
reward, any economy change. No migration is added over the base.

## 2. Review of the integrated session + F18 code

The owner approved R1/R2 "after a separate review of the integrated
combination". This is that review. The session branch and the RC line
both changed the WebSocket takeover. The merge kept ONE implementation per
hunk, chosen by reading the hunks, not by test count.

**Takeover (who wins when a second window signs in).** F18's version is
kept whole: `RedisPlayerSessionLock.ForceAcquireAndEvictAsync` bumps the
generation and publishes the eviction; `SessionGate` serialises retiring a
session; `RetireSessionLocked` + `TryClaimLogout` enqueue the Logout exactly
once. The session branch's parallel mechanism (`Superseded` flag,
`_locallyIssuedLockTokens`, `_handshakeGates`, `PruneLocallyIssuedLockTokens`,
the `displaced` logic) was removed in full, not mixed in. With it went two
residual risks the session branch had listed: the growth of
`_handshakeGates` and the pruning of `_locallyIssuedLockTokens`. Neither
exists in the integration.

**R1 on top of F18.** `ForceDisconnectRetryable` is new and goes through
the same retire path as F18's `ForceDisconnect`: budget check, retire under
`SessionGate`, then `KickRetiredSession(..., ServerFault, 1011)`. Past the
budget it escalates to `ForceDisconnect`, which closes 1008 with the
security reason. `KickRetiredSession` gained a status parameter whose
default is the old 1008 behaviour, so every existing caller is unchanged.
Call sites using the retryable close: dispatch, the three migration paths
and the tick exception. The session branch's own kick did not enqueue a
Logout (socket cleanup did); the integrated one does, once, like F18's.

**R2.** `ValidateLoginTime` became `ReconcileLoginTime`: a stamp in the
future is clamped to now, telemetry event 3 with `Value2=2` is written,
the payload is marked dirty, and the login goes on. Swap runs on real time
logged the clamp ("stored logout time was 3589 s ahead") and lost nothing.

**Client.** `interpretClose` order: superseded, invalid token, refused
account and asset integrity (stop), 1011 server fault (retry), generic
1008 (retry). The candidate's superseded copy and the session branch's
`serverFault` field are both kept; the game pump stops on `'superseded'`.

**Security disconnects stay strict.** Every 1008 reason that meant "stop"
still stops: invalid or expired token and revoked session go to signed out;
unknown and blacklisted accounts go to signed out (new, `330e4dcb`); asset
integrity fails. Only a genuine server fault is retried, and only within
the budget.

**A latent finding, not changed (pre-existing, also in production
`0e36c63b`).** In the handshake, `ValidateAssetIntegrity` runs AFTER
`ForceAcquireAndEvictAsync`. A handshake that fails the asset check has
therefore already evicted the player's live session. It is dormant: the
check enforces only when `ExpectedCatalogHashLong` or
`ExpectedPlatformSignatureLong` is set, and no compose, workflow, script or
document in the repository sets either. Recommendation: move the asset check
before the takeover, as its own change with a test, before anyone sets
those variables. Owner decision (section H of the closure report).

**Evidence on the integrated code.** Local CI replica on `330e4dcb`: server
suite 2,710 passed, 0 failed, 4 skipped (the opt-in harness); client 1,102
passed, 3 skipped; protocol, sprites and ratchet (4 = baseline) checks
clean; vite build clean. Swap (two versions, real clock), two runs: every
cycle live again in 6.7-9.8 s, 0 sign-ins, 0 kicks, 0 page errors.

## 3. GitHub CI without deploying or publishing

`.github/workflows/deploy.yml` is the only workflow, identical on `main`
and on this branch.

| | |
|---|---|
| triggers | `push` to `main`; `pull_request` into `main`. A push of any other branch runs NOTHING |
| `test` | content and audio validation, Release build, the full server suite (Docker service) |
| `client` | npm ci, `generate-protocol --check`, `generate-sprites --check`, `check:ratchet`, `npm test`, vite build, Capacitor sync, native-stale check, `assembleDebug`, uploads `folkidle-debug-apk` as a private Actions artifact (not a release) |
| `build-and-push` | `needs: [test, client]`, `if: github.event_name == 'push'`, `permissions: packages: write`, logs in to GHCR and pushes the image |
| `migrate`, `deploy` | after `build-and-push`, only if `vars.KUBE_DEPLOY_ENABLED == 'true'`, use `secrets.KUBE_CONFIG` |
| secrets | referenced only by `build-and-push`, `migrate` and `deploy`; `test` and `client` use none |
| concurrency | a pull request cancels its own older runs; runs on `main` are never cancelled |
| test-only workflow | none; `workflow_dispatch` is not offered and adding it would change `main` |

**The safe procedure (NOT done; each push needs the owner's consent):**

1. Push this branch under a name that says what it is, for example
   `ci/rc-candidate-2026-12-15b`. This alone triggers nothing.
2. Open a **draft** pull request from it into `main`, titled
   "DO NOT MERGE - CI only: rc-candidate-2026-12-15b". The `pull_request`
   event runs `test` and `client` only. `build-and-push` is skipped because
   the event is not a push, and `migrate`/`deploy` hang off it, so nothing
   is published to GHCR and nothing is deployed.
3. Read both jobs' results on the exact head commit.
4. **Never merge that pull request.** A merge is a push to `main`: it runs
   `build-and-push` (GHCR) and, if enabled, deploys.
5. Close the pull request after CI, and delete the remote branch if wanted.

Two things to know: the `client` job uploads a debug APK artifact visible
to everyone with read access to the repository (kept 14 days, `retention-days: 14`), and a draft pull
request is visible to everyone with read access to the repository.

A green run is evidence for the candidate, not release approval.

## 4. D7: the Ancestors provisioning check

- **Original failure (kept on record):** in 2 of 10 diagnostic runs
  (exp-diag runs 5 and 8) the wallet fell by 107,295 and 107,370 instead of
  108,000, because one kill's gold landed inside the 2 s window. Status:
  NOT REPRODUCED as a product defect; the charge was right every time.
- **The claim check:** 10 of 10 PASS in the same runs (`stillAway` false,
  claim POST 200 in 40-50 ms).
- **The new provisioning check (`b01fa83d`):** the Expedition row of the
  dev spend ledger before and after the send must differ by exactly the
  quoted price. `ExpeditionEngine.StartAsync` writes that row in the same
  transaction as the debit, and nothing else writes Expedition spend in the
  window. The wallet stays as a sanity check (it must fall by more than half
  the price). A day rollover between the two reads is reported, not passed.
- Results of the repeated runs on this branch: section C of the release
  closure report.

## 5. R-1: Birth rows after a rollback

No code path changes and no live data is touched.
- The fix already existed as a manual runbook step (RC13 rollback step 10,
  `ops/oracle/rollback/chronicle-backfill.sql`). migtest-e did not run it,
  which is where "2 characters without a birth" came from.
- `ChronicleBackfillSqlTests` (`8507d858`) fails if the file stops being the
  migration's statement (mutation shown: changing its ON CONFLICT clause
  fails the test).
- `DEPLOYMENT_RUNBOOK_2026_12.md` section 6 now names the step (`70d47d49`):
  once, after the forward deploy is healthy, by hand, with the owner's
  approval because it writes production rows.
- migtest-e stage H2 runs it twice on the throwaway database. Results:
  section D of the release closure report.
