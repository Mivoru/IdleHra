-- Nav weekly chest: read-only analysis for the lone-runner proposal
-- (NAV_WEEKLY_LONE_RUNNER_PROPOSAL_2026_12.md, "What to measure").
-- READ ONLY: the transaction refuses every write. Runs on the production schema
-- of RC12 (no IsTest column there), so it lists each runner by id and username
-- and the OWNER marks which are test accounts. Nothing is sent anywhere.
-- Limits of the data: nav_progress keeps only the current and the previous
-- week (WeekId / PrevWeekId), and only for players who ran since. Older weeks
-- survive only as the first "Deepest of the Week" title per player. Running
-- this again every two weeks builds the history.
-- Run: docker compose exec -T postgres psql -U folkidle -d folkidle < nav-lone-runner-analysis.sql
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';

\echo '== 1. Every runner in the two weeks kept (floor = Circle 1 depth 10, or any deeper Circle)'
WITH w AS (
  SELECT "PlayerId", "WeekId" AS week, "WeekCircle" AS circle, "WeekDepth" AS depth FROM nav_progress WHERE "WeekId" > 0 AND "WeekDepth" > 0
  UNION ALL
  SELECT "PlayerId", "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth" FROM nav_progress WHERE "PrevWeekId" > 0 AND "PrevWeekDepth" > 0)
SELECT to_char(to_timestamp((w.week * 7 - 3) * 86400.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS week_from,
       w."PlayerId" AS player, p."Username" AS username, w.circle, w.depth,
       (w.circle > 1 OR w.depth >= 10) AS floor_reached
  FROM w JOIN "PlayerRecords" p ON p."Id" = w."PlayerId"
 ORDER BY w.week, w.circle DESC, w.depth DESC;

\echo '== 2. Per week: runners, paid under today''s rule (>= 2), paid under B (1 runner at the floor)'
WITH w AS (
  SELECT "PlayerId", "WeekId" AS week, "WeekCircle" AS circle, "WeekDepth" AS depth FROM nav_progress WHERE "WeekId" > 0 AND "WeekDepth" > 0
  UNION ALL
  SELECT "PlayerId", "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth" FROM nav_progress WHERE "PrevWeekId" > 0 AND "PrevWeekDepth" > 0)
SELECT to_char(to_timestamp((week * 7 - 3) * 86400.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS week_from,
       count(*) AS runners,
       count(*) >= 2 AS pays_today,
       (count(*) = 1 AND bool_or(circle > 1 OR depth >= 10)) AS newly_paid_under_b
  FROM w GROUP BY week ORDER BY week;

\echo '== 3. Lifetime: who has ever reached Circle 1 depth 10, and how many runs'
SELECT n."PlayerId" AS player, p."Username" AS username, n."RunsTotal" AS runs,
       n."HighestCircle" AS highest_circle,
       coalesce(substring(',' || n."BestDepths" || ',' from ',1:([0-9]+),')::int, 0) AS best_depth_circle1,
       (n."HighestCircle" > 1 OR coalesce(substring(',' || n."BestDepths" || ',' from ',1:([0-9]+),')::int, 0) >= 10) AS ever_reached_floor
  FROM nav_progress n JOIN "PlayerRecords" p ON p."Id" = n."PlayerId"
 WHERE n."RunsTotal" > 0
 ORDER BY n."RunsTotal" DESC;

\echo '== 4. Weeks that already paid: the first "Deepest of the Week" title per player'
SELECT t."PlayerId" AS player, p."Username" AS username, t."EarnedAtUtc"
  FROM player_titles t JOIN "PlayerRecords" p ON p."Id" = t."PlayerId"
 WHERE t."TitleSlug" = 'nav_weekly' ORDER BY t."EarnedAtUtc";
ROLLBACK;
