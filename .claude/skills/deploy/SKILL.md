---
name: deploy
description: Ship FolkIdle to the live Oracle box (server and web client together). Use when asked to deploy, release, push to production, or when checking whether what is live matches main.
---

# Deploying FolkIdle

The whole game runs on one Oracle Ampere box — API and web client both, behind
Caddy on one origin, and Postgres beside them (moved off Supabase on
2026-09-25; see `ops/oracle/README.md`). Live at
https://folkidle.duckdns.org / https://92-5-0-94.sslip.io.

**Deploying is a real, outward-facing action affecting live players. Confirm
with the user before doing it, every time.**

## Is what's live already current?

Cheap check, no SSH — a missing endpoint answers 404, a present one answers
401:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://folkidle.duckdns.org/healthz
curl -s -o /dev/null -w "%{http_code}\n" https://folkidle.duckdns.org/api/v1/<endpoint-added-recently>
```

## Before you ship

1. `git status` clean, `main` pushed, and the suite green — see the `verify`
   skill. There is no staging environment.
2. **Does this release carry a destructive migration?** Migrations apply
   automatically on container start (`--migrate && exec ...`) — no prompt, no
   separate step. If any migration drops, rewrites or backfills existing rows,
   **take a backup first** (`ssh folkidle-server "bash ~/folkidle/ops/oracle/backup-db.sh"`)
   and say so. Precedent: one release
   rewrote live lineage rows and another dropped a table after copying it out.
3. **Did the hostname change?** Vite inlines the server address into the
   bundle. Changing it means editing the `Caddyfile` site address, the
   `VITE_FOLKIDLE_SERVER` build arg in `ops/oracle/docker-compose.yml` and
   `FOLKIDLE_WEB_ORIGINS` in `.env` — then rebuilding. It is a rebuild, not a
   restart.
4. **Does this release change anything a player would notice? Then bump the
   version and write the notes.** The What's New window is keyed on
   `client_web/package.json`'s version and reads
   `client_web/src/lib/ui/releaseNotes.ts`. Bump the minor version (also in
   `package-lock.json`) and add an entry written for players.
   `releaseNotes.test.ts` keeps the two in step. From 2026-09-13 to
   2026-10-07 nobody bumped the version, so a month of deploys, including a
   whole balance pass, opened no window at all. The owner noticed because
   the popup "never appeared".
5. **Never rotate `JWT_SECRET_KEY` casually.** Tokens are signed with it; a new
   secret silently logs out every player and bounces them to the login screen
   with no explanation.

## Ship

**`git pull` on the box does not work** — it was set up when the repo was
private (it is public now) and has no GitHub credentials (no helper, no deploy key). It fails with `could not read
Username for 'https://github.com'`, which reads like a dead network and is not.
Push to the box over SSH instead:

```bash
# once, on the box
ssh folkidle-server "cd ~/folkidle && git config receive.denyCurrentBranch updateInstead"

# every deploy, from the machine that has the commit
git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle main
ssh folkidle-server "bash ~/folkidle/ops/oracle/deploy.sh"
```

**Always go through `deploy.sh`, never a bare `docker compose up -d --build`.**
The script re-stamps the over-the-air bundle version (`1.0.<commit count>`),
rebuilds, and then fails loudly unless the live manifest answers the new
version and its zip serves 200. The phone updater downloads only when the
version *changes*, and Caddy serves `/updates/*` as immutable. The stamp used to
be a one-off step at "Bring it up", so from 2026-09-12 to 2026-09-23 every
deploy shipped under the same name, `1.0.464`, and no phone received 180
commits of fixes. A browser gets the new build anyway, which is why nobody
noticed.

`updateInstead` refuses a dirty working tree on the box — `git stash` there
first, and say so, because it has held a local edit to the root
`docker-compose.yml` before. The git-lfs warning on push is expected.

The stack itself:

```bash
cd ~/folkidle/ops/oracle
docker compose up -d --build
```

The first build is slow — a .NET publish plus an npm install on 2 vCPU.

## Watch it come up

```bash
docker compose logs -f app      # the migration, then "Listening"
docker compose logs -f caddy    # the certificate, if the hostname changed
curl -s  https://folkidle.duckdns.org/healthz
curl -sI https://folkidle.duckdns.org/       # 200 text/html = the client
# the phone's manifest: must be 1.0.<git rev-list --count main> (deploy.sh checks it too)
curl -s -X POST https://folkidle.duckdns.org/api/v1/app/bundle -H 'Content-Type: application/json' -d '{}'
```

Then run the browser check against production **read-only**:

```powershell
cd client_web
$env:FOLKIDLE_E2E_BASE='https://folkidle.duckdns.org/'; npm run smoke:screens
```

Use `smoke:screens`, not `exercise` — `exercise` spends items, marries
villagers and rerolls affixes on whatever account it signs into. `smoke:screens`
signs in as a guest and only navigates. It reuses one guest (device id
`e2e-smoke-guest-v1`) so deploys stop adding accounts; until 2026-11-01 each run
made a new one, and 66 of the box's 69 "active" accounts were these. Add
`-- --fresh-guest` only when you need to see what a brand-new account meets.

`FOLKIDLE_E2E_BASE` genuinely aims it as of 2026-09-02; before that the script
hardcoded localhost and ignored the variable, so this post-deploy step had been
smoke-testing the developer's own dev server and reporting a pass for a box it
had never opened.

## Things that look like a dead server but are not

- **Two firewalls.** The box's iptables *and* Oracle's cloud Security List.
  Opening one and not the other is indistinguishable from a dead host. The
  Security List is console-only; there is no OCI CLI on the box.
- **Port 80 must be reachable before the stack comes up**, or Caddy cannot
  complete the Let's Encrypt HTTP-01 challenge and there is no certificate.
- **Do not scale to more than one replica.** Migrations run on every container
  start, and `SimulationEngine._activePlayers` is per-process live state.
- **Mail is off unless configured.** Without `FOLKIDLE_RESEND_API_KEY` and
  `FOLKIDLE_MAIL_FROM`, password reset falls back to `DisabledEmailSender`: the
  request still answers 200 (an unknown address must stay indistinguishable
  from a known one) and no mail is sent.

Full detail, including the Security List table and the reasoning: `ops/oracle/README.md`.
