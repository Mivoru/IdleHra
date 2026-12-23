# Build Manager: a proposal

Status: **steps 1 and 2 are built, without the projected fight in the preview: no player endpoint projects one for other attributes. Step 3 is a proposal.** Written 2026-12-23 against `main` at `d034580e`.

As built, step 2 differs from the text below in three places. The gear belongs
to a *place* on the roster, not a person, because gear stays with the place when
a successor takes it. An empty slot in the build leaves what is worn alone. Up
to two pets are saved, and each moves in its own step after the gear. The
migration adds three columns (`GearItems`, `PetIds`, `GearPosition`), and a
build saved before it holds no gear until it is saved again. The warning before
salvage and fusion is not built.

## What exists

A player can keep three saved builds (`BuildPresetEngine`, `BuildPresetsPanel.svelte`).

| Part of a build | Saved | Applied by "Use" | Can be bound to an activity |
|---|---|---|---|
| Combat half of the skill tree, with its keystone | yes | yes, free | world boss, dungeon |
| Four attributes | yes | yes, by the ordinary respec | no |
| Worn gear (8 combat slots) | yes | yes | no |
| Pets | yes | yes | no |
| Potion shelf | no | no | no |

The set planner (`setPlanner.ts`) already knows which owned pieces make a set,
and the boss card (`bossPrep.ts`) which of them are fit for the next boss.
Neither can remember a choice.

## The problem

The right build changes with the job: farming wants attack, a boss's first
clear wants to survive ([PROGRESSION_GRAPH](PROGRESSION_GRAPH.md), section 4).
Going from one to the other means a respec, up to eight separate equips and a
pet change, then the same back. So players keep one build and read the boss as
a gear wall.

## The proposal

**Extend the three saved builds. No new screen, no fourth list.**

1. *Save* also records the ids of the eight worn pieces and the active pet.
2. *Use* shows what will change before it does: pieces on and off, attributes,
   tree, and the projected result against the current fight. One press applies it.
3. A piece that was sold, fused away, locked in the Market or worn by another
   character is named and skipped. The rest still applies.
4. The boss card offers a saved build when the projection says it wins and the
   current one does not. It never switches by itself.

Tools, potions and larder stay out: they are used up or belong to other jobs.

## Rules it must keep

- One server call does the gear change in one transaction, through the checks
  `EquipmentSlotEngine.EquipItemAsync` makes today. Eight client commands in a
  row could stop halfway and leave half a set.
- Saved item ids are a wish, never a claim: ownership is checked on use.
- A saved build does not lock its items. Salvage and fusion warn when a piece
  belongs to a build; that is a text, not a rule.
- No numbers change. Everything it does can be done by hand today.

## Cost

| Step | Content | Size |
|---|---|---|
| 1 | Preview of "Use" for the two parts saved today | small, client only |
| 2 | Save and apply gear and pet | medium; one additive migration (two columns on the saved build) |
| 3 | Boss card suggests a saved build | small, after step 2 |

Each step is useful alone. Step 2 needs a server test for a missing, listed and
elsewhere-worn piece, and an `exercise` check that puts the old build back.

## Left out on purpose

- **Automatic switching per activity for gear.** The bound tree works because
  the dungeon and the world boss resolve on a copy. Worn gear is one state
  shared by every fight, so binding it would mean two truths.
- **More than three slots.** Nothing shows that three are too few.
- **Sharing builds.** No demand seen.

## Decision for the owner

Build steps 1 to 3 in that order, or stop after step 1? The recommendation is
all three: step 2 is where the eight clicks go away.
