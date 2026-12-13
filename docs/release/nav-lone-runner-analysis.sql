-- Nav weekly chest: read-only analysis for the lone-runner proposal
-- (NAV_WEEKLY_LONE_RUNNER_PROPOSAL_2026_12.md, "What to measure").
--
-- WHAT IT PRINTS: counts only. No player id, no username, no e-mail and no
-- other account field leaves the database. The one exception is section 0,
-- which echoes back any name from the OWNER'S OWN test list that matched no
-- account, so that a typo is visible.
--
-- TEST ACCOUNTS: production (RC12) has no IsTest column. The query does not
-- guess. The owner passes the usernames of the test accounts as a psql
-- variable; every other runner is reported as "unmarked", not as "real":
--   -v test_names='{name1,name2}'      (case-insensitive; default: empty list)
--
-- READ-ONLY, three ways: the role it runs as (nav-readonly-role.sql) can only
-- SELECT ten listed columns of three tables and has default_transaction_read_only;
-- the transaction below is READ ONLY; nothing here writes.
-- LOAD: three tables, a sequential scan of each per section, AccessShareLock
-- only. Measured on postgres:17-alpine with 50,000 synthetic accounts: about
-- 0.25 s of SQL in total (NAV_ANALYSIS_REVIEW_2026_12.md).
--
-- LIMITS OF THE DATA:
--   * nav_progress keeps only the current and the previous week of each
--     account (WeekId / PrevWeekId). An account that has played two more weeks
--     since no longer holds an older week, so every count for a week is a
--     LOWER BOUND. Weeks before that are not reconstructed.
--   * The current week is still running: it is printed with final = f and is
--     left out of the totals.
--   * Titles (section 3) record only each account's FIRST weekly win.
--
-- Run on the box (production access: only with the owner's go-ahead):
--   docker compose exec -T postgres psql -U folkidle_nav_ro -d folkidle \
--     -v ON_ERROR_STOP=1 -v test_names='{...}' < nav-lone-runner-analysis.sql
\if :{?test_names}
\else
\set test_names '{}'
\endif
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '2s';
SET LOCAL idle_in_transaction_session_timeout = '60s';

\echo '== 0. Context'
SELECT to_char(to_timestamp((floor((extract(epoch FROM now()) / 86400 + 3) / 7) * 7 - 3) * 86400.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS current_week_from,
       (SELECT count(*) FROM nav_progress) AS nav_rows,
       (SELECT count(*) FROM nav_progress WHERE "RunsTotal" > 0) AS accounts_that_ran_nav,
       cardinality(:'test_names'::text[]) AS test_names_given,
       (SELECT count(*) FROM "PlayerRecords" WHERE lower("Username") = ANY (SELECT lower(x) FROM unnest(:'test_names'::text[]) x)) AS test_names_matched;
SELECT x AS test_name_without_account
  FROM unnest(:'test_names'::text[]) x
 WHERE NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE lower(p."Username") = lower(x));

\echo '== 1. Per week. final = the week is over. pays_* = the weekly board pays that week under the rule:'
\echo '   today = >= 2 runners, test accounts count; istest = >= 2 unmarked runners (fix/istest-rewards);'
\echo '   istest_b = istest, or exactly 1 unmarked runner who reached Circle 1 depth 10 (proposal B).'
WITH cur AS (SELECT floor((extract(epoch FROM now()) / 86400 + 3) / 7)::int AS week),
     test AS (SELECT "Id" FROM "PlayerRecords" WHERE lower("Username") = ANY (SELECT lower(x) FROM unnest(:'test_names'::text[]) x)),
     w AS (SELECT "PlayerId", "WeekId" AS week, "WeekCircle" AS circle, "WeekDepth" AS depth FROM nav_progress WHERE "WeekId" > 0 AND "WeekDepth" > 0
           UNION ALL
           SELECT "PlayerId", "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth" FROM nav_progress WHERE "PrevWeekId" > 0 AND "PrevWeekDepth" > 0),
     r AS (SELECT w.week, (t."Id" IS NOT NULL) AS marked_test, (w.circle > 1 OR w.depth >= 10) AS at_floor
             FROM w LEFT JOIN test t ON t."Id" = w."PlayerId"),
     k AS (SELECT week,
                  count(*) AS runners,
                  count(*) FILTER (WHERE marked_test) AS marked_test,
                  count(*) FILTER (WHERE NOT marked_test) AS unmarked,
                  count(*) FILTER (WHERE NOT marked_test AND at_floor) AS unmarked_at_floor
             FROM r GROUP BY week)
SELECT to_char(to_timestamp((k.week * 7 - 3) * 86400.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS week_from,
       k.week < cur.week AS final,
       k.runners, k.marked_test, k.unmarked, k.unmarked_at_floor,
       k.runners = 1 AS lone_runner,
       k.unmarked = 1 AS lone_unmarked,
       k.runners >= 2 AS pays_today,
       k.unmarked >= 2 AS pays_istest,
       (k.unmarked >= 2 OR (k.unmarked = 1 AND k.unmarked_at_floor = 1)) AS pays_istest_b
  FROM k, cur ORDER BY k.week;

\echo '== 2. Totals over the FINAL weeks only. Chests: a paying week pays ranks 1-3, so min(ranked runners, 3).'
\echo '   b_extra_weeks = weeks that pay under istest_b and not under istest; each adds ONE Ancient chest, no title.'
WITH cur AS (SELECT floor((extract(epoch FROM now()) / 86400 + 3) / 7)::int AS week),
     test AS (SELECT "Id" FROM "PlayerRecords" WHERE lower("Username") = ANY (SELECT lower(x) FROM unnest(:'test_names'::text[]) x)),
     w AS (SELECT "PlayerId", "WeekId" AS week, "WeekCircle" AS circle, "WeekDepth" AS depth FROM nav_progress WHERE "WeekId" > 0 AND "WeekDepth" > 0
           UNION ALL
           SELECT "PlayerId", "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth" FROM nav_progress WHERE "PrevWeekId" > 0 AND "PrevWeekDepth" > 0),
     r AS (SELECT w.week, (t."Id" IS NOT NULL) AS marked_test, (w.circle > 1 OR w.depth >= 10) AS at_floor
             FROM w LEFT JOIN test t ON t."Id" = w."PlayerId"),
     k AS (SELECT r.week, count(*) AS runners,
                  count(*) FILTER (WHERE NOT marked_test) AS unmarked,
                  count(*) FILTER (WHERE NOT marked_test AND at_floor) AS unmarked_at_floor
             FROM r, cur WHERE r.week < cur.week GROUP BY r.week)
SELECT count(*) AS final_weeks_with_a_runner,
       count(*) FILTER (WHERE runners = 1) AS weeks_lone_runner,
       count(*) FILTER (WHERE unmarked = 1) AS weeks_lone_unmarked,
       count(*) FILTER (WHERE runners >= 2) AS weeks_pay_today,
       coalesce(sum(least(runners, 3)) FILTER (WHERE runners >= 2), 0) AS chests_today,
       count(*) FILTER (WHERE unmarked >= 2) AS weeks_pay_istest,
       coalesce(sum(least(unmarked, 3)) FILTER (WHERE unmarked >= 2), 0) AS chests_istest,
       count(*) FILTER (WHERE unmarked = 1 AND unmarked_at_floor = 1) AS b_extra_weeks,
       count(*) FILTER (WHERE unmarked = 1 AND unmarked_at_floor = 0) AS lone_unmarked_below_floor
  FROM k;

\echo '== 3. How far accounts have got in Nav, ever (RunsTotal > 0). Circle 1 best depth from BestDepths.'
WITH test AS (SELECT "Id" FROM "PlayerRecords" WHERE lower("Username") = ANY (SELECT lower(x) FROM unnest(:'test_names'::text[]) x)),
     n AS MATERIALIZED (SELECT (t."Id" IS NOT NULL) AS marked_test,
                  "HighestCircle" AS highest_circle,
                  coalesce((SELECT max(nullif(split_part(e, ':', 2), '')::int) FROM unnest(string_to_array("BestDepths", ',')) e
                             WHERE split_part(e, ':', 1) = '1'), 0) AS c1
             FROM nav_progress np LEFT JOIN test t ON t."Id" = np."PlayerId" WHERE np."RunsTotal" > 0)
SELECT CASE WHEN marked_test THEN 'marked test' ELSE 'unmarked' END AS accounts,
       count(*) AS ran_nav,
       count(*) FILTER (WHERE highest_circle > 1 OR c1 >= 10) AS reached_floor_ever,
       count(*) FILTER (WHERE highest_circle = 1 AND c1 BETWEEN 0 AND 4) AS best_c1_0_to_4,
       count(*) FILTER (WHERE highest_circle = 1 AND c1 BETWEEN 5 AND 9) AS best_c1_5_to_9,
       count(*) FILTER (WHERE highest_circle = 1 AND c1 >= 10) AS best_c1_10_plus,
       count(*) FILTER (WHERE highest_circle > 1) AS past_circle_1
  FROM n GROUP BY 1 ORDER BY 1;

\echo '== 4. "Deepest of the Week" titles: each account''s FIRST weekly win. Granted at settlement, so the'
\echo '   week shown is the week the title was granted (on or after the week won). Counts only.'
WITH test AS (SELECT "Id" FROM "PlayerRecords" WHERE lower("Username") = ANY (SELECT lower(x) FROM unnest(:'test_names'::text[]) x))
SELECT to_char(date_trunc('week', pt."EarnedAtUtc"), 'YYYY-MM-DD') AS granted_week_from,
       count(*) FILTER (WHERE t."Id" IS NULL) AS titles_unmarked,
       count(*) FILTER (WHERE t."Id" IS NOT NULL) AS titles_marked_test
  FROM player_titles pt LEFT JOIN test t ON t."Id" = pt."PlayerId"
 WHERE pt."TitleSlug" = 'nav_weekly'
 GROUP BY 1 ORDER BY 1;
ROLLBACK;
