# Work log, night of 2026-12-22

What was done, what was measured, and what waits for the owner. Newest state;
rewritten as work lands.

## Night of 2026-12-23

**1.160.0 is live** (main `034e3025`, app update `1.0.2536`). Nothing below is
deployed. No migration in any of them. Merge in this order:

| PR | Version | What |
|---|---|---|
| #566 | 1.161.0 | first-win verdict, gear advice on Combat |
| #568 | 1.162.0 | phone layout |
| #569 | 1.163.0 | bots visible with a BOT label |
| #570 | 1.164.0 | weight and motion in the fight |
| #571 | 1.165.0 | quieter panels |
| #572 | 1.166.0 | the boss card says what your gear is missing |
| #573 | 1.167.0 | what a piece does to your fight |
| #574 | 1.168.0 | screens lead to each other |
| #567 | none | bot fixes, by itself |

CI: one failure on #572 was a loot test that read a batch half written. It was
run again; the test is repaired in #574.

Decisions that wait: `docs/roadmap/FOLKIDLE_COMPLETE_SYSTEM_ROADMAP.md`.

The rest of this file is the state of the day before.

## Production

**1.159.0 is live** since 2026-12-22 about 10:42 UTC (main `79d94178`, app
update `1.0.2523`), after 1.157.0 (08:29 UTC) and 1.158.0 (08:57 UTC, the
migration `AddMasterworkOffers`). The owner approved each one. Each time:
`smoke:screens` 37 of 37; database backed up before.

**Stability, 14:50 UTC, four hours after the last deploy:** health check 200,
all four containers up, no request error in the app log, app 249 MB and 8% of
a core, disk 13% used.

**Five marked bots play on the live server** from the owner's PC:
`D:\FolkIdleLiveBots` (`pid.txt`, newest `run-*` folder). They do not count in
"N online" or on the boards. To stop them, end the process. Faults found by
watching them, all fixed: three hours of food fished at level 1; a trip that
did not see its own catch; a boss never tried because the larder was small;
region 2 never fought because region 1 pays more XP.

**What the bots say about the game, for the owner:** every region 1 monster
pays the same XP for each point of health (0.200), so a stronger one is hardly
faster XP. **Region 2 pays less than region 1** (0.147), so the "best" badge on
Combat, which reads XP alone, points a level 26 character back at region 1,
while the region 2 boss needs region 2 gear, which comes mostly from there. Measured live
at level 25: Horned Rabbit 382k XP/h, best region 2 monster 264k. The bots
followed that advice for 3.5 hours without one region 2 fight. Before a first boss win the Combat screen says only "food lasts
~20 min, then it dies"; it does not say that this is enough to win once.

## Waiting for the owner

| PR | What | Needs |
|---|---|---|
| #564 | 1.160.0: the game's own lettering, larger small text | a yes to deploy; no migration |
| #565 | Bot fixes | a yes to merge; nothing to deploy |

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
