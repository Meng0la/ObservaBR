-- Isolated restore rehearsal only. Output hashes/counts, never raw rows.
\set ON_ERROR_STOP on
SET TIME ZONE 'UTC';
SET datestyle TO 'ISO, YMD';
SET bytea_output TO 'hex';
SELECT format(
  'SELECT %L, count(*), encode(sha256(convert_to(coalesce(string_agg(h, '''' ORDER BY h COLLATE "C"), ''''), ''UTF8'')), ''hex'') FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, ''UTF8'')), ''hex'') h FROM observabr.%I t) s',
  tablename,tablename)
FROM pg_tables WHERE schemaname='observabr' ORDER BY tablename
\gexec
-- Also verify evidence bytes against their original content addresses.
SELECT 'evidence',count(*),count(*) FILTER(WHERE sha256<>encode(pg_catalog.sha256(raw),'hex')) FROM observabr.source_documents;
SELECT 'foreign_key',conrelid::regclass::text,conname,pg_get_constraintdef(oid),convalidated
FROM pg_constraint WHERE connamespace='observabr'::regnamespace AND contype='f' ORDER BY 2,3;
SELECT 'rls',relname,relrowsecurity,relforcerowsecurity FROM pg_class
WHERE relnamespace='observabr'::regnamespace AND relkind='r' ORDER BY relname;
SELECT 'policy',tablename,policyname,permissive,roles::text,cmd,qual,with_check FROM pg_policies
WHERE schemaname='observabr' ORDER BY tablename,policyname;
SELECT 'privilege',table_name,grantee,privilege_type FROM information_schema.table_privileges
WHERE table_schema='observabr' AND grantee IN ('observabr_reader','observabr_writer','observabr_backup') ORDER BY 2,3,4;
SELECT 'column_privilege',table_name,column_name,grantee,privilege_type FROM information_schema.column_privileges
WHERE table_schema='observabr' AND grantee IN ('observabr_reader','observabr_writer','observabr_backup') ORDER BY 2,3,4,5;
SELECT format('SELECT %L,last_value,is_called FROM observabr.%I',sequencename,sequencename)
FROM pg_sequences WHERE schemaname='observabr' ORDER BY sequencename
\gexec
