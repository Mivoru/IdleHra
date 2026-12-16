-- A read-only role for nav-lone-runner-analysis.sql, and nothing else.
-- NOT RUN ON PRODUCTION. Creating the role is itself a change to the
-- production database, so it needs the owner's go-ahead like the analysis.
--
-- What the role can do:
--   * connect to folkidle and SELECT exactly the ten columns the analysis reads:
--       nav_progress   "PlayerId", "WeekId", "WeekCircle", "WeekDepth",
--                      "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth",
--                      "RunsTotal", "HighestCircle", "BestDepths"
--       "PlayerRecords" "Id", "Username"   (Username only to match the owner's test list)
--       player_titles  "PlayerId", "TitleSlug", "EarnedAtUtc"
--     Any other column (e-mail, password hash, tokens, inventory...) is refused.
--   * nothing else: every transaction it opens is read-only, a statement stops
--     after 30 s, and it holds one connection at most.
-- It has no password. The stock postgres image trusts only connections made
-- inside the container (its Unix socket and its own 127.0.0.1); every other
-- host must give a password (scram-sha-256), and this role has none, so it
-- cannot log in from outside the container. Tested on postgres:17-alpine:
-- a TCP login from another container is refused. CHECK pg_hba.conf on the box
-- before relying on that (step 1 of NAV_ANALYSIS_REVIEW_2026_12.md).
--
-- Create (as the folkidle owner role):
--   docker compose exec -T postgres psql -U folkidle -d folkidle -v ON_ERROR_STOP=1 < nav-readonly-role.sql
-- Remove after the analysis:
--   DROP OWNED BY folkidle_nav_ro; DROP ROLE folkidle_nav_ro;
BEGIN;
CREATE ROLE folkidle_nav_ro LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 1;
ALTER ROLE folkidle_nav_ro SET default_transaction_read_only = on;
ALTER ROLE folkidle_nav_ro SET statement_timeout = '30s';
ALTER ROLE folkidle_nav_ro SET idle_in_transaction_session_timeout = '60s';
GRANT CONNECT ON DATABASE folkidle TO folkidle_nav_ro;
GRANT USAGE ON SCHEMA public TO folkidle_nav_ro;
GRANT SELECT ("PlayerId", "WeekId", "WeekCircle", "WeekDepth", "PrevWeekId", "PrevWeekCircle", "PrevWeekDepth",
              "RunsTotal", "HighestCircle", "BestDepths") ON nav_progress TO folkidle_nav_ro;
GRANT SELECT ("Id", "Username") ON "PlayerRecords" TO folkidle_nav_ro;
GRANT SELECT ("PlayerId", "TitleSlug", "EarnedAtUtc") ON player_titles TO folkidle_nav_ro;
COMMIT;
\echo 'folkidle_nav_ro created'
