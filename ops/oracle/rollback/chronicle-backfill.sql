-- The family chronicle back-fill, as plain SQL for psql. It is the same
-- statement as FamilyChronicle.BackfillSql
-- (server/FolkIdle.Server/Engine/FamilyChronicle.cs) at RC13 84892ed7; if that
-- constant changes, change this file with it.
-- Idempotent: it only adds a Birth row for a character that has none
-- (ON CONFLICT DO NOTHING on PlayerId + DedupKey) and never rewrites a recorded
-- row (FamilyChronicleTests.TheBackfill_LeavesARecordedBirthAndRetirement_AsTheyWere).
INSERT INTO family_chronicle_events
    ("PlayerId", "Kind", "DedupKey", "CharacterId", "Life", "OccurredAtEpoch", "RecordedAtUtc", "IsBackfill",
     "Origin", "Name", "IsFemale", "GeneticVector", "GenerationIndex", "ParentPaternalId", "ParentMaternalId",
     "AptitudeStrength", "AptitudeSkill", "AptitudeEndurance", "AptitudeFortune", "TraitMask", "IsEpicMutation", "IsInbred")
SELECT c."PlayerId", 1, 'birth:' || c."Id"::text, c."Id", NULL, c."BornAtEpoch", (now() AT TIME ZONE 'utc'), TRUE,
       0, c."Name", c."IsFemale", l."GeneticVector", l."GenerationIndex", l."ParentPaternalId", l."ParentMaternalId",
       l."AptitudeStrength", l."AptitudeSkill", l."AptitudeEndurance", l."AptitudeFortune", l."TraitMask", l."IsEpicMutation", l."IsInbred"
FROM characters c
LEFT JOIN character_lineage_registry l ON l."CharacterId" = c."Id"
ON CONFLICT ("PlayerId", "DedupKey") DO NOTHING;

-- Check: characters without a Birth row. Expected 0.
SELECT 'characters without a birth row=' || count(*)
  FROM characters c
 WHERE NOT EXISTS (SELECT 1 FROM family_chronicle_events e
                    WHERE e."PlayerId" = c."PlayerId" AND e."DedupKey" = 'birth:' || c."Id"::text);
