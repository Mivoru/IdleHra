# F3: the Head of the household and the heir (design, 2026-12-11)

Slice F3 of `FAMILY_DESIGN_SPEC_2026_12.md` (section 5.1). It builds on F1
(the chronicle, `FamilyChronicle`) and F2 (the family graph, `FamilyTree`).
Branch `feature/f3-head-heir`, based on `rebase/rc12-gate` `4caab739`.

## 1. What the player gets

- One character is the **Head of the household**. A new account's Head is
  its founder, silently, until the player names someone else.
- The player may name an **heir**. At the next rebirth (the handover) the
  heir becomes the Head of the new life.
- A **Household** tab under Bloodline shows the Head and the heir side by
  side: age, generation, race, sex, aptitudes, traits, marks, how the two
  are related, and what the handover will do. Below them, every living
  member with the reason each can or cannot take either role. Below that,
  the history: every Head and heir named, every handover, by life.

## 2. Rules

| # | Rule | Why |
|---|---|---|
| R1 | The Head and the heir give **no combat, XP, loot or economy bonus**. | Spec decision 2 (owner: yes). No balance work. |
| R2 | Head or heir: a living member of the family (a character row of this account), **Adult or older** (`AgePhase >= 1`), of a race the account has unlocked (Human, or a `PlayerRaceUnlocks` row). | Owner rule for the heir, 2026-12-11. The same rule for the Head: a child as Head of a household reads as a bug, and the founder qualifies. |
| R3 | The heir is not the Head. | A handover to oneself changes nothing. |
| R4 | **No limit on how often the Head changes.** Every change is a chronicle row, so the history is honest instead of limited. | Owner, 2026-12-11: no arbitrary limit without a design and a measurement. The spec's "once a day" stays *to decide*: with R1 there is nothing to exploit. |
| R5 | The Head and the heir are **never culled**. The Hall cull ranks them right after the founder and guarantees them a place, as it guarantees the founder. Ageing never removes anybody (as today). | Owner rule; spec 5.1. |
| R6 | At the handover the cull protects the Head *and* the heir as they stood before it, then the heir becomes the Head and the heir is cleared. The retiring Head is not marked automatically; the chronicle keeps them whatever happens later. | The handover must not cull the person it honours. Marking someone without asking would change a choice the player makes in the Hall. |
| R7 | At the handover, an heir who no longer qualifies (R2) is **not** promoted. The Head stays, the heir is cleared, and the chronicle row says why. The rebirth preview warns before the player confirms. | A rule broken between the choice and the rebirth must not crash or silently pick someone. |
| R8 | A Head whose row is gone (only the dev fixture can do that today) falls back to the founder; an heir whose row is gone reads as "no heir". Reads never write. | One safe answer for an impossible-today state. |

What can make an heir stop qualifying, today: being named Head (R3, the heir
is cleared in the same transaction), a race unlock that is missing (no
code path removes one, but the rule is checked), the row gone (fixture
only). Age cannot: phases only go up, and a rebirth resets everyone to
Adult, never to Child.

## 3. Data

Two nullable columns on `PlayerRecords`, additive:

- `HeadCharacterId uuid NULL` (null = the founder, `PlayerGuid`);
- `HeirCharacterId uuid NULL`.

No backfill: null already means "the founder, no heir", which is today's
truth for every account. `PlayerRecords` is erased whole by F6, so the
erasure plan needs no new entry. The checkpoint loads the row fresh and
assigns named properties only, so it cannot overwrite the two columns.

Chronicle (F1 table, no schema change), two new kinds:

| Kind | `CharacterId` | `Value` | Key |
|---|---|---|---|
| `HeadNamed = 4` | the new Head | 1 named by the player, 2 by the handover | `head:{life}:{n}` |
| `HeirNamed = 5` | the heir, named or cleared (so the history can say who) | 1 named, 3 cleared: no longer qualified, 4 cleared: became Head, 5 cleared by the player | `heir:{life}:{n}` |

`n` counts that kind's rows in the life, read under the player row lock, so
it is the fact's position, not an attempt's; a lost race fails on the
unique key and rolls back. The `Handover` row (F1) now also carries the
retiring Head in `CharacterId`, so the history can say whose life ended.

## 4. Kinship

`FamilyKinship.Between(graph, a, b)` over F2's graph (Birth rows, so it sees
culled ancestors): breadth-first up from both, the shared ancestor with the
smallest `up + down`. The answer is structural (`up`, `down`, `half`,
`coParents`), and the client words it: parent, child, grandparent,
grandchild, n-times great-, sibling, half-sibling, aunt or uncle, niece or
nephew, cousin (degree, removed), "parents of a child together", or "no
recorded blood relation" (founder pairs, race pairs, and anyone whose
shared ancestor was culled before the chronicle began, which the client
says).

## 5. Wire

REST, like F2 (no WebSocket packet change, nothing generated):

- `GET /api/v1/family/household`: life, Head (and whether it is the
  founder by default), heir and its state, the members with both
  eligibility answers and their reasons, kinship to the Head, lives each
  has led, and the history.
- `POST /api/v1/family/head` `{ "characterId": "..." }`
- `POST /api/v1/family/heir` `{ "characterId": "..." | null }`

Both writes: Serializable, the player row `FOR UPDATE` (the lock the rebirth
takes, so a handover and a change cannot interleave), checks R2/R3, writes
the column and the chronicle row together. 200 with the new household, 409
with a reason code, 404 for a member of another account (as F2).

The rebirth preview gains `HandoverHeir` (name), `HandoverHeirProblem`
(reason code, when R7 will apply) and `HeadName`.

## 6. Tests

Server (Postgres, like F1): naming a Head writes the column and one row;
a child, a locked race, another account's member and the heir-equals-Head
are refused with their codes and write nothing; naming the heir as Head
clears the heir in the same transaction; the cull keeps Head and heir over
higher-ranked marked members with no slots bought; a rebirth promotes the
heir, records Handover (with the retiring Head) and `HeadNamed` value 2,
and keeps the retiring Head through that cull; a rebirth whose heir lost
its race unlock keeps the Head and records `HeirNamed` value 3; a double
submit writes one row; the household route refuses other accounts; kinship
cases on a hand-built graph.

Client: vitest for the kinship wording; `exercise.mjs` names a Head and an
heir through the UI, sees the history move, and restores both.

## 7. Not in F3

Signed deeds for boss clears, walls and Great Works (F1 designs them;
none is written yet, so there is nothing to sign). Hearth roles (F7), the
Shrine (F9), rebirth option B (F8). The Bloodline restructure (F4) will
move this tab, not rewrite it.
