# Integration report (2026-12)

The local release candidate built during the pre-release hardening sprint of
2026-12-10. Nothing in it is pushed, nothing is merged into the real `main`,
and nothing is deployed. The owner decides each of those.

| | |
|---|---|
| Candidate branch | `rc/prerelease-2026-12-10` |
| Candidate worktree | `C:\Users\promi\skola2025\IdleHra-rc` |
| Base | `origin/main` = `0e36c63b` (Merge #534 `claude/nav-descend-all`), which is also what production runs: bundle 1.0.2251, 145 migrations |
| Baseline worktree (for comparisons) | `C:\Users\promi\skola2025\IdleHra-rcbase`, detached at `0e36c63b` |
| Candidate head | see the last section; it moves as the sprint commits |

## 1. What the brief expected, and what was true

The brief named five branches and a dependency chain:
`village-map -> village-cards -> village-decor -> village-paths`, plus the
independent `claude/audit-fixes-2026-12-09`. Checked against the repository
on 2026-12-10, not against earlier summaries:

| Branch | HEAD | Ahead of origin/main | Behind | Status |
|---|---|---:|---:|---|
| `claude/village-map` | `db0e84b9` | 0 | 62 | **Already in `main`** and deployed (village release #517-#534) |
| `claude/village-cards` | `417d6f6a` | 0 | 62 | Already in `main`, deployed |
| `claude/village-decor` | `8b8a3be6` | 0 | 60 | Already in `main`, deployed |
| `claude/village-paths` | `e4f12ae1` | 0 | 58 | Already in `main`, deployed |
| `claude/audit-fixes-2026-12-09` | `fa14d480` | 10 | 0 | **Integrated** (fast-forward; it was cut from the current `main`) |
| `claude/village-ambience` | `6e6719b9` | 1 | 4 | **Excluded on purpose**: one `wip:` commit, two ambient MP3 loops and asset manifest lines, no code that plays them |
| `claude/game-state-overview` | `ea5f367c` | 2 | 87 | Excluded: documentation only, superseded by the 2026-12 audit documents |

Every other local branch has nothing that `origin/main` lacks.

**Consequence.** The village chain needs no integration: its four branches
are ancestors of `main`, so the village that a candidate built on `main`
contains is the one players already run. The integration work is therefore
the audit branch on top of `main`, plus the sprint's own commits. "Test the
combined version" (the owner's first concern) is met by testing this one
candidate, which contains both the full village and the audit fixes.

## 2. Dependency graph

```
origin/main 0e36c63b  (village map + cards + decor + paths, Yule, Nav: all deployed)
   |
   +-- a8f6c7e5 .. fa14d480   claude/audit-fixes-2026-12-09  (10 commits)
          |
          +-- e3d1bdbb ..     rc/prerelease-2026-12-10       (sprint commits)

   (not integrated) claude/village-ambience 6e6719b9  - WIP audio, 4 behind
```

No merge was needed and no conflict occurred: the audit branch was a strict
descendant of `origin/main`, so the candidate is a fast-forward of it. No
original branch was rebased, rewritten or moved.

## 3. Commits in the candidate (oldest first)

| Commit | Kind | What |
|---|---|---|
| `a8f6c7e5` | docs | Full game audit 2026-12-09 |
| `95129fe3` | **fix (economy)** | Income measured over the hours the ledger window really covers (`168 + h`), in both `GoldRewardScale` and `LootChestEngine`; tests |
| `785596ca` | fix (UI) | Book of Deeds counts done quest steps as Home does, and shows rewards still to claim |
| `98a96622` | fix (UI) | The fourth aptitude is shown as "Dolya", not "Fortune" (display only) |
| `c8d5c84a` | chore | Client 1.148.0 and its release notes |
| `26aabcc8` | docs | Audit addendum |
| `6389e123` | fix (names) | One display name per permanent bonus (milestones and traits renamed; skill tree node ids untouched) |
| `7bcaff28` | docs | Phase-2 audit documents |
| `88702a07` | docs | Phase-3 audit documents |
| `fa14d480` | test | Env-gated build diversity harness; STATS_REFERENCE fix |
| `e3d1bdbb` | test | Income window at UTC midnight; concurrent decoration purchases |
| `8d2aeb73` | test | A path stroke the gold covers only in part lays nothing; racing strokes charge once |
| `643ac3e6` | test (exercise) | The new-player section knows a live event's introduction comes before the login week |
| `d5652919` | docs (release) | The five `docs/release/` documents |

### Phase 2: `rc/prerelease-2026-12-11` (2026-12-10, day)

Branched from `3b0f9c18`, the end of `rc/prerelease-2026-12-10`. That branch
is kept unchanged as the previous candidate. Against it: 23 files, +935/-75.
Against `origin/main` `0e36c63b`: 67 files, no migration, no packet change.

| Commit | Kind | What |
|---|---|---|
| `9d3a9ff6`, `5c395343` | proposal (A, B) | New accounts start with a fishing order; Fight drawn quiet on an empty larder when the fight is lethal |
| `24fe9cb7` | merge (no-ff) | The two proposal commits, approved by the owner on 2026-12-10 |
| `86c9ac97` | **fix (session, F18)** | Login generation in Redis, late notices ignored, per-player session gate, conditional removal, Logout before Login; `SessionSupersedeTests` |
| `63468450` | build (F12) | `Microsoft.Extensions.Caching.Memory` pinned 8.0.1 |
| `68855874` | fix (dev fixture, F9) | Seeder records the region-1 boss clear and founds the fixture guild; two invariant tests |
| `17cf1621` | test (F17) | `safearea-check` skips decorative layers; `mobile-check` signs in through `screens.mjs`, skips side scrollers, measures plate content height |
| `ce26d251` | docs (notes) | 1.148.0 notes: a safer first day, the session fix |
| `0b34c5cd` | **fix (session, F18 follow-up)** | One close reason for "a newer login took over"; client phase `superseded` with "Playing somewhere else" and "Play here" |
| `30ba24f4` | docs (notes) | 1.148.0 notes: what a second tab or device does now |

Not integrated, by decision: `proposal/f6-complete-erasure` (`4da19c1e`,
cut from `63468450`). It changes what account deletion removes and waits
for the owner's decisions R1-R7. It merges cleanly onto the candidate.

## 4. Files changed against origin/main

40 files at `e3d1bdbb` (5,446 insertions, 88 deletions), of which most
lines are documentation.

| Group | Files |
|---|---|
| Server code | `Engine/GoldRewardScale.cs`, `Domain/Economy/LootChestEngine.cs`, `Engine/AttributeRegistry.cs`, `Engine/TraitRegistry.cs`, `Engine/BreedingAptitudes.cs`, `Domain/Combat/CharacterStatSheet.cs` |
| Server tests | `GoldRewardScaleWindowTests.cs` (new), `PermanentBonusNameTests.cs` (new), `BuildDiversityHarnessTests.cs` (new), `VillageDecorationsTests.cs`, `DailyLoginStreakTests.cs`, `ChestIncomeMeasureTests.cs`, `AttributeSystemTests.cs` |
| Client code | `lib/ui/aptitudes.ts`, `lib/ui/questLine.ts`, `lib/ui/BookOfDeeds.svelte`, `lib/ui/PersonPicker.svelte`, `lib/ui/RebirthPanel.svelte`, `lib/ui/VillageFolk.svelte`, `lib/ui/wikiData.ts`, `lib/ui/releaseNotes.ts`, `lib/net/commands.ts`, `routes/Nav.svelte`, `routes/Wiki.svelte` |
| Client tests and scripts | `tests/questLine.test.ts`, `tests/serverMirrors.test.ts`, `scripts/exercise.mjs` (aptitude and Book assertions; live-event order in the new-player section) |
| Client version | `package.json`, `package-lock.json` (1.147.0 -> 1.148.0) |
| Docs | `docs/design/*_2026_12*.md` (8 audit documents), `docs/architecture/CURRENT_IMPLEMENTATION_STATE.md`, `docs/architecture/STATS_REFERENCE.md`, `docs/breeding_model.md`, `docs/release/*` |

## 5. Migrations and wire

- **No migration.** `git diff origin/main..HEAD -- server/FolkIdle.Server/Migrations`
  is empty. The candidate and production both stop at
  `20261208130343_AddVillageDecorations` (145).
- **No packet change.** No file under `Network/Packets` or
  `protocol.generated.ts` changed, and `generate-protocol.mjs --check` passes.
  An old client against the new server, and the new client against the old
  server, speak the same protocol. The only cross-version difference is
  display text and the size of income-scaled rewards.

## 6. Tests executed on the candidate

Exact commands, counts and statuses are in `RELEASE_TEST_RESULTS_2026_12.md`.

## 7. Unresolved

- `claude/village-ambience` stays out until it plays something and the owner
  wants it.
- F6 stays on its proposal branch until the owner decides R1-R7.
- `System.Text.Json` 10.0.16 is proposed, not done (F12).
- The candidate is a branch, not a pull request. Pushing it and opening the
  pull request is the owner's step.
