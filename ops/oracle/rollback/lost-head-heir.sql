-- Read-only: players whose named Head or heir no longer exists (a rebirth ran
-- under the previous release without the guard). Expected: no rows.
SELECT "Id" FROM "PlayerRecords" p
 WHERE ("HeadCharacterId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM characters c WHERE c."Id" = p."HeadCharacterId"))
    OR ("HeirCharacterId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM characters c WHERE c."Id" = p."HeirCharacterId"));
