# Race collection: production measurement, 2026-12-20

Owner-approved, run once on 2026-12-20 against the production database:
the four aggregate queries prepared for PR #543, inside
`BEGIN TRANSACTION READ ONLY` with `default_transaction_read_only=on` and
ending in `ROLLBACK` (`transaction_read_only` read back `on`). No other
query ran. Only counts left the database: no player id, name or row.

## Results

**Q1. Accounts that unlocked each race** (Human needs no unlock row).

| Race | Accounts |
|---|---|
| 2 Fairy (Vila) | 5 |
| 3 Draugr | 4 |
| 4 Leshy (Kobold) | 4 |
| 5 Vodyanoy (Vodnik) | 4 |
| 6 Bies (Moosleute) | 3 |

**Q2. Characters per race** (the race byte of the genome, over every
character with a lineage row).

| Race | Characters |
|---|---|
| 1 Human | 198 |
| 2 Fairy | 39 |
| 3 Draugr | 86 |
| 4 Leshy | 13 |
| 5 Vodyanoy | 10 |
| 6 Bies | 18 |

**Q3. Accounts by the number of distinct races they hold.**

| Races held | Accounts |
|---|---|
| 1 | 90 |
| 2 | 1 |
| 3 | 1 |
| 4 | 1 |
| 5 | 1 |
| 6 | 1 |

**Q4. Accounts that unlocked a race but hold nobody of it.**

| Race | Accounts |
|---|---|
| 3 Draugr | 1 |
| 4 Leshy | 1 |
| 5 Vodyanoy | 2 |
| 6 Bies | 1 |

## What it says about the race collection

- **Almost every account holds one race.** 90 of 95 accounts that have a
  character hold a single race. For them the collection is five locked or
  not-yet-joined rows, and each locked row names the boss that unlocks the
  race. That is the information they lack, so the presentation stays as
  built.
- **Every race except Human is held by very few accounts.** Each race was
  unlocked by 3 to 5 accounts (Q1 counts per race, not the union), and only
  five accounts hold two or more races. No race is common anywhere, and none
  stands out as extreme against the others. These queries do not say how
  the 166 non-Human characters spread between accounts, and no further query
  was run to find out. Nothing here calls for a rule change, and none was
  made.
- **"Unlocked but not in the family" is real.** Five unlock rows across four
  races have no member of that race. The route used to tell those players
  "Once unlocked, newcomers of this race can arrive at the Inn", which reads
  as if the unlock were still ahead. An unlocked race now says
  "Unlocked: newcomers of this race can arrive at the Inn." and goes on to the
  Breeding step. Presentation only: `raceRouteLines` in
  `client_web/src/lib/ui/bloodGoal.ts`, with its unit test.
- **The dev fixture still cannot show the unlocked state in a real run.** It
  has no unlock rows. Checking the unlocked state in a live game is listed as
  missing verification for #543, to be done after #541 lands and #543 is
  rebased on main.

## Limits

- Q2 and Q3 count characters with a lineage row, as the `characters` table
  holds them. They are not filtered by activity.
- Bot, test and guest accounts are not separated from real players. Five
  guest accounts were created by mistake on 2026-12-20; per the owner they
  stay unchanged, and they are inside these counts.
