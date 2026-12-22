# Bots 1 to 100 on the live server

Status: the owner approved step 3 (5 bots) on 2026-12-22. Steps 4 and up
still need a clean step 3 and the owner's word.

## Recommendation

Run bots on production only as **openly marked test accounts**, never as
pretend players, and start with 5. A new player who greets "bot 37" and gets
no answer, or loses a boss rank to it, trusts the game less than one who
arrives at a quiet one. What bots are good for live is finding faults that only
appear over real days: resets at midnight, weekly boards, deploys, reconnects.
For balance the dev box stays better, because it runs a week in hours.

## Measured load (dev box, 2026-12-22, real-time speed, Debug build)

| Bots online | Server CPU (of ONE core) | Memory | Tick p99 (budget 100 ms) | Ticks dropped |
|---|---|---|---|---|
| 15 | 3% | 227 MB | 2.2 ms | 0 |
| 45 | 7% | 257 MB | 4.8 ms | 0 |
| 75 | 15% | 298 MB | 6.2 ms | 0 |
| 100 | 11-17% | 311 MB | 8.6-9.2 ms | 0 |

Sign-ins cost more than play: 19-27% while 15 new accounts joined. The run was
nine minutes, with two at 100 bots, on a desktop CPU. It says nothing about a
week of database growth, and the production box has slower cores, so step 1
below measures there again.

## What stands between the bots and a fair game

| Subject | Today | Needed |
|---|---|---|
| Leaderboards, life records, weekly boards | accounts with `IsTest` are left out | nothing |
| Nav boards and the weekly Nav chests | counted test accounts until 1.158.0 | done: left out |
| World boss | bots strike it; no board code reads `IsTest` | leave the strike out for live bots, or exclude `IsTest` from damage ranks and shares |
| "N online" in chat | counted every connection until 1.158.0 | done: `IsTest` left out |
| Market, guilds, chat | bots use none of them | keep it so |
| Marking | `FOLKIDLE_TEST_IDENTITIES` takes exact device ids | list the `--stable-ids` names there, with a random `--prefix`: a guest device id is a password, and this repository is public |
| Sign-in limit | 15 a minute per address | join slowly; never raise the limit |
| Macro detector | may flag regular timing | expected; read the flags, do not exempt the bots |

## Steps

1. **Fixed identities, no boss** - BUILT: `--stable-ids` and
   `--no-world-boss`, so the same 5 accounts return every day.
2. **`IsTest` in the online count and the Nav boards** - BUILT (1.158.0). The
   boss board is untouched: live bots run with `--no-world-boss`.
3. **5 bots for 48 hours**, one persona each, from the owner's PC, with
   `--allow-remote`. Watch tick p99, database size and the penalty log.
4. **25, then 100**, each only after a clean step before it.
5. Stop: end the process. The accounts stay marked and can be erased with the
   normal account deletion.

## Better decisions

The bots cover fights, gear, the forge, skill tree, village, breeding, Delve,
dungeon, Nav, expeditions, commissions and missions. Not covered: market
trading, guilds and Masterwork choices. Since 2026-12-22 a bot also weighs a
whole armour set at once; before, one piece at a time, it could never leave a
full set for a better one.

**On production bots choose gear worse than on the dev box.** The projection
they compare builds with is a dev-only route, so there they fall back to base
power, which ignores affixes and sets. Do not read balance from a live run.
