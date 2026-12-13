-- RC13 -> RC12 rollback guard: no rebirth while RC12 runs.
-- RC12's rebirth culls the Head and heir RC13 protects, skips the handover
-- and writes no chronicle rows; none of that can be repaired afterwards.
-- RebirthCount is written by the rebirth and by nothing else, so refusing a
-- change to it refuses exactly the rebirth. RC12 rolls the rebirth's
-- transaction back and answers the player with a failure.
BEGIN;
CREATE OR REPLACE FUNCTION folkidle_rollback_no_rebirth() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."RebirthCount" IS DISTINCT FROM OLD."RebirthCount" THEN
    RAISE EXCEPTION 'FOLKIDLE ROLLBACK GUARD: rebirth is paused while the previous release runs on the new schema (player %)', OLD."Id";
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS folkidle_rollback_no_rebirth ON "PlayerRecords";
CREATE TRIGGER folkidle_rollback_no_rebirth
  BEFORE UPDATE OF "RebirthCount" ON "PlayerRecords"
  FOR EACH ROW EXECUTE FUNCTION folkidle_rollback_no_rebirth();
COMMIT;
