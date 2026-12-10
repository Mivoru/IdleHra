# F1 Family Chronicle: technical design

**Status:** the design is complete. The first implementation slice
(births, retirements, handovers, backfill, erasure) is built and tested on
this branch. Not merged, not deployed. Sprint 1, 2026-12-10.

**Branch:** `feature/f1-family-chronicle` (worktree `IdleHra-f1`), based
on `proposal/f6-complete-erasure` at `06255c3c`. It is based on F6 so that
the new tables join `AccountErasurePlan` and its guard test from the start.
The consequence: F1 cannot merge before F6.

**F6 relationship, verified 2026-12-10 (owner review of sprint 1).** The
F6 branch tip is `06255c3c` (round 4: the journal must be durable, old tokens
stay out, logs rotate). Round 3 is `c365dff8` (the erasure journal against
restores, late writes closed). `git merge-base --is-ancestor` confirms
`c365dff8` is an ancestor of `06255c3c`, and the F6 tip is an ancestor of this
branch; the F6 worktree has no uncommitted changes. So F1 already contains
every F6 round 3 and round 4 change, and no integration branch was needed.
If F6 gets a further round, this branch must be rebased onto it or merge it,
and section 7's runs repeated.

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

## 2. Data model

### 2.1 The two approaches compared

| | A. Memorial table + deed table | B. One append-only event log |
|---|---|---|
| Append-only | A memorial is written at birth and would have to be *updated* at retirement, or split into two tables | Every fact is a new row. Nothing is updated |
| Idempotency | Two unique keys in two tables | One unique key: `(PlayerId, DedupKey)` |
| Tree query | One table scan | `WHERE PlayerId = @p AND Kind = Birth`: one index range (`IX_..._PlayerId_Kind`) |
| Deleted characters | Both work: neither has a foreign key to `characters` | Same |
| Growth | Same rows, two tables | Same rows, one table |
| Extension | A new deed kind is a new column set or a new table | A new kind is a new enum value, with nullable columns where needed |

**Chosen: B**, with typed columns rather than a JSON payload. The birth
columns are what the tree reads (parents, generation, race, aptitudes), and
typed columns keep that query an index read with no JSON parsing. They also
keep the erasure exact, because there is no free-form payload where personal
data could hide.

The owner's model works with no extra table. **A memorial is the
character's Birth row, plus every later row that names the character**
(Retired today; milestones and deeds later). Identity never changes after
birth (section 1), so the Birth row is complete and is never rewritten.

### 2.2 Table `family_chronicle_events`

| Column | Type | Meaning |
|---|---|---|
| `Id` | bigint, identity | Order of writing |
| `PlayerId` | bigint | The account. The erasure key |
| `Kind` | smallint | `ChronicleEventKind`: 1 Birth, 2 Retired, 3 Handover. Never renumbered |
| `DedupKey` | varchar(96) | `birth:{id}`, `retired:{id}`, `handover:{rebirthCountAfter}`. **Unique per player** |
| `CharacterId` | uuid, null | The subject. **No foreign key**: the row must outlive the character |
| `Life` | int, null | `RebirthCount + 1` when it happened. Null on backfilled rows |
| `OccurredAtEpoch` | bigint | When it happened. 0 = unknown |
| `RecordedAtUtc` | timestamp | When the row was written |
| `IsBackfill` | bool | Written from surviving rows when the chronicle began |
| `Origin` | smallint, null | Birth only: 1 Founder, 2 RaceGrant, 3 BredWithKin, 4 BredWithNewcomer, 0 unknown |
| `Name`, `IsFemale`, `GeneticVector`, `GenerationIndex`, `ParentPaternalId`, `ParentMaternalId`, four aptitudes, `TraitMask`, `IsEpicMutation`, `IsInbred` | Birth only | The identity at birth, copied from the character and lineage rows. The race is the genome's first locus |
| `NewcomerId`, `NewcomerRaceId`, `NewcomerIsFemale`, `NewcomerAptitudeStrength`, `NewcomerAptitudeSkill`, `NewcomerAptitudeEndurance`, `NewcomerAptitudeFortune`, `NewcomerTraitMask`, `NewcomerArrivedAtEpoch` | Birth only, null otherwise | A snapshot of the parent from the Inn, which has no character row, no lineage row and no name, and whose row is deleted at the next rebirth. Every immutable field is copied. `NewcomerId` is a plain value, not a foreign key: it only tells two children of one newcomer from children of two. Not copied: `IsElder` (state that this very birth sets, not identity). The first slice kept only race and sex, which contradicted finding 3 of section 1; the second migration `AddChronicleNewcomerSnapshot` (additive, seven nullable columns) closed that gap |
| `Value` | int, null | Handover: the level the life ended at |

Indexes: unique `(PlayerId, DedupKey)`, and `(PlayerId, Kind)`.

**Personal data.** The names are generated by `FolkNameRegistry`; players
cannot type them. No free text, email, device id or IP is stored. All of it
is player data all the same, and it is erased with the account (section 6).

### 2.3 Growth

About one Birth row per character ever made, one Retired row per culled
member, and one Handover row per rebirth. The heaviest breeder in
production had 114 living members (2026-12-09 snapshot). Even at 50 births
a day, one account adds about 18,000 rows a year, which is small for
PostgreSQL with these two indexes. Measuring rows per bot week is part of
F2.

## 3. Transactions

**Every chronicle row is written into the transaction of the operation it
records, by `Engine.FamilyChronicle`, which only adds to the caller's
context and never saves or commits.** So:
- a rolled-back operation leaves no row (tested: a refused breeding and a
  refused rebirth leave nothing);
- a committed operation cannot lose its row (same commit);
- **no outbox is needed.** Every event in this slice is decided inside a
  single database transaction that already exists. An outbox earns its
  keep only when a fact is decided outside the database (Redis, the tick).
  The tick-side deeds in section 4 are the case to design when they are
  built.

| Event | Written in | Isolation | Replay safety |
|---|---|---|---|
| Founder births | The registration or guest-provisioning transaction (`CharacterGrantEngine.SeedStarterHumanPair`) | That transaction's | Provisioning runs once per account; a re-login provisions nothing (tested) |
| Race-pair births | The codex kill-batch flush (`GrantRacePairAsync`) | That transaction's | Once per `(player, race)`, guarded by `PlayerRaceUnlocks` |
| Bred births (both paths) | `BreedingEngine`, before `SaveChanges` | Serializable, retried whole on a conflict | Each attempt draws a new child id, so only the committed attempt's row exists |
| Retired | `HallOfAncestorsEngine.CullToCapAsync`, **before** `RemoveRange`, inside the rebirth | The rebirth's ReadCommitted transaction with the player row `FOR UPDATE` | Once: the character is gone after it. Also the unique key |
| Handover | `RebirthEngine.RebirthAsync`, after the reset | Same | `expectedRebirthCount` refuses a second run. Also `handover:{n}` is unique (tested: a double submit writes one) |

**Interrupted operations.** An interrupted rebirth or cull rolls back
whole: characters, lineage rows and chronicle rows together. A partial
failure during character deletion cannot leave a Retired row without a
deletion, or the reverse.

**Concurrency.** Two writers that both pass an engine's own checks still
cannot write one fact twice: the database refuses the second row (tested),
and the losing transaction rolls back.

## 4. Event catalogue

| Event | Status | Trigger | Key |
|---|---|---|---|
| Birth | **Built** | The four create paths | `birth:{characterId}` |
| Retired | **Built** | The Hall cull at a rebirth | `retired:{characterId}` |
| Handover | **Built** | A rebirth | `handover:{rebirthCountAfter}` |
| First boss clear | Designed | The codex batch that writes `PlayerRaceUnlocks`; the race arrival is the same fact | `boss:{monsterId}` |
| Wall overcome | Designed | The region-completion write | `wall:{regionId}` |
| Great Works stage | Designed (F5) | `GreatWorksEngine`, on the stage commit | `works:{monumentId}:{stage}` |
| Life record | Designed | `RebirthEngine`, where `BestLifeSecondsTo50/100` improve | `record:{level}:{life}` |
| Aptitude milestone | **Not an event** | Known at birth: a milestone is a property of the Birth row | - |
| New race in the family | **Not an event** | The first Birth row of that race, or the race-pair births | - |
| Head named, heir chosen | F3 | The F3 commands | `head:{life}`, `heir:{life}` |

Rule for every later event: written by the engine that decides it, in its
transaction, with a key that names the fact rather than the attempt.
Ordinary actions (kills, drops, crafts) are not chronicle events.

## 5. Backfill

`FamilyChronicle.BackfillSql`, run by the `AddFamilyChronicle` migration:
- one Birth row per **existing** character, from its character and lineage
  rows, marked `IsBackfill`;
- `Life` is null and `Origin` is 0, because neither was ever stored;
- `OccurredAtEpoch` is `BornAtEpoch`, which is 0 for characters made before
  that column was filled;
- the parent ids are copied as they are. A parent culled before the
  chronicle began is **not** invented: its id appears only in its
  children's rows, and the tree must show it as "an ancestor, not
  recorded" (tested);
- idempotent: `ON CONFLICT DO NOTHING` on the unique key, so a restored
  backup that migrates again adds nothing twice;
- **frozen**: a change to what a backfill writes needs a new migration, not
  an edit of the constant.

**What cannot be reconstructed.** Every character culled before the
migration runs is gone: name, race, aptitudes, the life it lived in. The
only trace is its id in its children's parent columns. The documentation
and the UI must say so rather than imply a complete history.

The migration is additive: one new table, two indexes, the backfill
insert. Nothing existing is altered.

## 6. Erasure (F6)

- `family_chronicle_events` is in `AccountErasurePlan.DeletedByPlayerId`.
  The purge and the journal sweep's late-row pass both delete it by
  `PlayerId`.
- `EveryTableThatNamesAPlayer_HasAnAnswerInTheErasurePlan` reads the live
  schema. It failed in the negative control with the entry removed.
- Tested: an erasure removes the chronicle and spares a neighbour's; a copy
  that reappears without its account row (a late write, a partial restore)
  is removed by the journal sweep.
- A full `pg_restore` of an older dump is covered by F6's own restore test,
  which uses the same plan. The chronicle needs nothing extra.
- **Why F1 is built on F6.** The erasure plan, its guard and the journal
  exist only on `proposal/f6-complete-erasure`. Built on `main`, F1 would
  either have no erasure, or would need F6's changes re-applied and
  re-tested after F6 merges. Built on F6, it carries its erasure from the
  first commit. **The cost: F1 cannot merge before F6.**

## 7. Tests

`FamilyChronicleTests` (real PostgreSQL), **11 test methods** (counted from
the test run, 2026-12-10). The first version of this section said 9 while its
table already listed 10; the 11th is the hero-pair test added with the
newcomer snapshot.

| # | Owner's test list | Test |
|---|---|---|
| 1 | A new character gets exactly one memorial | `ANewAccount_RecordsItsTwoFounders_Once` |
| 2 | A child records both parents | `AChildBredFromKin_RecordsBothParentsAndItsBirthIdentity` |
| 3 | Mixed-race parents; the Inn parent's whole snapshot survives its deletion | `AChildWithANewcomerOfAnotherRace_KeepsTheNewcomersWholeBlood_AfterTheNewcomerIsGone`, `AChildOfTwoHeroes_HasNoNewcomerSnapshot` |
| 4, 5, 6, 11 | Removal and the cull keep memorials; rebirth keeps history; honest backfill | `ARebirthCull_KeepsEveryMemorial_RecordsEachRetirementAndOneHandover` |
| 7, 10 | No duplicates; concurrent attempts | `ADoubleSubmittedRebirth_RecordsOneHandover`, `TheSameFactTwice_IsRefusedByTheDatabase` |
| 8, 9 | Failed operations and rollbacks leave nothing | `ARefusedBreeding_LeavesNoBirth`, `ARefusedRebirth_LeavesNoChronicleRow` |
| 11 | No fabricated history | `TheBackfill_DoesNotInventAParentThatIsAlreadyGone` |
| 12, 13 | Erasure, and a restored copy | `AnErasure_TakesTheChronicle_AndTheSweepTakesARestoredCopy` |

**Negative controls (run 2026-12-10):**
- Retired recording disabled: the cull test, the double-submit test and
  the erasure test failed.
- `family_chronicle_events` removed from the erasure plan: the guard test
  failed.

- Newcomer snapshot dropped (`newcomer: null` at the call site): the
  snapshot test failed, the other 10 passed.

All controls were reverted, and the code was rebuilt.

**Results (after the newcomer snapshot, 2026-12-10 evening):**
- 11/11 `FamilyChronicleTests`;
- every `AccountErasureTests`, `ErasureJournalTests` and
  `ErasedAccountTokenTests` test passes on this branch, including
  `ARestoredBackupFromBeforeTheErasure_DoesNotBringTheAccountBack` and
  `LateWritesAfterTheErasure_AreRemovedByTheNextPass_AndOthersAreUntouched`;
- **433/433** on the related filter (chronicle, erasure, journal, token,
  rebirth, breeding, Hall, registration, dev fixture, lost race, Great
  Works, newcomer, village).

The full suite and `exercise.mjs` on a fresh isolated database are queued
for the night after the RC and F6 runs; their results are recorded in the
sprint record, not here. This targeted result is not a full-suite result.

## 8. Complexity and risks

| Risk | Mitigation |
|---|---|
| A new create or delete path added later skips the chronicle | Section 1's grep is the checklist. A test that compares the count of characters with the count of Birth rows for the dev fixture would catch it (F2) |
| The migration's backfill on a large production table | One `INSERT ... SELECT` over `characters` (hundreds of rows today). Measure on a restored copy before deploy |
| The chronicle is erased for good when F6 runs | Intended: erasure overrides "never forget" (owner, 2026-12-10) |
| The frozen backfill constant is edited later | The `// Modul` comment on it. A later change needs a new migration |
| F1 waits for F6 | Accepted. Built on the F6 branch for that reason |

**Size:** S-M as built (one table, one writer, five call sites, eleven
tests).

**Next (F2):**
- a read endpoint for the tree;
- the Family tab, with filters (generation, race, branch), folding, name
  search and paged loading for 26+ generations (owner's condition C);
- a "not recorded" node for unknown parents;
- the first two deeds (first boss clear, Great Works stage).
