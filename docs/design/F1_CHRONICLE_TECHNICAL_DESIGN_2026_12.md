# F1 Family Chronicle: technical design (DRAFT, part 1 of the lifecycle map)

**Status:** work in progress. Started 2026-12-10 in sprint 1, and
interrupted by a usage limit. Only the lifecycle map below is complete
enough to rely on. The data model, the transaction design, the event
catalogue, the backfill, the erasure integration and the test plan are
NOT written yet.

**Branch:** `feature/f1-family-chronicle` (worktree `IdleHra-f1`), based
on `proposal/f6-complete-erasure` at `06255c3c`. It is based on F6 so that
the new tables join `AccountErasurePlan` and its guard test from the start.
The consequence: F1 cannot merge before F6.

## 1. Character lifecycle (traced in code, 2026-12-10)

### Create paths

| Path | Engine | Transaction | Retry and duplicates | Facts known at that moment |
|---|---|---|---|---|
| Registration and guest login: the founder pair | `AuthenticationEngine.cs:597, 862` calls `CharacterGrantEngine.SeedStarterHumanPair` | Inside the registration transaction | Runs once, when the account row is created | 2 Humans; the male's id is the `PlayerGuid`. Generation 0, no parents, starting aptitudes |
| A race unlock: the race pair | `CodexEngine` (the kill batch, about line 480) calls `GrantRacePairAsync` | The codex kill-batch flush | Guarded by `alreadyUnlockedSet` and the `PlayerRaceUnlocks` row | 2 adults of the race; generation 0; no parents |
| Hero × hero breeding | `BreedingEngine.ExecuteBreedingAsync` (lines 123-318) | Serializable. `SaveChanges` and `Commit` at 317-318. Retried on a transient conflict | A retry re-runs the whole transaction. A new `Guid.NewGuid()` child id is drawn on each attempt, so only the committed attempt exists | Both parents' ids; generation = deeper parent + 1; genome, traits, aptitudes, epic mark, inbred flag; `BornAtEpoch` |
| Hero × newcomer breeding | `BreedingEngine.BreedHeroVillagerOnceAsync` (389-575) | Serializable, `RetryAsync` | As above | **Only the hero parent's id is stored** (lines 557-563). The newcomer is a `village_newcomers` row (long id; race, sex, aptitudes, traits; **no name**), and every rebirth deletes it |
| The dev fixture | `DevFixtureSeeder` | `--seed-dev` | Idempotent seeder | Not player data in production |

**Identity is fixed at birth.** No code writes `Name`, `IsFemale`,
`GeneticVector` (which holds the race locus), the aptitudes or
`TraitMask` after creation (grep 2026-12-10). So a birth record is a
complete identity snapshot. Later events add facts; they never correct
the birth.

### Delete paths

| Path | Where | Transaction | Note |
|---|---|---|---|
| **The Hall cull** | `HallOfAncestorsEngine.CullToCapAsync` (302-371), called only by `SeasonalRotationEngine.ResetPlayersAsync` (line 432), which only `RebirthEngine.RebirthAsync` calls (line 343) | The rebirth's ReadCommitted transaction, with the player row locked `FOR UPDATE`. Idempotent by `expectedRebirthCount` | Deletes the character **and** its lineage row. Survivors keep a culled parent's id in their own parent columns (by design) |
| Account erasure | `CompliancePurgeEngine` (F6), including a raw `DELETE FROM character_lineage_registry` (line 269) | The purge transaction | The chronicle must be erased here as well |
| Dev fixture main-slot replace | `DevFixtureSeeder.cs:560` | Seeder | Dev only |

No other path deletes characters or lineage rows (grep for `Remove`,
`RemoveRange`, raw `DELETE` and `ExecuteDelete`, 2026-12-10). The global
seasonal rollover no longer resets players: `ExecuteEraCheckAsync` only
ensures that an era row exists.

### Consequences for the design (first findings)

1. **Births** can be recorded in the same transaction as the character
   insert in all four create paths. A transaction retry draws a new child
   id, so keying the birth event on the character id is idempotent.
2. **Retirements** happen only in the cull, inside the rebirth
   transaction. A retirement event keyed on (character id, "retired") and
   written before `RemoveRange` in the same transaction is atomic with the
   deletion. The rebirth's `expectedRebirthCount` check already prevents a
   second run.
3. **A newcomer parent has no stable identity.** Its row dies at the next
   rebirth, and it has no name. A birth event should copy the newcomer's
   race, sex, aptitudes and traits into the event as a snapshot. A new
   `ParentNewcomerId` column would dangle.
4. **Backfill** can read every live character and lineage row. A culled
   parent's id survives in its children's parent columns, so a backfilled
   tree can show "an ancestor, no longer recorded" at those ids. Nothing
   else about such a parent can be recovered, and the backfill must not
   pretend otherwise.

## 2. Still to write

Sections 2-8 are not written yet:
- the data model;
- the transaction design;
- the event catalogue;
- the backfill;
- the erasure integration;
- the test plan;
- the risks.

The owner's preferred model is events: birth, milestones and leaving the
active roster, each as its own record, with the profile built from them.
The finding above, that identity is fixed at birth, supports it.
