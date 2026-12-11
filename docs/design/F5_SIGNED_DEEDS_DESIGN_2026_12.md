# F5: Great Works and new blood, signed in the chronicle (2026-12-11)

Slice F5 of `FAMILY_DESIGN_SPEC_2026_12.md` (section 5.7, size S, no
balance change). Owner brief of 2026-12-11: tie the Inn and the Great
Works to the family's history, without automatic bonuses.

## 1. What changes

Two new chronicle rows, written in the engine that decides the event, in
the same transaction (the F1 rule). Both are signed with the Head of the
life in which they happened. Neither pays anything.

| Kind | Written when | Row |
|---|---|---|
| `GreatWorkStage` = 6 | A Great Works stage is built (`GreatWorksEngine.DepositCoreAsync`, the deposit that finishes it) | `CharacterId` = the Head; `Value` = region × 10 + stage; key `work:{region}:{stage}` |
| `NewBlood` = 7 | A race is unlocked by its first boss kill (`CodexEngine`, beside the `PlayerRaceUnlocks` insert) | `CharacterId` = the Head; `Value` = race id; key `blood:{race}` |

The Head is `HeadCharacterId`, or the founder when none is named (the F3
rule). Both keys are unique per account, so a stage restored and rebuilt by
a dev tool, or a replayed unlock, cannot sign twice (`ON CONFLICT DO
NOTHING` for the Great Works insert, which runs as raw SQL).

## 2. Where the player sees it

- **History tab** (F4): a new filter "Deeds", and the two kinds in
  "Everything". Wording:
  - "The Spirit Oak's second stage, the Roots, was raised in the life of
    Áed." (Head named; stage name from `GreatWorksRegistry.StageNames`.)
  - "Draugr blood came to the valley in the life of Úna, after the first
    Bone Warden fell." (The monster from `PlayerRaceUnlocks.UnlockedByMonsterId`,
    read at view time; the race-grant births that follow already say who
    joined.)
- **Great Works panel**: each built stage shows who it was raised under
  ("raised under Áed, life 3"), or "before the chronicle" for stages built
  before F5. Read from the chronicle, one query per view.

## 3. Not in F5

- The Shrine's enshrined ancestors: an economy decision (masterplan P2-9).
- Boss first clears and walls as deeds of their own: the race unlock is
  already the first-clear moment for the regions that carry a race; the
  rest waits for the owner (spec 5.5).
- No backfill: stages and unlocks that happened before F5 carry no row.
  The panel says so instead of guessing.

## 4. Tests

- A deposit that finishes a stage writes one row signed with the named
  Head, in the same commit; a deposit that does not finish writes none; a
  stage rebuilt after a dev restore does not sign twice.
- An unlock writes one NewBlood row signed with the founder when no Head is
  named; a second kill of the same boss writes nothing.
- The view: filter "deeds", the wording, the monster name.
- Erasure: the chronicle table is already in the erasure plan (F1).
