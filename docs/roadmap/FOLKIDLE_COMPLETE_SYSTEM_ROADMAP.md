# System map and roadmap

Written 2026-12-23. A short map, not a catalogue: what the main path of the
game is, where it was broken, what is promised but does nothing, and the order
of work. A statement about code was checked in the code on that date. Items
found by reading but not checked again are marked *(unchecked)*.

## The main path

Fight, find gear, wear or improve it, beat the region boss, open the next
region. Everything else feeds it or gives a reason to stay after it.

| Step | Screen | Leads on to | State |
|---|---|---|---|
| Choose a fight | Combat | best XP, best gear | first-win verdict and gear advice in #566 |
| Get a piece | loot card, Chest | wear, sell, reroll | what it does to the fight in #573 and #574 |
| Know if it is better | Character picker | wear | server projection in #573; before, base stats only |
| Find another one | Chest, Wiki, set planner | the monster | links in #574 |
| Improve it | Forge | Village when too small | link in #574 |
| Know what a boss needs | the boss card | gear, Forge, Village, best monster | checklist in #572 |
| Win | Combat | next region | works |

Already in the game, so connect them and do not build them again: the bestiary
(Codex), the goals journal (Book of Deeds and "Do this next"), saved builds,
the set planner, records.

## Promised, but does nothing

Each needs a decision, because each repair changes what players get or lose.

1. **Logistics achievement: "up to +15% gathering speed".** The bonus is saved
   and loaded, and no code reads it. Apply it, or change the text.
2. **Guild gifts to "Depot" and "Chain" are always refused.** The client sends
   item catalogue ids; the server knows only six old material ids. "Treasury"
   works. Recommended: hide the two until Guild Wars returns. Repairing them
   would start taking materials for a feature that is hidden.
3. **Inn: faster growing up of children.** Nothing ever starts the timer it
   shortens.
4. **Forge level 1.** A fusion's result is at least rarity 2 and the Forge must
   be at least that level, so level 1 cannot fuse anything. Say so on the
   building, or start the Forge at 2.
5. **Melee, ranged and magic weapons fight the same.** The three damage affixes
   add to one number, and two of them no longer roll. This is a design choice
   to confirm, not a fault to repair quietly.
6. **17 catalogue materials with no source or use** *(unchecked)*.
7. **Ranks 2 to 5 of Plenty add nothing.** See
   `docs/release/MONSTER_MATERIALS_REMOVAL_PLAN.md`.

## Dead ends still open

| Where | Missing | Size | Risk |
|---|---|---|---|
| Market | filter "better for this character" and by set | medium | asks the server about many rows; bound it as the picker is |
| Market listing | what the piece does to the fight | medium | the preview answers for owned pieces only |
| Recipe or upgrade cost | where a material comes from | medium | low |
| Daily reward, unused world boss strike | a dot like the one Expeditions has now | small | too many dots stop meaning anything |
| Race collection | how a race is unlocked | small | low |
| Set planner to Market | open the listing of a missing piece | small | low |

## Order

1. Merge and release the open stack (below). Nothing else should be stacked on
   it first: nine dependent changes are already hard to review.
2. Decide the seven items above.
3. The Market: set filter, then the fight comparison.
4. Moments: region unlocked, set completed. A short picture and a sound; both
   already exist for a boss win and a pet, so reuse those.
5. Material sources on recipes and upgrade costs.
6. The path of a new player from level 1 to the first boss, measured with a
   beginner bot on an isolated server.

How each is tested: a round trip in `exercise`, a unit test for each rule, and
a look at 390 px. Numbers in the economy need a measurement and a yes first.

## Rejected

- One "combat power" number. The projection of a named fight answers the
  question better, and a second formula would drift from the server's.
- A new screen for boss preparation. The boss card is where the question is
  asked.
- More video backgrounds. They cost download size on phones, and the open
  problems are in finding the way, not in pictures.
- A full catalogue of all systems. The code and
  `docs/architecture/CURRENT_IMPLEMENTATION_STATE.md` already hold it.
