# Village overnight report (2026-12-08)

Branch `claude/village-map` (worktree `IdleHra-village`). Nothing pushed, nothing deployed.
Technical description of the result: `VILLAGE_VISUALS_2026_12_08.md`.

## What was done

| Priority | Item | State |
|---|---|---|
| P0 | Audit of the existing map work | Done. The map, layout API, depth sort and touch checks from 2026-12-07 were sound; the gaps were art (one building), surroundings, construction visuals. |
| P0 | Forge stage 4 as a Slavic log upper storey, not Fachwerk | Done. Repainted; every brief and the paint prompt now forbid half-timbering with white plaster. |
| P1 | Four stages for every player-visible building | Done: all nine map buildings (Town Hall, Forge, Inn, Breeding Grounds, Lumberjack, Mine, Warehouse, Crafting Workshop, Shrine), 36 sprites, integrated into the real map. The design's "ten" included the retired Mentorship Academy (id 4), which is not a valid building id. |
| P1 | Contact sheets | Done: `screenshots/village/buildings-contact-sheet.png`, `forge-stages.png`. |
| P2 | Ground, paths, perimeter forest, stream, modular pieces | Done: grass texture, wood floor, stream, door-to-hall paths, seeded forest ring of eight pieces outside the grid. |
| P3 | Scaffolding, server-driven progress and time left | Done, drawn (not painted) scaffolding, one generic shape scaled to each building's footprint and painted height - this covers the three sizes. |
| P3 | Completion animation | Done (1.2 s burst, reduced-motion aware). |
| P3 | Ambient smoke | Done for the Forge and the Inn chimneys. |
| P3 | Builders as characters | Not done (skipped as impractical in the time; listed in Remaining work). |
| P4 | Asset validation, touch, responsive, performance tests, docs | Mostly done; see Tests. |

Not changed: economy, costs, durations, builder unlock rules, progression, server authority.
The layout stays visual only.

## Defect found and fixed on the way

**Village settle on login always failed with the build queue on.** `SettleVillageOnLoadAsync`
opened a transaction outside the execution strategy of the retry-configured context that the
login path really passes in; Npgsql refused it ("does not support user-initiated
transactions") and the catch swallowed it. Effect: builds the queue should have started while a
player was offline were started only by the worker's next cycle, not before the login payload.
The existing tests used the plain context factory and passed. Fixed in `4062d1ec` with a test
on the retrying options that fails without the fix and passes with it. The dev server logged
747 of these before the fix and none after.

This matters for the measurement runs: the runs with the queue on (B-E) logged 3,765-5,289
of these failures each; run A (queue off) logged none. Whatever B-E say about offline starts
or queue latency was measured on the defective path - see A-E status.

## Tests

| Check | Result |
|---|---|
| `vitest` (whole client suite) | PASSED: 953 passed, 3 skipped, 105 files (+1 skipped file) |
| `tests/villageArt.test.ts` (new, 20 tests) | PASSED |
| `npm run check:ratchet` | PASSED: 4 errors, baseline 4 |
| `npm run build` | PASSED. Pixi chunk 323 KB (lazy, Village only), Village chunk 48 KB; `public/village` 1.1 MB in total, of which the map loads one stage per building plus the forest |
| `npm run check:village-map` (tap, drag-is-pan, pan without page scroll, pinch, drag-to-place, snap-back, restore) | PASSED, 11/11 |
| Server `VillageBuilders*` tests (dev worktree build) | PASSED, 32/32, including the new login-settle test |
| `npm run check:touch` | PASSED on the morning re-run (Village ok). The overnight run failed at "Nav" because the dev server was started by hand without `FOLKIDLE_NAV=on` (which `run-dev.ps1` sets), so the menu had no Nav entry - an environment mistake, not a harness defect. |
| `npm run check:overlap` | PASSED on the morning re-run with `FOLKIDLE_NAV=on`: 0 overlapping control pairs at 1500 px and 390 px, Village included. |
| Village touch targets at 390 px (separate script) | PASSED: Arrange 77x44, Save 58x44, Cancel 69x44, every Upgrade 104x44; canvas 346x280; no horizontal overflow (scrollWidth 390) |
| `npm run check:perf` | PASSED (within budget on every screen), but Village was the busiest screen: 51 long tasks, longest 290 ms, 37% busy. Investigated - see "Second defect" below. Re-measurement afterwards is not trustworthy: the five A-E servers load the machine, and the same mode gave 12% on one run and 66% on the next. |
| Full server suite, `npm run exercise` | SKIPPED: not run tonight; the visual work does not touch the simulation, and the one server change is covered by its targeted tests. Run both before merging. |
| Visual check in the map | Done at 1366 px, 1600 px, zoomed, arrange mode, construction, 390 px mobile (screenshots below). |

### Correction: the burst guard (`8f5da09f`) fixed a rarer case than claimed

Overnight I concluded that the completion burst played on all nine buildings every time the
Village opened, and quoted 55% busy in the first 12 s as evidence. A check written the next
morning (`6c8b6795`: the map counts bursts in `data-bursts`, `check:village-map` asserts 0 on
opening and reopening) still passed with the old condition put back, on a normal opening and
after a page reload: the snapshot is already loaded when the map mounts. The guard stays
correct for a mount without a snapshot, but the "every opening" claim was wrong, and the 55%
was load and noise from the five measurement servers, not the burst.

## Morning re-verification (2026-12-08, 10:00-11:45)

After the review, on an idle machine where it mattered, on branch HEAD (`18c00ef7`):

| Check | Result |
|---|---|
| `npm run check:perf` with no measurement servers running | PASSED. Village: 1 long task, longest 86 ms, **0.7% busy** (overnight: 37% with five servers running). Combat 4.1%, Chest 12.9%, World Boss 0%. |
| `npm run check:village-map` with the new burst assertions | PASSED 13/13, including "opening/reopening the village plays no completion burst (bursts: 0)" |
| `npm run check:touch` (`FOLKIDLE_NAV=on`) | PASSED, Village ok |
| `npm run check:overlap` (`FOLKIDLE_NAV=on`) | PASSED, 0 overlapping pairs at 1500 and 390 px |
| Full server suite | 2485 passed, 8 failed. **1 was this branch** and is fixed: `SafeRollbackTests` flagged a direct `tx.RollbackAsync()` in `RunBuildPassAsync` (`18c00ef7`); passes now. **6 were the environment**: `E2EGameLoopTest` (5) and one `HardenedEngineIntegrationTests` test listen on fixed ports 8081-8083, which the A-E re-runs (8081-8085) hold. Re-run them after the measurement. **1 is pre-existing**: `DelveDeepTests.ADeepDoorRollsAgainstTheDeepCurve` fails identically on `main` (`a5c82d9f`). |
| `npm run exercise` | Village sections PASSED in all three runs that reached them (levels against cap, capped rows, sort, feast, send-on round-trip), as did new-player, forge (after `--seed-dev`) and 300+ other steps. NOT a clean full pass: every full run aborted on a 30 s navigation timeout outside the Village - the combat restore step (`worker-picker`), then the Leaderboards "Best blood" tab, then the Expeditions nav button - plus 429s on whisper-account registration after many registrations in one day, a market cancel that could not price its piece, and an empty "Fastest lives" board. None of these screens are touched by this branch; whether they fail on `main` too was not checked. |

The A-E measurement is re-running on this build as `ra`-`re` (same mix, seed, hours and
builder settings as `va`-`ve`), started 11:00, Release DLLs built 10:59-11:00 from `e368f1ad`.
The `18c00ef7` change after it only swaps a rollback call and does not change what a run does.

## Gemini cost

60 images with `gemini-3-pro-image` at the recorded estimate of $0.134 each: **about $8.04**
(from `tools/assets/generated.json`, `estimatedUsd`, 2026-12-07 and 2026-12-08 `village_*`
records). That covers the Forge sample, the Forge stage 4 repaint, the first full set, the
repaints of drifted stages (Town Hall 1-2, Breeding Grounds 1-2, Lumberjack 1-2, Workshop
1, 2, 4, Shrine 1, 4, then Town Hall 2 and Workshop 2 again) and nine surroundings pieces.
The estimate is the script's per-image price, not an invoice.

## A-E measurement runs

Not complete. At 01:27 the runs stood at (game hours of 168): A 64, B 96, C 52, D 56, E 58.
No conclusions are drawn from them here. When they finish, read B-E with the login-settle
defect above in mind; a rerun of the queue-on runs on a build containing `4062d1ec` is the
clean comparison.

## Previews

All in `docs/design/screenshots/village/`:

- `buildings-contact-sheet.png` - every building, every stage, from the shipped files
- `forge-stages.png` - the Forge's four stages
- `village-desktop.png`, `village-desktop-wide.png` - full village, 1366 and 1600 px
- `village-desktop-zoomed.png` - zoomed in
- `village-arrange.png` - placement mode, grid and footprints
- `village-construction.png` - two upgrades running (scaffolding, bars, time left)
- `village-mobile.png` - 390 px

## Commits (branch `claude/village-map`)

- `7d55ad8e` feat(village): complete building art pipeline
- `4062d1ec` fix(village): settle the build queue on login through the execution strategy
- `4dc14235` feat(village-art): repaint without the previous stage; contact sheet
- `03c31891` feat(village): painted art for all nine map buildings and the forest
- `0aa9b923` feat(village): surroundings, construction and life on the village map
- `b49c7a49` test(village): asset validation and map previews
- `8f5da09f` fix(village): no level-up burst on every opening of the map (diagnosis corrected in `6c8b6795`)
- `6c8b6795` test(village): count completion bursts; correct the 8f5da09f diagnosis
- docs commit with this report

## Afternoon (2026-12-08): pre-merge checks

Done on HEAD `553995f4`; the full write-up is `VILLAGE_PREMERGE_REPORT_2026_12_08.md`.

- Full server suite: 2493 of 2494 passed; the one failure (`DelveDeepTests`) is pre-existing on `main`.
  The six fixed-port tests pass with the A-E runs stopped.
- `npm run exercise`, section by section, `main` against the branch: no branch regression found.
  Remaining on the branch: market cancel (not verified on `main`) and one crafting crash that passed
  on the rerun.
- `npm run build` passes; `vitest` 953 passed.
- The A-E re-runs (`ra`-`re`) were stopped at the owner's request; the old `va`-`ve` runs stand.
- `553995f4` makes the arrange-mode grid visible at the fit zoom (one screen pixel lines).

## Open for the owner

- Look at the contact sheet and the map. The art is AI-painted and was reviewed only by me.
- Decide on the merge after reading the pre-merge report.
- Builder characters, a painted scaffolding set and more ambient life are not built.
- At the fit-to-screen zoom only about four labels fit; the building cards on `claude/village-cards`
  replace them with short level badges.
