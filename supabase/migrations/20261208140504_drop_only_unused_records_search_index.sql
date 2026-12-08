-- Registers the logical effect already recorded under this version in production.
-- Production's one-off OID and usage-statistics checks do not apply to other databases.
begin;
set local lock_timeout = '500ms';
set local statement_timeout = '4s';

do $index_scope$
declare
  target_table regclass := pg_catalog.to_regclass('observabr.records');
  target_index regclass := pg_catalog.to_regclass('observabr.records_search');
begin
  if not exists (
    select 1
    from pg_catalog.pg_index i
    where i.indexrelid = pg_catalog.to_regclass('observabr.records_fts')
      and i.indrelid = target_table
      and i.indisvalid
  ) then
    raise exception 'Expected full-text search index is missing or invalid';
  end if;

  if target_index is null then
    return;
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_index i
    join pg_catalog.pg_class idx on idx.oid = i.indexrelid
    join pg_catalog.pg_am am on am.oid = idx.relam
    join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    join pg_catalog.pg_opclass op on op.oid = i.indclass[0]
    join pg_catalog.pg_extension ext on ext.extnamespace = op.opcnamespace and ext.extname = 'pg_trgm'
    where i.indexrelid = target_index
      and i.indrelid = target_table
      and i.indisvalid and not i.indisunique and not i.indisprimary
      and am.amname = 'gin' and a.attname = 'search_text' and op.opcname = 'gin_trgm_ops'
      and i.indnatts = 1 and i.indnkeyatts = 1 and i.indpred is null and i.indexprs is null
      and not exists (select 1 from pg_catalog.pg_constraint c where c.conindid = i.indexrelid)
  ) then
    raise exception 'records_search does not match the expected trigram index';
  end if;

  drop index observabr.records_search restrict;
end
$index_scope$;
commit;
