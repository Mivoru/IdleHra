# Proposal: the Nav weekly chest for a lone real runner (2026-12-13)

**Status: proposal only. No reward rule has changed.** RC13 does not
contain `fix/istest-rewards`, and nothing here is implemented. The owner
decides whether to change it and how.

## What is true now

- `NavRules.WeeklyMinRunners = 2` (2026-11-19). The weekly board pays its top
  three (Ancient, Gold, Silver chest; the title for the first week won) only
  when at least two players descended that week. The comment says why: "so a
  lone runner is not paid for showing up". That was a decision, not a defect.
- Today a test account that descends counts as one of the two. The owner's
  own test logins can therefore be what makes a real player's week pay.
- `fix/istest-rewards` (`ae49fb00`) leaves test accounts out of the ranking,
  which is right for fairness. As a side effect, a week with only one real
  runner then pays nothing, even when a test account also ran.
- With three real players (Tomda, (pro)boss, Mivoru), a week with one real
  runner is a realistic case, not an edge case.

## The question

How can one real runner earn the weekly chest without help from a test
account, while the original rule still holds ("not paid for showing up")?

## Options

| | Rule | For | Against |
|---|---|---|---|
| A | Keep two runners, count only real accounts | The written rule, unchanged | A lone real player gets nothing for a hard week; with three players this happens |
| B | **A lone runner is paid if they reached a depth floor** | Pays effort, not attendance; keeps "not paid for showing up" | Needs a floor value |
| C | A personal weekly chest for any runner who reaches a depth, separate from the board | Simple, never depends on others | A new reward stream: more chests in the economy every week, contested or not |
| D | A lone runner gets one tier less (rank 1 pays Gold, not Ancient) | Small change | Still pays for showing up, only less |

## Recommendation: B

- With **two or more ranked runners**, nothing changes: ranks 1-3 pay
  Ancient, Gold or Silver, and rank 1 gets the title the first time.
- With **one ranked runner**, that runner gets the rank-1 chest only if
  their week result is at least the floor. **No title.** The title stays
  for a contested week, because "Deepest of the Week" means beating
  somebody.
- **The floor:** Circle 1 depth 10, the depth of the first Nav frame
  ("Roots of Nav", `NavRules.Frames`). The rules already treat it as the
  first real milestone, so no new number is needed. An alternative is the
  player's own best depth of the previous week.
- Test accounts are not ranked (`fix/istest-rewards`) and never count
  towards either case.

Why not C: it adds a new weekly chest for everyone, so it is an economy
change, not a fairness fix. Why not D: it still pays a runner who only
showed up.

## What to measure before deciding

The owner's rule is to back balance numbers with data. Two read-only queries
answer the open values.

```sql
-- Real runners per week (nav_progress keeps this week and the previous one).
SELECT w AS week, count(*) AS runners
FROM (SELECT "WeekId" AS w, "PlayerId" FROM nav_progress WHERE "WeekId" > 0
      UNION ALL SELECT "PrevWeekId", "PlayerId" FROM nav_progress WHERE "PrevWeekId" > 0) x
JOIN "PlayerRecords" p ON p."Id" = x."PlayerId" AND NOT p."IsTest"
GROUP BY w ORDER BY w;
```

Questions the bot week (run C type) can answer: what depth does a
Tomda-sized player reach in a week, and does the depth-10 floor separate
"played the week" from "opened Nav once"?

## Implementation size, once decided

One condition in `NavEngine.SettleWeekAsync` (`standings.Count >= WeeklyMinRunners`
becomes `standings.Count >= WeeklyMinRunners || (standings.Count == 1 && floor reached)`),
plus the title guard and two tests: one lone runner below the floor gets
nothing, and one lone runner at the floor gets the chest and no title. The
Nav screen's weekly board text (`MinRunners`) needs one sentence. Build it
on top of `fix/istest-rewards` so that both ship together.
