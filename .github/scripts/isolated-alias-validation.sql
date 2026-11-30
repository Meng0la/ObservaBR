begin;
insert into observabr.record_aliases(kind,alias_id,record_id,sha256,field,plan_sha256)
 select kind,'isolated-validation-alias',id,sha256,field,repeat('a',64)
 from observabr.records where kind='expense' order by id limit 1;
do $$ begin
 if not exists(
  select 1 from observabr.record_aliases a join observabr.records r on r.kind=a.kind and r.id=a.record_id
  where a.kind='expense' and a.alias_id='isolated-validation-alias'
 ) then raise exception 'Alias isolado não resolveu'; end if;
end $$;
rollback;
