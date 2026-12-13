-- Removes the rollback guard. Run BEFORE RC13 starts again: RC13 rebirths
-- are safe and must not be refused.
BEGIN;
DROP TRIGGER IF EXISTS folkidle_rollback_no_rebirth ON "PlayerRecords";
DROP FUNCTION IF EXISTS folkidle_rollback_no_rebirth();
COMMIT;
