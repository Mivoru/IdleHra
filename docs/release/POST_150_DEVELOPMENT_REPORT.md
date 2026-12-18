# Post-1.150.0 development report

Sprint of 2026-12-17/18: the day-long check of 1.149.0, the release of 1.150.0
and the "Hunt this piece" feature. Times are UTC. Every production check was
read-only: HTTP requests, `docker ps`/`inspect`/`stats`, counts of log lines
(never the lines themselves), `pg_dump` for the backups, and browser runs as
the reused smoke guest. No production SQL, no Compose, Caddy or `.env` change
beyond the bundle stamp `deploy.sh` writes, no change to economy or
progression. The F2 compensation stays at 1000 gold.

## Summary

| Item | State |
|---|---|
| 1.149.0, 24-hour check | **PASS** on 2026-12-18 at 00:45 UTC |
| 1.150.0 deployment | **Approved by the owner and deployed** on 2026-12-18 at 06:27 UTC: commit `08c256f2`, client 1.150.0, OTA bundle 1.0.2439 |
| 1.150.0 verification | Health, version, bundle, containers and logs clean; smoke 36/36; goal badge 27/27 checks in production; 30-minute check clean |
| `NetworkBroadcastSystem.Stop()` | The old container shut down clean; the fix itself is first exercised when a 1.150.0 container stops (the next deployment) |
| 1.150.0, 24-hour check | **PENDING**: due 2026-12-19 06:28 UTC |
| Hunt this piece | Built and tested on `feat/hunt-this-piece`, client 1.151.0: exercise character 90/0, combat 43/0, geometry checks clean, browser probe 43/43. Not deployed |
| Docker Hub secrets | Still not set: the CI login step is skipped. Pending owner configuration |

## A. Production 1.149.0

- Deployed on 2026-12-17 at 00:42 UTC (commit `6a7f4374`, client 1.149.0,
  bundle 1.0.2429).
- The 24-hour check ran on 2026-12-18 at 00:45:03 UTC. The full table is in
  `POST_149_STABILIZATION_REPORT.md`, section 2. In short:
  - `/healthz` 200 on both hostnames; `version.json` 1.149.0; bundle 1.0.2429;
    box HEAD `6a7f4374`.
  - All four containers up since the deployment, `RestartCount` 0.
  - App log, 5,882 lines: 0 `Exception`, 0 `42703`, 0 split-brain, 0 `Equip
    moved`; no "failed" counter above 0.
  - One `State broadcast send failed ... A task was canceled` in 24 hours: a
    state send cancelled while a socket closed. Logged by design, older than
    1.149.0. Not a defect.
  - Caddy keeps no access log, so HTTP 500s over the day cannot be counted.
    Caddy's own log had no error; the app log and the browser runs stand in.
  - Nightly backup `folkidle-20261217T031701Z.dump`: `pg_restore -l` 491
    entries; 7 kept on the box, 30 on the owner's PC.
  - `smoke:screens` 36/36; the set planner 10/10 sets at 390 and 1440 px;
    Chronicle season 2 (Morana), keepsakes at 25/40/50.
  - Forge: not checked in production (the guest is level 1, the Forge is
    locked). The Forge did not change in 1.150.0.
- **Result: stable. PASS.**

## B. Release 1.150.0

### Preflight

| Check | Result |
|---|---|
| `origin/main` | `08c256f281ac5d99df5c01d67f8a46d7f3a936d3` (merge of #537), a fast-forward of production `6a7f4374` |
| CI on `08c256f2` (run 50089500287) | Build and Test 2,743 passed, 0 failed, 4 skipped; Client Checks pass, Android debug APK assembled and kept; Build and Push pass |
| GHCR | `ghcr.io/mivoru/idlehra:08c256f281ac5d99df5c01d67f8a46d7f3a936d3` and `:latest`, digest `sha256:361591dd5a27cf8f3d387769450ba86579206e33092c42ee0ac9f7e622d8e139`, confirmed with `docker buildx imagetools inspect`. Production does not use it: the box builds its own image from `server/Dockerfile` |
| Scope against production | the goal badge and client 1.150.0; the `Stop()` fix and its tests; the CI workflow; docs. No migration, no change under `ops/`, to Compose, Caddy or `.env` |
| Box checkout | no change to a tracked file; 13 untracked files (old `.env` backups, a cron log), left untouched |
| `deploy.sh` | builds `app` and `caddy` on the box BEFORE recreating anything; recreates only what changed (postgres and redis kept running); stamps the bundle; exits 1 unless the manifest answers the new bundle and its zip serves 200; prunes build cache only after success |
| Docker Hub secrets | not set; the login step is skipped in CI. Not a release blocker |

### Backups

| Backup | Size | `pg_restore -l` | Off-box copy |
|---|---|---|---|
| `folkidle-20261218T004809Z.dump` (after the day check) | 1,269,010 B | 491 entries | `D:\FolkIdleBackups\dumps`, SHA-256 equal |
| `folkidle-20261218T062412Z.dump` (just before the deployment) | 1,269,176 B | 491 entries | `D:\FolkIdleBackups\dumps`, SHA-256 equal |

### Approval and deployment

The owner approved the deployment explicitly, and declined a separate restart
to exercise `Stop()` (to avoid a second outage). Steps, as approved:

| Time (UTC) | Step | Result |
|---|---|---|
| 06:23:56 | `origin/main` = `08c256f2`, CI green, box clean | OK |
| 06:24:12 | pre-deployment backup | OK, see above |
| 06:24 | old container's log captured on the box | 21 lines kept |
| 06:24:22 | `git push --no-verify ssh://folkidle-server/... 08c256f2:refs/heads/main` | `6a7f4374..08c256f2`, box HEAD `08c256f2`, `rev-list --count` 2439 |
| 06:24:27 | `deploy.sh` | `app Built`, `caddy Built`; redis and postgres `Running` (not recreated); app and caddy recreated; `deploy: OK - manifest answers 1.0.2439 and .../1.0.2439.zip serves 200`; exit 0 at 06:27:58 |

Outage: the new app container started at 06:27:46. Caddy logged exactly two
502s (`connection refused`) at 06:27:47 and 06:27:52, both `deploy.sh`'s own
manifest polls. The outage was therefore roughly 10-15 seconds.

### Verification

| Check | Result |
|---|---|
| `/healthz`, both hostnames | 200 |
| `version.json` | 1.150.0, build `20261218T062715Z` |
| Bundle manifest | 1.0.2439, zip 200 |
| Box HEAD | `08c256f2` |
| Containers | app and caddy started 06:27:46, postgres and redis still from 2026-12-17 00:42; all `RestartCount` 0 |
| New app log | 0 `Exception`, 0 `ObjectDisposedException`, 0 `42703`; "Database migrations applied successfully" (nothing new to apply) |
| Old container's shutdown | "Initiating graceful shutdown", "Graceful shutdown and state flush complete", "queues drained for shutdown"; no exception |
| `smoke:screens` | 36/36 |
| Chronicle | season 2, keepsakes 25/40/50 |
| Goal badge in production (guest, 320/390/1440 px) | 27/27: no-goal state, it opens the planner, a goal shows name and count ("GOAL Steel 0/5 5 to find"), a tap from another tab opens Gear on the goal, it fits (44 px tall, no overflow), it survives a reload, it is cleared again; 0 page errors. The goal lives in the browser only, so nothing was written to the server |
| 30 minutes later (06:58 UTC) | health 200, 1.150.0, bundle 1.0.2439, 0 restarts, 0 exceptions, no non-zero "failed" counter, no new Caddy error; app 191 MiB |

**`Stop()`:** the container that stopped ran 1.149.0, which has no fix; it
shut down clean all the same. The fix is first exercised when a 1.150.0
container stops, at the next deployment. Check its log for
`ObjectDisposedException` then.

**Risks left:** the 24-hour check of 1.150.0 is pending (due 2026-12-19
06:28 UTC). Caddy has no access log, so 5xx counts are not measurable.

### Rollback (not used, needs approval)

`git -C ~/folkidle checkout --detach 6a7f4374`, then `deploy.sh` (bundle
1.0.2429). Data-compatible: no migration between the two, the goal badge
stores nothing on the server, season 2 is in both. Nothing on GitHub is
rewritten. Before the next deployment, `git checkout main` on the box.

## C. Hunt this piece

### What the player gets

In the set planner, the monsters that drop a missing piece were plain text
("Drops from Field Mouse, Meadow Viper, Alpha Wolf"). Each name is now a link:
accent text with a chevron, 44 px tall, wrapping under the piece. Tapping one:

1. opens Combat;
2. unfolds that monster's region;
3. opens the monster's card on its drop table (the existing selection state,
   the same as tapping the card), with an accent ring;
4. scrolls the card's head to just under Combat's pinned strip;
5. puts focus on its Fight button.

**Nothing is fought.** The player still presses Fight, which runs the
ordinary checks (one fighter per kind of work, the larder warning). This is
the one deliberate difference from the death card's refight, which sends the
fight command at once. The owner confirmed this choice before the work began.

A "Back to the set" button on the hunted card returns to Character, on the
Gear tab, with the planner open on the same set and scrolled into view.

### How it navigates

The death card's path (`assignCharacterActivity`, then `PREF_LAST_MONSTER`,
then `requestScreen('combat')`) starts a fight, so it was not reused as it
stands. The navigation it rides was reused instead: `requestScreen` already
carries a focus payload (`focusEquipmentId` for the Forge, `tab` for Gathering
and Progress). It gained `focusMonsterId` and `returnToSet`. No new store, no
URL state, no router. The selected character is the shared
`selectedCharacterSlot`, which Character and Combat both read, so the person
stays the same across the trip.

- `lib/ui/hunt.ts`:
  - `huntPlace` finds the monster's region from the content registry's own
    region lists, never from the id's arithmetic;
  - `huntNotice` words the fallbacks;
  - `huntMonster` sends the request;
  - `takeHuntRequest` takes each request once. The request store keeps its
    last value, so without this a later visit to Combat would be pulled back
    to the same card.
- **Fallbacks:**
  - A monster in the next region: Combat lists it but Fight is disabled. The
    card is shown and opened, focus goes to the card's row, and a notice says
    what opens the region ("Thorny Vine lives in Whispering Woods, which
    opens when the Sunlit Plains boss falls.").
  - A monster further on: Combat does not list it. No scroll, and a notice
    instead ("Desert Crab lives in Scorched Wasteland, still locked. Beat the
    Sunlit Plains boss first.").
  - An id that is not on the map: "... is not on the Combat map."

### Two defects found by the tests and fixed

- **The way back landed on Attributes.** Character mounts with no tab chosen.
  The planner, rendered on the default Gear tab, took the waiting focus at
  once; the first-snapshot default then moved a fixture with points to spend
  onto Attributes, unmounting it. Character now fixes Gear at mount when a
  planner focus is waiting.
- **Scrolls were undone by the screen swap.** Game puts a new screen at the
  top (`scrollTo(0, 0)`, inside a view transition) after the first tick, so
  both the Combat card scroll and the planner scroll were reset (the card
  ended up under the strip at 320 px; the planner 930-960 px down). Both now
  wait two frames, and look again half a second later.

A third issue was cosmetic: app.css gives every button a bevel and a drop
shadow, so the links first looked like boxes. They now have neither.

### Files

| File | Change |
|---|---|
| `client_web/src/lib/ui/hunt.ts` | new: place, notices, request, take-once |
| `client_web/src/lib/stores/navigation.ts` | `focusMonsterId` and `returnToSet` on the screen request |
| `client_web/src/lib/ui/SetPlanner.svelte` | monster names as links; focus scroll waits for the swap |
| `client_web/src/routes/Combat.svelte` | takes the hunt: region, selection, ring, scroll, focus, notice, "Back to the set"; `data-testid="combat-monster"` and `data-monster-id` on each card |
| `client_web/src/routes/Character.svelte` | a waiting planner focus fixes the Gear tab |
| `client_web/tests/hunt.test.ts` | new, 10 tests |
| `client_web/scripts/exercise.mjs` | a hunt step in the character section |
| `client_web/src/lib/ui/releaseNotes.ts`, `package.json`, `package-lock.json` | 1.151.0 |

Existing behaviour kept: the Fight button, the card tap that opens the drop
table, the death card's refight, the goal badge and its tap, the planner's
Wear, Move here and Wear all.

### Tests

| Test | Result |
|---|---|
| `vitest` (client) | 1,174 passed, 3 skipped (10 new) |
| `check:ratchet` | 4 errors, baseline 4 |
| `npm run build` | exit 0, no generated file changed |
| `exercise character` (isolated stack) | 90/0, including the two new hunt checks |
| `exercise combat` | 43/0 |
| `check:clipping`, `check:overlap`, `check:touch` | exit 0 |
| Browser probe, dev fixture, 320/360/390/1440 px | at every width: a piece with three monster links; links 44 px tall, on screen, no overlap, no sideways scroll; the first link (mouse) opens its card with the region unfolded, the head in view under the strip, focus on Fight, drops open; the fight line unchanged (nothing fought); "Back to the set" 44 px and on screen; back lands on Gear, the planner on the same set and in view, the goal kept; the second link (keyboard Enter) opens the second card, not the first; a later visit to Combat is not pulled back to the card; 0 page errors |
| Browser probe, fresh guest, 390 px | a next-region monster: card shown, Fight disabled, focus on the row, the notice; a monster further on: no card, the notice; 0 page errors |
| Total | probe 43/43 |

The isolated stack is a throwaway database and its own Redis container,
removed at the end.

### Open points

- The browser test cannot feed an id that is missing from the map: the
  catalogue has none. `huntPlace` and `huntNotice` cover that case in unit
  tests.
- In a locked region the whole list is dimmed (45% opacity), including
  "Back to the set". It works; it just looks quiet there.
- "Back to the set" is offered only on the hunted card, during that visit.
  Android's hardware back already walks the screen history; the web has none.
- The set line on the Gear tab ("still to find: Linen Sandals (Field Mouse,
  ...)") stays plain text. The planner is the place to act.

## D. Git

| Item | State |
|---|---|
| Merged to `main` this sprint | `b2d41d19` (#536), `08c256f2` (#537): both with the owner's approval |
| Production | `08c256f2` |
| New branch | `feat/hunt-this-piece`, from `main` `08c256f2`, in the existing worktree `IdleHra-session`. No new worktree |
| Commits | `0c30cb90` feat, `e4c91933` exercise, `73ab452c` 1.151.0, and the docs commit with this report and the 1.149.0 day check |
| PR | opened after the commit, not merged (needs approval) |
| Other branches | `dev/after-149` and `feat/set-planner-goal-badge` are merged; kept, not deleted |
| Main checkout | 29 uncommitted files, unchanged |
| Worktrees | 21, unchanged |
| Destructive git | none: no reset, no clean, no force push, no history rewrite |

## E. Next steps

**Done:**
- the 24-hour check of 1.149.0 (PASS);
- the 1.150.0 deployment and its verification, including the 30-minute check;
- Hunt this piece, built and tested.

**Pending:**
- The 24-hour check of 1.150.0, due 2026-12-19 06:28 UTC. Same script, same
  read-only commands.
- The `Stop()` fix in production: look for `ObjectDisposedException` in the
  log of the first 1.150.0 container that stops (the next deployment).
- Docker Hub secrets (`DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`): the owner sets
  them. Until then the CI login step is skipped.
- Forge on a production account: read-only, on the owner's own account, when
  convenient.

**Needs the owner's approval:**
- the merge of the Hunt this piece PR;
- its deployment as 1.151.0, after the 1.150.0 day check. The same procedure
  as 1.150.0 applies: client-only change, no migration, no config change.

**Recommended next game task:** a goal-aware "hunt" hint on the badge. When the
goal set has pieces still to find, the badge could name the best monster to
hunt next and open it the same way. It reuses everything built here: the goal,
the plan's `toFind` pieces, `huntMonster`. It is client-only. The rule for
"best" must be chosen first: the monster in the highest region the player has
opened that drops the most missing pieces. It needs no balance number.
Release 1.151.0 first.
