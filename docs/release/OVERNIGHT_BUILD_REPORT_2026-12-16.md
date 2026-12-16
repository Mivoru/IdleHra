# Overnight build report, 2026-12-16

Brief: "8h autonomous development sprint - release closure + endgame gameplay
development". Nothing was pushed, merged, deployed or published. No production
database was touched, and no gold, XP, drop rate, price, reward, fusion rule or
progression value changed.

## A. Release

| | |
|---|---|
| Candidate | `integration/rc-candidate-2026-12-16` (worktree `IdleHra-session`) |
| HEAD | `72f2173a561735558559710a5f211e2e7d349da0`, which is 150 commits over production `0e36c63b` |
| Working tree | clean (0 changes) |
| Changed since the last verification | no, so the full suites were **not** re-run (brief §6) |

Last results on this exact SHA (day run 4, `RC_CANDIDATE_2026-12-16.md`):
- server: 2726 PASS, 0 FAIL, 4 SKIP
- client: 1113 PASS, 3 SKIP
- protocol, sprites and build: PASS
- migtest: PASS
- split-brain harness: 30/30
- session swap: PASS

Contents were checked by commit:

| Item | Commit |
|---|---|
| F1 | `7b981fb0` |
| H4 | `a6fd4ff7` |
| H8 | `be96bc72` |
| STATS | `13d3b2de` |
| Morana / Chronicle season 2 | `67a1064f` and `9b8ab674` |
| Rollback back-fill (migration + runbook) | `8507d858` and `70d47d49` |
| Session hardening (R1/R2, F18 takeover) | merge `8c7382c8` and `168ea5f3` |

**F1 code review (short).** F1 changes only *which connection* a
payload-level decision reaches:
- `WebSocketSession.SessionId` is a process-unique counter, never 0.
- `PlayerCommand.SessionId` exists on Login and Logout only, server-side.
- `TickStatePayload.OwnerSessionId` is carried across a reload by `StateReloadMerge`.
- `ForceDisconnectOwner` retires the owner's connection only when that connection is still the player's live one. Owner 0 keeps the old player-wide rule.

The epoch fence, the split-brain refusal, the dirty-state drop and the
compensation call are untouched (`StateCheckpointManager`, the refusal still
returns false and still compensates). A split brain on the **live** payload
still disconnects it with the security reason. `SplitBrainOwnerTests` pins
that, so F1 does not remove the protection.

Simultaneous logins are handled as follows:
- They are serialised by a per-player `SemaphoreSlim`, released in `finally`.
- A login whose connection ended before or during its load is not adopted.
- A Logout only removes its own connection's payload.

No blocking finding. Notes:
- The semaphore dictionary grows by one entry per player id that logged in since process start. With the current player count this is negligible.
- A takeover still loses the superseded payload's unflushed progress. This is the existing takeover rule and is unchanged by F1.

**F2.** Nothing implemented. On the candidate, the 15-round
simultaneous-login test mails 0 compensation. Production `0e36c63b` mails
11,000 gold in the same scenario (day run 4). The 1000-gold rule for real
conflicts is unchanged.

**CI readiness.** The candidate is ready for GitHub CI. It is blocked only on
owner consent, which this run did not have. `.github/workflows/deploy.yml`
triggers on `push` to `main` and on `pull_request` into `main`:

| Job | Runs on the draft PR? | Why |
|---|---|---|
| `test` | yes | |
| `client` | yes | includes `generate-protocol --check` |
| `build-and-push` | no | `if: github.event_name == 'push'`, so no GHCR image |
| `migrate` | no | needs `build-and-push`; also gated on `vars.KUBE_DEPLOY_ENABLED` |
| `deploy` | no | needs `build-and-push`; also gated on `vars.KUBE_DEPLOY_ENABLED` |

Pushing the branch itself triggers nothing, because no workflow listens to
non-`main` pushes. Safe path, **only after consent**:

```
git -C ../IdleHra-session push -u origin integration/rc-candidate-2026-12-16
gh pr create --draft --base main --head integration/rc-candidate-2026-12-16 \
  --title "RC candidate 2026-12-16 (CI only - do not merge)" \
  --body-file docs/release/RC_CANDIDATE_2026-12-16.md
```

Then confirm that the run's head SHA equals `72f2173a` (owner rule H1).

**Open release blockers:**
- GitHub CI has not run.
- The F2 follow-up is an owner decision.
- The production read-only `split_brain_incidents` count was not run (not approved).

## B. Endgame Signposts (`feat/endgame-signposts`, worktree `IdleHra-postrc13`)

The branch is based on production `0e36c63b`, not on the candidate. It was
kept separate, as the brief asked.

**Done.** Each signpost points at the next step:
- **Forge.** A progress bar per item aims at the first rarity out of reach. It shows the copies owned, how many more copies of the bulk rarity close the gap, whether a fusion is ready, and "at the ceiling" at the top. The rarity name stays whole at 320 px.
- **Rebirth Vault.** An at-risk line names the Legendary-and-better gear a rebirth would take and offers one-tap keep-all. Keep-all never adds an id twice and warns before the gold runs out. The Vault has no capacity limit; only gold bounds it.
- **Set line.** It shows the rarity scale against its cap. Each missing piece is classed as in the bag, worn by a named other person, or still to find, with the exact monsters that drop it. A kept equipment drop now refreshes the inventory, so a newly found piece leaves "still to find".

**Fixed this session:**
- **The Wear button offered refused pieces.** The equip picker offered an enabled Wear on gear from a region whose gate boss still stands. The server refused it (`RegionLocked`) and nothing visible happened. The row now names the lock and the button is disabled (`regionLock.ts`).
- **Move here could strip a character and still fail.** Move here takes the piece off its wearer *before* the equip. When the equip was bound to fail (region lock, unmet attribute minimum), the other person was left undressed and the piece went to the bag. Move here is now disabled with the reason.
- **An exercise step damaged the fixture.** The weapon round trip took the fixture's weapon off on a fresh database and could not put it back. It now uses only a Wear the character may press, and it checks the lock text.

## C. New gameplay feature: the Set planner

**What it does.** The Character → Gear tab has a folded "Set planner":
- All ten armour sets appear as chips, with the pieces worn (`2/5`) and the pieces ready in the bag (`+1`).
- The chosen set lists all five pieces, each with a state: **worn**, **in your bag** (Wear), **worn by \<name\>** (Move here) or **missing**, with the monsters that drop it.
- A segmented bar marks the bonus steps, and a line says how many more pieces reach the next one.
- "Wear all N from your bag" appears when two or more pieces are ready.
- A set can be made the person's **goal**. The goal stays on the folded header, for example "Goal: Linen 4/5 · 1 to find".
- The chosen set and the goal are remembered per person on this device.
- The planner shows loading, error (with retry) and empty states.

**Why it helps.** The set line covered only sets already two pieces in. The
planner covers chasing a set from nothing or from one piece: what you own, who
wears it, where the rest drop, and one tap to put the owned pieces on. It
connects the set catalogue, the inventory, the roster and the ordinary equip
commands. It adds no currency, rate, price or migration.

**Server.** `SetSourceCatalog` sends `TierPieces`, the `SetBonusEngine` step
constants, so the client does not hold a second copy of 2/3/5. A test pins the
list to the engine. This is the only server change.

**Files changed:**
- `server/FolkIdle.Server/Engine/SetSourceCatalog.cs` and its test
- `client_web/src/lib/ui/setPlanner.ts`
- `client_web/src/lib/ui/SetPlanner.svelte`
- `client_web/src/lib/ui/regionLock.ts`
- `client_web/src/lib/ui/setSources.ts`
- `client_web/src/routes/Character.svelte`
- `client_web/tests/setPlanner.test.ts`
- `client_web/tests/regionLock.test.ts`
- `client_web/scripts/exercise.mjs`

**Verification:**
- 11 unit tests.
- 9 exercise records on a real seeded fixture, all PASS:
  - every state on one list;
  - the step count;
  - Wear changes the inventory;
  - Move here takes the piece off the other person;
  - the count follows the inventory;
  - the goal summary;
  - the region lock;
  - fit at 320/360/390/1280 for the chips and the piece list.
- The round trip restores persons 2 and 3.

## D. Git

| Branch | HEAD | State |
|---|---|---|
| `integration/rc-candidate-2026-12-16` | `72f2173a` | clean, unchanged this session |
| `feat/endgame-signposts` | this report's commit, on top of `bff6919b` | clean except the untracked `erasure-journal.log` (test artefact, left alone) |

Signposts commits (`0e36c63b..`):

`3057cfa5` `b4cc3ff2` `b9c07e11` `ecfa8553` `dd6c912b` `eb9ccbe0` `455f254b`
`c26c4163` `8ac7b72d` `32a5971a` `8fd559b5` `3e35dd76` `4566cdb0` `6c471eb3`
`951b5236` (2026-12-15), then `b0cfe6e8` `c6c8d400` `a769c75f` (forge copies,
vault keep-all, drop refresh), then this session `6d2874f1` (server
`TierPieces`) and `bff6919b` (planner and equip guards).

A non-destructive `git merge-tree` of signposts into the candidate has **one
conflict**: `Character.svelte`, the set line. The candidate made the set
explanation a visible `set-why` span. Signposts added the scale and the
ownership lists. Keeping both resolves it.

Everything is local only. Nothing was pushed. All 21 worktrees were
preserved, and the 29 uncommitted files in the main checkout were not touched.

## E. Tests (this session, signposts HEAD)

| Check | Result |
|---|---|
| client vitest (full) | **PASS**: 1011 passed, 3 skipped, 0 failed |
| svelte-check ratchet | **PASS**: 4 = baseline |
| `npm run build` | **PASS** (protocol, sprites, ratchet, vite) |
| server: `SetSourceCatalog*`, `SetBonus*` | **PASS**: 11/11 |
| exercise `character` (fresh DB, isolated stack) | 70 PASS, **2 FAIL**, 2 SKIP |
| exercise `forge` | **PASS**: 29/0 |
| exercise `inheritance` (Vault) | **PASS**: 27/0 |
| `check:clipping`, `check:overlap`, `check:touch` | **PASS** |

The 2 FAILs are pre-existing **test fixture / section order** problems, not
product defects. The same two lines failed on 2026-12-08 on another branch in
the same kind of run (`yule_exercise3.log`):
- "a drafted Hearth level is priced": a fresh fixture has 0 craft points.
- "a found pet opens a window": it expects a duplicate that an earlier section grants.

The 2 SKIPs are **fixture**: region 1's boss is not beaten on a fresh seed, so
region-2 gear cannot be worn. One of them is the weapon round trip, which used
to FAIL and leave the fixture unarmed.

**NOT RUN:**
- the full server suite on the signposts HEAD (only a catalogue field changed; targeted tests ran);
- the full `exercise` (daytime rule);
- `check:perf`, `check:safearea`, `smoke:screens`;
- the candidate suites (SHA unchanged).

**GAP:**
- The full-set and owned-helmet browser paths need a fixture that has beaten region 1's boss.
- "Wear all from your bag" is unit-tested only. The fixture setup has one bag piece.
- The full server suite has not run on the signposts branch HEAD this session.

## F. Next steps

1. Consent to the draft PR so GitHub CI runs on `72f2173a`. It is the only release blocker under our control.
2. Make the dev fixture beat region 1's boss in `--seed-dev`, so the two set SKIPs and the weapon round trip run on a fresh DB. Then fix the Hearth and pet section-order FAILs.
3. Rebase or merge signposts onto the candidate once it ships (one trivial conflict), then run the full server suite and the full exercise overnight.
4. Owner decision on F2: pay the compensation only when the refused copy had progress.
5. Planner follow-up: a goal badge on the Character tab for the person whose goal set has a piece in the bag.
