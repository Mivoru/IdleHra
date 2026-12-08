# Village release - pre-release report and handoff (2026-12-08 evening)

Branch **`claude/village-release`** in worktree `../IdleHra-cards`, HEAD after this
report's commit. Nothing is pushed, merged into `main` or deployed: that waits for
the owner's approval. The local stack and Docker were shut down at the owner's
request (2026-12-08 ~18:00); the work below is saved in commits.

## What it contains

`claude/village-release` = all five village branches + `origin/main` up to
`b1a0be8a` (Yule #515 and Yule sound #516), joined by merge commits. No existing
commit was rewritten (the owner's spec said "rebase"; the standing rule "do not
rewrite existing commits" wins, and a merge gives the same tree).

| Branch | Tip | Content |
|---|---|---|
| `claude/village-map` | `db0e84b9` | Painted 2.5D map, 36 building stages, arrange mode, layout endpoint, builders + build queue behind flags, pre-merge report |
| `claude/village-cards` | `417d6f6a` | Tap a building: card with status, cost, Upgrade / Queue / Open; map badges |
| `claude/village-decor` | `8b8a3be6` | Decoration shop (gold, TH-gated), storage, place / turn / move / store |
| `claude/village-paths` | `e4f12ae1` | Drawn paths (drag, eraser, auto-joining tiles); all 24 decorations painted |
| `claude/village-event-decor` | `78069f96` | Event decorations: Samhain collection on, three future collections as disabled data; prices 1,000 / 2,000 (owner) |
| release commits | `2c3fc817`, `18c49a4d`, `459e9463`, `f15641c4` | merges of main and village-map; client 1.138.0 + release notes; event-shop "bought" message fixed |

Merge conflicts resolved: the Samhain shop list in `SeasonalEventRegistry.cs`
(Yule's per-event price helpers kept, the two village decorations appended at the
end) and the Gemini manifests `tools/assets/gemini.json` / `generated.json` (union
by id; a script checked that no id of either side is missing). `EventShopEngine.cs`
merged cleanly.

## Checks done (all on the merged release code)

| Check | Result |
|---|---|
| Targeted server tests (village decorations, layout, pets, seasonal event/boss/gift, purge) | 73 / 73 passed after the Yule merge; decoration tests 17 / 17 after the price change |
| `vitest` | 964 passed, 3 skipped |
| `npm run check:ratchet` | 4 = baseline |
| `npm run build` | passed; protocol unchanged (no packet change); Village chunk 76.9 kB, Pixi 322.7 kB, both lazy |
| Migrations on a main-state database | `folkidle_relcheck`: migrated with the `origin/main` build, fixture seeded, then migrated with the release build: `AddVillageBuildQueue`, `AddVillageLayout`, `AddVillageDecorations` applied; second `--migrate` a no-op; the account and its 6 buildings intact |
| `check:village-map` on that migrated account (`:8091` / `:5191`) | all passed: cards, sheet, pan / pinch, drag a building, snap back, layout restore, decoration buy / place / store, path draw + eraser, Mine -> Gathering |
| Event decorations end to end (same stack, scratch script) | out of season nothing listed; with Samhain forced live only Samhain pieces (no future ones); gold refused (`event`); both bought in the real event shop through the tick (1,000 + 2,000 off the balance); a second purchase refunded (balance back to 1,000, "You already own that"); bonfire refused before winter III, Claim button after it, one bonfire, second claim `owned`; placed + turned, invalid spot refused; after the event was switched off and a reload all three still owned and the placed one where it stood; stores after the event |
| `check:touch` (390 px) | 0 undersized controls |
| `check:safearea` | 66 screen/orientation pairs, 0 findings |
| `check:overlap` | **not run** - stopped at the start when the owner needed the PC |

Earlier, on the pre-merge bases (see `VILLAGE_PREMERGE_REPORT_2026_12_08.md` and
`VILLAGE_CUSTOMISATION_PLAN.md`): full server suite 2493 / 2494 on `553995f4` (the
one failure pre-existing on main); exercise main vs village-map without a village
regression; cards / decor / paths each with their own checks.

## Not done yet (to do next, in this order)

1. **Overnight regression** (owner rule: long runs at night):
   `bash ops/village-release-overnight.sh` - full server suite on the release, then
   `npm run exercise` section by section on the release AND on `origin/main`, with a
   side-by-side summary. Needs Docker up and the PC idle. It stops only processes
   started from `IdleHra-cards` / `IdleHra-vbuild`.
2. **Market** "a listing can be cancelled back into the chest - could not price the
   picked piece": CHECK FAULT, fixed. The `/market/history` request listener sat
   inside the `want('forge')` block of `exercise.mjs`, so a section-by-section run
   (`EXERCISE_ONLY=market`) never registered it and the step had no piece to price.
   The listener is now outside every gate. Same defect on main; not a game fault.
3. `check:overlap` (and optionally `check:perf`, `check:clipping`): still open. One
   attempt on the release stack ran past 10 minutes and was cut off by the tool
   limit with no output (a game was running on the PC). Run it in the overnight
   window, logging to a file rather than through `tail`.
4. **Builders + queue on a test stack (flags on): PASSED 2026-12-08 evening** on
   `folkidle_relcheck` (:8091 / :5191, `FOLKIDLE_VILLAGE_BUILDERS=2`,
   `FOLKIDLE_VILLAGE_QUEUE=on`): two builds at once, "2 of 2 at work", a third
   offers Queue and waits, both builds and the queue survive signing in again, and
   when the first build finished the queued one started in the same second
   (`[village-build] start ... via=queue`). The script's own start loop raced once
   (clicked before the first build re-rendered, got 1 of 2); a manual second click
   started at once, so the fault was the script. Its `go(page, 'Village')` also
   timed out on that account; navigate via the Make menu's `data-label="Village"`.
5. Screenshot set for the owner: whole village (desktop + phone), building stages
   (contact sheet in `docs/design/screenshots/village`), decorations (event preview
   `event-decor-samhain.jpg`).
6. PR(s), CI, owner approval, deploy (deploy skill).

## Flags

| Flag | Production now | Release default | Plan |
|---|---|---|---|
| `FOLKIDLE_VILLAGE_BUILDERS` | not set (1 builder) | 1 | stay off for the first deploy; test on a stack (step 4); owner decides |
| `FOLKIDLE_VILLAGE_QUEUE` | not set (off) | off | same |

With both off the game behaves as today apart from the map, cards, decorations,
paths and event decorations.

## Known issues

- Cosmetic (no repaint planned): Forge stage 1 richer than stage 2, Mine stages
  alike.
- During a live event its milestone decoration is listed with its goal ("Beat the
  Samhain boss, tier III") before it is earned - deliberate, so the player sees
  what the event offers.
- The A-E bot comparison is deferred (PC free, ports 8091+).

## Deploy steps (after approval)

1. Overnight run green or every failure shown to be pre-existing on main.
2. Push `claude/village-release`, open one PR to `main` (it carries the five
   branches; the commit list reads per package), CI green (server suite + client
   job with `generate-protocol --check`).
3. Merge, deploy with the deploy skill (push over SSH; `git pull` does not work on
   the box). The container entrypoint runs `--migrate`: three additive tables
   (`village_build_queue`, `village_layout`, `village_decoration`); take the usual
   backup first (`ops/oracle/backup-db.sh`).
4. Leave both flags unset. Check on production: map opens, a decoration buys and
   places, the layout saves and survives a reload.
5. Later and separately: builders / queue after the test-stack run and the owner's
   decision; Winter decorations for Yule as their own small task (prices ~1,200 /
   2,400 by the owner's under-a-third rule, three paintings ~$0.40, enable).

## Spend

Gemini on the village this session: decorations $3.08 in total (24 regular pieces
$2.68 + Samhain $0.40) of the $5 approved; ~$1.90 left. The key is read from a file
outside the repo and never printed.
