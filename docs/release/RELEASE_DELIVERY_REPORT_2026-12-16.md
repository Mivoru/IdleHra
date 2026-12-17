# Release delivery report, 2026-12-16

> **Update 2026-12-17:** this release shipped as 1.149.0 (`main` `6a7f4374`, deployed 00:42 UTC, bundle 1.0.2429). The PR, CI, merge, deployment and verification are in `RELEASE_149_POST_DEPLOYMENT_REPORT.md`.

The sprint's goal was to get one integrated, verified candidate ready for
deployment. Nothing was pushed, merged, deployed or published, and no
production database or production configuration was touched. The deployment
steps below wait for the owner's approval.

| Item | Actual state |
|---|---|
| Production commit | `0e36c63b` (Merge PR #534, `main`). Verified from public read-only answers: the phone bundle manifest says `1.0.2251`, and `git rev-list --count 0e36c63b` is 2251. |
| Date of the last deployment | 2026-12-09, about 20:55 CET. `version.json` has buildId `20261209T195329Z`, and `/` is Last-Modified Wed, 09 Dec 2026 19:53:51 GMT. The image came from the `main` push run of `0e36c63b`, which succeeded at 20:03 UTC; `deploy.sh` ran by hand after that. The exact minute `deploy.sh` ran is not visible from outside. |
| Production client version | `1.147.0` (`/version.json`). The Morana hotfix `c0e45c77` (1.147.1) was **never deployed**. |
| Pending changes | 176 commits over production at the tested SHA on `release/delivery-2026-12-16`. They contain RC13, Morana season 2, session R1/R2, F18, H4, H8, F1, R-1, the signposts, the set planner, and the Move here fix. 5 new migrations. |
| Difference between production and the candidate | 290 files, +52,584 / -698 lines at `e5fe91e2` (most of it tests and docs). Client 1.147.0 becomes 1.149.0. |
| Main obstacle to deployment | Approval. GitHub CI has not run on any candidate since 2026-12-09, because a push or a draft PR needs the owner's consent. All the work below is local. |

## A. Production state

**Why nothing has shipped for 7 days.** Since 2026-12-09, all the work has
been on local branches: RC13 (12-13), the Morana hotfix (12-14), the
candidates of 12-14, 12-15b and 12-16, and the signposts. The rule "no push,
no PR, no deploy without consent" applies to each of them. The CI that gates
the image only runs on a push or a PR. So every candidate has stopped at
"local checks PASS, waiting for CI", and the next sprint then started a new
candidate rather than shipping the last one.

There is no technical blocker today: every local check below passes on one
SHA. The cost of waiting is real. Season 2 has been live in production since
2026-12-15 on code that does not know it. From 2026-12-27, a player who
claims Chronicle level 25 on `0e36c63b` gets the artless fallback reward,
and the Morana keepsake is lost for good (measured, `mrb/claimunder`).
**Deploy before 2026-12-27.**

How the pipeline works today, read from `.github/workflows/deploy.yml` on
the candidate:

| Event | Jobs that run |
|---|---|
| Pull request into `main`, draft or not | `test` (content and audio validation, Release build, full server suite) and `client` (`npm ci`, protocol `--check`, sprite `--check`, ratchet, `npm test`, `vite build`, `cap sync` plus stale check, Android debug APK). Nothing is built into an image, published or deployed. |
| Push to `main` (the merge) | `test`, `client`, then `build-and-push`, which publishes the image to GHCR. `migrate` and `deploy` are gated on `vars.KUBE_DEPLOY_ENABLED` and were skipped on every run (checked on the `0e36c63b` run). |
| Production deploy | Done by hand, not by CI: push `main` to the box over SSH, then run `ops/oracle/deploy.sh`, which builds on the box. Migrations run at container start (`--migrate && exec`). |

No tag or manual workflow is involved. `deploy.sh` stamps the phone bundle
`1.0.<commit count>`, so phones update. The browser bundle is rebuilt, and
its build id makes an open tab reload.

## B. Implementation

**Integrated into the candidate** (merge `9b8c61a3`, all 21 commits of
`feat/endgame-signposts`):
- the Forge progress line to the next rarity;
- the Rebirth Vault's keep-all for Legendary-and-better gear;
- the set rarity scale against its cap;
- the set source panel;
- the four ownership states: worn, in the bag, worn by someone else, still to find;
- the set planner, with all 10 sets, a goal, Wear, Wear all and Move here;
- the server's `TierPieces`, read from `SetBonusEngine` and not duplicated in the client;
- the region-lock guard (`regionLock.ts`, picker and planner).

**The `Character.svelte` conflict.** Both sides are kept. The candidate's
`set-why` line still explains what the set does and how many pieces reach the
next tier. Its "Rarity scales it: xN" sentence was removed, because the
signposts' scale note now says the same thing against the cap. The ownership
notes moved onto their own line, so the first one no longer starts with a
separator. The exercise reads every part of it (see C).

**Fixed this sprint**

| Priority | Problem | Fix | Commit |
|---|---|---|---|
| P0, gear integrity | Move here was two commands: Unequip, then Equip 400 ms later. If the equip was refused (region, attribute, Vault lock) or dropped by the 100 ms rule, the other person was left undressed and the piece sat in the bag. The region guard covered only one of those causes. | Move here is now **one server transaction**: `EquipItem` with `IsBuy = 1` means "take it from whoever wears it". Under the roster lock it already holds, the server finds the wearer, runs every gate, and only then empties the wearer's slot and fills the new one. A refused move changes nothing. A committed move publishes two slot updates, the wearer's first, so no tick counts the piece twice. The wire struct is unchanged. A client older than this sends no flag and still gets the old `ItemEquipped` refusal. A server older than this ignores the flag and refuses the move, which is also safe. | `2f84ee96` |
| P1, test environment | The fixture owned nothing from a closed region, so the region-lock line was never shown in a browser and the exercise could only log a skip. | One region 3 spare weapon added to `FixtureSpares`. `DevFixtureInvariantTests` allows exactly that one refused piece. | `e5fe91e2` |
| P1, coverage | The planner's "all ten sets" and "Wear all from bag" had no browser check. | Two exercise records added: every chip opens its own set, and Wear all puts two bag pieces back on. | `e5fe91e2` |
| P2, diagnosis | A covered signpost was reported as "covered 2", with nothing else. | `signpostFits` now names what covers the signpost. | `4be7a071` |
| P2, player notes | The release had no notes for the sets, Forge and Vault work. | Added to the 1.149.0 entry, the version this release ships. 1.148.0 and 1.149.0 never shipped, so no new number was invented. | `93ec2a71` |

**The fixture's boss.** The candidate already carries F9 (`68855874`, the
region 1 boss is seeded). The signposts branch did not have it because it
started from production. That is why the earlier report saw weapon and
region skips. On the integrated tree, the weapon round trip passes and the
lock check runs.

**Hearth and the pet window.** On the signposts branch they failed in the
`character` section. On the integrated candidate they **pass** in all five
`character` runs and in the full run, on the same isolated fresh-DB setup.
The cause was the signposts branch's production base, not the new code.

**Still open:** see F. The set planner and every signpost are in the
candidate.

## C. Tests

Exact SHA tested: **`e5fe91e2`** on `release/delivery-2026-12-16`. The
commit that adds this report changes only this file.

| Suite | Result | SHA |
|---|---|---|
| Server, full (`dotnet test`, Debug) | **2741 PASS / 0 FAIL / 4 SKIP** (14 m 44 s) | `4be7a071` (only the fixture spare and its invariant test differ from `e5fe91e2`) |
| Server, full, rerun on the exact SHA | **2741 PASS / 0 FAIL / 4 SKIP** (19 m 33 s) | `e5fe91e2` |
| Server, targeted: `EquipMoveTests` (new) | 7/0 | `2f84ee96` |
| Server, targeted: `DevFixtureInvariantTests` | 14/0 | `e5fe91e2` content |
| Client unit (`vitest`) | **1155 PASS / 0 FAIL / 3 SKIP** (127 files, 1 skipped) | `e5fe91e2` |
| svelte-check ratchet | 4 errors = baseline 4: the same four in `GuildOps.svelte`, none in changed files | `e5fe91e2` |
| `npm run build` (protocol, sprites, ratchet, vite) | PASS, no generated-file drift | `4be7a071` (the client source is identical at `e5fe91e2`) |
| CI-equivalent checks: `validate_content`, `validate_audio`, sprite `--check`, protocol `--check`, `cap sync` stale check | PASS. `cap sync` rewrote two native files only because this worktree's `node_modules` is a junction; the files were restored. CI uses `npm ci`. | `4be7a071` |
| Exercise, full: 23 sections, isolated stack, fresh DB | **all 23 sections 0 FAIL**, 951 ok, 3 skip | `e5fe91e2` |
| `check:clipping` / `check:overlap` / `check:touch` / `check:perf` / `check:safearea` / `smoke:screens` | all exit 0. safearea: 72 pairs, 0 findings. smoke: 36/36. | `e5fe91e2` |
| Exercise, set planner (in `character`) | 10/10 planner records PASS: states, step count, 10 chips each opening its set, fit at 320/360/390/1280, Wear, Move here (the server log shows `Equip moved item ...`), 4/5 count, Wear all, goal kept on the folded header. Region-lock record PASS ("region 3 locked: beat region 2's boss", 0 enabled Wear). | `e5fe91e2` |
| Forge / inheritance (Vault) | 29/0 and 26/0 | `e5fe91e2` |

Full exercise section counts: combat 43, forge 29, market 31, community 26,
home 26, gathering 32, auto-eat 24, potions 25, dungeon 37, crafting 28,
guild 46, chest 54, wiki 23, world-boss 39, the-delve 107, character 86,
inheritance 26, village 27, breeding 43, progress 34, ancestors 73, nav 36,
new-player 56.

The three skips are fixture states, not product defects:
- no bred child with a trait this run;
- the fixture has not beaten region 2's boss (the Your road dungeon hint);
- the market list button is disabled, so the guild trade licence is not asserted.

**Two observations, not passes.** On the first `character` run after the
merge (`deliv1`), the planner chips and pieces reported "covered 2" at phone
widths. That did not repeat in 5 later runs. The likely cause is Vite's
first-start dependency reload. This is unproven, and the new diagnostic will
name the covering element if it returns. `inheritance` counts 26 in the full
run and 27 alone: an earlier section has already claimed the one claimable
mission.

**Earlier problem areas.** The integration touched none of this code. The
server diff over `72f2173a` is the equip engine, its coordinator, the set
catalogue route, the drop-table comments and the dev seeder. These areas are
covered by the full server suite above and were not re-audited:
- F1 split-brain;
- session R1/R2;
- H4;
- H8;
- Morana season 2;
- R-1 birth guard.

The migration set is identical to `72f2173a`: 0 migration files differ.
migtest-g (including H2) and swap rehearsal `mrb7` (2/2) passed on
`72f2173a` (memory and the 12-15 closure report) and were not re-run.

**Not run:**
- GitHub CI (needs consent).
- The Android APK build (CI only).
- A Release-configuration server build (CI builds Release; here the Debug build ran).

## D. Candidate

| | |
|---|---|
| Branch | `release/delivery-2026-12-16` (worktree `IdleHra-session`) |
| Tested SHA | `e5fe91e2` (HEAD after this report: the next commit, docs only) |
| Base | `72f2173a` (`integration/rc-candidate-2026-12-16`, unchanged and still in place) |
| Production base | `0e36c63b` |
| Commits this sprint | `9b8c61a3` merge signposts + planner; `2f84ee96` atomic Move here; `93ec2a71` notes; `4be7a071` diagnostic; `e5fe91e2` fixture and planner exercise; plus this report |
| Working tree | clean at `e5fe91e2` |
| Migrations over production | `AddFamilyChronicle` (with a back-fill of births), `AddChronicleNewcomerSnapshot`, `AddGuestAccountClaims`, `AddPlayerIsTest`, `AddHouseholdHeadAndHeir`. All come from the candidate; the signposts and this sprint add none. |
| Production configuration in the release | `ops/oracle/docker-compose.yml`: log rotation and the erasure-journal bind mount `./erasure`. In production the app refuses to start if the journal cannot be written. The container runs as root, so the directory Docker creates is writable (RC13 release doc, table of settings). |

## E. Deployment

**Recommended variant: ship `release/delivery-2026-12-16` as one release.**
- It contains everything already verified for `72f2173a` plus the signposts.
- It was tested as one tree.
- It carries Morana season 2 before 2026-12-27.

Shipping `72f2173a` first and the signposts later would mean two deploys, two
CI rounds, and a second deploy window, for no added safety. The signposts
change no schema and no economy.

**Done locally:** integration, fixes, the full test pass above, and the notes.

**Waiting for the owner. Each of these needs an explicit yes:**

1. Push the branch and open a draft PR. This runs CI `test` + `client` only:
   no image, no deploy.

       git -C C:/Users/promi/skola2025/IdleHra-session push -u origin release/delivery-2026-12-16
       gh pr create --draft --base main --head release/delivery-2026-12-16 --title "Release 1.149.0: RC13, Morana season 2, session fixes, signposts and set planner" --body-file C:/Users/promi/AppData/Local/Temp/claude/s/445285869192/scratchpad/pr-body.md

2. When CI is green on that exact HEAD, mark the PR ready and merge it into
   `main`. The push to `main` publishes the GHCR image (`build-and-push`).
   CI does not migrate or deploy.

3. Take a backup before the deploy. `AddFamilyChronicle` writes rows:

       ssh folkidle-server "bash ~/folkidle/ops/oracle/backup-db.sh"

4. Deploy, as the `deploy` skill describes:

       git push --no-verify ssh://folkidle-server/home/ubuntu/folkidle main
       ssh folkidle-server "bash ~/folkidle/ops/oracle/deploy.sh"

5. Verify, all read-only:
   - `curl https://folkidle.duckdns.org/healthz`
   - `/version.json` says `1.149.0`
   - the bundle manifest says `1.0.<rev-list --count main>`
   - the start log has no `ERASURE JOURNAL` error
   - `docker compose exec app ls -la /var/lib/folkidle/erasure/`
   - `FOLKIDLE_E2E_BASE=https://folkidle.duckdns.org/ npm run smoke:screens`

   The RC13 release document lists the log greps to run after the deploy.

**Rollback.**
- **Season 2 rule (owner, 2026-12-14).** Any rollback to a build without
  season 2, for example `0e36c63b`, first pauses the Chronicle claim. Add the
  Caddy `handle /api/v1/chronicle/claim { respond ... 503 }` block before
  `@api`. The procedure is section 4a of
  `CHRONICLE_SEASON_2_RELEASE_READINESS_2026_12.md` on
  `sprint/post-yule-2026-12`. That is a production Caddyfile change, so it is
  the owner's step.
- **The application:** `DEPLOYMENT_RUNBOOK_2026_12.md` section 6. The
  fastest path pushes the previous commit to the box, then runs `deploy.sh`.
  It never rewrites GitHub.
- **Migrations:** treat restore from the pre-deploy backup as the only
  rollback for a migration that touched data.
- **Returning forward after a rollback:** run
  `ops/oracle/rollback/chronicle-backfill.sql` once, with the owner's
  approval (R-1, runbook section 6).
- **This sprint's equip change is backward compatible.** An older server
  refuses the new move (`ItemEquipped`) and undresses nobody.

## F. Open issues

| Priority | Issue | State |
|---|---|---|
| P0 | GitHub CI has never run on the candidate | Waiting for consent (step 1). Nothing can replace it locally: the Release build and the APK are CI-only. |
| P0 (time) | Season 2 is live on code without it; keepsakes can be lost from 2026-12-27 | Fixed by deploying this release before then. |
| P1 | F2: production mails 1000 gold on every double-login refusal (11,000 in 15 rounds, measured 12-15) | F1 in this release stops the cause. Whether to pay only when the refused copy had progress is the owner's economy decision. Not changed. |
| P1 | Production read-only SQL (`split_brain_incidents` count, account-wide endgame) | Not run, not approved. |
| P2 | One unrepeated "covered" observation on the planner at phone widths | Diagnostic added. 0 in 5 later runs. |
| P2 | Three fixture skips in the exercise (bred child, region 2 boss road hint, trade licence) | Fixture states, unchanged by this sprint. |

## G. Repository changes

- **Commits this sprint**, all on `release/delivery-2026-12-16`: `9b8c61a3`,
  `2f84ee96`, `93ec2a71`, `4be7a071`, `e5fe91e2`, and the commit that adds
  this report.
- **Files and systems touched:**
  - `Character.svelte`, for the merge and the single-command Move here;
  - `SetPlanner.svelte` and `regionLock.ts`, for their comments and the move gap;
  - `EquipmentSlotEngine` and `EquipmentTickCoordinator`;
  - the new `EquipMoveTests`;
  - `DevFixtureSeeder` and `DevFixtureInvariantTests`;
  - `exercise.mjs`;
  - `releaseNotes.ts`.
- **Not integrated:** nothing. `feat/endgame-signposts` (`f47dc4a0`) is fully
  merged. Its own report, `OVERNIGHT_BUILD_REPORT_2026-12-16.md`, came in
  with the merge.
- **Kept:**
  - all 21 worktrees, with no new worktree;
  - the main checkout's 29 uncommitted files (count checked at the start);
  - `72f2173a`, which is still the head of `integration/rc-candidate-2026-12-16`.
- **Not used:**
  - destructive git commands. The only `git restore` put back two files
    that `cap sync` had just generated.
  - any production access beyond public HTTPS reads (`version.json`,
    `/healthz`, the bundle manifest) and GitHub's read-only run list.
