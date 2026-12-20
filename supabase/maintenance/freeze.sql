-- Congela escritas durante a troca de banco. Rodar no projeto ANTIGO antes do
-- dump final. O dump leva estes gatilhos: rodar unfreeze.sql no projeto NOVO
-- depois do restore.
begin;

create or replace function public.maintenance_block() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'manutencao_em_andamento';
end $$;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop trigger if exists maintenance_block on public.%I', t.tablename);
    execute format(
      'create trigger maintenance_block before insert or update or delete on public.%I for each statement execute function public.maintenance_block()',
      t.tablename);
  end loop;
end $$;

-- storage.objects não é nosso: política restritiva em vez de gatilho.
drop policy if exists maintenance_no_insert on storage.objects;
drop policy if exists maintenance_no_update on storage.objects;
drop policy if exists maintenance_no_delete on storage.objects;
create policy maintenance_no_insert on storage.objects as restrictive for insert to anon, authenticated with check (false);
create policy maintenance_no_update on storage.objects as restrictive for update to anon, authenticated using (false);
create policy maintenance_no_delete on storage.objects as restrictive for delete to anon, authenticated using (false);

commit;
