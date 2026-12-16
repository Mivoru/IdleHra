# FolkIdle deployment runbook (2026-12)

Written during the pre-release hardening night of 2026-12-10 for the local
candidate `rc/prerelease-2026-12-10`. It describes the real deployment as it
exists in this repository: `ops/oracle/`, the `deploy` skill, `deploy.sh` and
`backup-db.sh`. Nothing here was executed against production during that
night; it is the procedure for the owner to follow.

**Deploying is an outward-facing action that affects live players. The owner
decides every deploy.** Nothing in this document authorises one.

---

## 1. The architecture this runbook assumes

| Part | Where | Notes |
|---|---|---|
| Host | One Oracle Ampere box (2 vCPU), `ssh folkidle-server` | No staging environment exists. |
| Compose project | `~/folkidle/ops/oracle/docker-compose.yml` | Services `app`, `postgres`, `redis`, `caddy`. |
| Server | `app` container, image built from `server/Dockerfile` | `ENTRYPOINT`: `dotnet FolkIdle.Server.dll --migrate && exec dotnet FolkIdle.Server.dll`. **Migrations run on every container start**, before serving. One replica only. |
| Web client | Baked into the `caddy` image (`ops/oracle/web.Dockerfile`), same origin | `VITE_FOLKIDLE_SERVER` is a build argument, inlined at build time. |
| Phone bundle | `/updates/1.0.<commit count>.zip`, manifest at `POST /api/v1/app/bundle` | `deploy.sh` stamps the version and fails unless the manifest answers it. |
| Database | `postgres` service on the same box | Nightly `backup-db.sh` (03:17 UTC, keeps 7), pulled to `D:\FolkIdleBackups\dumps` on the owner's PC (keeps 30). |
| Repository on the box | `~/folkidle`, receives pushes over SSH (`receive.denyCurrentBranch updateInstead`) | `git pull` on the box does not work (private repo, no credentials). |

**Consequence for the order of deployment.** The server and the client are
built and started by one `docker compose up -d --build`. There is no separate
"migrate, then server, then client" sequence to run by hand; the order is
fixed by the containers: the `app` container migrates and starts, and `caddy`
serves the new client. A short window where an old browser tab talks to the
new server always exists; the client's staleness check (`__BUILD_ID__`) asks
it to reload.

---

## 2. What the 2026-12 candidate changes

| Area | Change | Schema |
|---|---|---|
| Economy | Income window reads 7 days plus today so far (was divided by 168 h only); chest and expedition measure share it | None |
| UI copy | Quest progress counts done steps and shows rewards waiting; aptitude "Fortune" shown as "Dolya"; 11 milestone and 2 trait display names | None |
| Client | Version 1.148.0 with release notes | None |
| New players (phase 2, A) | The first character of a new account starts with "fish when the larder runs dry"; existing characters untouched | None (written at registration) |
| New players (phase 2, B) | Fight is drawn quiet while the larder is empty and the fight is lethal | None (client only) |
| Sessions (phase 2, F18) | Login generation in Redis (`lock:player:{id}:gen`, no expiry, one small key per player who logs in); eviction notice gains a third field; a superseded tab stays down with "Play here" | None in Postgres. A new Redis key; an old pod's two-part notice is still understood |
| Server dependency (phase 2, F12) | `Microsoft.Extensions.Caching.Memory` pinned 8.0.1 | None |
| Server dependency (phase 2, F12) | `System.Text.Json` pinned 10.0.16 (CVE-2026-128145); a local image build was checked to contain it | None |
| Dev fixture (phase 2, F9) | `--seed-dev` records a boss clear and founds a guild | Dev databases only; production never runs `--seed-dev` |
| Docs and tests | Audit documents, build harness, regression tests | None |

**The candidate carries no migration.** Production is at
`20261208130343_AddVillageDecorations` (145 migrations, read-only check on
2026-12-10), the same as the candidate. A backup before deploying is still
required by this runbook, because it is cheap and the restore path should be
fresh.

---

## 3. Before deployment

Tick every line; stop at the first one that fails.

1. **Exact commit.** Note the candidate commit (`git rev-parse HEAD` in the
   integration worktree) and that `git status` is clean.
2. **The owner has approved** pushing the branch to GitHub and merging it
   into `main` through a pull request. CI (`.github/workflows/deploy.yml`) must
   be green on that pull request: the server suite and the client job with
   `generate-protocol.mjs --check`.
3. **Local evidence is current:** server Release build, full server suite,
   client `npm run build`, vitest, `npm run exercise` against an isolated
   stack (see `RELEASE_TEST_RESULTS_2026_12.md`).
4. **Migrations.** `git diff <live commit>..<candidate> --name-only -- server/FolkIdle.Server/Migrations`
   lists every new migration. For each, read `Up()`: does it drop, rewrite or
   backfill existing rows? If yes, the release needs the owner's explicit
   go-ahead and a tested restore (section 6). For this candidate: none.
5. **Backup, on the box, immediately before the deploy:**

       ssh folkidle-server "bash ~/folkidle/ops/oracle/backup-db.sh"

   Expect `backup: OK - .../folkidle-<utc>.dump (<size> bytes)`. A size far
   below the last nightly dump means stop and investigate.
6. **Copy the backup off the box** (the box's dumps share its disk):
   run the scheduled task "FolkIdle backup pull" by hand, or
   `powershell -File ops/oracle/pull-backups.ps1`, and check the last line of
   `D:\FolkIdleBackups\pull.log` names the new file.
7. **Environment present, values not printed.** On the box:

       cd ~/folkidle/ops/oracle && for k in FOLKIDLE_DB_CONN JWT_SECRET_KEY ADMIN_SECRET_KEY FOLKIDLE_WEB_ORIGINS FOLKIDLE_VILLAGE_BUILDERS FOLKIDLE_VILLAGE_QUEUE FOLKIDLE_NAV FOLKIDLE_DELVE_DEEP FOLKIDLE_BOSS_MINIGAME FOLKIDLE_OFFLINE_SIM; do grep -q "^$k=" .env && echo "$k present" || echo "$k MISSING"; done

   `DOTNET_ENVIRONMENT=Production` is set by the compose file itself. The
   feature switches (village builders and queue, Nav, deep delve, the duel,
   the offline simulator) were on in production before this candidate; a
   MISSING one silently turns a live feature off, so compare against the
   previous deploy rather than against this list alone.

   These must be **absent** in production (each is a test or simulation
   switch the server reads):

       for k in FOLKIDLE_DEV_TOOLS FOLKIDLE_ALLOW_DEV_SEED FOLKIDLE_TICK_SPEED FOLKIDLE_SIM_LOCKSTEP FOLKIDLE_SIM_CRON_SCALE FOLKIDLE_SIM_START_UTC FOLKIDLE_SIM_QUANTUM RUN_BENCHMARK; do grep -q "^$k=" .env && echo "$k PRESENT - investigate" || echo "$k absent"; done

   Never rotate `JWT_SECRET_KEY` as part of a deploy: it logs every player out.
8. **Hostname unchanged?** If it changed, the `Caddyfile` site address,
   `VITE_FOLKIDLE_SERVER` in the compose file and `FOLKIDLE_WEB_ORIGINS` must
   all change, and it is a rebuild. For this candidate: unchanged.
9. **Health before:** `curl -s -o /dev/null -w "%{http_code}\n" https://folkidle.duckdns.org/healthz`
   answers 200, and note the current bundle version:

       curl -s -X POST https://folkidle.duckdns.org/api/v1/app/bundle -H 'Content-Type: application/json' -d '{}'

10. **The box's working tree is clean** (`updateInstead` refuses otherwise):

        ssh folkidle-server "cd ~/folkidle && git status --short"

    Untracked `.env.bak*` files are expected and harmless. A modified tracked
    file must be stashed and reported.
11. **Timing.** Prefer a quiet hour. A deploy restarts the `app` container;
    connected players see a reconnect.

---

**Base image.** A local image built on 2026-12-10 from a cached
`aspnet:8.0` ran .NET 8.0.33, but the last .NET 8 release is 8.0.34
(F20). Build the release image with a fresh pull of the base images
(`docker compose build --pull app`, or the CI equivalent), then check with
`docker compose exec app dotnet --list-runtimes`. .NET 8 gets no further
patches after 8.0.34.

## 4. Deployment sequence

From the machine that has the approved, merged `main`:

    git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle main
    ssh folkidle-server "bash ~/folkidle/ops/oracle/deploy.sh"

`deploy.sh` stamps the bundle version `1.0.<commit count>`, runs
`docker compose up -d --build`, and exits non-zero unless the manifest answers
the new version and its zip serves 200. **Always use `deploy.sh`, never a bare
`docker compose up`**, or phones stop receiving updates.

Watch it come up:

    ssh folkidle-server "cd ~/folkidle/ops/oracle && docker compose logs --since 10m app | tail -50"

Expected: the migration step (for this candidate, nothing to apply), then
`Listening`. A migration exception in this log means **stop and go to
section 6**.

---

## 5. After deployment: health and smoke tests

**Automated, read-only:**

    curl -s -o /dev/null -w "%{http_code}\n" https://folkidle.duckdns.org/healthz      # 200
    curl -sI https://folkidle.duckdns.org/ | head -1                                   # 200, text/html
    curl -s -X POST https://folkidle.duckdns.org/api/v1/app/bundle -H 'Content-Type: application/json' -d '{}'   # the new 1.0.<count>
    cd client_web; $env:FOLKIDLE_E2E_BASE='https://folkidle.duckdns.org/'; npm run smoke:screens

Use `smoke:screens` only. **Never run `exercise.mjs` against production**: it
spends items, marries villagers and rerolls affixes on the account it signs
into.

**By hand, on the owner's own account (5 minutes):**

| Check | Expected |
|---|---|
| Sign in | Lands on Home; no error toast |
| What's New | Opens once, shows 1.148.0 |
| Account and characters | Level, gold, characters as before the deploy |
| Combat | Start a fight; the health bars move; a kill pays XP and gold |
| Rewards | Daily login card shows today's reward; amounts plausible (not 0, not huge) |
| Inventory | Opens; equipped items unchanged |
| Persistence | Sign out, sign in: the same state |
| Village | Map loads with every building; levels match |
| Construction queue | Running upgrade still shows its remaining time |
| Decorations and paths | Placed pieces and paths where they were |
| Book of Deeds | Getting started shows "N / 17" equal to Home's "N of 17 done", plus "to claim" if rewards wait |
| Bloodline | Aptitude reads "Dolya", not "Fortune" |
| Two places | Open the game in a second tab: the second plays; the first says "Playing somewhere else". "Play here" brings it back. No "Split-brain" line in the log |
| New account | Register a throwaway account: the first character shows the fishing order in automation |

**Logs to read:** `docker compose logs --since 30m app | grep -i -E "exception|error|fail"`.
Also `grep -c "Split-brain"` and `grep -c "ignored a late notice"`. A split-brain
after this release is worth reading. A late notice that was ignored is the F18
fix working.

**Throwaway account.** Delete the account registered for the "New account"
check through the game's own account deletion. Until F6 lands, that leaves
its game rows behind. They are harmless, and the F6 orphan cleanup will
count them.

---

## 6. Rollback

**Application only (no migration in the release, as for this candidate).**
Preferred, because it rewrites no history anywhere: revert the release merge
on `main` through a pull request, then deploy that as an ordinary release
(section 4). It takes a few minutes longer because CI runs.

Fast path, when players are affected now:

    # on the owner's machine: the previous good commit, e.g. the commit live before the deploy
    git push --no-verify --force-with-lease ssh://folkidle-server/home/ubuntu/folkidle <previous-commit>:main
    ssh folkidle-server "bash ~/folkidle/ops/oracle/deploy.sh"

This rewinds the **box's** repository only, never GitHub. It rebuilds the
previous image. Afterwards the box is behind GitHub's `main` on purpose;
the next normal deploy (after a revert or a fix on `main`) brings them back
in line. The bundle version is the previous commit count again;
phones that already took the newer bundle keep it until a newer version
appears, which is acceptable because the server they talk to is the one that
matters.

**Is a database restore needed?**

| Situation | Restore? |
|---|---|
| No migration in the release, app misbehaves | No. Roll back the app only. |
| A migration failed during start-up (the app never served) | Usually no: EF applies each migration in a transaction, so a failed one leaves the schema at the previous migration. Roll back the app and read the log. |
| A migration succeeded but destroyed or rewrote data | Yes. Restore the pre-deploy backup, then roll back the app. |
| Data written by players after the deploy | A restore loses it. Decide with the owner; announce in game. |

**Restore** (from `backup-db.sh`'s header; stops the app so nothing writes
mid-restore):

    ssh folkidle-server
    cd ~/folkidle/ops/oracle && docker compose stop -t 60 app
    docker compose exec -T postgres pg_restore -U folkidle -d folkidle --clean --if-exists --no-owner < ~/folkidle-backups/<pre-deploy>.dump
    docker compose start app

From a PC copy: `scp D:\FolkIdleBackups\dumps\<file>.dump folkidle-server:~/folkidle-backups/` first.

**Migrations that are not reversible.** EF `Down()` methods exist, but this
project has never rolled a migration back in production, and several past
migrations rewrote or dropped data (`docs/architecture/CURRENT_IMPLEMENTATION_STATE.md`,
the deploy skill's precedents). Treat **restore from backup** as the only
rollback for a migration that touched data. For this candidate: no migration.

**Returning forward after a rollback: the chronicle back-fill (R-1,
2026-12-15).** A build older than the family chronicle's writer (for
example production `0e36c63b`) creates characters with no Birth row. The
`AddFamilyChronicle` migration back-filled only the characters that existed
when it ran, and it does not run again. So after rolling back and then
deploying this candidate (or any later build) again, the characters created
in the rollback window have no birth in their chronicle. migtest-e stage H
measured exactly this on a throwaway database: 2 characters without a
birth.

The answer already exists and is the RC13 rollback runbook's step 10
(`RC13_RELEASE_2026_12_13.md`). Run it once, after the forward deploy is
healthy:

    $PSQL -qAt < rollback/chronicle-backfill.sql

- It writes production rows, so it is run by hand, with the owner's
  approval at that time, and never automatically on start-up or migrate.
- It is idempotent (`ON CONFLICT DO NOTHING`), adds only missing births,
  rewrites no recorded row and touches only `family_chronicle_events`.
- Its last line must read `characters without a birth row=0`.
- `ChronicleBackfillSqlTests` fails if the file stops being the same
  statement as `FamilyChronicle.BackfillSql`. migtest-e stage H2 runs it
  twice on the throwaway database and checks the count, the idempotence,
  the existing rows and the lineage.

**Service healthy again when:** `/healthz` answers 200, the bundle manifest
answers the expected version, `smoke:screens` passes, and the app log shows no
repeating exception for 10 minutes.

---

## 7. Restore drill (verifies section 6 without touching production)

Done on the owner's PC, never against the box.

**Use a Postgres 17 container, not the dev database.** Production runs
Postgres 17.11 and `pg_dump -Fc` writes archive format 1.16. The local
`folk-idle-db` container is Postgres 16.14, and its `pg_restore` refuses the
file with `unsupported version (1.16) in file header` (measured 2026-12-10).
A throwaway 17 container works:

    docker run -d --name folkidle-restore-drill -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:17-alpine
    docker cp D:\FolkIdleBackups\dumps\<file>.dump folkidle-restore-drill:/tmp/drill.dump
    docker exec folkidle-restore-drill psql -U postgres -c "CREATE DATABASE drill"
    docker exec folkidle-restore-drill pg_restore -U postgres -d drill --no-owner /tmp/drill.dump
    docker exec folkidle-restore-drill psql -U postgres -d drill -c "select count(*), max(\"MigrationId\") from \"__EFMigrationsHistory\""

Optionally prove the candidate migrates the restored copy without changing a
row: count rows per table, run the candidate server with `--migrate` and
`FOLKIDLE_DB_CONN=Host=localhost;Port=55432;Database=drill;...`, count again
and compare. Then remove the container:

    docker rm -f folkidle-restore-drill

The restored copy holds real player data: keep it local, remove the container
after the drill, and never point a running game server or `exercise.mjs` at
it. The results of the drill run on 2026-12-10 are in
`RELEASE_TEST_RESULTS_2026_12.md`.

---

## 8. Known limitations

- **No staging environment.** The closest substitute is the local isolated
  stack plus the restore drill. A staging box would cost money and needs the
  owner's decision.
- **Migrate-on-entrypoint** means a bad migration is discovered while the app
  starts, in production. The pre-deploy backup is the safety net.
- **One replica.** Every deploy is a short outage with reconnects.
- **No external uptime monitor** (audit item T4). An outage is found by
  players or by the owner.
- **Push notifications are not configured** (no Firebase project); deferred by
  the owner to the stage before or after the public release.
