# Release 1.149.0: delivery and post-deployment report

This is a living document. It continues
`RELEASE_DELIVERY_REPORT_2026-12-16.md`, which records the candidate, the
local tests and the integration. It is not repeated here.

## Stage

| Stage | What it means | State |
|---|---|---|
| 1 PR ready | Branch pushed, draft PR open | **Done** 2026-12-16 |
| 2 CI verified | GitHub CI green on the PR's exact SHA | **Done** 2026-12-16 18:41 UTC, `698f13b2` |
| 3 Release approved | Merge approved and done | **Merged** 2026-12-16 21:09 UTC, `6a7f4374`; GHCR image: see section 3 |
| 4 Deployment prepared | Backup, migrations, image, rollback ready | **Done**: Compose 2.40.3 order measured; the pre-deploy backup restored and migrated on the PC |
| 5 Production updated | 1.149.0 running | **Done** 2026-12-17 00:42 UTC, `6a7f4374`, client 1.149.0, bundle 1.0.2429 |
| 6 Production verified | Health, smoke, version checks | **Done**: see section 5 |
| 7 Stabilised | No known critical issue | First window clean (section 6); clean again at 06:13 UTC (`POST_149_STABILIZATION_REPORT.md`). A day-long look is still owed |

Only stages 6 and 7 mean that the release has reached players.

## 1. Push and PR

- Before the push, production was checked read-only: `/version.json`
  reported 1.147.0, the bundle was `1.0.2251` and `/healthz` returned 200.
  `origin/main` is `0e36c63b`, the same as production.
- The branch is `release/delivery-2026-12-16`. Its base is `0e36c63b`, and
  it is 177 commits ahead.
- `e5fe91e2` is the tested code. HEAD is `698f13b2`. The only change between
  them is the delivery report (`git diff --stat e5fe91e2 698f13b2`: one file,
  +261 lines). No local test was run again.
- The worktree was clean. The main checkout's 29 uncommitted files and the
  21 worktrees are unchanged.
- Versions:
  - `client_web/package.json` is 1.149.0. The release notes have a 1.149.0
    entry and a 1.148.0 entry.
  - Neither 1.148.0 nor 1.149.0 has ever shipped, so a player on 1.147.0
    sees both entries in What's New.
  - Nothing was bumped.
- The push was made on 2026-12-16 with the owner's consent.
- The draft PR is **#535**, https://github.com/Mivoru/IdleHra/pull/535,
  head `698f13b23376b018c6b7b4de859667a88bf9870f`. It is still a draft.
- Branch protection on `main`:
  - required checks: `Build and Test` and `Client Checks`;
  - no review required;
  - admins included;
  - force pushes not allowed.

## 2. CI

Workflow "Build, Test, and Deploy", run 49871467871, `pull_request` event,
head SHA `698f13b2`.

| Job | Result |
|---|---|
| Client Checks: protocol check, sprite check, ratchet, unit tests, bundle build, native sync and stale check, **Android debug APK** | PASS |
| Build and Test: content and audio validation, **Release build**, full server suite | PASS: 2745 tests, 2741 passed, 0 failed, 4 skipped (the same as locally) |
| build-and-push (GHCR) | NOT RUN: runs only on a push to `main` |
| migrate, deploy | NOT RUN: gated on `vars.KUBE_DEPLOY_ENABLED`, always skipped |

- The run started at 18:24:56 UTC. Client Checks ended at 18:28:37 and
  Build and Test at 18:41:22.
- The PR's check rollup shows both required checks as SUCCESS.
- `mergeStateStatus` is CLEAN. The only thing blocking the merge is that
  the PR is still a draft.
- Warnings: 7 compiler warnings (CS0675, CS8618, CS0162 twice, CS0105,
  CS0219 twice). They are the same 7 warnings as in main's last CI run at
  `0e36c63b`; only their line numbers moved. None of them is new.
- No fix was needed. The last verified SHA is
  `698f13b23376b018c6b7b4de859667a88bf9870f`.

## 3. Merge

The owner approved the merge on 2026-12-16. That approval covers the merge
and the normal GitHub workflow image only. It does not cover the deploy.

- Before the merge, PR #535 was checked again:
  - head `698f13b2`;
  - both required checks SUCCESS;
  - `mergeStateStatus` CLEAN.
- Commands: `gh pr ready 535`, then
  `gh pr merge 535 --merge --match-head-commit 698f13b2...`. The second
  flag refuses to merge if the head has moved.
- Merged at 2026-12-16 21:09:36 UTC. The merge commit is
  **`6a7f4374785ff287c69137619d9bef83cf041334`**:
  - parents `0e36c63b` and `698f13b2`;
  - its tree equals `698f13b2` (`git diff` is empty);
  - `main` now has 2429 commits, so the bundle will be `1.0.2429`.
- CI on `main`, run 49905541318:
  - Attempt 1: Client Checks PASS. Build and Test FAIL, and the failure was
    in the environment, not in the code:
    - Testcontainers could not pull `testcontainers/ryuk:0.14.0`;
    - Docker Hub answered `429 Too Many Requests`;
    - every database test then failed in about 1 ms, before any test code ran;
    - the same tree passed the whole suite on the PR.
  - Build and Push was skipped because it needs `test`.
  - Attempt 2: the same Docker Hub 429. 1197 failed, all with the fixture
    error.
  - Attempt 3: Docker Hub answered. 2740 passed and 1 failed:
    `ErasedAccountTokenTests.ATokenFromBeforeTheErasure_IsRefused_OnTheSameServer_AndAfterARestart`,
    with `ObjectDisposedException` in `HttpListener.Stop()`.
    - The exception came from the test's `finally`, which stopped its
      second server while a response stream was still open.
    - It is a flaky teardown, not a product failure. The same test passed
      on the PR run and locally.
    - `NetworkBroadcastSystem.Stop()` is unchanged by this release.
    - In production, the SIGTERM path flushes before it calls
      `networkSystem.Stop()`, so this exception cannot skip the flush.
    - Recorded as a fix for the next release.
  - **Attempt 4: everything green.**
    - Build and Test: 2745 tests, 2741 passed, 0 failed, 4 skipped.
    - Client Checks: PASS.
    - **Build and Push: PASS** at 2026-12-17 00:36:46 UTC.
- **GHCR image:** `ghcr.io/mivoru/idlehra:6a7f4374785ff287c69137619d9bef83cf041334`
  and `:latest`. The digest is
  **`sha256:8e05505bc2bed4504cd63e7c74a96503706cc2e8256d18ac772c6bea07cdff03`**,
  taken from the build log's "pushing manifest" line. The `gh` token has no
  `read:packages` scope, so the package API was not read.

**About the GHCR image.**
- CI builds it from `server/FolkIdle.Server/Dockerfile` (context
  `server`). It tags it `ghcr.io/mivoru/idlehra:<sha>` and `:latest`.
- Production builds `server/Dockerfile` on the box. That file migrates on its
  entrypoint and bundles the audio and sprites.
- So the GHCR image is a different image from the one production runs, and
  nothing in production pulls it.
- Its digest shows that CI built and published this commit. It is not the
  production image. Production is identified by the box's
  `git rev-parse HEAD` and its local `oracle-app` image id.

## 4. Deployment

Not approved yet. The state below was read on 2026-12-16, read-only, with no
database access:

| Item | State |
|---|---|
| Box repository | `0e36c63b` on `main`, `receive.denyCurrentBranch=updateInstead` |
| Working tree on the box | No tracked change. The untracked files are `.env.bak*` and `ops/mail/yule-2026/cron.log`, which do not block `updateInstead` |
| `deploy.sh`, `backup-db.sh`, `docker-compose.yml` on the box | Identical to `0e36c63b` |
| Disk | 13% of 96 GB used |
| Nightly backups | 7 kept, last `folkidle-20261216T031701Z.dump` (1,257,198 bytes), cron at 03:17 UTC |
| Containers | app and caddy up for 6 days, postgres up for 2 months (healthy), redis up for 4 months (healthy) |
| `/etc/docker/daemon.json` | Absent, so logs are unbounded until this release's rotation |
| `ops/oracle/erasure/` | Absent. Docker creates it on `up`, as root. The app image (`server/Dockerfile`) has no `USER`, so it runs as root and can write the journal. The directory is gitignored. |

### Backup (`backup-db.sh`)

- It runs `pg_dump -Fc` inside the postgres container into
  `~/folkidle-backups/.folkidle-<stamp>.dump.partial`.
- It fails (exit 1) under 10,000 bytes, then renames the file to
  `folkidle-<stamp>.dump`.
- It keeps the newest 7 dumps. A manual run therefore deletes the oldest
  nightly dump, which the PC copy in `D:\FolkIdleBackups` still holds.
- Integrity check to add at deploy time, which reads only the dump file:
  `docker compose exec -T postgres pg_restore -l < <dump> | wc -l` must
  print a few hundred table-of-contents lines, and the command must exit 0.
- Restore: the header of `backup-db.sh`, and runbook section 6. Stop the
  app, `pg_restore --clean --if-exists`, then start the app.

### Migrations (all additive; applied by the entrypoint `--migrate`)

| Migration | Effect | Data written | Works with `0e36c63b` | Reversible |
|---|---|---|---|---|
| `AddFamilyChronicle` | new table `family_chronicle_events` + 2 indexes; back-fills one Birth row per existing character (`INSERT ... ON CONFLICT DO NOTHING`, only into the new table) | yes, new table only | yes, the old code never reads it | drop the table; or the backup |
| `AddChronicleNewcomerSnapshot` | 7 nullable columns on `family_chronicle_events` | no | yes | yes |
| `AddGuestAccountClaims` | new table `guest_account_claims` + index | no | yes | yes |
| `AddPlayerIsTest` | `PlayerRecords.IsTest` bool, NOT NULL, default false | default only | yes, the database default covers old inserts | yes |
| `AddHouseholdHeadAndHeir` | `PlayerRecords.HeadCharacterId`, `HeirCharacterId`, nullable | no | yes | yes |

- None of the five drops or rewrites an existing row.
- EF applies each migration in its own transaction. An interrupted start
  leaves the schema at the last completed migration.
- RC12 on the RC13 schema was tested on 2026-12-13: the old code starts
  and plays.

### Compose change (`ops/oracle/docker-compose.yml`)

- Log rotation (`json-file`, 10 MB x 5) on all four services.
- `FOLKIDLE_ERASURE_JOURNAL` and the bind mount `./erasure` on the app.
- No port, network or public path changes. The journal sits outside Caddy's
  served tree and outside every dump.
- A rollback to `0e36c63b` restores the old compose with the old commit.
  The `erasure/` directory stays on disk, unused.

**Found while preparing: the logging change recreates postgres and redis
too.** Their config changes, so `up -d` recreates all four containers, not
only app and caddy as on 2026-12-09.
- Redis has persistence off, so its contents go. That is by design.
- A local test on Compose 5.6.1 recorded the order: Compose stopped and
  removed the **dependency first**, and only then the dependent app.
  The box runs Compose 2.40.3. The order there was not tested.
- The app's SIGTERM handler flushes the Redis write-behind into Postgres
  (`stop_grace_period: 60s`). If Postgres and Redis are already gone, the
  flush has nowhere to go.
- Mitigation: build first, then stop the app gracefully, then deploy. This
  is an operation order, not a code change.

**Measured on Compose v2.40.3, the box's version** (the upstream Windows
binary, run against local Docker).
- The model had the same dependency graph as production:
  - app depends on postgres and redis, both `service_healthy`;
  - caddy depends on app;
  - app has `stop_grace_period: 60s`;
  - on SIGTERM, the app probed `postgres:5432` and `redis:6379` three times.
- First run: `up -d` with only the logging change added.
  - postgres and redis were killed at t=0.0 s and destroyed at 0.4 s.
  - The app got SIGTERM at t=0.6 s.
  - Every probe answered `pg-DOWN redis-DOWN`.
  - **Production's shutdown flush would fail in the same way.**
- Second run: `stop -t 60 app` first, then `up -d` with the change.
  - The probes answered `pg-up redis-up`.
  - All four containers were recreated.
  - The app's `LogConfig` read `max-file:5 max-size:10m`.
  - **The mitigation works.**

**Backup restore and migration rehearsal (local, isolated, 2026-12-16).**
- Source: the nightly dump `folkidle-20261216T031701Z.dump`, from the PC
  copy in `D:\FolkIdleBackups\dumps`.
- Restore target: a throwaway `postgres:17-alpine` container, bound to
  127.0.0.1 only.
- `pg_restore -l`: 101 `TABLE DATA` entries.
- `pg_restore --no-owner --exit-on-error` into an empty database: exit 0,
  103 tables, 145 migrations recorded (the last is
  `20261208130343_AddVillageDecorations`, as on production).
- `dotnet run -c Release -- --migrate`, run from the merged tree:
  "Database migrations applied successfully". 150 migrations, with the five
  new ones in order.
- Checks afterwards, aggregates only:
  - 379 characters and 379 Birth rows;
  - 0 characters without a birth;
  - 0 `IsTest` players.
- The container, and the copy of player data in it, was deleted at once.
- **The full restore was tested, not only the archive listing.**
- The pre-deploy dump will come from the same script and the same
  `pg_dump` command. Step 2 of the plan is extended to test it the same
  way, on the PC, before the push.

### Deployment plan (each step needs the deployment approval)

| # | Step | Expected | On failure |
|---|---|---|---|
| 0 | Confirm: PR merged, `main` = approved SHA, CI green on it | as stated | stop |
| 1 | `ssh folkidle-server "bash ~/folkidle/ops/oracle/backup-db.sh"` | `backup: OK - ... .dump (N bytes)`, N >= 1,257,198 | stop, nothing changed |
| 2 | Copy the dump to the PC (`scp` to `D:\FolkIdleBackups\dumps`) | file present, same size | stop |
| 3 | On the PC: restore that dump into a throwaway Postgres, then run `--migrate` from `6a7f4374` | restore exit 0; 150 migrations; births = characters | stop, nothing changed in production |
| 4 | `git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle main` | box HEAD = merge commit | stop; production still runs old containers |
| 5 | `ssh folkidle-server "cd ~/folkidle/ops/oracle && docker compose build"` | images built, nothing restarted | stop; production untouched (box files are ahead, containers old) |
| 6 | `ssh folkidle-server "cd ~/folkidle/ops/oracle && docker compose stop -t 60 app"` | log shows the graceful flush; downtime starts | start the app again (`docker compose start app`) |
| 7 | `ssh folkidle-server "bash ~/folkidle/ops/oracle/deploy.sh"` | `deploy: OK - manifest answers 1.0.2429` | read `docker compose logs app`; decide on rollback with the owner |
| 8 | `/healthz` 200, `/version.json` 1.149.0, `docker compose ps` all up | as stated | as above |
| 9 | App log: `--migrate` applied 5 migrations, `Erasure journal` line, no `ERASURE JOURNAL` error, no `42703` | as stated | as above |
| 10 | `docker inspect` LogConfig on app shows `max-size:10m max-file:5` | as stated | not blocking |
| 11 | `FOLKIDLE_E2E_BASE=https://folkidle.duckdns.org/ npm run smoke:screens` | all screens pass | read the screenshots |

The read-only SQL from `RC13_RELEASE_2026_12_13.md` (back-fill count,
`IsTest` count) has not been approved. It is listed as an option only.

### Rollback plan for this release (needs its own approval)

Season 2 runs from 2026-12-15 to 2027-01-14 UTC, so every rollback to a
build without season 2 pauses the claim first (the owner's rule of
2026-12-14). The procedure is section 4a of
`CHRONICLE_SEASON_2_RELEASE_READINESS_2026_12.md` on
`sprint/post-yule-2026-12`.

1. **Decide:** a forward fix or a rollback. A forward fix is preferred
   whenever it is small. Rolling back loses nothing by itself, but it
   puts players back on code without season 2.
2. **Move the box to the old commit.** This changes files only; the
   running containers stay on 1.149.0:

       git push --no-verify --force-with-lease ssh://folkidle-server/home/ubuntu/folkidle 0e36c63b:main

   This is a force push to the box's repository, never to GitHub.
   `updateInstead` needs a clean tree on the box, which is why the
   Caddyfile edit comes next and not before.
3. **Pause the claim.** In `~/folkidle/ops/oracle/caddy/Caddyfile`, add
   this block before `@api`:

       handle /api/v1/chronicle/claim { respond "Chronicle claims are paused during maintenance." 503 }

   Then run `caddy validate` and `caddy reload` in the caddy container.
   Check from outside that `POST /api/v1/chronicle/claim` answers 503.
   The `./caddy` directory is mounted read-only into the container, so the
   edit also survives the caddy rebuild in step 4.
4. **Stop the app gracefully, then rebuild the old commit:**

       docker compose stop -t 60 app
       bash ~/folkidle/ops/oracle/deploy.sh

   The old compose also brings back unbounded logs and drops the journal
   mount. The `erasure/` directory stays on disk.
5. **Database:** no restore. The five migrations are additive, and the old
   code runs on the new schema (measured 2026-12-13). A restore is only for
   data damage, and it loses every write made after the backup.
6. **Back to 1.149.0 or a fix:**
   - Remove the Caddy block (`git checkout -- ops/oracle/caddy/Caddyfile`
     on the box). That also makes the tree clean again.
   - Push the new commit, then stop the app and deploy as in steps 5-7
     above.
   - Then, with approval, run `rollback/chronicle-backfill.sql` once,
     for the characters born during the rollback window.
   - Paused claims pay the full keepsakes once season 2 code is back
     (measured, `mrb2/paused`).

**In-flight claims.** A claim already inside the old app when the claim is
paused completes in its own database transaction. It runs on 1.149.0, so it
pays the keepsakes. The block only stops new requests. Nothing in the
tooling enforces the pause: it is a runbook step that is never skipped.

## 4b. What was done in production

The owner approved the deployment on 2026-12-16, after CI on `main` was
green. All times are UTC.

| Time | Step | Result |
|---|---|---|
| 00:36 | Pre-check: production 1.147.0; box HEAD `0e36c63b`, clean; four containers up; disk 13% | as expected |
| 00:37 | `backup-db.sh` | `backup: OK - folkidle-20261217T003716Z.dump (1262560 bytes); 7 kept` |
| 00:38 | `scp` to `D:\FolkIdleBackups\dumps` | same size |
| 00:38 | On the PC: restore into a throwaway `postgres:17-alpine`, then `--migrate` from the merged tree | restore exit 0, 103 tables; 145 to 150 migrations; 379 characters, 379 births, 0 `IsTest`; database deleted |
| 00:39 | `git push --no-verify ssh://folkidle-server/... 6a7f4374:refs/heads/main` | `0e36c63b..6a7f4374`, a fast-forward; box clean, 2429 commits |
| 00:39 | Stamp `.env`: bundle `1.0.2429`, the same lines `deploy.sh` writes. Previous `.env` kept as `.env.bak.<stamp>`. Then `docker compose build` | app and caddy built in 3 min 44 s; nothing restarted |
| 00:41:47 | `docker compose stop -t 60 app` | stopped in about 1 s; log: "Graceful shutdown and state flush complete", "queues drained for shutdown" |
| 00:41:51 | `deploy.sh` | all four containers recreated; `deploy: OK - manifest answers 1.0.2429 and .../1.0.2429.zip serves 200`; exit 0 |
| 00:42:41 | done | about 55 s without the app |

- Production commit: `6a7f4374`.
- Local image ids on the box:
  - app `sha256:192fec24...f051e`;
  - caddy `sha256:5e40a44c...24993`.
- Client 1.149.0, build `20261217T004114Z`. Bundle `1.0.2429`.
- Migrations: the start log says "Database migrations applied successfully".
  No production SQL was run.
- Compose change: all four containers have `max-file:5 max-size:10m`.
  `/var/lib/folkidle/erasure/journal.log` exists (root, 0 bytes), and
  `FOLKIDLE_ERASURE_JOURNAL` points to it. The start log says
  "Erasure journal: 0 entries, 0 expired, 0 accounts erased again, 0 failed".

## 5. Post-deployment verification

| Check | Result |
|---|---|
| `/healthz`, both hostnames | 200 |
| `/version.json` | `1.149.0`, build `20261217T004114Z` |
| `/` | 200 `text/html`, Last-Modified 2026-12-17 00:41:35 GMT |
| Bundle manifest | `1.0.2429`; the zip serves 200 (`deploy.sh`) |
| Containers | 4 up; restarts 0; postgres and redis healthy |
| Start log | migrations applied; journal OK; 0 `Exception`, 0 `42703`, 0 `Split-brain` |
| Unauthenticated `POST /api/v1/chronicle/claim` | 401, as before |
| `smoke:screens` (reused throwaway guest, navigation only) | **36/36 screens rendered clean** |
| Read-only probe as that guest, at 390 px and at 1440 px | 16/18; the 2 misses are the Forge, which is **locked until level 5** for this level-1 guest, as designed |
| Character shows the set planner | yes, at both widths |
| Planner: every set opens with pieces and a step | 10/10 at both widths; e.g. "0/5 worn. 2 more pieces worn for the first bonus (2 of 5)." |
| After a reload, Character and the planner come back | yes |
| Page errors in the browser | 0 |
| Rebirth screen (the Vault lives there) | renders and mentions the Vault |
| Morana: the guest's `GET /api/v1/chronicle` | `Season 2, "Morana's Chronicle"`, 50 levels, keepsakes at levels **25, 40 and 50**, so the season 2 code is live |

Not verified in production, by design:
- Forge actions, Vault actions, Wear and Move here, and a real claim. All of
  them spend, or write, on a real account.
- Locally, before the release, they passed: forge 29/0, character 86/0,
  `EquipMoveTests` 7/0, and the season 2 claim tests.
- The access log is not enabled in Caddy, so there is no 5xx count from
  the edge.

### Post-release regression checklist (reuse for the next release)

- [x] `/healthz` 200 on both hostnames
- [x] `/version.json` = the released `package.json` version
- [x] bundle manifest = `1.0.<rev-list --count main>`, zip 200
- [x] `docker compose ps`: 4 up, restarts 0
- [x] start log: "migrations applied", journal line, no `Exception`, `42703`, `Split-brain`
- [x] `smoke:screens` against production
- [x] Character + set planner (read-only probe)
- [x] Forge: locked for the guest; covered by the pre-release exercise
- [x] Rebirth / Vault screen renders
- [x] Chronicle: season and keepsake levels as expected
- [x] session: no eviction or split-brain lines
- [x] assets: new build id, new Last-Modified
- [x] log rotation active
- [x] rollback readiness: plan above; backup `folkidle-20261217T003716Z.dump` on the box and on the PC

## 6. Stabilisation

Checked again at 01:12 UTC, 30 minutes after the deploy:
- `/healthz` 200 and 1.149.0.
- The four containers are running, with 0 restarts.
- 142 app log lines: 0 `Exception`, 0 `Unhandled`, 0 `42703`,
  0 `Split-brain`, 0 session evictions. No worker reports a non-zero
  "failed cycles" count.
- Memory used is 1.4 of 11.9 GB. The app uses 187 MB and 7% CPU.

| Issue | Severity | State |
|---|---|---|
| CI flake: `HttpListener.Stop()` threw `ObjectDisposedException` in a test teardown | low, test only | Fixed in PR #536 (`c90bd91f`), with a regression test (`0e8c2d89`). CI green. See `POST_149_STABILIZATION_REPORT.md`. |
| Docker Hub 429 for `testcontainers/ryuk` on GitHub runners (2 attempts) | low, CI only | Prepared in PR #536 (`6a86c8d6`): a Docker Hub login that runs once the owner adds `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. |
| A day of real traffic has not been watched yet | needed for stage 7 | Look at the log again after a full day. The same greps apply, plus "Equip moved". |
| Season 2 claims after 2026-12-27 | release goal | Now safe: season 2 code is live. A rollback in season 2 pauses the claim first (plan above). |
| F2 compensation (1000 gold per double-login refusal) | owner decision | Unchanged. F1 removes the cause, so the mails should stop. |

No hotfix was needed after the deploy.

## 7. Next development

The work continues from `main` (`6a7f4374`) on **one** branch,
`dev/after-149`. The next release collects small related changes on that
branch; it does not get a branch per fix.

**Recommended next task: the set planner's goal badge.** It is follow-up
item 5 of `OVERNIGHT_BUILD_REPORT_2026-12-16.md`. When the goal set has a
piece in the bag that someone could wear, the Character tab gets a badge.
- Why this one:
  - It finishes a feature that players got today.
  - It reuses the planner's existing goal and the inventory that is
    already on the wire.
  - It changes no economy, no schema and no wire type.
  - The existing exercise section can prove it with one more check.
- Size: about half a day to a day. That covers a client store derivation,
  the badge, vitest, one exercise check, and the 320, 360, 390 px and
  desktop checks.
- It needs no new audit. The planner's tests and the exercise section
  already cover its base.

After that, the next approved stage of the family masterplan (owner review
4, 2026-12-10). Read its stage list before estimating it. Release 1.150
should then carry the listener fix, the badge, and whatever is finished by
then, so that nothing waits for months again.
