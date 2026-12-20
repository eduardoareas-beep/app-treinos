-- Desfaz freeze.sql.
begin;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop trigger if exists maintenance_block on public.%I', t.tablename);
  end loop;
end $$;

drop function if exists public.maintenance_block();
drop policy if exists maintenance_no_insert on storage.objects;
drop policy if exists maintenance_no_update on storage.objects;
drop policy if exists maintenance_no_delete on storage.objects;

commit;
