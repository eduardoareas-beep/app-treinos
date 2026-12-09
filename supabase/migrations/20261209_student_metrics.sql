-- Painel do personal mais rápido: adesão, risco de abandono e adesão semanal de
-- cada aluno ficam guardados em student_metrics, em vez de recalculados em JS
-- (com 120 dias de treinos de todos os alunos) a cada abertura de /painel.
--
-- Quem calcula continua sendo o app (lib/adherence.ts e lib/churn.ts), para a
-- regra existir num lugar só. O banco guarda o resultado e sabe quando ele
-- deixou de valer: todo gatilho abaixo marca o aluno como desatualizado e soma
-- 1 na versão. O app recalcula só esses alunos e grava com
-- save_student_metrics, que recusa a gravação se a versão mudou no meio do
-- cálculo. O cron diário recalcula todo mundo (o "hoje" muda os números).
--
-- Ordem: 1) este arquivo no SQL editor do Supabase; 2) publicar o app.
-- Sem o passo 2 nada muda; o app antigo ignora a tabela.
-- O mesmo bloco está em supabase/schema.sql, que segue sendo a fonte da verdade.
begin;

create table if not exists public.student_metrics (
  student_id   uuid primary key references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  version      bigint not null default 0,      -- +1 a cada mudança nos dados do aluno
  fresh        boolean not null default false, -- false: dados mudaram desde o cálculo
  format       smallint not null default 0,    -- versão do cálculo no app (METRICS_FORMAT)
  computed_on  date,                           -- "hoje" (fuso do Brasil) do cálculo
  computed_at  timestamptz,
  adherence    jsonb,                          -- lib/adherence.ts Adherence
  risk         jsonb,                          -- lib/churn.ts ChurnRisk (null: sem conta)
  weeks        jsonb                           -- status nas últimas 12 semanas (gráfico)
);
create index if not exists student_metrics_personal_idx on public.student_metrics (personal_id);

alter table public.student_metrics enable row level security;
drop policy if exists student_metrics_select on public.student_metrics;
create policy student_metrics_select on public.student_metrics
  for select to authenticated using (personal_id = (select auth.uid()));
-- Sem policy de escrita: só save_student_metrics e os gatilhos gravam.

-- Marca alunos como desatualizados. Roda nos gatilhos, com o usuário de quem
-- mexeu (aluno registrando treino, personal editando ficha), por isso definer.
create or replace function public.invalidate_student_metrics(p_student_ids uuid[])
returns void
language sql
security definer set search_path = public
as $$
  insert into public.student_metrics (student_id, personal_id, version, fresh)
  select s.id, s.personal_id, 1, false
    from public.students s
   where s.id = any (p_student_ids)
  on conflict (student_id) do update
    set version = student_metrics.version + 1,
        fresh = false;
$$;
revoke execute on function public.invalidate_student_metrics(uuid[]) from public, anon, authenticated;

create or replace function public.student_metrics_touch()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if tg_table_name = 'workout_schedule' then
    select array_agg(w.student_id) into v_ids
      from public.workouts w
     where w.id in (
       select (case when tg_op = 'DELETE' then old.workout_id else new.workout_id end)
       union
       select (case when tg_op = 'UPDATE' then old.workout_id end)
     );
  elsif tg_op = 'DELETE' then
    v_ids := array[old.student_id];
  elsif tg_op = 'UPDATE' then
    v_ids := array[new.student_id, old.student_id];
  else
    v_ids := array[new.student_id];
  end if;
  if v_ids is not null then
    perform public.invalidate_student_metrics(v_ids);
  end if;
  return null;
end;
$$;

drop trigger if exists student_metrics_touch on public.session_logs;
create trigger student_metrics_touch
  after insert or update or delete on public.session_logs
  for each row execute function public.student_metrics_touch();

drop trigger if exists student_metrics_touch on public.workouts;
create trigger student_metrics_touch
  after insert or update or delete on public.workouts
  for each row execute function public.student_metrics_touch();

drop trigger if exists student_metrics_touch on public.workout_schedule;
create trigger student_metrics_touch
  after insert or update or delete on public.workout_schedule
  for each row execute function public.student_metrics_touch();

drop trigger if exists student_metrics_touch on public.payments;
create trigger student_metrics_touch
  after insert or update or delete on public.payments
  for each row execute function public.student_metrics_touch();

-- Aluno: só as colunas que entram no cálculo. last_seen_at muda a cada hora de
-- uso, mas só o dia importa para o risco.
create or replace function public.student_metrics_touch_student()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.invalidate_student_metrics(array[new.id]);
  return null;
end;
$$;

drop trigger if exists student_metrics_touch on public.students;
create trigger student_metrics_touch
  after update on public.students
  for each row
  when (
    old.user_id is distinct from new.user_id
    or old.weekly_target is distinct from new.weekly_target
    or old.created_at is distinct from new.created_at
    or (old.last_seen_at at time zone 'America/Sao_Paulo')::date
       is distinct from (new.last_seen_at at time zone 'America/Sao_Paulo')::date
  )
  execute function public.student_metrics_touch_student();

-- Grava o cálculo do app. p_rows: [{student_id, version, format, computed_on,
-- adherence, risk, weeks}], version = a lida antes de calcular (0 se não havia linha).
-- Se um gatilho rodou no meio, a versão não bate e a linha fica desatualizada
-- para o próximo cálculo. Personal grava só os próprios alunos; o cron (chave
-- de serviço) grava todos. Devolve quantas linhas gravou.
create or replace function public.save_student_metrics(p_rows jsonb)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  v_count integer;
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not v_service and auth.uid() is null then
    raise exception 'Sem sessão' using errcode = '42501';
  end if;

  with input as (
    select (r ->> 'student_id')::uuid as student_id,
           coalesce((r ->> 'version')::bigint, 0) as version,
           coalesce((r ->> 'format')::smallint, 0) as format,
           (r ->> 'computed_on')::date as computed_on,
           r -> 'adherence' as adherence,
           nullif(r -> 'risk', 'null'::jsonb) as risk,
           r -> 'weeks' as weeks
      from jsonb_array_elements(p_rows) r
  ), saved as (
    insert into public.student_metrics as m
      (student_id, personal_id, version, fresh, format, computed_on, computed_at, adherence, risk, weeks)
    select i.student_id, s.personal_id, i.version, true, i.format, i.computed_on, now(), i.adherence, i.risk, i.weeks
      from input i
      join public.students s on s.id = i.student_id
     where v_service or s.personal_id = auth.uid()
    on conflict (student_id) do update
      set fresh = true,
          format = excluded.format,
          computed_on = excluded.computed_on,
          computed_at = excluded.computed_at,
          adherence = excluded.adherence,
          risk = excluded.risk,
          weeks = excluded.weeks
      where m.version = excluded.version
    returning 1
  )
  select count(*) into v_count from saved;
  return v_count;
end;
$$;
revoke execute on function public.save_student_metrics(jsonb) from public, anon;
grant execute on function public.save_student_metrics(jsonb) to authenticated, service_role;

commit;
