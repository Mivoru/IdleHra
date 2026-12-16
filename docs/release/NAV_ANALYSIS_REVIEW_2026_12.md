# Nav lone-runner analysis: review package (2026-12-13)

**Status: NOT RUN on production.** The owner asked (2026-12-13) to review the
SQL, its scope, its output, its load and its connection before deciding.
Nothing here has touched the production database. Every result below comes
from a throwaway local `postgres:17-alpine` container (the production image)
with the RC12 schema and synthetic accounts.

Files, next to this one:
- `nav-lone-runner-analysis.sql`: the analysis. It prints counts only.
- `nav-readonly-role.sql`: creates the read-only role it runs as. Creating
  the role is itself a change to the production database, so it waits for
  the same go-ahead.

Proposal it serves: `NAV_WEEKLY_LONE_RUNNER_PROPOSAL_2026_12.md` (option B).
No reward rule has changed.

## 1. What changed since the first draft

The first draft printed one row per runner with player id and username.
The owner does not want personal data unless an answer needs it. The
analysis now:
- prints **counts only**, with no id, username, e-mail or other account field;
- does **not guess test accounts**: the owner passes their usernames
  (`-v test_names='{name1,name2}'`). Every other runner is reported as
  "unmarked", never as "real";
- echoes back only names from the owner's own list that matched no account,
  so a typo is visible;
- runs as a role that can read ten columns and nothing else.

## 2. Tables and columns read

| Table | Columns | Why |
|---|---|---|
| `nav_progress` | `PlayerId`, `WeekId`, `WeekCircle`, `WeekDepth`, `PrevWeekId`, `PrevWeekCircle`, `PrevWeekDepth` | the two weekly results each account keeps |
| `nav_progress` | `RunsTotal`, `HighestCircle`, `BestDepths` | lifetime reach (question 3) |
| `"PlayerRecords"` | `Id`, `Username` | only to match the owner's test list; never printed |
| `player_titles` | `PlayerId`, `TitleSlug`, `EarnedAtUtc` | weeks that already paid a title (`nav_weekly`) |

The role is granted SELECT on exactly these columns. Any other column or
table is refused (tested, section 5).

## 3. What it prints

Five sections, all aggregates:

| Section | Answers | Columns |
|---|---|---|
| 0. Context | - | current week, `nav_progress` rows, accounts that ran Nav, test names given and matched, test names without an account |
| 1. Per week | Q1, Q2, Q4 | runners, marked test, unmarked, unmarked at the floor, lone runner, lone unmarked, pays today / with istest / with istest + B |
| 2. Totals over final weeks | Q1, Q4 | weeks with a lone runner, weeks and chests paid today, with istest, and the weeks B adds |
| 3. Lifetime reach | Q3 | per group (marked test / unmarked): ran Nav, ever reached the floor, best Circle 1 depth in buckets 0-4, 5-9, 10+, past Circle 1 |
| 4. Titles | history before the two kept weeks | first weekly titles per granted week, unmarked and marked test |

Definitions, taken from RC12's `NavEngine.SettleWeekAsync`:
- **runner** of a week: an account whose result for that week has depth > 0;
- **floor**: Circle 1 depth 10, or any depth in a deeper Circle;
- **pays today**: at least 2 runners, test accounts included
  (`WeeklyMinRunners = 2`); ranks 1-3 get a chest, so a paying week pays
  `min(runners, 3)` chests;
- **pays with istest**: at least 2 unmarked runners (`fix/istest-rewards`);
- **pays with istest + B**: as istest, or exactly 1 unmarked runner at the
  floor. Each week B adds pays **one Ancient chest and no title**.

### Example output (synthetic data, not production)

Scenario: five unmarked accounts and two accounts on the test list, spread
over four finished weeks and the current one. It was built so that the right
answer is known in advance:
- two weeks with one runner who reached the floor;
- one week where a test account makes a lone runner below the floor pay;
- one week where a test account makes a lone runner at the floor pay.

Run as the read-only role with `-v test_names='{TestBot1,testbot2,nosuch}'`:

```
== 0. Context
 current_week_from | nav_rows | accounts_that_ran_nav | test_names_given | test_names_matched
 2026-12-07        |        7 |                     7 |                3 |                  2
 test_name_without_account
 nosuch

== 1. Per week
 week_from  | final | runners | marked_test | unmarked | unmarked_at_floor | lone_runner | lone_unmarked | pays_today | pays_istest | pays_istest_b
 2026-11-09 | t     |       1 |           0 |        1 |                 1 | t           | t             | f          | f           | t
 2026-11-16 | t     |       1 |           0 |        1 |                 1 | t           | t             | f          | f           | t
 2026-11-23 | t     |       2 |           1 |        1 |                 0 | f           | t             | t          | f           | f
 2026-11-30 | t     |       2 |           1 |        1 |                 1 | f           | t             | t          | f           | t
 2026-12-07 | f     |       2 |           0 |        2 |                 1 | f           | f             | t          | t           | t

== 2. Totals over the FINAL weeks only
 final_weeks_with_a_runner | weeks_lone_runner | weeks_lone_unmarked | weeks_pay_today | chests_today | weeks_pay_istest | chests_istest | b_extra_weeks | lone_unmarked_below_floor
                         4 |                 2 |                   4 |               2 |            4 |                0 |             0 |             3 |                         1

== 3. How far accounts have got in Nav, ever
  accounts   | ran_nav | reached_floor_ever | best_c1_0_to_4 | best_c1_5_to_9 | best_c1_10_plus | past_circle_1
 marked test |       2 |                  0 |              2 |              0 |               0 |             0
 unmarked    |       5 |                  3 |              0 |              2 |               1 |             2

== 4. "Deepest of the Week" titles
 granted_week_from | titles_unmarked | titles_marked_test
 2026-11-23        |               0 |                  1
 2026-11-30        |               1 |                  0
```

Every number matches the scenario's expected value. Without a test list,
every account counts as unmarked, and the totals change as they should:
lone unmarked 2, istest pays 2 weeks, B adds 2.

How to read the totals: today 2 weeks pay 4 chests, and both only because a
test account ran. With istest alone no week pays. B pays 3 weeks, one Ancient
chest each. One lone runner stays below the floor and gets nothing.

## 4. Load and time limits

- Reads three tables with one sequential scan each per section. The only
  lock is AccessShareLock, which blocks no player write; only DDL (a
  migration) conflicts with it.
- Measured on `postgres:17-alpine` with **50,000 synthetic accounts**, 50,000
  `nav_progress` rows (47 MB + 29 MB) and 7,145 titles: **about 0.25 s of
  SQL in total**, slowest section 0.09 s. Production has far fewer accounts.
- Two fixes came from this measurement: a membership test became a join,
  and the `BestDepths` parse uses `split_part` instead of a regular
  expression. Section 3 had taken 2.9 s at that size. The output did not
  change.
- Limits inside the transaction: `statement_timeout` 30 s,
  `lock_timeout` 2 s (it gives up instead of queueing behind a migration),
  `idle_in_transaction_session_timeout` 60 s. The role repeats 30 s and
  60 s, and allows one connection.
- Do not run it during a deploy (a migration holds exclusive locks). The
  nightly `pg_dump` is compatible: it takes the same lock.

## 5. Read-only, three ways (tested on the local copy)

1. **The role** (`folkidle_nav_ro`): SELECT on the ten columns only; no
   INSERT, UPDATE, DELETE or CREATE on anything;
   `default_transaction_read_only = on`; no password.
2. **The transaction**: `BEGIN TRANSACTION READ ONLY ... ROLLBACK`.
3. **The SQL**: SELECT statements only.

Negative tests as `folkidle_nav_ro`, all refused as intended:

| Attempt | Result |
|---|---|
| `UPDATE nav_progress ...` (default transaction) | `cannot execute UPDATE in a read-only transaction` |
| `BEGIN READ WRITE; UPDATE nav_progress ...` | `permission denied for table nav_progress` |
| `SELECT "Email" FROM "PlayerRecords"` | `permission denied for table PlayerRecords` |
| `SELECT * FROM nav_progress` (columns not granted) | `permission denied for table nav_progress` |
| `SELECT count(*) FROM "CommodityRecords"` | `permission denied for table CommodityRecords` |
| `CREATE TABLE x` (default transaction) | `cannot execute CREATE TABLE in a read-only transaction` |
| `BEGIN READ WRITE; CREATE TABLE public.x` | `permission denied for schema public` |
| TCP login from another container | `password authentication failed for user "folkidle_nav_ro"` |

A control check after all of them: no row changed (`sum("Souls")` still 0).

## 6. Limits of the data (the analysis does not fill them in)

- `nav_progress` keeps only the current and the previous week of each
  account. An account that has played two more weeks since no longer holds
  an older week, so **every count for a week is a lower bound**. Older weeks
  are not reconstructed.
- The current week is still running. It is printed with `final = f` and is
  left out of the totals.
- Production has **no `IsTest`**. "Unmarked" means "not on the owner's
  list", not "real". The analysis marks nothing by itself.
- Titles record only each account's **first** weekly win, and the date is
  when the title was granted (at the winner's next sign-in), not the week
  won.
- With three real players, a count of 1 can still point to one person. The
  output has no names, but small counts are not anonymous.

## 7. Run checklist (only after the owner's go-ahead)

`PSQL_OWNER` stands for `docker compose exec -T postgres psql -U folkidle -d folkidle -v ON_ERROR_STOP=1`.
Run on the box in `~/folkidle/ops/oracle`.

| # | Step | Check |
|---|---|---|
| 0 | Owner gives the go-ahead and the list of test-account usernames | the list is written down |
| 1 | Read the auth rules: `docker compose exec -T postgres sh -c 'grep -v "^#" "$PGDATA/pg_hba.conf"'` | trust only for `local` and `127.0.0.1`/`::1`; `host all all all scram-sha-256`. Otherwise stop |
| 2 | `$PSQL_OWNER < nav-readonly-role.sql` | prints `folkidle_nav_ro created`. `SELECT rolconfig FROM pg_roles WHERE rolname='folkidle_nav_ro'` shows read-only, 30 s, 60 s |
| 3 | From the PC: `ssh folkidle-server 'cd ~/folkidle/ops/oracle && docker compose exec -T postgres psql -U folkidle_nav_ro -d folkidle -v ON_ERROR_STOP=1 -v test_names="{...}"' < nav-lone-runner-analysis.sql > nav-result-<date>.txt` | the file has sections 0-4, ends with `ROLLBACK`, and has no `ERROR`. The output stays on the PC |
| 4 | `$PSQL_OWNER -c 'DROP OWNED BY folkidle_nav_ro; DROP ROLE folkidle_nav_ro;'` | `SELECT count(*) FROM pg_roles WHERE rolname='folkidle_nav_ro'` returns 0 |

If the analysis is to run again in two weeks, step 4 can wait. Then the
role stays, with no password and read-only.
