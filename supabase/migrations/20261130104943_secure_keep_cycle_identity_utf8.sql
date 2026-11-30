begin;

-- Final canonical definition after both security_hardening and the UTF-8 repair.
-- Keep this body aligned with the hardened cycle invariants.
create or replace function observabr.keep_cycle_identity() returns trigger language plpgsql
 set search_path=observabr,pg_catalog as $$
declare totals record;
begin
 if (new.mode,new.job_key,new.started_at,new.scope_from,new.scope_to) is distinct from
    (old.mode,old.job_key,old.started_at,old.scope_from,old.scope_to) then
  raise exception 'Identidade e escopo do ciclo são imutáveis';
 end if;
 if old.status in ('partial','complete') and new is distinct from old then
  raise exception 'Ciclo encerrado é imutável';
 end if;
 if old.status='running' and new.status not in ('running','partial','complete') then
  raise exception 'Transição de ciclo inválida';
 end if;
 select coalesce(sum(source_rows),0)::bigint source_rows,
  coalesce(sum(published_rows),0)::bigint published_rows,count(*)::integer pages
  into totals from observabr.collection_receipts where cycle_id=old.id;
 new.source_rows:=totals.source_rows;
 new.validated_rows:=totals.source_rows;
 new.published_rows:=totals.published_rows;
 new.pages:=totals.pages;
 if new.status='complete' and (new.completed_at is null or new.finished_at is null) then
  raise exception 'Conclusão exige timestamps de encerramento';
 end if;
 if new.status='partial' and new.finished_at is null then
  raise exception 'Ciclo parcial exige encerramento';
 end if;
 return new;
end $$;
revoke all on function observabr.keep_cycle_identity() from public;

commit;
