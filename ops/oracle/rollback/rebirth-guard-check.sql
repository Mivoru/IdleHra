-- Read-only status of the rollback rebirth guard (rebirth-guard-on.sql).
-- Prints one line. Guard on:  triggers=1 enabled=1 function=1
--                  Guard off: triggers=0 enabled=0 function=0
-- Anything else is a half-installed guard: stop and fix it before going on.
SELECT 'triggers=' || (SELECT count(*) FROM pg_trigger
                        WHERE tgname = 'folkidle_rollback_no_rebirth' AND NOT tgisinternal)
    || ' enabled=' || (SELECT count(*) FROM pg_trigger
                        WHERE tgname = 'folkidle_rollback_no_rebirth' AND NOT tgisinternal AND tgenabled <> 'D')
    || ' function=' || (SELECT count(*) FROM pg_proc WHERE proname = 'folkidle_rollback_no_rebirth');
