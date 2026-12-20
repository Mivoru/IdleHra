# Blood goals: sprint proposal (for owner approval)

Written 2026-12-20, after 1.153.0 was deployed and verified (see
`POST_153_GAMEPLAY_PROGRESS_REPORT.md`, B.6).

**Revision 2 (2026-12-20), after the owner's review.** The owner approved the
sprint with corrections: races are OUT of this sprint (their rules need their
own measurement); the collection is the 14 traits and the epic form; the
wording is "known to your family tree"; "we do not have it" and "the server
has not told us yet" are distinct states. Approval covers implementation only:
no merge, deploy, migration or production change without a separate
approval. The five guest accounts from the 1.153.0 probe stay as they are.

## 1. What the player gets

Breeding is the veterans' main system, and its vertical climb ends at
50/50/50/50 by design. After that the bloodline gives no goal. The traits a
family has carried are not visible as a whole, and nothing says how a missing
trait could be bred. Blood goals applies the Set planner pattern (goal, plan,
the place to act) to the bloodline:

1. **Blood collection.** A "Blood" view in the existing Family tab lists the
   14 heritable traits and the epic form. Each one a member of the family tree
   has carried is shown filled; the others are silhouettes. The screen says
   "known to your family tree", never "ever in your family": members born
   before the chronicle began are not in the tree. Races are not part of
   this sprint.
2. **How to get it.** Each trait the family has not carried yet gets one line
   naming its sources: a carrying parent, a mutation at the Breeding Grounds,
   an epic child (Rare and Legendary), a newcomer at the Inn (Common and Rare;
   Legendary from Inn level 6). The line names sources only, never
   percentages.
3. **One blood goal.** The player marks one trait as the goal. Flaws are shown
   as warnings and can never be a goal.
4. **Breeding uses the goal.** The partner lists mark the living members who
   carry the goal trait. When a pair is chosen, the goal trait's row in the
   server's existing odds preview (`BreedingPreview.TraitOdds`, shown by
   `ChildPreview.svelte`) is highlighted.

## 2. What does not change (economy guarantee)

- No change to trait odds, pass rates, mutation weights, newcomer pools, Inn
  rules, epic chances, rewards, gold, XP, prices or unlocks.
- No reward for completing the collection or reaching a goal.
- The goal only highlights what the existing Breeding screen already offers.
  It cannot make a trait more likely.
- The client computes no odds. The only odds shown are the server preview's.

If any part of this turns out to need an economy or progression change, it is
dropped from the slice and brought back to the owner as a separate question.

## 3. Design

### 3.1 Server (small, read-only, additive)

| Change | Where | Why |
|---|---|---|
| `CarriedTraitMask` (OR of every family MEMBER's `TraitMask`) and `CarriedEpic` (any member with `IsEpicMutation`) on `SummaryView` | `Engine/FamilyTree.cs` (`Summary`); route `/api/v1/family/summary` in `NetworkBroadcastSystem.Family.cs` | The client would otherwise page through `/api/v1/family/members` (50 per page, max 100); a veteran family has hundreds of members. Inn newcomers are not counted: they appear in the tree as a child's parent but never joined the family |
| `TraitSources` on the same `SummaryView`: per trait, whether it can come from a carrying parent, a mutation, an epic child, an Inn newcomer (with the minimum Inn level), or a related pair | `BreedingTraits` (new `SourcesOf`, built from the same named weight constants `Inherit` and `RollNewcomerTrait` use) | The "how to get it" line must come from the server's rules. A client table saying "Legendary needs Inn 6" would be a second copy of `BreedingTraits`. Kept on the summary route so the sprint extends one existing read-only route only |

- No migration, no database write, no packet change (`protocol.generated.ts`
  stays as it is).
- An older client ignores the new fields. A newer client facing an older
  server finds them missing and shows "not known yet", never "none".
- "Carried" means known to the family tree. Ancestors older than the
  chronicle can be missing, so the screen says "known to your family tree",
  not "ever".
- Server tests: the mask aggregation (members + newcomers, Flaw bits at 16+,
  empty family), `CarriedEpic`, the source flags against `BreedingTraits`'
  own constants (a guard test, so the two cannot drift).

### 3.2 Client

- `lib/ui/bloodGoal.ts`: carried set from the mask (53-bit arithmetic via
  the existing `traitBitsOf`, not `&`), silhouettes, the source line built
  from the server's flags, the goal per account.
- Goal storage: this device's `localStorage`, per account, the same as the
  set goal (`setGoal.ts`). Recommended, because server storage would need a
  migration. The cost: the goal does not follow the player to another device.
- `Blood` section in the Family tab; marks on the Breeding partner lists;
  highlighted goal row in `ChildPreview` (`Breeding.svelte:588`).
- Trait names come from the catalogue, never written into the client (an
  existing test enforces this).
- Release notes entry; client version **1.154.0** (main is 1.153.0 now).

### 3.3 Tests and verification

- Unit (vitest): carried set, silhouettes, source line, goal per account,
  which members are marked, "not known yet" on an older server.
- Server (xunit): as in 3.1.
- `exercise.mjs`: a round-trip step. It opens the collection, marks a goal,
  checks the marks on Breeding and the highlighted preview row, reloads,
  and clears the goal. It restores what it touched.
- Geometry at 320/360/390/1440: clipping, overlap, touch, keyboard.
- Full `exercise` and the server suite on the exact PR head, on a fresh
  database (overnight, as for 1.153.0).
- The dev fixture: check that its family actually carries some traits and
  lacks others. If it does not, extend `DevFixtureInvariantTests` rather than
  accept an empty screen ("if a screen looks empty, suspect the fixture").

## 4. Plan

| Step | Content | Gate |
|---|---|---|
| 0 | Owner approves this proposal and the decisions in section 5 | owner |
| 1 | Branch `feat/blood-goals` from main `ece8d10b` | - |
| 2 | Server fields and tests | suite green |
| 3 | Client collection, source line, goal | unit tests green |
| 4 | Breeding marks and preview highlight | unit tests green |
| 5 | `exercise` step, geometry, release notes, 1.154.0 | browser checks green |
| 6 | One PR with a report; CI green | - |
| 7 | Merge | **owner** |
| 8 | Deploy (this one includes a server change) with backup, t0 and t30 checks, 24-hour check | **owner** |

Expected size: one working session for steps 1-6, plus one overnight run.

## 5. Decisions for the owner

| # | Question | Recommendation | Alternative |
|---|---|---|---|
| D1 | Where the goal is stored | DECIDED by the owner: this device, per account (keyed by the account id in the session token), one goal, survives a reload, can be cleared | - |
| D2 | What the collection covers | DECIDED by the owner: the 14 traits and the epic form; races later | - |
| D3 | Source line for the newcomer route | DECIDED by the owner: state the rule ("Inn level 6+" for a Legendary), from the server | - |
| D4 | Release shape | DECIDED by the owner: its own release, 1.154.0, server + client | - |

## 6. Risks

- **The server changes.** Unlike 1.153.0, this deploy replaces server code.
  The change is a read-only route field, so a failure would show as a wrong
  collection, not lost data. The usual backup and checks apply.
- **"Carried" can under-count** old ancestors. The wording covers it; no
  back-fill is proposed.
- **The fixture may not exercise the screen.** Covered by the fixture check
  in 3.3.
- **Scope creep toward rewards.** Out of scope by section 2.
