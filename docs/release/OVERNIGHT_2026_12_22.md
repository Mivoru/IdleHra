# Work log, night of 2026-12-22

What was done, what was measured, and what waits for the owner. Newest state;
rewritten as work lands.

## Production

**1.156.0 is live** since 00:32 UTC (main `80dd0078`, app update `1.0.2476`):
health check 200, `smoke:screens` 37 of 37, no migration. A read-only stability
look follows on 2026-12-22 in the afternoon. Nothing else was deployed.

## Waiting for the owner

| PR | What | Needs |
|---|---|---|
| **#558** | **Candidate 1.157.0**, everything below in one package | a yes to deploy; no migration |
| #555 | Masterwork and Fine Work in the Hearth tree | a yes to the migration `AddMasterworkOffers` (one new table) |
| #559 | Wiki: which monsters drop each item; set planner: what the next step pays | #558 first; no migration |
| #560 | Bots weigh whole sets; Nav's weekly payout retries | #558 first; no migration |
| #561 | Remove leftovers committed by accident | #558 first |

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
