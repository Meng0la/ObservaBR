with counts as (
 select jsonb_object_agg(name,n order by name) value from (
  select 'api_snapshots' name,count(*)::bigint n from observabr.api_snapshots union all
  select 'collection_absences',count(*) from observabr.collection_absences union all
  select 'collection_cycles',count(*) from observabr.collection_cycles union all
  select 'collection_jobs',count(*) from observabr.collection_jobs union all
  select 'collection_kind_state',count(*) from observabr.collection_kind_state union all
  select 'collection_observations',count(*) from observabr.collection_observations union all
  select 'collection_quarantine',count(*) from observabr.collection_quarantine union all
  select 'collection_receipts',count(*) from observabr.collection_receipts union all
  select 'collection_requests',count(*) from observabr.collection_requests union all
  select 'collection_runs',count(*) from observabr.collection_runs union all
  select 'data_revisions',count(*) from observabr.data_revisions union all
  select 'enrichment_documents',count(*) from observabr.enrichment_documents union all
  select 'enrichment_jobs',count(*) from observabr.enrichment_jobs union all
  select 'entity_contexts',count(*) from observabr.entity_contexts union all
  select 'record_aliases',count(*) from observabr.record_aliases union all
  select 'records',count(*) from observabr.records union all
  select 'source_documents',count(*) from observabr.source_documents
 ) t
), functions as (
 select jsonb_object_agg(p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
  encode(extensions.digest(convert_to(pg_get_functiondef(p.oid),'UTF8'),'sha256'),'hex') order by p.proname,pg_get_function_identity_arguments(p.oid)) value
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='observabr'
)
select jsonb_build_object(
 'counts',counts.value,
 'invalidEvidenceHashes',(select count(*) from observabr.source_documents where encode(extensions.digest(raw,'sha256'),'hex')<>sha256),
 'evidenceBytes',(select coalesce(sum(octet_length(raw)),0) from observabr.source_documents),
 'aliases',(select count(*) from observabr.record_aliases),
 'rlsEnabled',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='observabr' and c.relkind='r' and c.relrowsecurity),
 'tables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='observabr' and c.relkind='r'),
 'policies',(select count(*) from pg_policies where schemaname='observabr'),
 'functions',functions.value
) from counts,functions;
