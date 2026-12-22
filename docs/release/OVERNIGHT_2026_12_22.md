# Work log, night of 2026-12-22

What was done, what was measured, and what waits for the owner. Newest state;
rewritten as work lands.

## Pull requests

| PR | What | State |
|---|---|---|
| #548 | 222 sprites cut again, titles in the Wardrobe, no title cut short (1.156.0) | deploy approved by the owner |
| #549 | Account checks | waits for approval to deploy |
| #550 | A restart no longer pays played hours twice or drops earned points | waits for approval to deploy |
| this one | Texts that were false or missing, comparisons in Chest and Market | waits for approval to deploy |

## New player (fresh guest, 390 px, 14 minutes, isolated server)

| Seen | Truth | Now |
|---|---|---|
| "dies within the hour" under the Field Mouse it was beating | food lasts 178 s, then the starting order sends it fishing, alive (observed at 183 s) | "food lasts ~3 min, then goes fishing" |
| The event's full-screen text two seconds after the first weapon | it covered the first fight and the open weapon sheet | waits for level 2 |
| "Until 4. ledna" on an English screen | dates followed the device | dates follow the UI language |
| "dies in the first fight" with an empty larder and bare hands | true, measured before at 29 s | unchanged |

## Equipment, bosses, pets

Fixed: first-win prize named on the boss and victory cards; comparison and the
reason a piece cannot be worn in the Chest detail; the same plus region on
Market listings; seven Wiki statements that disagreed with the server; the
Chronicle pet in the Wiki list.

Left, by value:

1. A set bonus lost by a swap is not mentioned anywhere (S).
2. Market listings do not show affixes; needs a read-only REST field (M).
3. The set planner does not say what the next step gives (M).
4. The Wiki item list does not say where an item drops (M).

## Monster materials

`MONSTER_MATERIALS_REMOVAL_PLAN.md`. Nothing changed. Surprise: ranks 2 to 5 of
Plenty add nothing, because every quantity rounds up to the same number as at
rank 1.
