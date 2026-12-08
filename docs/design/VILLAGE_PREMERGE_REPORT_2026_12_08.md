# Village map - pre-merge report (2026-12-08)

Branch `claude/village-map`, HEAD `553995f4`, base `origin/main` `93def158`. The branch contains
its base, so it merges fast-forward. Nothing is pushed, deployed or merged; that is the owner's
decision.

## Verdict

No regression attributable to the branch was found. Two exercise failures remain on the branch;
neither touches code the branch changes, and one of them could not be compared against `main`.
Details below; read "Known issues" before deciding.

## What the branch changes

- **Server**: builders and a build queue behind flags (`FOLKIDLE_VILLAGE_BUILDERS`,
  `FOLKIDLE_VILLAGE_QUEUE`; defaults 1 builder and no queue, i.e. the game as it is), the village
  layout (where buildings stand on the map) with its endpoint, the queue worker, the login settle
  through the execution strategy, `FOLKIDLE_HTTP_PORT` for side-by-side bot runs. No economy, cost,
  duration, unlock or progression change.
- **Migrations** (both additive, applied by the container entrypoint on deploy):
  `AddVillageBuildQueue` (table `village_build_queue` + unique index) and `AddVillageLayout`
  (table `village_layout`). `Up` only creates; `Down` drops.
- **Client**: the painted 2.5D village map (PixiJS, lazy-loaded with the Village screen), arrange
  mode, builders panel and queue UI.
- **Art**: 36 building stages and 9 surroundings pieces in `client_web/public/village` (about
  1.1 MB); 4.8 MB of review screenshots in `docs/design/screenshots/village`.
- **Tools**: `tools/village-art` (Blender + Gemini pipeline), bot analysis scripts.

## Checks run on HEAD `553995f4`

| Check | Result |
|---|---|
| Full server suite (`dotnet test`, detached worktree at `553995f4`, 14 min 55 s) | 2494 tests: **2493 passed, 1 failed**. The failure is `DelveDeepTests.ADeepDoorRollsAgainstTheDeepCurve`, which fails identically on `main`: pre-existing. The six fixed-port E2E tests that failed during the A-E runs pass now that the ports are free. |
| `SafeRollbackTests` and the rollback test for a failure after a queued start was charged (gold, materials, queue and buildings all roll back, on the worker pass and on login) | Passed (part of the suite). |
| `vitest` | 953 passed, 3 skipped (105 files + 1 skipped). |
| `npm run build` (protocol, sprites, ratcheted check, Vite) | Passed. svelte-check 4 errors = baseline 4. Village chunk 48.1 kB, Pixi chunk 322.7 kB (both lazy). |
| `npm run check:village-map` | Passed 13/13 earlier on this HEAD's parent; the arrange-mode grid fix (`553995f4`) was checked by eye in a fresh arrange screenshot. |
| `check:touch`, `check:overlap`, `check:perf` | Passed in the morning re-verification (see the overnight report); Village 0.7% busy on an idle machine. |
| Diff hygiene | No temporary files, logs, render intermediates or secrets in the diff (grep for key, token and password patterns over every non-image file). Every shipped image is referenced by `art.json` or `envArt.ts`. |

## Exercise: main versus branch

Each section was run on its own (`EXERCISE_ONLY`) against a local stack: `main` at `93def158`
(its own server build and client), then the branch. Columns are ok / FAIL / crashed.

| Section | main | branch |
|---|---|---|
| home | 21 / 1 / crash | 27 / 0 / - |
| combat | 26 / 4 / crash | 41 / 0 / - |
| gathering | 33 / 0 / - | 33 / 0 / - |
| world-boss | 10 / 1 / crash | 40 / 0 / - |
| the-delve | 49 / 1 / crash | 105 / 0 / - |
| dungeon | 38 / 0 / - | 38 / 0 / - |
| nav | 18 / 0 / crash | 37 / 0 / - |
| character | 22 / 1 / - | 57 / 0 / - |
| chest | 50 / 0 / - | 50 / 0 / - |
| auto-eat | 25 / 0 / - | 25 / 0 / - |
| village | 28 / 0 / - | 28 / 0 / - |
| crafting | 19 / 1 / crash | 17 / 0 / crash; **rerun 29 / 0 / -** |
| forge | 27 / 1 / - | 28 / 0 / - |
| breeding | 45 / 0 / - | 44 / 0 / - |
| community | 26 / 0 / - | 26 / 0 / - |
| guild | 45 / 0 / - | 45 / 0 / - |
| market | 8 / 1 / crash | **29 / 1 / -; rerun 29 / 1 / -** |
| progress, wiki, potions, inheritance, ancestors, new-player | all clean | all clean, same counts |

How to read it:

- The `main` run was the noisier one: crashes and failures in eight sections the branch does not
  touch. They were not investigated; the likely cause is fixture state and timing (the first run
  of the day spends what later runs find spent). The branch does not claim to fix them; the
  comparison only shows the branch adds none.
- **crafting** on the branch crashed once on a disabled commission button (a commission was
  already running on the fixture) and passed 29 / 0 on the rerun.
- **breeding** has one ok line fewer on the branch: "claiming banks Chronicle XP on the server"
  runs only when a mission is claimable, and the `main` run had already claimed that day's.
- **market** fails on the branch twice in a row: "a listing can be cancelled back into the chest -
  could not price the picked piece". The branch changes no market code, server or client. It is
  **not verified on `main`**: the `main` run crashed before reaching that step.

## Known issues and open items

1. The market cancel step above: not caused by this branch by its diff, unconfirmed on `main`.
2. `check:village-map` can fail when a reload shows the welcome-back summary (it opens whenever
   workers earned something in the seconds between, and its backdrop swallows the next nav click).
   Fixed in the check on `claude/village-decor`; on this branch it is a flake of the check, not of
   the game.
3. Cosmetic, no repaint planned: the Forge's stage 1 reads richer than stage 2; the Mine's stages
   look alike; the Town Hall label sometimes overlaps the Breeding Grounds; at the fit zoom only
   about four names fit (the building cards on `claude/village-cards` replace names with short
   level badges).
4. The A-E bot comparison was stopped by the owner; the old runs `va`-`ve` stand, read with the
   login-settle defect (fixed in `4062d1ec`) in mind. Re-run only when the PC is free, on ports
   8091+. The analyser's "builders busy 1-2%" figure looks too low and has not been verified.
5. Builder characters, a painted scaffolding set and more ambient life are not built.
6. The builders and queue flags stay off in production unless the owner turns them on; with them
   off the server behaves as before apart from the layout endpoint and the map.

## After this branch

Stacked on it, not part of this merge: `claude/village-cards` (building cards, map badges and
indicators, Open into the real screens) and `claude/village-decor` (decorations shop, storage and
placement editor, migration `AddVillageDecorations`). Each has its own checks recorded in
`docs/design/VILLAGE_CUSTOMISATION_PLAN.md`.
