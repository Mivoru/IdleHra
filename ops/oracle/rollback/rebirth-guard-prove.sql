-- Proves whether the rollback rebirth guard refuses a rebirth, without
-- changing data. Run it while the app is stopped. It raises one player's
-- RebirthCount inside a sub-transaction and always undoes it, then prints:
--   NOTICE:  guard: ON (a rebirth is refused)
--   NOTICE:  guard: OFF (a rebirth would go through; nothing was kept)
BEGIN;
DO $$
BEGIN
  UPDATE "PlayerRecords" SET "RebirthCount" = "RebirthCount" + 1
   WHERE "Id" = (SELECT min("Id") FROM "PlayerRecords");
  RAISE EXCEPTION 'rollback probe: undo the update';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FOLKIDLE ROLLBACK GUARD%' THEN
    RAISE NOTICE 'guard: ON (a rebirth is refused)';
  ELSE
    RAISE NOTICE 'guard: OFF (a rebirth would go through; nothing was kept)';
  END IF;
END $$;
ROLLBACK;
