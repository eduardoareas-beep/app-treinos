-- Refatoração "untangle": correções de banco que o app passa a exigir.
-- Ordem: 1) este arquivo no SQL editor do Supabase; 2) publicar o app, logo em
-- seguida; 3) 20261205_untangle_paid_gerado.sql.
-- Cada bloco também está em supabase/schema.sql, que segue sendo a fonte da verdade.
begin;

-- ======================= PAYMENTS: paid segue status =======================
-- Antes: paid e status gravados à parte e podiam divergir (cobrança excluída no
-- Asaas ficava "canceled" mas continuava paid = true). Passo 1: a coluna continua
-- comum e um gatilho a preenche, então a versão antiga do app (que grava paid) e a
-- nova funcionam. O passo 2 (20261205_untangle_paid_gerado.sql) vem depois do deploy.
create or replace function public.payments_paid_from_status()
returns trigger
language plpgsql
as $$
begin
  new.paid := new.status in ('confirmed', 'received');
  return new;
end;
$$;

do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'payments'
               and column_name = 'paid' and is_generated = 'NEVER') then
    update public.payments set status = 'received' where paid and status in ('pending', 'overdue');
    update public.payments set paid = status in ('confirmed', 'received')
     where paid is distinct from (status in ('confirmed', 'received'));
    drop trigger if exists payments_paid_from_status on public.payments;
    create trigger payments_paid_from_status
      before insert or update on public.payments
      for each row execute function public.payments_paid_from_status();
  end if;
end $$;

-- ======================= SEGURANÇA =======================
-- Papel fixo; escrita do personal só para os próprios alunos; desvincular tira
-- a conta das conversas; o peso do check-in vira avaliação pelo banco.

-- O papel (personal/aluno) só muda pelas funções do banco (vincular convite),
-- nunca por um update vindo do app.
create or replace function public.profiles_keep_role()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role and current_user in ('authenticated', 'anon') then
    raise exception 'O papel da conta não pode ser alterado' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_keep_role on public.profiles;
create trigger profiles_keep_role
  before update on public.profiles
  for each row execute function public.profiles_keep_role();

-- O aluno é do personal logado (usado nas policies de escrita do personal).
create or replace function public.is_my_student(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.students
    where id = p_student_id and personal_id = auth.uid()
  );
$$;

drop policy if exists workouts_insert on public.workouts;
create policy workouts_insert on public.workouts
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists workouts_update on public.workouts;
create policy workouts_update on public.workouts
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists anamneses_personal_all on public.anamneses;
create policy anamneses_personal_all on public.anamneses
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists appointments_personal_all on public.appointments;
create policy appointments_personal_all on public.appointments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()) and (student_id is null or public.is_my_student(student_id)));

drop policy if exists assessments_insert on public.assessments;
create policy assessments_insert on public.assessments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists assessments_update on public.assessments;
create policy assessments_update on public.assessments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists checkin_assignments_insert on public.checkin_assignments;
create policy checkin_assignments_insert on public.checkin_assignments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists checkin_assignments_update on public.checkin_assignments;
create policy checkin_assignments_update on public.checkin_assignments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists checkin_responses_insert on public.checkin_responses;
create policy checkin_responses_insert on public.checkin_responses
  for insert with check (
    (personal_id = (select auth.uid()) and public.is_my_student(student_id))
    or exists (select 1 from public.students s
               where s.id = student_id and s.user_id = (select auth.uid())
                 and s.personal_id = checkin_responses.personal_id)
  );

drop policy if exists checkin_responses_update on public.checkin_responses;
create policy checkin_responses_update on public.checkin_responses
  for update using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  ) with check (
    (personal_id = (select auth.uid()) and public.is_my_student(student_id))
    or exists (select 1 from public.students s
               where s.id = student_id and s.user_id = (select auth.uid())
                 and s.personal_id = checkin_responses.personal_id)
  );

drop policy if exists monthly_reports_insert on public.monthly_reports;
create policy monthly_reports_insert on public.monthly_reports
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists monthly_reports_update on public.monthly_reports;
create policy monthly_reports_update on public.monthly_reports
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

-- Cota de IA só conta para alunos do próprio personal; séries só na sessão do mesmo aluno.
drop policy if exists ai_usage_own_insert on public.ai_usage;
create policy ai_usage_own_insert on public.ai_usage
  for insert with check (
    personal_id = (select auth.uid()) and (student_id is null or public.is_my_student(student_id))
  );

drop policy if exists sets_insert on public.session_sets;
create policy sets_insert on public.session_sets
  for insert with check (
    student_id in (select public.my_student_ids())
    and exists (select 1 from public.session_logs l
                where l.id = session_id and l.student_id = session_sets.student_id)
  );
drop policy if exists sets_update on public.session_sets;
create policy sets_update on public.session_sets
  for update using (student_id in (select public.my_student_ids()))
  with check (
    student_id in (select public.my_student_ids())
    and exists (select 1 from public.session_logs l
                where l.id = session_id and l.student_id = session_sets.student_id)
  );

-- O personal desvincula um aluno (ex.: link usado pela pessoa errada). O
-- aluno volta a ficar sem conta ligada, ganha novo código de convite e a
-- conta antiga sai das conversas deste personal.
create or replace function public.unlink_student(p_student_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.students
   where id = p_student_id and personal_id = auth.uid() and user_id is not null
   for update;
  if v_user is null then
    return;
  end if;

  update public.students
     set user_id = null,
         invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
   where id = p_student_id;

  delete from public.thread_members m
   using public.threads t
   where m.thread_id = t.id and t.personal_id = auth.uid() and m.user_id = v_user;
end;
$$;

-- ======================= RESTRIÇÕES =======================
-- Os CHECKs antes ficavam em blocos "duplicate_object" e nunca mudavam em bancos
-- existentes. Recriados para garantir a versão atual.

alter table public.workouts drop constraint if exists workouts_schedule_mode_chk;
alter table public.workouts add constraint workouts_schedule_mode_chk
  check (schedule_mode in ('none', 'weekly', 'rotation'));

alter table public.assessments drop constraint if exists assessments_protocol_check;
alter table public.assessments add constraint assessments_protocol_check
  check (protocol is null or protocol in ('pollock7', 'pollock3', 'guedes', 'petroski'));

alter table public.assessments drop constraint if exists assessments_vo2_method_check;
alter table public.assessments add constraint assessments_vo2_method_check
  check (vo2_method is null or vo2_method in ('cooper', 'manual'));

alter table public.workout_items drop constraint if exists workout_items_kind_check;
alter table public.workout_items add constraint workout_items_kind_check
  check (kind in ('strength', 'tabata', 'amrap', 'emom', 'fortime', 'run'));

alter table public.session_logs drop constraint if exists session_logs_rpe_check;
alter table public.session_logs add constraint session_logs_rpe_check
  check (rpe between 1 and 10);

alter table public.ai_usage drop constraint if exists ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('generate_workout', 'import_workout', 'substitute_exercise'));

alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider in ('manual', 'asaas'));

alter table public.subscriptions drop constraint if exists subscriptions_cycle_check;
alter table public.subscriptions add constraint subscriptions_cycle_check
  check (cycle in ('MONTHLY', 'QUARTERLY', 'SEMIANNUALLY'));

alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments add constraint payments_provider_check
  check (provider in ('manual', 'asaas'));

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'confirmed', 'received', 'overdue', 'refunded', 'canceled'));


-- =====================================================================
--  FICHAS: criar e copiar só por estas funções (uma lista de colunas)
-- =====================================================================
-- Toda ficha nova (em branco, modelo, IA, importação, cópia, fase de ciclo)
-- passa por aqui, numa transação. Desativar "a atual" só desativa as fichas
-- que valem hoje: fases agendadas para depois continuam.

-- Hoje no fuso do Brasil (o mesmo de lib/dates.ts).
create or replace function public.local_today()
returns date
language sql stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;

create or replace function public.deactivate_current_workouts(p_student_id uuid)
returns void
language sql
security invoker set search_path = public
as $$
  update public.workouts set active = false
   where student_id = p_student_id and active
     and (start_date is null or start_date <= public.local_today());
$$;

-- Exercícios de um dia para outro, mesma ordem.
create or replace function public.copy_day_items(p_src_day uuid, p_dst_day uuid)
returns void
language sql
security invoker set search_path = public
as $$
  insert into public.workout_items
    (day_id, exercise_id, catalog_id, name, muscle_group, image_url, image2_url, media_url,
     sets, reps, load, rest_seconds, notes, order_index, kind, config, progression)
  select p_dst_day, exercise_id, catalog_id, name, muscle_group, image_url, image2_url, media_url,
         sets, reps, load, rest_seconds, notes, order_index, kind, config, progression
    from public.workout_items
   where day_id = p_src_day;
$$;

-- Dias, agenda e exercícios de uma ficha para outra.
create or replace function public.copy_workout_days(p_src uuid, p_dst uuid)
returns void
language plpgsql
security invoker set search_path = public
as $$
declare
  d record;
  v_day uuid;
begin
  for d in select * from public.workout_days where workout_id = p_src order by order_index loop
    insert into public.workout_days (workout_id, label, title, order_index)
    values (p_dst, d.label, d.title, d.order_index)
    returning id into v_day;

    insert into public.workout_schedule (workout_id, weekday, day_id)
    select p_dst, s.weekday, v_day from public.workout_schedule s
     where s.workout_id = p_src and s.day_id = d.id;

    perform public.copy_day_items(d.id, v_day);
  end loop;
end;
$$;

-- Exercícios vindos de JSON (modelo, rascunho da IA/importação).
create or replace function public.insert_items_json(p_day uuid, p_items jsonb)
returns void
language sql
security invoker set search_path = public
as $$
  insert into public.workout_items
    (day_id, exercise_id, catalog_id, name, muscle_group, image_url, image2_url, media_url,
     sets, reps, load, rest_seconds, notes, order_index, kind, config, progression)
  select p_day,
         (select e.id from public.exercises e where e.id = nullif(i ->> 'exercise_id', '')::uuid),
         (select c.id from public.exercise_catalog c where c.id = nullif(i ->> 'catalog_id', '')::uuid),
         i ->> 'name', i ->> 'muscle_group', i ->> 'image_url', i ->> 'image2_url', i ->> 'media_url',
         i ->> 'sets', i ->> 'reps', i ->> 'load', round(nullif(i ->> 'rest_seconds', '')::numeric)::int, i ->> 'notes',
         coalesce(round((i ->> 'order_index')::numeric)::int, (n - 1)::int),
         coalesce(i ->> 'kind', 'strength'),
         coalesce(i -> 'config', '{}'),
         coalesce(i -> 'progression', '{"type": "double"}')
    from jsonb_array_elements(coalesce(p_items, '[]')) with ordinality as x(i, n);
$$;

-- Cria uma ficha completa para um aluno meu. p_workout:
-- { name, goal?, active?, start_date?, weeks?, schedule_mode?,
--   days: [{ label, title?, weekdays?: [0-6], items: [...] }] }
create or replace function public.create_workout(
  p_student_id         uuid,
  p_workout            jsonb,
  p_deactivate_current boolean
) returns uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  v_workout uuid;
  v_day uuid;
  d jsonb;
  n bigint;
begin
  if not exists (select 1 from public.students where id = p_student_id and personal_id = auth.uid()) then
    raise exception 'Aluno não encontrado';
  end if;
  -- Ficha que só começa no futuro não desliga a atual: o aluno ficaria sem treino
  -- até lá. Na data, a nova passa à frente por ter início mais recente.
  if p_deactivate_current
     and coalesce(nullif(p_workout ->> 'start_date', '')::date, public.local_today()) <= public.local_today() then
    perform public.deactivate_current_workouts(p_student_id);
  end if;

  insert into public.workouts (student_id, personal_id, name, goal, active, start_date, weeks, schedule_mode)
  values (p_student_id, auth.uid(),
          coalesce(nullif(trim(p_workout ->> 'name'), ''), 'Ficha'),
          nullif(p_workout ->> 'goal', ''),
          coalesce((p_workout ->> 'active')::boolean, true),
          nullif(p_workout ->> 'start_date', '')::date,
          round(nullif(p_workout ->> 'weeks', '')::numeric)::int,
          coalesce(p_workout ->> 'schedule_mode', 'none'))
  returning id into v_workout;

  for d, n in select value, ordinality from jsonb_array_elements(coalesce(p_workout -> 'days', '[]')) with ordinality loop
    insert into public.workout_days (workout_id, label, title, order_index)
    values (v_workout,
            coalesce(nullif(d ->> 'label', ''), case when n <= 26 then chr(64 + n::int) else n::text end),
            nullif(d ->> 'title', ''),
            coalesce(round((d ->> 'order_index')::numeric)::int, (n - 1)::int))
    returning id into v_day;

    insert into public.workout_schedule (workout_id, weekday, day_id)
    select distinct v_workout, wd::int, v_day from jsonb_array_elements_text(coalesce(d -> 'weekdays', '[]')) wd
    on conflict (workout_id, weekday) do update set day_id = excluded.day_id;

    perform public.insert_items_json(v_day, d -> 'items');
  end loop;

  return v_workout;
end;
$$;

-- Cópia de uma ficha. Com data de término, vira a próxima fase (começa no dia
-- seguinte); sem término, nasce inativa para não substituir a atual de surpresa.
create or replace function public.duplicate_workout(p_workout_id uuid)
returns public.workouts
language plpgsql
security invoker set search_path = public
as $$
declare
  w public.workouts;
  v_next date;
  v_new public.workouts;
begin
  select * into w from public.workouts where id = p_workout_id and personal_id = auth.uid();
  if not found then
    raise exception 'Ficha não encontrada';
  end if;
  v_next := case when w.start_date is not null and w.weeks is not null
                 then w.start_date + w.weeks * 7 end;

  insert into public.workouts (student_id, personal_id, name, goal, active, start_date, weeks, schedule_mode)
  values (w.student_id, w.personal_id, w.name || ' (cópia)', w.goal,
          case when v_next is not null then w.active else false end,
          v_next, w.weeks, w.schedule_mode)
  returning * into v_new;

  perform public.copy_workout_days(w.id, v_new.id);
  return v_new;
end;
$$;

-- Cópia de um dia no fim da mesma ficha (sem a agenda: o dia da semana é do original).
create or replace function public.duplicate_day(p_day_id uuid)
returns public.workout_days
language plpgsql
security invoker set search_path = public
as $$
declare
  d public.workout_days;
  v_order int;
  v_new public.workout_days;
begin
  select * into d from public.workout_days where id = p_day_id;
  if not found then
    raise exception 'Dia não encontrado';
  end if;
  select coalesce(max(order_index), -1) + 1 into v_order from public.workout_days where workout_id = d.workout_id;

  insert into public.workout_days (workout_id, label, title, order_index)
  values (d.workout_id,
          -- primeira letra (ou número) que a ficha ainda não usa
          (select l from (
             select case when k < 26 then chr(65 + k) else (k + 1)::text end as l, k
               from generate_series(0, v_order + 26) k) c
            where not exists (select 1 from public.workout_days x
                               where x.workout_id = d.workout_id and x.label = c.l)
            order by k limit 1),
          case when d.title is null then null else d.title || ' (cópia)' end,
          v_order)
  returning * into v_new;

  perform public.copy_day_items(d.id, v_new.id);
  return v_new;
end;
$$;

-- Ciclo: uma cópia da ficha por fase, ajustando séries, reps e descanso dos
-- exercícios de força. p_phases: [{name, start_date, weeks, sets, reps,
-- rest_seconds, sets_factor, base_sets, note}]. Fases futuras não notificam na
-- criação; o cron avisa no dia em que cada uma começa.
create or replace function public.plan_cycle(p_workout_id uuid, p_phases jsonb)
returns setof uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  w public.workouts;
  ph jsonb;
  v_new uuid;
begin
  select * into w from public.workouts where id = p_workout_id;
  if not found then
    raise exception 'Ficha não encontrada';
  end if;
  if jsonb_array_length(coalesce(p_phases, '[]')) = 0 or jsonb_array_length(p_phases) > 12 then
    raise exception 'O ciclo precisa ter de 1 a 12 fases';
  end if;

  for ph in select value from jsonb_array_elements(p_phases) loop
    insert into public.workouts (student_id, personal_id, name, goal, active, start_date, weeks, schedule_mode)
    values (w.student_id, w.personal_id, coalesce(nullif(ph ->> 'name', ''), w.name), w.goal, true,
            (ph ->> 'start_date')::date, (ph ->> 'weeks')::int, w.schedule_mode)
    returning id into v_new;

    perform public.copy_workout_days(w.id, v_new);

    update public.workout_items i set
      sets = case
               when ph ->> 'sets' is not null then ph ->> 'sets'
               when ph ? 'sets_factor' then greatest(1, round(
                 coalesce(substring(coalesce(ph ->> 'base_sets', i.sets) from '\d+')::numeric, 3)
                 * (ph ->> 'sets_factor')::numeric))::int::text
               else i.sets
             end,
      reps = coalesce(ph ->> 'reps', i.reps),
      rest_seconds = coalesce((ph ->> 'rest_seconds')::int, i.rest_seconds),
      notes = case when ph ->> 'note' is not null
                   then concat_ws(' · ', nullif(i.notes, ''), ph ->> 'note') else i.notes end
      from public.workout_days d
     where d.workout_id = v_new and i.day_id = d.id and i.kind = 'strength';

    return next v_new;
  end loop;
end;
$$;

-- Salva a ficha (dias, exercícios, blocos, progressão, dias da semana) como modelo.
create or replace function public.save_workout_template(p_workout_id uuid, p_name text)
returns uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  w public.workouts;
  v_id uuid;
begin
  select * into w from public.workouts where id = p_workout_id and personal_id = auth.uid();
  if not found then
    raise exception 'Ficha não encontrada';
  end if;

  insert into public.workout_templates (personal_id, name, goal, schedule_mode, weeks, days)
  values (
    w.personal_id,
    coalesce(nullif(trim(p_name), ''), w.name),
    w.goal,
    w.schedule_mode,
    w.weeks,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', d.label,
        'title', d.title,
        'order_index', d.order_index,
        'weekdays', coalesce((select jsonb_agg(s.weekday) from public.workout_schedule s
                               where s.workout_id = w.id and s.day_id = d.id), '[]'),
        'items', coalesce((select jsonb_agg(to_jsonb(i) - 'id' - 'day_id' - 'created_at' order by i.order_index)
          from public.workout_items i where i.day_id = d.id), '[]')
      ) order by d.order_index)
      from public.workout_days d where d.workout_id = w.id
    ), '[]')
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Aplica um modelo a vários alunos numa transação (falha em um desfaz tudo).
-- Devolve as fichas criadas.
drop function if exists public.apply_template(uuid, uuid[], date, boolean);
create function public.apply_template(
  p_template_id        uuid,
  p_student_ids        uuid[],
  p_start_date         date,
  p_deactivate_current boolean
) returns setof uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  t public.workout_templates;
  v_student uuid;
  v_weekly boolean;
begin
  select * into t from public.workout_templates where id = p_template_id;
  if not found then
    raise exception 'Modelo não encontrado';
  end if;
  if coalesce(array_length(p_student_ids, 1), 0) = 0 or array_length(p_student_ids, 1) > 50 then
    raise exception 'Escolha de 1 a 50 alunos';
  end if;
  -- Agenda semanal só faz sentido com data de início
  v_weekly := t.schedule_mode = 'weekly' and p_start_date is not null;

  foreach v_student in array p_student_ids loop
    return next public.create_workout(v_student, jsonb_build_object(
      'name', t.name,
      'goal', t.goal,
      'start_date', p_start_date,
      'weeks', case when p_start_date is null then null else t.weeks end,
      'schedule_mode', case when t.schedule_mode = 'weekly' and not v_weekly then 'rotation' else t.schedule_mode end,
      'days', case when v_weekly then t.days
                   else coalesce((select jsonb_agg(d - 'weekdays') from jsonb_array_elements(t.days) d), '[]') end
    ), p_deactivate_current);
  end loop;
end;
$$;

revoke execute on function public.deactivate_current_workouts(uuid) from public, anon;
revoke execute on function public.copy_day_items(uuid, uuid) from public, anon;
revoke execute on function public.copy_workout_days(uuid, uuid) from public, anon;
revoke execute on function public.insert_items_json(uuid, jsonb) from public, anon;
revoke execute on function public.create_workout(uuid, jsonb, boolean) from public, anon;
revoke execute on function public.duplicate_workout(uuid) from public, anon;
revoke execute on function public.duplicate_day(uuid) from public, anon;
revoke execute on function public.apply_template(uuid, uuid[], date, boolean) from public, anon;
revoke execute on function public.plan_cycle(uuid, jsonb) from public, anon;
revoke execute on function public.save_workout_template(uuid, text) from public, anon;


-- O peso respondido no check-in (campo "peso" do modelo) vira uma avaliação,
-- para os gráficos. Só o banco grava: o aluno não escreve em assessments.
-- Uma avaliação por resposta, mesmo que ela volte a rascunho e seja reenviada.
alter table public.assessments add column if not exists checkin_response_id uuid
  references public.checkin_responses (id) on delete set null;
create unique index if not exists assessments_checkin_response_key
  on public.assessments (checkin_response_id);
create or replace function public.checkin_weight_to_assessment()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_peso numeric;
begin
  if new.status <> 'enviado' or (tg_op = 'UPDATE' and old.status = 'enviado') then
    return new;
  end if;
  if jsonb_typeof(new.answers -> 'peso') <> 'number' then
    return new;
  end if;
  v_peso := (new.answers ->> 'peso')::numeric;
  if v_peso > 0 then
    insert into public.assessments (student_id, personal_id, date, weight, checkin_response_id)
    values (new.student_id, new.personal_id, public.local_today(), v_peso, new.id)
    on conflict (checkin_response_id) do update set weight = excluded.weight, date = excluded.date;
  end if;
  return new;
end;
$$;
drop trigger if exists checkin_weight_to_assessment on public.checkin_responses;
create trigger checkin_weight_to_assessment
  after insert or update of status on public.checkin_responses
  for each row execute function public.checkin_weight_to_assessment();

commit;
