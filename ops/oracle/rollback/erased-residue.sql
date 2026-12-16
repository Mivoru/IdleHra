-- Player ids that still own rows but have no PlayerRecords row: accounts
-- erased by a build whose purge left tables behind (RC12's 13-table purge,
-- or any build before F6). Read-only. Prints one id per line.
DO $$
DECLARE
  r record;
  parts text := '';
BEGIN
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'PlayerId' AND c.data_type = 'bigint'
      AND c.table_name <> 'PlayerRecords'
  LOOP
    parts := parts || CASE WHEN parts = '' THEN '' ELSE ' UNION ' END
          || format('SELECT "PlayerId" FROM %I', r.table_name);
  END LOOP;
  EXECUTE 'CREATE TEMP TABLE erased_residue AS SELECT DISTINCT x."PlayerId" AS id FROM (' || parts || ') x '
       || 'WHERE x."PlayerId" > 0 AND NOT EXISTS (SELECT 1 FROM "PlayerRecords" p WHERE p."Id" = x."PlayerId")';
END $$;
SELECT id FROM erased_residue ORDER BY id;
