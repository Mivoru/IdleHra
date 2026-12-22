# Work log, night of 2026-12-22

What was done, what was measured, and what waits for the owner. Newest state;
rewritten as work lands.

## Production

**1.158.0 is live** since 2026-12-22 08:57 UTC (main `8a5b6ed0`, app update
`1.0.2514`), after 1.157.0 (`9056644c`, 08:29 UTC). The owner approved both,
the migration `AddMasterworkOffers` and five live bots that morning. Each
time: `smoke:screens` 37 of 37; database backed up before. On the 1.158.0
commit: full exercise 568 of 568 (6 skipped), CI green.

**Five marked bots play on the live server** since 08:59 UTC, for 48 hours,
from the owner's PC: `D:\FolkIdleLiveBots` (`pid.txt`, `run-2026-12-22/`).
Checked: with all five connected, "N online" says 0. To stop them, end the
process. Found on the way and fixed first: the Nav boards and weekly Nav
chests counted test accounts.

## Waiting for the owner

| PR | What | Needs |
|---|---|---|
| #559 | Wiki: which monsters drop each item; set planner: what the next step pays | a yes; no migration |
| #561 | Remove leftovers committed by accident | a yes |

Inside #558: account checks (#549), restart and checkpoint (#550), standing
market orders (#551), skill point balance (#552), upkeep (#553), shorter
CLAUDE.md (#554), true texts and comparisons (#556), painted banners (#557),
and, added directly: a warning when a swap costs a set bonus, affixes on market
listings, "claim and send again" on Expeditions when every ancestor is out, and
a dev-only fix for a false "has been updated" prompt.

## Everything together

2026-12-22 06:20, all waiting branches merged locally without a conflict
(#558, #559, #560, #561, #555): full exercise 569 of 569, 6 skipped; server
suite 2,783 of 2,784, 4 skipped. The one failure was the chat test finding port
8096 taken by the local test server; it passes with the port free.

## Bots

`docs/design/LIVE_BOTS_PLAN.md`: 100 bots cost about 15% of one core. Load is
not the obstacle; fairness to real players is.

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

The two ideas left from that review (item sources, what a set step pays) are in
#559.

## Monster materials

`MONSTER_MATERIALS_REMOVAL_PLAN.md`. Nothing changed. Surprise: ranks 2 to 5 of
Plenty add nothing, because every quantity rounds up to the same number as at
rank 1.
