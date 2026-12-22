# FolkIdle on the Oracle Ampere box

**The whole game runs here**: the API, the web client and, since 2026-09-25,
the database. Nothing is left on Render or Supabase.

## The database (moved off Supabase 2026-09-25)

Postgres 17 runs as the `postgres` service in `docker-compose.yml`. It has
no published port, so only the app reaches it, over the compose network.
Its data lives in the named volume `pgdata`. **Never run `docker compose down -v`:**
the `-v` deletes that volume.

**Why it moved.** Supabase's free plan allows 5 GB of egress a month, and
every row the server read crossed the internet to reach this box. The
database is only 20 MB, but the traffic was large:
- gathering made one read per harvest roll, about 9.3M of them;
- whole equipment lists were loaded 5,220 times at an average of 4,222 rows.

The quota ran out. On this host the same traffic costs nothing.

**How it moved.** The scripts are in `~/folkidle-migration/` on the box.
1. A rehearsal first: `pg_dump --schema=public` from Supabase while the game
   ran, restored locally with no errors. All 70 tables matched row for row,
   and the identity sequences matched the max ids.
2. Then the real cutover:
   - `docker compose stop -t 60 app` (SIGTERM runs the graceful flush);
   - the final dump and restore;
   - `FOLKIDLE_DB_CONN` repointed to `Host=postgres;...`;
   - `deploy.sh`.

**Rollback.** The Supabase project was left intact, and the old connection
string is kept in `.env` as `FOLKIDLE_DB_CONN_SUPABASE`. Anything written
after 17:12 UTC on 2026-09-25 exists only here, so rolling back means
dumping this database into Supabase first.

**Looking at it:**

    cd ~/folkidle/ops/oracle && docker compose exec postgres psql -U folkidle folkidle

The Supabase MCP tool now reads a FROZEN copy. Query over SSH instead.

### Backups: this box's job now

`backup-db.sh` runs from cron at 03:17 UTC nightly:

    17 3 * * * bash $HOME/folkidle/ops/oracle/backup-db.sh >> $HOME/folkidle-backups/backup.log 2>&1

What it does:
- writes `~/folkidle-backups/folkidle-<utc>.dump` (pg_dump `-Fc`) and keeps
  the newest 7;
- writes to a partial name first and renames it, so a half-finished dump is
  never mistaken for a good one;
- refuses a dump under 10 KB.

It was proven on the day by restoring a dump into a scratch database: 70
tables, 59 players and 1,961 items, matching production. The restore
command is in the script's header.

**The off-box copy lives on the owner's PC, at `D:\FolkIdleBackups\`.**
The box's own dumps share a disk with the database, so a lost disk would
take both.
- `ops/oracle/pull-backups.ps1` copies every dump the PC does not already
  have into `D:\FolkIdleBackups\dumps\` and keeps the newest 30 (the box
  keeps only 7).
- Each file is copied under a `.partial` name and renamed only once its size
  matches the box's, so a pull cut off by a sleeping laptop is retried
  rather than kept truncated.
- It logs one line per run to `D:\FolkIdleBackups\pull.log`.

It runs as the Windows scheduled task **"FolkIdle backup pull"**:
- daily at 10:00 and at logon;
- with "run as soon as possible after a missed start", so a PC that was off
  at 10:00 catches up;
- only when the network is available.

It runs as the logged-in user, because it needs that user's SSH key for
`folkidle-server`. To re-create the task:

    $script = 'C:\Users\promi\skola2025\IdleHra\ops\oracle\pull-backups.ps1'
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
    $triggers = @((New-ScheduledTaskTrigger -Daily -At 10:00), (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME))
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -RunOnlyIfNetworkAvailable
    Register-ScheduledTask -TaskName 'FolkIdle backup pull' -Action $action -Trigger $triggers -Settings $settings -Force

Check it with `Get-Content D:\FolkIdleBackups\pull.log -Tail 5`. A `FAILED`
line names the reason. A newest dump more than two days old means either
the box's cron or this task has stopped.

To restore from a D: copy, `scp` it back to the box first, then follow the
restore command in `backup-db.sh`.

**A restore must not bring back an erased account (F6/R8).** The app keeps
an erasure journal at `ops/oracle/erasure/journal.log` on the box (mounted
into the container; see `docker-compose.yml`). It holds only player ids and
times, for 40 days, and it is NOT in any dump. When the app starts, before
the gateway opens, it erases again every journaled account the restored
dump brought back, and it repeats that pass every hour. So the restore
procedure is unchanged (stop the app, `pg_restore`, start the app), with
three rules:

- Never restore, copy over or truncate `journal.log`. Only the app writes it.
- After the start, the log shows `Erasure journal: N entries, ... M accounts
  erased again`. M above 0 after a restore is the journal doing its job.
- A dump older than 40 days may contain accounts the journal has already
  forgotten. Do not restore one without the owner's decision.

**Where the journal lives.** `ops/oracle/erasure/` on the box's own disk,
bind-mounted into the container. It is not in the image (a rebuild keeps
it), not in a Docker volume a `docker compose down -v` would remove, not
in the database, and not in any dump. In production the app refuses to
start if `FOLKIDLE_ERASURE_JOURNAL` is unset or cannot be written, so a
broken mount shows at the deploy, not at the next restore.

**Container logs are rotated** (`x-logging` in `docker-compose.yml`: five
files of 10 MB per container). The setting applies to a container when it
is recreated. Check it after the deploy with
`docker inspect --format '{{.HostConfig.LogConfig}}' $(docker compose ps -q app)`.
A log written before the change keeps its size until the container is
recreated. Whether the box's `/etc/docker/daemon.json` sets anything else
has not been checked: that is a read on production and needs the owner.

### Where the database time goes

`pg_stat_statements` is preloaded (see the compose `command:`). To look:

    docker compose exec -T postgres psql -U folkidle -d folkidle -c "select calls, rows, left(query, 120) from pg_stat_statements order by rows desc limit 20"

The two costs found on 2026-09-25 while leaving Supabase:
- **Per-roll combat material writes: FIXED.** Every material roll took its
  own `SELECT ... FOR UPDATE`, and offline catch-up rolls a whole window in
  one request, so there were 9.3M round trips. Rolls now sum in memory, and
  `CombatLootEngine.ApplyCommodityDeltasAsync` writes each request once.
  `DropRecordTests.AMaterialRollTouchesNoDatabase` guards it.
- **Whole-list equipment reads: kept on purpose.** The Forge and Inventory
  snapshots (`HandleForgeInventorySnapshot`, `HandlePlayerInventorySnapshot`)
  return a player's entire `EquipmentInstances` list, because the client
  windows it. With the database local, those rows no longer cross a
  network. The biggest account now holds 1,727 items, down from 17,836 at
  its worst. Page the endpoints if that number starts climbing again.

The app's connection pool is 40 here (`FOLKIDLE_DB_MAX_POOL` in the compose
file), not the code default of 12, which was sized under Supabase's
15-client pooler.

Why: Render's free instance is 0.15 vCPU / 512 MB and sleeps after 15 minutes,
which for an idle game means the tick loop stops.

## The machine

    ssh folkidle-server        # already in ~/.ssh/config
    92.5.0.94, ubuntu, Ubuntu 24.04, aarch64 (VM.Standard.A1.Flex)
    eu-frankfurt-1, display name "folkidle"

Docker and Compose are installed and usable without sudo. Nothing else is
needed — both halves build inside Docker.

**Capacity, measured 2026-11-02:** 2 cores, 12 GB RAM, 45 GB disk. At 14
live sessions the app used 5.5% CPU and 209 MB, Postgres 0.6% and 157 MB
(the whole database is 74 MB, cache hit 99.997%), load average 0.08, cold
boot 2.2 s. **The disk is the resource that runs out:** Docker build cache
had grown to 27.8 GB (79% full) because nothing pruned it. `deploy.sh` now
prunes after every successful deploy; check with `df -h /` and
`docker system df`. Manual cleanup that never touches a running container:
`docker builder prune -f` and `docker image prune -f`.

**Load test, 2026-11-02 (local, not the box):** a Release server pinned to 2
cores on the dev PC, 105 bot players (`FolkIdle.Bots`, 15 waves of 7, 45
minutes each) at full speed. At a steady 105 sessions the tick took p50 ~3 ms,
p95 ~9-11 ms and p99 ~13-20 ms against a 100 ms tick, with one 187 ms spike
(4 catch-up ticks, 0 dropped). The process used ~0.11 of one core and ~310 MB.
Tick cost grew roughly linearly with sessions (p50 0.5 ms at 7, 3 ms at 105),
so the tick budget, not memory, is the first limit, somewhere in the high
hundreds of sessions. That extrapolation is loose: the bots stayed in region 1
(cheap fights) and the dev PC's cores are faster than the Ampere's.

## One origin

Caddy serves the built client from `/srv` and proxies the API to the app
container, on the same hostname. That is worth the small amount of routing
care it costs: no CORS relationship between the two halves, and one
certificate rather than two.

The client and the server collide at exactly one path — the WebSocket connects
to `/`, and `/` is also where `index.html` lives. The `Caddyfile` matches the
upgrade by its **headers** before any path routing runs, so the order of those
three blocks is a contract, not a style choice.

**Dry-running a Caddyfile change locally.** `caddy validate` has called broken
files valid here twice (see the Caddyfile's `handle` comment), so run it: copy
`caddy/` to a scratch directory, replace the site address line with `:80 {`,
put any HTTP server on a docker network under the alias `app` listening on
8080, run `caddy:2-alpine` on the same network with `-p 8099:80` and the
scratch directory mounted at `/etc/caddy`, and curl `localhost:8099`. Task 40
checked `request_buffers` this way with a single-threaded stub upstream: a body
trickled over 10 s delayed `/healthz` by 8.5 s with the old file and 0.02 s with
the new one.

**`/metrics` answers 404 from outside** (Caddy, since 2026-09-27). Read it on
the box: `ssh folkidle-server 'curl -s $(docker inspect -f "{{range
.NetworkSettings.Networks}}{{.IPAddress}}{{end}}" oracle-app-1):8080/metrics'`.
The app image has no curl, so `docker compose exec app curl` does not work.

`/gamedata` and `/audio` go to the app, not the file server: the client fetches
its whole content registry from the former. Routing them to static files would
give a client that loads and then knows about no items or monsters at all.

## Audio is NOT a Git LFS asset any more — keep it that way

**This box has no `git lfs`, and that is fine, because nothing it serves needs
it.** It did not used to be fine.

The serving chain is short and entirely inside this repository:

    client/Assets/Resources/Audio/*.wav        11 clips, 4 KB - 132 KB
      -> FolkIdle.Server.csproj links them to  Audio/<name>.wav in the publish output
      -> NetworkBroadcastSystem answers        GET /audio/<name>.wav  (and /audio, a manifest)
      -> the Caddyfile's @api matcher proxies  /audio, /audio/*  to app:8080
      -> client_web/src/lib/ui/audio.ts        fetches, decodes, plays

Every link in that chain was correct from the day it was written, and the game
was still silent in production for its entire life. The clips were tracked in
**Git LFS**; `git pull` on this box, with no git-lfs installed, wrote 130-byte
pointer stubs in their place. The build copied the stubs, the server served
them as `audio/wav`, `decodeAudioData` rejected them, and `audio.ts` recorded a
miss and carried on — a missing clip is survivable by design, so nothing logged
anything. `exercise.mjs` counts absent clips as expected 404s, so it did not
complain either.

**Fixed on 2026-09-02 by taking the runtime audio out of LFS**, not by
installing git-lfs here. The last rule in `.gitattributes` un-sets the LFS
filter for `client/Assets/Resources/Audio/*.wav`, and the eleven clips are now
ordinary git blobs. 367 KB does not need LFS; the ~1 GB that does — the 2048px
source PNGs under `client/Assets/Images/Sprites` — stays in LFS and is never
served (the browser gets the WebP resamples under `SpritesWeb`).

**So: do not put `*.wav` back into LFS, and do not "fix" a silent game by
installing git-lfs here.** Two guards will stop you if you try:

- `ops/validate_audio.py`, run by the `test` job in
  `.github/workflows/deploy.yml`. That checkout is not LFS-enabled either, so
  CI sees exactly what this box would `git pull` — a pointer stub fails the
  pipeline before an image is ever built.
- `server/Dockerfile` re-checks the **publish output**: each `Audio/*.wav` must
  start with `RIFF` and be at least 1 KB. It used to only check that the files
  existed, which a 130-byte stub passes.

Verify after a deploy. A size in the hundreds is the stub coming back:

    # 200 audio/wav 35324 - use GET, not -I. Every method-gated route on this
    # listener answers HEAD with 400, /audio is not special in that.
    curl -s -o /tmp/c.wav -w '%{http_code} %{content_type} %{size_download}\n' \
      https://folkidle.duckdns.org/audio/level_up.wav
    head -c 4 /tmp/c.wav        # RIFF, not "vers" (an LFS pointer starts "version https://")

    curl -s https://folkidle.duckdns.org/audio        # the manifest, 11 files

## Ports: TWO firewalls, and both must be open

The instance's own iptables **and** Oracle's cloud Security List. Opening one
and not the other looks exactly like a dead server.

iptables is done (rules inserted before the existing REJECT and persisted with
`netfilter-persistent save`, so they survive a reboot):

    sudo iptables -I INPUT 4 -p tcp --dport 80  -m state --state NEW -j ACCEPT
    sudo iptables -I INPUT 5 -p tcp --dport 443 -m state --state NEW -j ACCEPT
    sudo netfilter-persistent save

The Security List is **console-only** — there is no OCI CLI or instance
principal on this box, so it cannot be scripted from here:

> Oracle Cloud console → Compute → Instances → `folkidle` → Primary VNIC →
> click the **Subnet** link → Security Lists → the default one →
> **Add Ingress Rules**
>
> | Source Type | Source CIDR | IP Protocol | Source Ports | Destination Port |
> |---|---|---|---|---|
> | CIDR | 0.0.0.0/0 | TCP | *(blank)* | 80 |
> | CIDR | 0.0.0.0/0 | TCP | *(blank)* | 443 |
>
> Leave "Stateless" unchecked. Leave Source Port Range **blank** — a client's
> source port is random, and filling it in silently matches nothing.

Verify from anywhere:

    curl -sv --max-time 10 http://92-5-0-94.sslip.io/ 2>&1 | tail -5

A connection timeout means the Security List is still closed. Port 80 must be
reachable **before** the stack comes up, or Caddy cannot complete the Let's
Encrypt HTTP-01 challenge and there will be no certificate.

## The hostname

`92-5-0-94.sslip.io`. sslip.io answers any A-record-shaped name with the
address spelled into it, so this already resolves to the box with no account,
no registration and no cost.

It is not cosmetic. Let's Encrypt will not issue for a bare IP, the page is
served over https, and an https page cannot open a `ws://` socket.

Swapping in a real domain later means changing the `Caddyfile`'s site address,
the `VITE_FOLKIDLE_SERVER` build arg in `docker-compose.yml`, and
`FOLKIDLE_WEB_ORIGINS` in `.env` — then rebuilding, because **Vite inlines the
server address into the bundle**. A static build has no runtime configuration;
changing the hostname is a rebuild, not a restart.

**`folkidle.cz` (registered 2026-09-13 at WEDOS) is served BESIDE the old names,
not instead of them.** It was bought for mail - Resend verifies a domain you
control, which duckdns.org and sslip.io are not - and the installed APK has
`folkidle.duckdns.org` compiled into its bundle, so that name has to keep
answering until a new build ships. Adding a name is smaller than swapping one:

1. At WEDOS, the `@` and `www` **A** records point at `92.5.0.94`, and the
   **AAAA** records WEDOS creates by default are **deleted** - this box has no
   IPv6, and a leftover AAAA sends IPv6 players to WEDOS's parking page.
2. Only once `Resolve-DnsName folkidle.cz -Server 8.8.8.8` answers `92.5.0.94`:
   the site address in `caddy/Caddyfile` lists the new names (failed HTTP-01
   challenges against a name still parked elsewhere count toward Let's
   Encrypt's per-hostname limit, so never add it early), and
   `FOLKIDLE_WEB_ORIGINS` in `.env` gains `https://folkidle.cz` and
   `https://www.folkidle.cz` - without them sign-in from the new address fails
   CORS and looks like a dead server.
3. `docker compose up -d` (the Caddyfile directory is bind-mounted, so no image
   rebuild) and watch `docker compose logs -f caddy` for the certificate.

**A web page talks to its own origin** (`resolveHttpBase` in
`client_web/src/lib/net/config.ts`, since 2026-09-13), so a page served from
`folkidle.cz` calls the API and opens its socket on `folkidle.cz`, and
`VITE_FOLKIDLE_SERVER` only decides where a NATIVE build connects. It used to
decide for the web too: a page from `folkidle.cz` then talked to
`folkidle.duckdns.org`, and in the owner's browser every WebSocket to that name
failed while headless Chromium on the same machine connected - a browser-side
block on a dynamic-DNS domain. Keep the new origins in `FOLKIDLE_WEB_ORIGINS`
anyway: the reset-link builder reads that list too.

## Getting the code onto the box

**`git pull` on the box does not work, and has not since it was re-provisioned.**
The box was set up while the repository was private (it is public now) and has no GitHub credentials at all - no
credential helper, no `~/.git-credentials`, no deploy key. `git pull` fails with
`could not read Username for 'https://github.com'`, which looks like a network
problem and is not one.

Push to it over SSH instead, from a machine that has the commit. This needs no
GitHub credentials on the box and no token anywhere:

    # once, on the box - lets a push update the checked-out branch
    ssh folkidle-server "cd ~/folkidle && git config receive.denyCurrentBranch updateInstead"

    # then, from the development machine, every deploy
    git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle main

`updateInstead` refuses if the box's working tree is dirty, which is a feature -
`git stash` there first and the local change is recoverable. It has carried a
local edit to the *root* `docker-compose.yml` (not this one) before now.

`--no-verify` skips git-lfs's pre-push hook, which would otherwise abort the
whole push with `git-lfs-authenticate: command not found` the moment the range
contains a changed `*.png`. The box has no git-lfs and never has: it holds
pointer stubs for the source sprites under `client/Assets/Images/Sprites`, which
are never served. What the client actually renders is the `*.webp` under
`SpritesWeb`, and those are **not** LFS-tracked - verify with `head -c 4` on one
if a deploy ever comes up with missing art. This is also why the runtime audio
is exempt from LFS (see **Git LFS** above).

## Bring it up

    ssh folkidle-server
    cd ~/folkidle/ops/oracle
    cp .env.example .env        # if it does not exist yet
    $EDITOR .env                # DB connection string, JWT_SECRET_KEY, mail
    # Stamps the over-the-air bundle into .env, builds, starts, and checks the
    # live manifest. Use it for EVERY deploy, not only the first.
    bash deploy.sh

The first build takes a while — a .NET publish and an npm install on 2 vCPU.

### Why the deploy carries a bundle version

The phone app updates itself over the air: it asks `/api/v1/app/bundle` which
web bundle it should be running, and downloads a zip rather than making the
player reinstall the APK. `FOLKIDLE_BUNDLE_VERSION` is what stamps that zip and
what the endpoint answers with.

It is computed **on the host** because the web image's build context has no
`.git` — asking the packaging script to count commits inside the image would
answer with whatever a throwaway repo said, which is both wrong and not
monotonic across deploys. The commit count is monotonic, reproducible from the
checkout, and sorts above the APK's own `versionName` of `1.0` under semver,
which is what a freshly installed app compares against.

**It must be stamped on every deploy, not once.** `.env` goes into both the
caddy build arg and the app container's environment, and `deploy.sh` rewrites
both from the current commit count. The updater downloads only when the
version changes, and `/updates/*` is served `immutable`. This was a one-off
step here until 2026-09-23, and the manifest said `1.0.464` for eleven days
while `main` moved 180 commits on. No phone received any of those commits.

**Forgetting it is safe.** With the variable unset the image still builds, and
the app's endpoint answers "no bundle configured" — nothing updates, nothing
breaks. That is deliberate: a wrong answer to an update check is not a failed
request, it is every phone applying something broken, so the endpoint fails
closed. See `HandleLiveBundleManifest`.

For the app half — the plugin, the rollback guard, and why `notifyAppReady` is
the most important line in it — see `client_web/MOBILE.md`.

    docker compose logs -f app        # watch the migration, then "Listening"
    docker compose logs -f caddy      # watch the certificate being obtained
    curl -s https://92-5-0-94.sslip.io/healthz
    curl -sI https://92-5-0-94.sslip.io/     # should be the client, 200 text/html

## The Android APK download

The web login screen links to `/download/folkidle.apk` and shows a one-time
popup advertising it (never inside the app, never on iPhone/iPad). Caddy serves
it from `ops/oracle/downloads/` on the box, a directory mounted into the
container and ignored by git. The APK is not in the image.

Publish from the owner's PC, from the repo root:

```powershell
.\ops\oracle\publish-apk.ps1
```

It builds a release APK pointed at production, refuses it unless it is signed
with the FolkIdle upload key and unless `cap sync` left the committed native
projects untouched (a plugin missing from `node_modules` is silently dropped),
uploads it under a temporary name, renames it, and checks the live size.

**The upload key** is `%USERPROFILE%\.folkidle\folkidle-upload.jks` with its
passwords in `client_web/android/keystore.properties` (gitignored). A copy of
both is in `D:\FolkIdleBackups\signing`; keep one more copy off this PC. The
same key is the Play upload key. If it is lost, every installed copy has to be
uninstalled before it can update.

**When to publish:** only when the NATIVE side changes (a Capacitor plugin,
the manifest, the icon). Game code reaches installed phones over the air on
every deploy. The route exists from the first deploy of this change; the link
answers 404 until the first publish puts a file behind it.

## Mail, and what happens without it

`FOLKIDLE_RESEND_API_KEY` and `FOLKIDLE_MAIL_FROM` drive the password reset
flow. **Unset means the flow refuses**, deliberately: production falls back to
`DisabledEmailSender`, the request still answers 200 (an unknown address must
stay indistinguishable from a known one) and no mail leaves the box. The
alternative — falling back to the console sender — would print reset links into
the server's own log while telling players to check their inbox, which is worse
than the feature not existing because it looks like it works.

**Resend needs a sending domain you control.** `92-5-0-94.sslip.io` is not one:
sslip.io resolves names, it does not let you add the SPF/DKIM records Resend
verifies against. `onboarding@resend.dev` works with no domain but only delivers
to the address on your own Resend account — fine to prove the pipe, useless for
players.

The sending domain and the site's domain are INDEPENDENT. The reset link points
at whatever `FOLKIDLE_WEB_ORIGINS` says, so you can send from a real domain
while the game still lives on sslip.io.

## Migrations run themselves, and some of them are not additive

The app image migrates on its own entrypoint (`--migrate && exec ...`), so every
pending migration applies the moment the container starts — no prompt, no
separate step. That is safe at exactly one replica and this file says elsewhere
not to scale it.

**Take a backup before a release that carries a destructive migration:**
run `bash ~/folkidle/ops/oracle/backup-db.sh` on the box. (Before 2026-09-25
this meant a Supabase backup.) The 2026-08-09 release carried two: `BackfillFounderAptitudes`
rewrote live lineage rows, and `RetireTheBank` copied rows out of
`BankEquipmentInstances` and then dropped the table. Both were verified
afterwards against the live database rather than assumed.

## JWT_SECRET_KEY

Copy it from the old Render service rather than generating a new one. Tokens
are signed with it, so a fresh secret silently invalidates every logged-in
player and bounces them to the login screen with no explanation. If it is
rotated deliberately, say so in the release note.

## Cutover, and rollback

Bring this up and verify it **while Render is still serving**, then send
players here. Rollback while the Render services still exist is just telling
people the old address again; once they are suspended it is un-suspending
them. Keep them suspended rather than deleted for a few days.

## Afterwards

Watch for things the free tier was hiding rather than fixing. The tick loop has
real CPU now, so anything that was quietly being starved will start running at
full speed.

Redis holds no persistence by design. That is survivable because the checkpoint
persists gold directly when Redis is absent — it did not always, and a session's
earnings used to be discarded at logout whenever Redis was down.
