-- =====================================================================
--  App de Fichas de Treino — Schema + RLS (Supabase / Postgres)
--  Cole este arquivo inteiro no SQL Editor do Supabase e rode uma vez.
-- =====================================================================

create extension if not exists "pgcrypto";

-- =====================================================================
--  PROFILES  (1:1 com auth.users)
-- =====================================================================
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'personal' check (role in ('personal', 'aluno')),
  full_name   text,
  created_at  timestamptz not null default now()
);

-- Cria o profile automaticamente quando um usuário se cadastra.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'role', 'personal'),
    new.raw_user_meta_data ->> 'full_name'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
--  STUDENTS  (alunos cadastrados por um personal)
-- =====================================================================
create table if not exists public.students (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,
  full_name    text not null,
  email        text,
  phone        text,
  goal         text,
  notes        text,
  invite_code  text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  created_at   timestamptz not null default now()
);
create index if not exists students_personal_idx on public.students (personal_id);
create index if not exists students_user_idx on public.students (user_id);

-- =====================================================================
--  EXERCISES  (biblioteca do personal)
-- =====================================================================
create table if not exists public.exercises (
  id            uuid primary key default gen_random_uuid(),
  personal_id   uuid not null references public.profiles (id) on delete cascade,
  name          text not null,
  muscle_group  text,
  image_url     text,
  image2_url    text,
  media_url     text,
  instructions  text,
  created_at    timestamptz not null default now()
);
create index if not exists exercises_personal_idx on public.exercises (personal_id);

-- =====================================================================
--  WORKOUTS  (fichas de treino, ligadas a um aluno)
-- =====================================================================
create table if not exists public.workouts (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  name         text not null default 'Ficha de treino',
  goal         text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create index if not exists workouts_student_idx on public.workouts (student_id);

-- =====================================================================
--  WORKOUT_DAYS  (Treino A, B, C... dentro de uma ficha)
-- =====================================================================
create table if not exists public.workout_days (
  id           uuid primary key default gen_random_uuid(),
  workout_id   uuid not null references public.workouts (id) on delete cascade,
  label        text not null default 'A',
  title        text,
  order_index  int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists workout_days_workout_idx on public.workout_days (workout_id);

-- =====================================================================
--  WORKOUT_ITEMS  (exercícios de um dia de treino)
--  Guarda snapshot do nome/mídia para não quebrar se o exercício da
--  biblioteca for editado ou removido depois.
-- =====================================================================
create table if not exists public.workout_items (
  id            uuid primary key default gen_random_uuid(),
  day_id        uuid not null references public.workout_days (id) on delete cascade,
  exercise_id   uuid references public.exercises (id) on delete set null,
  name          text not null,
  muscle_group  text,
  image_url     text,
  image2_url    text,
  media_url     text,
  sets          text,
  reps          text,
  load          text,
  rest_seconds  int,
  notes         text,
  order_index   int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists workout_items_day_idx on public.workout_items (day_id);

-- =====================================================================
--  SESSION_LOGS  (aluno marca um treino como concluído)
-- =====================================================================
create table if not exists public.session_logs (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students (id) on delete cascade,
  day_id        uuid references public.workout_days (id) on delete set null,
  detail        jsonb,
  completed_at  timestamptz not null default now()
);
create index if not exists session_logs_student_idx on public.session_logs (student_id);



-- =====================================================================
--  ROW LEVEL SECURITY
-- =====================================================================
alter table public.profiles      enable row level security;
alter table public.students      enable row level security;
alter table public.exercises     enable row level security;
alter table public.workouts      enable row level security;
alter table public.workout_days  enable row level security;
alter table public.workout_items enable row level security;
alter table public.session_logs  enable row level security;

create or replace function public.my_student_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.students where user_id = auth.uid();
$$;

create or replace function public.is_my_personal(p uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.students
    where user_id = auth.uid() and personal_id = p
  );
$$;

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

-- ---------- PROFILES ----------
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    id = (select auth.uid())
    or public.is_my_personal(id)
    or exists (select 1 from public.students s
               where s.user_id = profiles.id and s.personal_id = (select auth.uid()))
  );

drop policy if exists profiles_upsert_own on public.profiles;
create policy profiles_upsert_own on public.profiles
  for insert with check (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = (select auth.uid()));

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

-- ---------- STUDENTS ----------
drop policy if exists students_personal_all on public.students;
drop policy if exists students_aluno_select on public.students;
drop policy if exists students_select on public.students;
create policy students_select on public.students
  for select using (personal_id = (select auth.uid()) or user_id = (select auth.uid()));
drop policy if exists students_insert on public.students;
create policy students_insert on public.students
  for insert with check (personal_id = (select auth.uid()));
drop policy if exists students_update on public.students;
create policy students_update on public.students
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
drop policy if exists students_delete on public.students;
create policy students_delete on public.students
  for delete using (personal_id = (select auth.uid()));

-- ---------- EXERCISES ----------
drop policy if exists exercises_personal_all on public.exercises;
drop policy if exists exercises_aluno_select on public.exercises;
drop policy if exists exercises_select on public.exercises;
create policy exercises_select on public.exercises
  for select using (personal_id = (select auth.uid()) or public.is_my_personal(personal_id));
drop policy if exists exercises_insert on public.exercises;
create policy exercises_insert on public.exercises
  for insert with check (personal_id = (select auth.uid()));
drop policy if exists exercises_update on public.exercises;
create policy exercises_update on public.exercises
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
drop policy if exists exercises_delete on public.exercises;
create policy exercises_delete on public.exercises
  for delete using (personal_id = (select auth.uid()));

-- ---------- WORKOUTS ----------
drop policy if exists workouts_personal_all on public.workouts;
drop policy if exists workouts_aluno_select on public.workouts;
drop policy if exists workouts_select on public.workouts;
create policy workouts_select on public.workouts
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
drop policy if exists workouts_insert on public.workouts;
create policy workouts_insert on public.workouts
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists workouts_update on public.workouts;
create policy workouts_update on public.workouts
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists workouts_delete on public.workouts;
create policy workouts_delete on public.workouts
  for delete using (personal_id = (select auth.uid()));

-- ---------- WORKOUT_DAYS ----------
drop policy if exists days_personal_all on public.workout_days;
drop policy if exists days_aluno_select on public.workout_days;
drop policy if exists days_select on public.workout_days;
create policy days_select on public.workout_days
  for select using (
    exists (select 1 from public.workouts w
            where w.id = workout_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
drop policy if exists days_insert on public.workout_days;
create policy days_insert on public.workout_days
  for insert with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists days_update on public.workout_days;
create policy days_update on public.workout_days
  for update using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists days_delete on public.workout_days;
create policy days_delete on public.workout_days
  for delete using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

-- ---------- WORKOUT_ITEMS ----------
drop policy if exists items_personal_all on public.workout_items;
drop policy if exists items_aluno_select on public.workout_items;
drop policy if exists items_select on public.workout_items;
create policy items_select on public.workout_items
  for select using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
drop policy if exists items_insert on public.workout_items;
create policy items_insert on public.workout_items
  for insert with check (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists items_update on public.workout_items;
create policy items_update on public.workout_items
  for update using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists items_delete on public.workout_items;
create policy items_delete on public.workout_items
  for delete using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );

-- ---------- SESSION_LOGS ----------
drop policy if exists logs_aluno_all on public.session_logs;
drop policy if exists logs_personal_select on public.session_logs;
drop policy if exists logs_select on public.session_logs;
create policy logs_select on public.session_logs
  for select using (
    student_id in (select public.my_student_ids())
    or exists (select 1 from public.students s
               where s.id = student_id and s.personal_id = (select auth.uid()))
  );
drop policy if exists logs_insert on public.session_logs;
create policy logs_insert on public.session_logs
  for insert with check (student_id in (select public.my_student_ids()));
drop policy if exists logs_update on public.session_logs;
create policy logs_update on public.session_logs
  for update using (student_id in (select public.my_student_ids()))
  with check (student_id in (select public.my_student_ids()));
drop policy if exists logs_delete on public.session_logs;
create policy logs_delete on public.session_logs
  for delete using (student_id in (select public.my_student_ids()));

-- =====================================================================
--  FASE 2 — avaliação física, anamnese, agenda, financeiro
-- =====================================================================

-- students: sexo e nascimento (usados no cálculo de % de gordura)
alter table public.students add column if not exists sex text check (sex in ('M', 'F'));
alter table public.students add column if not exists birth_date date;

-- =====================================================================
--  ASSESSMENTS  (avaliação física)
-- =====================================================================
create table if not exists public.assessments (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students (id) on delete cascade,
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  date           date not null default current_date,
  weight         numeric,
  height         numeric,
  body_fat       numeric,
  -- circunferências (cm)
  neck           numeric,
  shoulder       numeric,
  chest          numeric,
  waist          numeric,
  abdomen        numeric,
  hip            numeric,
  arm            numeric,
  thigh          numeric,
  calf           numeric,
  -- dobras cutâneas (mm) — protocolo Jackson & Pollock 7 dobras
  fold_triceps      numeric,
  fold_subscapular  numeric,
  fold_suprailiac   numeric,
  fold_abdominal    numeric,
  fold_chest        numeric,
  fold_midaxillary  numeric,
  fold_thigh        numeric,
  notes          text,
  photos         text[] not null default '{}',
  created_at     timestamptz not null default now()
);
create index if not exists assessments_student_idx on public.assessments (student_id);

-- =====================================================================
--  ANAMNESES  (uma por aluno — upsert por student_id)
-- =====================================================================
create table if not exists public.anamneses (
  student_id       uuid primary key references public.students (id) on delete cascade,
  personal_id      uuid not null references public.profiles (id) on delete cascade,
  objective        text,
  medical_history  text,
  injuries         text,
  medications      text,
  surgeries        text,
  restrictions     text,
  parq             boolean[] not null default '{f,f,f,f,f,f,f}',
  notes            text,
  updated_at       timestamptz not null default now()
);

-- =====================================================================
--  APPOINTMENTS  (agenda)
-- =====================================================================
create table if not exists public.appointments (
  id            uuid primary key default gen_random_uuid(),
  personal_id   uuid not null references public.profiles (id) on delete cascade,
  student_id    uuid references public.students (id) on delete set null,
  title         text not null default 'Aula',
  datetime      timestamptz not null,
  duration_min  int not null default 60,
  status        text not null default 'agendado' check (status in ('agendado', 'realizado', 'faltou')),
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists appointments_personal_idx on public.appointments (personal_id);

-- =====================================================================
--  PAYMENTS  (financeiro — apenas registro, não processa pagamento)
-- =====================================================================
create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  personal_id   uuid not null references public.profiles (id) on delete cascade,
  student_id    uuid not null references public.students (id) on delete cascade,
  description   text not null default 'Mensalidade',
  amount        numeric not null,
  due_date      date not null,
  status        text not null default 'pending',
  -- Derivado de status: o app grava só status, e as duas colunas nunca divergem.
  paid          boolean generated always as (status in ('confirmed', 'received')) stored,
  paid_date     timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists payments_personal_idx on public.payments (personal_id);

-- ---------- RLS: assessments / anamneses / appointments / payments ----------
-- Só o personal dono enxerga — não expostos ao aluno nesta fase.
alter table public.assessments  enable row level security;
alter table public.anamneses    enable row level security;
alter table public.appointments enable row level security;
alter table public.payments     enable row level security;

-- política de assessments criada mais abaixo (assessments_select), já une personal + aluno.

drop policy if exists anamneses_personal_all on public.anamneses;
create policy anamneses_personal_all on public.anamneses
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));

drop policy if exists appointments_personal_all on public.appointments;
create policy appointments_personal_all on public.appointments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()) and (student_id is null or public.is_my_student(student_id)));

-- política de payments criada mais abaixo (payments_select), já une personal + aluno.

-- =====================================================================
--  STORAGE  (fotos de progresso)
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('progress-photos', 'progress-photos', false)
on conflict (id) do nothing;

-- Caminho esperado: {personal_id}/{student_id}/{arquivo}
-- storage.foldername(name) retorna um array com os segmentos do path.
drop policy if exists progress_photos_personal_all on storage.objects;
create policy progress_photos_personal_all on storage.objects
  for all using (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- =====================================================================
--  FASE 3 — registro por série, calendário, adesão, chat, notificações
--  (idempotente: pode rodar o arquivo inteiro de novo)
-- =====================================================================

-- ---------- PROFILES: personal e aluno enxergam o nome um do outro ----------
-- (política unificada com profiles_select acima; nada a fazer aqui)

-- ---------- CALENDÁRIO ----------
alter table public.workouts add column if not exists start_date date;
alter table public.workouts add column if not exists weeks int check (weeks between 1 and 52);
alter table public.workouts add column if not exists schedule_mode text not null default 'none';
alter table public.workouts drop constraint if exists workouts_schedule_mode_chk;
alter table public.workouts add constraint workouts_schedule_mode_chk
  check (schedule_mode in ('none', 'weekly', 'rotation'));

create table if not exists public.workout_schedule (
  workout_id  uuid not null references public.workouts (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  day_id      uuid not null references public.workout_days (id) on delete cascade,
  primary key (workout_id, weekday)
);
alter table public.workout_schedule enable row level security;

drop policy if exists schedule_personal_all on public.workout_schedule;
drop policy if exists schedule_aluno_select on public.workout_schedule;
drop policy if exists schedule_select on public.workout_schedule;
create policy schedule_select on public.workout_schedule
  for select using (
    exists (select 1 from public.workouts w
            where w.id = workout_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
drop policy if exists schedule_insert on public.workout_schedule;
create policy schedule_insert on public.workout_schedule
  for insert with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists schedule_update on public.workout_schedule;
create policy schedule_update on public.workout_schedule
  for update using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
drop policy if exists schedule_delete on public.workout_schedule;
create policy schedule_delete on public.workout_schedule
  for delete using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

alter table public.session_logs add column if not exists scheduled_date date;
alter table public.session_logs add column if not exists started_at timestamptz;
create index if not exists session_logs_student_completed_idx
  on public.session_logs (student_id, completed_at desc);

-- ---------- ADESÃO ----------
alter table public.students add column if not exists weekly_target smallint
  check (weekly_target between 1 and 7);

-- ---------- REGISTRO POR SÉRIE ----------
create table if not exists public.session_sets (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.session_logs (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  exercise_id    uuid references public.exercises (id) on delete set null,
  exercise_name  text not null,
  set_index      smallint not null,
  reps           smallint,
  load_kg        numeric(6,2),
  done           boolean not null default true,
  performed_at   timestamptz not null default now()
);
create index if not exists session_sets_ex_idx
  on public.session_sets (student_id, exercise_id, performed_at);
create index if not exists session_sets_name_idx
  on public.session_sets (student_id, exercise_name, performed_at);
create index if not exists session_sets_session_idx on public.session_sets (session_id);
alter table public.session_sets enable row level security;

drop policy if exists sets_aluno_all on public.session_sets;
drop policy if exists sets_personal_select on public.session_sets;
drop policy if exists sets_select on public.session_sets;
create policy sets_select on public.session_sets
  for select using (
    student_id in (select public.my_student_ids())
    or exists (select 1 from public.students s
               where s.id = student_id and s.personal_id = (select auth.uid()))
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
drop policy if exists sets_delete on public.session_sets;
create policy sets_delete on public.session_sets
  for delete using (student_id in (select public.my_student_ids()));

-- Sem internet: cada treino concluído no aparelho leva um id gerado lá;
-- reenviar a mesma sessão não cria um segundo registro.
alter table public.session_logs add column if not exists client_id uuid;
create unique index if not exists session_logs_client_id_key on public.session_logs (client_id);

-- Converte registros antigos (uma carga em texto por exercício) em séries.
-- Só os logs anteriores ao envio com client_id (todo treino novo grava as
-- próprias séries; um treino só de blocos não ganha séries inventadas).
insert into public.session_sets
  (session_id, student_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at)
select l.id, l.student_id, wi.exercise_id, d ->> 'name', g.n, null,
       nullif(replace(substring(d ->> 'load' from '[0-9]+(?:[.,][0-9]+)?'), ',', '.'), '')::numeric,
       true, l.completed_at
  from public.session_logs l
  cross join lateral jsonb_array_elements(coalesce(l.detail, '[]'::jsonb)) d
  left join public.workout_items wi on wi.id = nullif(d ->> 'item_id', '')::uuid
  cross join lateral generate_series(1, greatest(coalesce((d ->> 'sets_done')::int, 0), 0)) g(n)
 where l.client_id is null
   and not exists (select 1 from public.session_sets ss where ss.session_id = l.id)
   and coalesce(d ->> 'name', '') <> '';

-- ---------- CHAT ----------
create table if not exists public.threads (
  id             uuid primary key default gen_random_uuid(),
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('direct', 'group')),
  student_id     uuid unique references public.students (id) on delete cascade,
  name           text,
  announce_only  boolean not null default false,
  created_at     timestamptz not null default now()
);

create table if not exists public.thread_members (
  thread_id     uuid not null references public.threads (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index if not exists thread_members_user_idx on public.thread_members (user_id);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  thread_id       uuid not null references public.threads (id) on delete cascade,
  sender_id       uuid not null references auth.users (id) on delete cascade,
  sender_name     text,
  body            text check (char_length(body) <= 4000),
  attachment_url  text,
  session_log_id  uuid references public.session_logs (id) on delete set null,
  meta            jsonb,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists messages_thread_idx on public.messages (thread_id, created_at desc);

alter table public.threads        enable row level security;
alter table public.thread_members enable row level security;
alter table public.messages       enable row level security;

create or replace function public.is_thread_member(t uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.thread_members
                 where thread_id = t and user_id = auth.uid());
$$;

drop policy if exists threads_member_select on public.threads;
create policy threads_member_select on public.threads
  for select using (public.is_thread_member(id) or personal_id = (select auth.uid()));

drop policy if exists members_select on public.thread_members;
create policy members_select on public.thread_members
  for select using (public.is_thread_member(thread_id));

drop policy if exists members_update_own on public.thread_members;
create policy members_update_own on public.thread_members
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists messages_member_select on public.messages;
create policy messages_member_select on public.messages
  for select using (public.is_thread_member(thread_id));

drop policy if exists messages_member_insert on public.messages;
create policy messages_member_insert on public.messages
  for insert with check (
    sender_id = (select auth.uid())
    and public.is_thread_member(thread_id)
    and exists (select 1 from public.threads t
                where t.id = thread_id
                  and (not t.announce_only or t.personal_id = (select auth.uid())))
  );

-- Nome do remetente gravado na mensagem (aluno não lê o perfil de outros alunos).
create or replace function public.messages_set_sender_name()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  select coalesce(p.full_name, 'Usuário') into new.sender_name
    from public.profiles p where p.id = new.sender_id;
  if new.sender_name is null then
    select s.full_name into new.sender_name
      from public.students s where s.user_id = new.sender_id limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists messages_sender_name on public.messages;
create trigger messages_sender_name before insert on public.messages
  for each row execute function public.messages_set_sender_name();

-- Conversa direta personal ↔ aluno (criada sob demanda).
create or replace function public.get_or_create_direct_thread(p_student_id uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  s public.students;
  v_id uuid;
begin
  select * into s from public.students where id = p_student_id;
  if s.id is null or (s.personal_id <> auth.uid() and coalesce(s.user_id, '00000000-0000-0000-0000-000000000000') <> auth.uid()) then
    raise exception 'Sem acesso a este aluno';
  end if;
  if s.user_id is null then
    raise exception 'O aluno ainda não vinculou a conta';
  end if;

  select id into v_id from public.threads where student_id = s.id;
  if v_id is null then
    insert into public.threads (personal_id, kind, student_id)
    values (s.personal_id, 'direct', s.id)
    returning id into v_id;
  end if;

  insert into public.thread_members (thread_id, user_id)
  values (v_id, s.personal_id), (v_id, s.user_id)
  on conflict do nothing;

  return v_id;
end;
$$;

-- Grupo: só o personal cria; membros = alunos vinculados dele.
create or replace function public.save_group(
  p_thread_id uuid, p_name text, p_announce_only boolean, p_student_ids uuid[]
) returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid := p_thread_id;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'personal') then
    raise exception 'Só o personal cria grupos';
  end if;

  if v_id is null then
    insert into public.threads (personal_id, kind, name, announce_only)
    values (auth.uid(), 'group', p_name, p_announce_only)
    returning id into v_id;
  else
    update public.threads set name = p_name, announce_only = p_announce_only
     where id = v_id and personal_id = auth.uid() and kind = 'group';
    if not found then raise exception 'Grupo não encontrado'; end if;
  end if;

  insert into public.thread_members (thread_id, user_id)
  values (v_id, auth.uid()) on conflict do nothing;

  delete from public.thread_members m
   where m.thread_id = v_id and m.user_id <> auth.uid()
     and m.user_id not in (select s.user_id from public.students s
                            where s.id = any (p_student_ids) and s.personal_id = auth.uid()
                              and s.user_id is not null);

  insert into public.thread_members (thread_id, user_id)
  select v_id, s.user_id from public.students s
   where s.id = any (p_student_ids) and s.personal_id = auth.uid() and s.user_id is not null
  on conflict do nothing;

  return v_id;
end;
$$;

create or replace function public.delete_group(p_thread_id uuid)
returns void
language sql
security definer set search_path = public
as $$
  delete from public.threads
   where id = p_thread_id and personal_id = auth.uid() and kind = 'group';
$$;

-- Apagar mensagem: o remetente, ou o personal dono da conversa.
create or replace function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.messages m
     set deleted_at = now(), body = null, attachment_url = null
    from public.threads t
   where m.id = p_message_id and t.id = m.thread_id
     and (m.sender_id = auth.uid() or t.personal_id = auth.uid());
end;
$$;

create or replace function public.mark_thread_read(p_thread_id uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.thread_members set last_read_at = now()
   where thread_id = p_thread_id and user_id = auth.uid();
$$;

-- Lista de conversas do usuário logado, já com título, última mensagem e não lidas.
create or replace function public.my_threads()
returns table (
  id uuid, kind text, title text, announce_only boolean, student_id uuid,
  last_body text, last_at timestamptz, unread int, member_count int
)
language sql stable security definer set search_path = public
as $$
  select t.id, t.kind,
         case
           when t.kind = 'group' then coalesce(t.name, 'Grupo')
           when t.personal_id = auth.uid() then (select s.full_name from public.students s where s.id = t.student_id)
           else coalesce((select p.full_name from public.profiles p where p.id = t.personal_id), 'Seu personal')
         end,
         t.announce_only, t.student_id,
         lm.body, coalesce(lm.created_at, t.created_at),
         (select count(*)::int from public.messages m2
           where m2.thread_id = t.id and m2.sender_id <> auth.uid()
             and m2.created_at > me.last_read_at and m2.deleted_at is null),
         (select count(*)::int from public.thread_members x where x.thread_id = t.id)
    from public.thread_members me
    join public.threads t on t.id = me.thread_id
    left join lateral (
      select coalesce(m.body, case when m.attachment_url is not null then '📷 Foto' end) as body, m.created_at
        from public.messages m
       where m.thread_id = t.id and m.deleted_at is null
       order by m.created_at desc limit 1
    ) lm on true
   where me.user_id = auth.uid()
   order by coalesce(lm.created_at, t.created_at) desc;
$$;

create or replace function public.unread_total()
returns int
language sql stable security definer set search_path = public
as $$
  select count(*)::int
    from public.messages m
    join public.thread_members me on me.thread_id = m.thread_id and me.user_id = auth.uid()
   where m.sender_id <> auth.uid() and m.created_at > me.last_read_at and m.deleted_at is null;
$$;

-- Anexos do chat: bucket privado, caminho {thread_id}/{arquivo}
insert into storage.buckets (id, name, public)
values ('chat', 'chat', false)
on conflict (id) do nothing;

drop policy if exists chat_member_all on storage.objects;
create policy chat_member_all on storage.objects
  for all using (
    bucket_id = 'chat'
    and public.is_thread_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'chat'
    and public.is_thread_member(((storage.foldername(name))[1])::uuid)
  );

-- ---------- NOTIFICAÇÕES ----------
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create table if not exists public.notification_prefs (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  workout_reminder   boolean not null default true,
  new_workout        boolean not null default true,
  messages           boolean not null default true,
  student_finished   boolean not null default false,
  weekly_digest      boolean not null default true,
  quiet_hours        boolean not null default true
);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  url         text,
  tag         text,
  dedupe_key  text unique,
  read_at     timestamptz,
  pushed_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_pending_idx on public.notifications (created_at) where pushed_at is null;

alter table public.push_subscriptions enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notifications      enable row level security;

drop policy if exists push_own_all on public.push_subscriptions;
create policy push_own_all on public.push_subscriptions
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists prefs_own_all on public.notification_prefs;
create policy prefs_own_all on public.notification_prefs
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists notif_own_select on public.notifications;
create policy notif_own_select on public.notifications
  for select using (user_id = (select auth.uid()));

drop policy if exists notif_own_update on public.notifications;
create policy notif_own_update on public.notifications
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Preferência com padrão quando o usuário nunca salvou nada.
create or replace function public.pref_enabled(p_user uuid, p_key text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select (to_jsonb(np) ->> p_key)::boolean from public.notification_prefs np where np.user_id = p_user),
    p_key <> 'student_finished'
  );
$$;

-- Mensagem nova → uma notificação por conversa (agrupada) para cada membro.
create or replace function public.notify_new_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  t public.threads;
  r record;
  v_title text;
begin
  select * into t from public.threads where id = new.thread_id;
  v_title := case when t.kind = 'group' then coalesce(t.name, 'Grupo') || ' · ' || coalesce(new.sender_name, '')
                  else coalesce(new.sender_name, 'Nova mensagem') end;

  for r in
    select m.user_id, p.role from public.thread_members m
      join public.profiles p on p.id = m.user_id
     where m.thread_id = new.thread_id and m.user_id <> new.sender_id
  loop
    if public.pref_enabled(r.user_id, 'messages') then
      insert into public.notifications (user_id, type, title, body, url, tag, dedupe_key)
      values (r.user_id, 'message', v_title,
              coalesce(left(new.body, 140), '📷 Foto'),
              case when r.role = 'personal' then '/painel/mensagens?t=' else '/treino/mensagens?t=' end || new.thread_id,
              'thread-' || new.thread_id,
              'msg:' || new.thread_id || ':' || r.user_id)
      on conflict (dedupe_key) do update
        set title = excluded.title, body = excluded.body, created_at = now(),
            read_at = null, pushed_at = null;
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_new_message();

-- Aluno concluiu treino → personal (desligado por padrão).
create or replace function public.notify_session_done()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  s public.students;
  v_day text;
begin
  select * into s from public.students where id = new.student_id;
  if s.id is null or not public.pref_enabled(s.personal_id, 'student_finished') then
    return new;
  end if;
  select coalesce(d.title, 'Treino ' || d.label) into v_day from public.workout_days d where d.id = new.day_id;
  insert into public.notifications (user_id, type, title, body, url, dedupe_key)
  values (s.personal_id, 'student_finished', s.full_name || ' concluiu um treino',
          coalesce(v_day, 'Treino'), '/painel/alunos/' || s.id, 'done:' || new.id)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
drop trigger if exists session_logs_notify on public.session_logs;
create trigger session_logs_notify after insert on public.session_logs
  for each row execute function public.notify_session_done();

-- Ficha nova já liberada → aluno. (Ficha agendada é avisada pelo cron no dia.)
create or replace function public.notify_new_workout()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_user uuid;
begin
  if not new.active or (new.start_date is not null and new.start_date > (now() at time zone 'America/Sao_Paulo')::date) then
    return new;
  end if;
  select user_id into v_user from public.students where id = new.student_id;
  if v_user is null or not public.pref_enabled(v_user, 'new_workout') then
    return new;
  end if;
  insert into public.notifications (user_id, type, title, body, url, dedupe_key)
  values (v_user, 'new_workout', 'Ficha nova disponível', new.name, '/treino', 'workout:' || new.id)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
drop trigger if exists workouts_notify on public.workouts;
create trigger workouts_notify after insert on public.workouts
  for each row execute function public.notify_new_workout();

-- ---------- REALTIME ----------
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- =====================================================================
--  FASE 4 — IA: gerar ficha e importar fichas (idempotente)
-- =====================================================================

-- Uso de IA por personal (limite diário e custo)
create table if not exists public.ai_usage (
  id             uuid primary key default gen_random_uuid(),
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  feature        text not null check (feature in ('generate_workout', 'import_workout')),
  input_tokens   int,
  output_tokens  int,
  created_at     timestamptz not null default now()
);
create index if not exists ai_usage_personal_idx on public.ai_usage (personal_id, created_at desc);
-- Trocas de exercício pelo aluno contam por aluno (ver TROCA DE EXERCÍCIO).
alter table public.ai_usage add column if not exists student_id uuid
  references public.students (id) on delete cascade;
alter table public.ai_usage enable row level security;

drop policy if exists ai_usage_own_select on public.ai_usage;
create policy ai_usage_own_select on public.ai_usage
  for select using (personal_id = (select auth.uid()));
drop policy if exists ai_usage_own_insert on public.ai_usage;
create policy ai_usage_own_insert on public.ai_usage
  for insert with check (
    personal_id = (select auth.uid()) and (student_id is null or public.is_my_student(student_id))
  );

-- Importações: um registro por arquivo enviado
create table if not exists public.import_jobs (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  file_path    text not null,
  file_name    text not null,
  status       text not null default 'pending'
               check (status in ('pending', 'processing', 'ready', 'error', 'saved')),
  result       jsonb,
  error        text,
  created_at   timestamptz not null default now()
);
create index if not exists import_jobs_personal_idx on public.import_jobs (personal_id, created_at desc);
alter table public.import_jobs enable row level security;

drop policy if exists import_jobs_own_all on public.import_jobs;
create policy import_jobs_own_all on public.import_jobs
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

-- Arquivos importados: bucket privado, caminho {personal_id}/{arquivo}
insert into storage.buckets (id, name, public)
values ('imports', 'imports', false)
on conflict (id) do nothing;

drop policy if exists imports_own_all on storage.objects;
create policy imports_own_all on storage.objects
  for all using (
    bucket_id = 'imports' and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'imports' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- =====================================================================
--  FASE 5 — avaliação completa (protocolos, bioimpedância, VO2, postura)
--           e treinos além de musculação (Tabata, AMRAP, EMOM, For Time, corrida)
-- =====================================================================

-- ---------- Avaliações ----------
alter table public.assessments add column if not exists protocol text;
alter table public.assessments add column if not exists fold_calf numeric;
-- Bioimpedância (valores digitados da balança)
alter table public.assessments add column if not exists bio_fat_pct numeric;
alter table public.assessments add column if not exists bio_muscle_kg numeric;
alter table public.assessments add column if not exists bio_water_pct numeric;
alter table public.assessments add column if not exists bio_visceral numeric;
alter table public.assessments add column if not exists bio_bmr int;
alter table public.assessments add column if not exists bio_metabolic_age int;
-- VO2máx (ml/kg/min); método 'cooper' guarda a distância percorrida em 12 min
alter table public.assessments add column if not exists vo2max numeric;
alter table public.assessments add column if not exists vo2_method text;
alter table public.assessments add column if not exists cooper_distance_m numeric;
-- Avaliação postural: {"desvio": "leve" | "moderado" | "acentuado"}
alter table public.assessments add column if not exists posture jsonb not null default '{}';
alter table public.assessments add column if not exists posture_notes text;

alter table public.assessments drop constraint if exists assessments_protocol_check;
alter table public.assessments add constraint assessments_protocol_check
  check (protocol is null or protocol in ('pollock7', 'pollock3', 'guedes', 'petroski'));
alter table public.assessments drop constraint if exists assessments_vo2_method_check;
alter table public.assessments add constraint assessments_vo2_method_check
  check (vo2_method is null or vo2_method in ('cooper', 'manual'));

-- Avaliações antigas com as 7 dobras preenchidas usaram Pollock 7
update public.assessments set protocol = 'pollock7'
 where protocol is null and fold_chest is not null and fold_midaxillary is not null
   and fold_triceps is not null and fold_subscapular is not null and fold_abdominal is not null
   and fold_suprailiac is not null and fold_thigh is not null;

-- O aluno lê (só leitura) as avaliações do próprio cadastro.
drop policy if exists assessments_personal_all on public.assessments;
drop policy if exists assessments_aluno_select on public.assessments;
drop policy if exists assessments_select on public.assessments;
create policy assessments_select on public.assessments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
drop policy if exists assessments_insert on public.assessments;
create policy assessments_insert on public.assessments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists assessments_update on public.assessments;
create policy assessments_update on public.assessments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists assessments_delete on public.assessments;
create policy assessments_delete on public.assessments
  for delete using (personal_id = (select auth.uid()));

-- ---------- Tipos de bloco na ficha ----------
alter table public.workout_items add column if not exists kind text not null default 'strength';
alter table public.workout_items add column if not exists config jsonb not null default '{}';
alter table public.workout_items drop constraint if exists workout_items_kind_check;
alter table public.workout_items add constraint workout_items_kind_check
  check (kind in ('strength', 'tabata', 'amrap', 'emom', 'fortime', 'run'));

-- =====================================================================
--  FASE 6 — treino sem internet (fila de envio idempotente)
--           e progressão de carga / ciclos / modelos do personal
-- =====================================================================

-- ---------- Sem internet ----------
-- session_logs.client_id fica junto de session_sets, mais acima.

drop function if exists public.finish_session(uuid, uuid, date, timestamptz, jsonb, jsonb);
create or replace function public.finish_session(
  p_student_id     uuid,
  p_day_id         uuid,
  p_scheduled_date date,
  p_started_at     timestamptz,
  p_detail         jsonb,
  p_sets           jsonb,
  p_client_id      uuid default null,
  p_completed_at   timestamptz default null
) returns uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  v_id uuid;
  -- Horário real da conclusão (gravado no aparelho), no máximo 7 dias atrás
  v_at timestamptz := least(coalesce(p_completed_at, now()), now());
begin
  if v_at < now() - interval '7 days' then
    v_at := now();
  end if;

  if p_client_id is not null then
    select id into v_id from public.session_logs where client_id = p_client_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  insert into public.session_logs
    (student_id, day_id, scheduled_date, started_at, detail, client_id, completed_at)
  values
    (p_student_id, p_day_id, p_scheduled_date, p_started_at, p_detail, p_client_id, v_at)
  on conflict (client_id) do nothing
  returning id into v_id;

  -- Corrida entre dois envios simultâneos: o outro já gravou
  if v_id is null then
    select id into v_id from public.session_logs where client_id = p_client_id;
    return v_id;
  end if;

  insert into public.session_sets
    (session_id, student_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at)
  select v_id, p_student_id,
         nullif(s ->> 'exercise_id', '')::uuid,
         s ->> 'exercise_name',
         (s ->> 'set_index')::smallint,
         nullif(s ->> 'reps', '')::smallint,
         nullif(s ->> 'load_kg', '')::numeric,
         coalesce((s ->> 'done')::boolean, true),
         v_at
    from jsonb_array_elements(coalesce(p_sets, '[]'::jsonb)) s;

  return v_id;
end;
$$;

-- ---------- Progressão de carga ----------
-- {"type": "double" | "linear" | "none", "step_kg": 2.5}; padrão dupla progressão
alter table public.workout_items
  add column if not exists progression jsonb not null default '{"type": "double"}';

-- Planejador de ciclo, modelos e cópias: seção "FICHAS", no fim do arquivo.

-- ---------- Modelos do personal ----------
create table if not exists public.workout_templates (
  id             uuid primary key default gen_random_uuid(),
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  name           text not null,
  goal           text,
  schedule_mode  text not null default 'none',
  weeks          int,
  days           jsonb not null default '[]',
  created_at     timestamptz not null default now()
);
create index if not exists workout_templates_personal_idx on public.workout_templates (personal_id);
alter table public.workout_templates enable row level security;

drop policy if exists workout_templates_own_all on public.workout_templates;
create policy workout_templates_own_all on public.workout_templates
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

-- =====================================================================
--  RISCO DE CHURN: esforço percebido e último acesso (docs/specs-churn-rpe.md)
-- ==============================================================-- =====================================================================
-- Nota de esforço (Borg CR10) que o aluno dá no fim do treino. O aluno já
-- pode atualizar os próprios registros pela policy logs_update.
alter table public.session_logs add column if not exists rpe smallint;
alter table public.session_logs drop constraint if exists session_logs_rpe_check;
alter table public.session_logs add constraint session_logs_rpe_check
  check (rpe between 1 and 10);

alter table public.students add column if not exists last_seen_at timestamptz;

-- O aluno só tem select em students; esta função grava o último acesso dele,
-- no máximo uma vez por hora.
create or replace function public.touch_last_seen()
returns void
language sql
security definer set search_path = public
as $$
  update public.students
     set last_seen_at = now()
   where user_id = auth.uid()
     and (last_seen_at is null or last_seen_at < now() - interval '1 hour');
$$;

-- =====================================================================
--  TROCA DE EXERCÍCIO PELO ALUNO (docs/specs-troca-exercicio.md)
-- =====================================================================
-- Sugestões da IA contam por aluno (15/24 h) e não entram na cota do personal.
-- A rota grava com a chave de serviço; o aluno não tem acesso direto à tabela.
-- (ai_usage.student_id: junto da tabela, mais acima)
alter table public.ai_usage drop constraint if exists ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('generate_workout', 'import_workout', 'substitute_exercise'));
create index if not exists ai_usage_student_idx on public.ai_usage (student_id, created_at desc)
  where student_id is not null;

-- =====================================================================
--  COBRANÇA E INADIMPLÊNCIA (docs/specs-proximas-features.md, seção 1)
--  Parte 1: mensalidade recorrente manual, régua e política de atraso.
-- =====================================================================
create table if not exists public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  personal_id              uuid not null references public.profiles (id) on delete cascade,
  student_id               uuid not null references public.students (id) on delete cascade,
  description              text not null default 'Mensalidade',
  amount                   numeric(10,2) not null check (amount > 0),
  due_day                  smallint not null check (due_day between 1 and 28),
  billing_type             text not null default 'UNDEFINED'
                           check (billing_type in ('UNDEFINED', 'PIX', 'CREDIT_CARD')),
  status                   text not null default 'active' check (status in ('active', 'canceled')),
  provider_subscription_id text unique,
  created_at               timestamptz not null default now()
);
alter table public.subscriptions add column if not exists provider text not null default 'manual';
alter table public.subscriptions add column if not exists cycle text not null default 'MONTHLY';
alter table public.subscriptions add column if not exists start_date date not null default current_date;
alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider in ('manual', 'asaas'));
alter table public.subscriptions drop constraint if exists subscriptions_cycle_check;
alter table public.subscriptions add constraint subscriptions_cycle_check
  check (cycle in ('MONTHLY', 'QUARTERLY', 'SEMIANNUALLY'));
create index if not exists subscriptions_personal_idx on public.subscriptions (personal_id);
create index if not exists subscriptions_student_idx on public.subscriptions (student_id);

alter table public.payments add column if not exists subscription_id uuid
  references public.subscriptions (id) on delete set null;
alter table public.payments add column if not exists provider text not null default 'manual';
alter table public.payments add column if not exists provider_payment_id text;
alter table public.payments add column if not exists invoice_url text;
alter table public.payments add column if not exists status text not null default 'pending';
alter table public.payments add column if not exists net_amount numeric(10,2);
alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments add constraint payments_provider_check
  check (provider in ('manual', 'asaas'));
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'confirmed', 'received', 'overdue', 'refunded', 'canceled'));
-- Bancos antigos: paid era gravado à parte e podia divergir de status (cobrança
-- excluída no Asaas continuava paga). Converte para coluna gerada a partir de status.
drop trigger if exists payments_paid_from_status on public.payments; -- transição da migração 20261204
drop function if exists public.payments_paid_from_status();
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'payments'
               and column_name = 'paid' and is_generated = 'NEVER') then
    update public.payments set status = 'received' where paid and status in ('pending', 'overdue');
    alter table public.payments drop column paid;
    alter table public.payments add column paid boolean
      generated always as (status in ('confirmed', 'received')) stored;
  end if;
end $$;
-- Índice único completo (não parcial): o upsert do webhook usa on conflict (provider_payment_id).
create unique index if not exists payments_provider_payment_key
  on public.payments (provider_payment_id);
-- Idempotência do cron: uma cobrança por assinatura e vencimento.
create unique index if not exists payments_subscription_due_uidx
  on public.payments (subscription_id, due_date);
create index if not exists payments_student_idx on public.payments (student_id, due_date);

create table if not exists public.billing_settings (
  personal_id       uuid primary key references public.profiles (id) on delete cascade,
  policy            text not null default 'avisar' check (policy in ('avisar', 'bloquear')),
  block_after_days  smallint not null default 7 check (block_after_days between 3 and 30),
  reminders         jsonb not null default
    '{"d_minus_3":true,"d0":true,"d_plus_1":true,"d_plus_3":true,"d_plus_7":true}',
  reminder_texts    jsonb not null default '{}',
  pix_key_manual    text
);
alter table public.students add column if not exists billing_waived_until date; -- cortesia
alter table public.notification_prefs add column if not exists billing boolean not null default true;

alter table public.subscriptions    enable row level security;
alter table public.billing_settings enable row level security;

drop policy if exists subscriptions_personal_all on public.subscriptions;
drop policy if exists subscriptions_aluno_select on public.subscriptions;
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists subscriptions_delete on public.subscriptions;
create policy subscriptions_delete on public.subscriptions
  for delete using (personal_id = (select auth.uid()));

-- Política de atraso: só o personal dono. O aluno usa my_billing_info().
drop policy if exists billing_settings_personal_all on public.billing_settings;
create policy billing_settings_personal_all on public.billing_settings
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

-- O aluno enxerga só as próprias cobranças (e recibos); personal já tinha policy própria acima.
drop policy if exists payments_personal_all on public.payments;
drop policy if exists payments_aluno_select on public.payments;
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments
  for delete using (personal_id = (select auth.uid()));

-- ok / atrasado / bloqueado. Espelha billingStatus() em lib/billing.ts.
create or replace function public.my_billing_status()
returns text
language sql stable security definer set search_path = public
as $$
  with me as (
    select s.id, s.personal_id, s.billing_waived_until
      from public.students s where s.user_id = auth.uid() limit 1
  ),
  t as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  late as (
    select min(p.due_date) as due
      from public.payments p, me, t
     where p.student_id = me.id and not p.paid
       and p.status not in ('canceled', 'refunded') and p.due_date < t.d
  )
  select case
    when late.due is null then 'ok'
    when coalesce(bs.policy, 'avisar') <> 'bloquear' then 'atrasado'
    when me.billing_waived_until is not null and me.billing_waived_until >= t.d then 'atrasado'
    when (t.d - late.due) > coalesce(bs.block_after_days, 7) then 'bloqueado'
    else 'atrasado'
  end
  from me left join public.billing_settings bs on bs.personal_id = me.personal_id, late, t;
$$;

-- Dados mínimos para o aluno pagar: nome do personal e chave Pix manual.
create or replace function public.my_billing_info()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'status', public.my_billing_status(),
    'personal_name', coalesce(pr.full_name, 'Seu personal'),
    'pix_key_manual', bs.pix_key_manual
  )
  from public.students s
  left join public.profiles pr on pr.id = s.personal_id
  left join public.billing_settings bs on bs.personal_id = s.personal_id
  where s.user_id = auth.uid()
  limit 1;
$$;

-- =====================================================================
--  COBRANÇA — Parte 2: Asaas (conta própria do personal, opção A)
-- =====================================================================
create table if not exists public.payment_accounts (
  personal_id     uuid primary key references public.profiles (id) on delete cascade,
  provider        text not null default 'asaas' check (provider in ('asaas')),
  environment     text not null check (environment in ('sandbox', 'production')),
  api_key_enc     text not null,        -- AES-256-GCM no servidor (PAYMENT_KEY_SECRET)
  api_key_last4   text not null,
  webhook_token   text not null unique, -- gerado pelo app; o Asaas devolve no header asaas-access-token
  connected_at    timestamptz not null default now()
);
alter table public.payment_accounts enable row level security;
-- Sem nenhuma policy e sem privilégio: só o servidor (service role) lê e escreve.
revoke all on public.payment_accounts from anon, authenticated;

-- A tela lê só isto: nunca a chave nem o token.
create or replace view public.my_payment_account
with (security_invoker = false) as
  select personal_id, provider, environment, api_key_last4, connected_at
    from public.payment_accounts where personal_id = auth.uid();
grant select on public.my_payment_account to authenticated;

alter table public.students add column if not exists cpf text;
alter table public.students add column if not exists asaas_customer_id text;

create table if not exists public.webhook_events (
  id            text primary key,       -- id do evento enviado pelo Asaas
  personal_id   uuid references public.profiles (id) on delete cascade,
  event         text not null,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz
);
alter table public.webhook_events enable row level security; -- só service role
revoke all on public.webhook_events from anon, authenticated;

--  ONBOARDING, IMPORTAR ALUNOS E CONVITE POR LINK (docs/specs-proximas-features.md, seção 4)
-- =====================================================================
alter table public.profiles add column if not exists onboarding_dismissed_at timestamptz;
-- Lote de uma importação de planilha; permite desfazer em 24 h.
alter table public.students add column if not exists import_batch uuid;
create index if not exists students_import_batch_idx on public.students (import_batch)
  where import_batch is not null;

-- ---------- CONVITES POR LINK ----------
-- Guarda só o hash (sha256) do token; o token em si vai apenas no link.
create table if not exists public.student_invites (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '14 days',
  used_at     timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists student_invites_student_idx on public.student_invites (student_id, created_at desc);
alter table public.student_invites enable row level security;

drop policy if exists invites_personal_select on public.student_invites;
create policy invites_personal_select on public.student_invites
  for select using (personal_id = (select auth.uid()));
-- Sem policy de insert/update/delete: tudo passa pelas funções abaixo.

-- ---------- LIMITE DE TENTATIVAS ----------
create table if not exists public.claim_attempts (
  id          bigserial primary key,
  user_id     uuid references auth.users (id) on delete cascade,
  ip          inet,
  ok          boolean not null,
  created_at  timestamptz not null default now()
);
create index if not exists claim_attempts_user_idx on public.claim_attempts (user_id, created_at desc);
create index if not exists claim_attempts_ip_idx on public.claim_attempts (ip, created_at desc);
alter table public.claim_attempts enable row level security;
-- Sem policies: só as funções security definer leem e gravam.

-- IP do cliente, como o PostgREST repassa nos cabeçalhos (null se indisponível).
create or replace function public.claim_client_ip()
returns inet
language plpgsql stable
as $$
declare
  v text;
begin
  v := nullif(trim(split_part(
         coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  return v::inet;
exception when others then
  return null;
end;
$$;

-- Bloqueia por 15 min depois de 10 erros do usuário (ou 30 do mesmo IP,
-- que é mais folgado porque várias pessoas dividem o mesmo IP).
create or replace function public.claim_assert_not_blocked()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_ip inet := public.claim_client_ip();
begin
  if (select count(*) from public.claim_attempts
       where user_id = auth.uid() and not ok
         and created_at > now() - interval '15 minutes') >= 10
     or (v_ip is not null and (select count(*) from public.claim_attempts
       where ip = v_ip and not ok
         and created_at > now() - interval '15 minutes') >= 30)
  then
    raise exception 'Muitas tentativas. Tente de novo em 15 minutos.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.claim_log_attempt(p_ok boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.claim_attempts (user_id, ip, ok)
  values (auth.uid(), public.claim_client_ip(), p_ok);
  -- faxina: o histórico só importa por 15 min
  delete from public.claim_attempts where created_at < now() - interval '1 day';
end;
$$;

-- claim_student por código, agora com limite de tentativas. Erro de código
-- devolve uma linha vazia (id nulo) em vez de exceção: a exceção desfaria o
-- registro da tentativa. Não revela se o código existe.
create or replace function public.claim_student(code text)
returns public.students
language plpgsql
security definer set search_path = public
as $$
declare
  s public.students;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  perform public.claim_assert_not_blocked();

  update public.students
     set user_id = auth.uid()
   where upper(invite_code) = upper(trim(code))
     and user_id is null
     and not exists (select 1 from public.students x where x.personal_id = auth.uid())
  returning * into s;

  if s.id is null then
    perform public.claim_log_attempt(false);
    return s;
  end if;

  perform public.claim_log_attempt(true);
  update public.profiles set role = 'aluno' where id = auth.uid();
  return s;
end;
$$;

-- Estado de um link, sem exigir login (a página /convite/<token> é pública).
-- Só devolve nomes quando o link está válido.
create or replace function public.get_invite_preview(p_token text)
returns json
language plpgsql stable
security definer set search_path = public, extensions
as $$
declare
  i public.student_invites;
  s public.students;
  v_personal text;
begin
  select * into i from public.student_invites
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if i.id is null then return json_build_object('status', 'invalid'); end if;
  if i.revoked_at is not null then return json_build_object('status', 'revoked'); end if;
  if i.used_at is not null then return json_build_object('status', 'used'); end if;
  if i.expires_at < now() then return json_build_object('status', 'expired'); end if;

  select * into s from public.students where id = i.student_id;
  if s.user_id is not null then return json_build_object('status', 'used'); end if;
  select full_name into v_personal from public.profiles where id = i.personal_id;

  return json_build_object(
    'status', 'ok',
    'personal_name', coalesce(v_personal, 'Seu personal'),
    'student_name', s.full_name,
    'student_email', s.email
  );
end;
$$;
grant execute on function public.get_invite_preview(text) to anon, authenticated;

-- Vincula o usuário logado ao aluno do link (uso único). Erros de link
-- (inexistente, usado, vencido, revogado) contam como tentativa errada e
-- devolvem linha vazia, como claim_student.
create or replace function public.claim_student_by_token(p_token text)
returns public.students
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  i public.student_invites;
  s public.students;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  perform public.claim_assert_not_blocked();

  select * into i from public.student_invites
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and used_at is null and revoked_at is null and expires_at > now()
   for update;

  if i.id is not null then
    update public.students set user_id = auth.uid()
     where id = i.student_id and user_id is null
       and not exists (select 1 from public.students x where x.personal_id = auth.uid())
    returning * into s;
  end if;

  if s.id is null then
    perform public.claim_log_attempt(false);
    return s;
  end if;

  update public.student_invites set used_at = now() where id = i.id;
  perform public.claim_log_attempt(true);
  update public.profiles set role = 'aluno' where id = auth.uid();
  return s;
end;
$$;

-- Gera links (um por aluno), revogando os que ainda estavam ativos. Devolve o
-- token em texto só aqui: depois só existe o hash.
create or replace function public.create_student_invites(p_student_ids uuid[])
returns table (student_id uuid, token text)
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_id uuid;
  v_token text;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'personal') then
    raise exception 'Apenas personais geram convites';
  end if;
  if coalesce(array_length(p_student_ids, 1), 0) > 500 then
    raise exception 'No máximo 500 convites por vez';
  end if;

  foreach v_id in array p_student_ids loop
    -- só alunos meus e ainda sem vínculo
    if exists (select 1 from public.students s
                where s.id = v_id and s.personal_id = auth.uid() and s.user_id is null) then
      update public.student_invites i set revoked_at = now()
       where i.student_id = v_id and i.used_at is null and i.revoked_at is null;

      v_token := translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_');
      insert into public.student_invites (student_id, personal_id, token_hash)
      values (v_id, auth.uid(), encode(digest(v_token, 'sha256'), 'hex'));

      student_id := v_id;
      token := v_token;
      return next;
    end if;
  end loop;
end;
$$;

create or replace function public.revoke_student_invites(p_student_id uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.student_invites i set revoked_at = now()
   where i.student_id = p_student_id and i.personal_id = auth.uid()
     and i.used_at is null and i.revoked_at is null;
$$;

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

-- Desfazer importação: só em até 24 h e só quem ainda não foi vinculado.
create or replace function public.undo_import_batch(p_batch uuid)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  n integer;
begin
  delete from public.students
   where import_batch = p_batch and personal_id = auth.uid()
     and user_id is null
     and created_at > now() - interval '24 hours';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.claim_assert_not_blocked() from public, anon, authenticated;
revoke execute on function public.claim_log_attempt(boolean) from public, anon, authenticated;
revoke execute on function public.create_student_invites(uuid[]) from public, anon;
revoke execute on function public.revoke_student_invites(uuid) from public, anon;
revoke execute on function public.unlink_student(uuid) from public, anon;
revoke execute on function public.undo_import_batch(uuid) from public, anon;
revoke execute on function public.claim_student_by_token(text) from public, anon;


-- =====================================================================
--  BIBLIOTECA GLOBAL DE EXERCÍCIOS (docs/specs-proximas-features.md, item 3)
-- =====================================================================
-- Catálogo único e somente leitura (escrita só pela service role, via
-- `npm run catalog:import`). `exercises` segue por personal e guarda os
-- exercícios criados por ele e as personalizações (catalog_id preenchido).
create extension if not exists pg_trgm;

-- Minúsculas e sem acento, IMMUTABLE (usável em índice). Sem depender de unaccent.
create or replace function public.norm_text(t text)
returns text
language sql immutable parallel safe
as $$
  select translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;

create table if not exists public.exercise_catalog (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  aliases       text[] not null default '{}',
  muscle_group  text not null,
  secondary     text[] not null default '{}',
  equipment     text,
  level         text check (level in ('iniciante', 'intermediario', 'avancado')),
  mechanic      text check (mechanic in ('composto', 'isolado')),
  instructions  text,
  images        text[] not null default '{}',
  video_url     text,
  source        text not null,
  source_id     text,
  license       text not null,
  reviewed      boolean not null default false,
  search_text   text not null default '',
  created_at    timestamptz not null default now()
);

-- Chave de idempotência da importação: (source, source_id)
create unique index if not exists exercise_catalog_source_uidx
  on public.exercise_catalog (source, source_id);

-- Texto de busca (nome + apelidos, sem acento), mantido por trigger
create or replace function public.exercise_catalog_set_search()
returns trigger
language plpgsql
as $$
begin
  new.search_text := public.norm_text(new.name || ' ' || array_to_string(new.aliases, ' '));
  return new;
end;
$$;
drop trigger if exists exercise_catalog_search_trg on public.exercise_catalog;
create trigger exercise_catalog_search_trg
  before insert or update of name, aliases on public.exercise_catalog
  for each row execute function public.exercise_catalog_set_search();

create index if not exists exercise_catalog_search_idx
  on public.exercise_catalog using gin (search_text gin_trgm_ops);
create index if not exists exercise_catalog_group_idx
  on public.exercise_catalog (muscle_group) where reviewed;

alter table public.exercise_catalog enable row level security;
-- Leitura para qualquer usuário logado, só do que foi revisado. Sem políticas de
-- escrita: só a service role (que ignora a RLS) altera o catálogo.
drop policy if exists exercise_catalog_read on public.exercise_catalog;
create policy exercise_catalog_read on public.exercise_catalog
  for select to authenticated using (reviewed);

alter table public.exercises
  add column if not exists catalog_id uuid references public.exercise_catalog (id) on delete set null;
alter table public.workout_items
  add column if not exists catalog_id uuid references public.exercise_catalog (id) on delete set null;
create index if not exists exercises_catalog_idx on public.exercises (catalog_id) where catalog_id is not null;
create index if not exists workout_items_catalog_idx on public.workout_items (catalog_id) where catalog_id is not null;

-- Busca por nome/apelido, sem acento e tolerante a erro leve de digitação.
-- Ordem: nome exato, começa com, contém, depois por similaridade.
create or replace function public.search_exercise_catalog(
  q text default '',
  p_group text default null,
  p_equipment text default null,
  p_level text default null,
  p_limit int default 40,
  p_offset int default 0
)
returns setof public.exercise_catalog
language sql stable
as $$
  with n as (select public.norm_text(trim(q)) as t)
  select c.*
  from public.exercise_catalog c, n
  where c.reviewed
    and (p_group is null or c.muscle_group = p_group)
    and (p_equipment is null or c.equipment = p_equipment)
    and (p_level is null or c.level = p_level)
    and (n.t = ''
         or c.search_text like '%' || n.t || '%'
         or word_similarity(n.t, c.search_text) >= 0.45)
  order by
    case
      when n.t = '' then 0
      when public.norm_text(c.name) = n.t then 3
      when c.search_text like n.t || '%' then 2
      when c.search_text like '%' || n.t || '%' then 1
      else 0
    end desc,
    word_similarity(n.t, c.search_text) desc,
    c.name
  limit least(greatest(p_limit, 1), 200)
  offset greatest(p_offset, 0);
$$;
grant execute on function public.search_exercise_catalog(text, text, text, text, int, int) to authenticated;

-- Denúncia "exercício errado": fila de revisão (lida só pelo servidor)
create table if not exists public.exercise_reports (
  id           uuid primary key default gen_random_uuid(),
  catalog_id   uuid not null references public.exercise_catalog (id) on delete cascade,
  reporter_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason       text not null check (char_length(reason) between 3 and 500),
  status       text not null default 'aberta' check (status in ('aberta', 'resolvida', 'descartada')),
  created_at   timestamptz not null default now()
);
create index if not exists exercise_reports_status_idx on public.exercise_reports (status, created_at);
alter table public.exercise_reports enable row level security;
drop policy if exists exercise_reports_insert on public.exercise_reports;
create policy exercise_reports_insert on public.exercise_reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));
drop policy if exists exercise_reports_own_select on public.exercise_reports;
create policy exercise_reports_own_select on public.exercise_reports
  for select to authenticated using (reporter_id = (select auth.uid()));

-- Vídeos enviados pelo personal (MP4 curto, até 3 MB). Caminho: {personal_id}/{arquivo}
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-media', 'exercise-media', false, 3145728, array['video/mp4'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists exercise_media_personal_all on storage.objects;
create policy exercise_media_personal_all on storage.objects
  for all using (
    bucket_id = 'exercise-media' and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'exercise-media' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Migra os exercícios já carregados do seed para o catálogo, só os que casam 1:1
-- por nome/apelido (sem acento). Não apaga nem altera nome/mídia de ninguém: apenas
-- preenche catalog_id (em exercises e nos itens de ficha que apontam para eles).
-- Roda ao fim de `npm run catalog:import`; pode ser repetida.
create or replace function public.link_seed_exercises_to_catalog()
returns table (exercises_linked int, items_linked int)
language plpgsql
security definer set search_path = public
as $$
declare
  v_ex int;
  v_it int;
begin
  with names as (
    select c.id, public.norm_text(c.name) as n from public.exercise_catalog c where c.reviewed
    union all
    select c.id, public.norm_text(a) from public.exercise_catalog c, unnest(c.aliases) a where c.reviewed
  ), uniq as (
    select n, (array_agg(distinct id))[1] as id
    from names group by n having count(distinct id) = 1
  )
  update public.exercises e set catalog_id = u.id
  from uniq u
  where e.catalog_id is null and public.norm_text(e.name) = u.n;
  get diagnostics v_ex = row_count;

  update public.workout_items wi set catalog_id = e.catalog_id
  from public.exercises e
  where wi.exercise_id = e.id and wi.catalog_id is null and e.catalog_id is not null;
  get diagnostics v_it = row_count;

  return query select v_ex, v_it;
end;
$$;
revoke all on function public.link_seed_exercises_to_catalog() from public, anon, authenticated;

-- =====================================================================
--  Índices para chaves estrangeiras usadas em filtros, joins e no RLS
-- =====================================================================
create index if not exists session_logs_day_idx on public.session_logs (day_id);
create index if not exists workouts_personal_idx on public.workouts (personal_id);
create index if not exists workout_schedule_day_idx on public.workout_schedule (day_id);
create index if not exists appointments_student_idx on public.appointments (student_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index if not exists threads_personal_idx on public.threads (personal_id);
create index if not exists student_invites_personal_idx on public.student_invites (personal_id);
create index if not exists workout_items_exercise_idx on public.workout_items (exercise_id) where exercise_id is not null;

-- =====================================================================
--  Índices para chaves estrangeiras sem cobertura (advisor de performance)
-- =====================================================================
create index if not exists anamneses_personal_idx on public.anamneses (personal_id);
create index if not exists assessments_personal_idx on public.assessments (personal_id);
create index if not exists exercise_reports_catalog_idx on public.exercise_reports (catalog_id);
create index if not exists exercise_reports_reporter_idx on public.exercise_reports (reporter_id);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists messages_session_log_idx on public.messages (session_log_id);
create index if not exists session_sets_exercise_idx on public.session_sets (exercise_id) where exercise_id is not null;
create index if not exists webhook_events_personal_idx on public.webhook_events (personal_id);

-- =====================================================================
--  CHECK-IN SEMANAL E DEVOLUTIVA MENSAL
-- =====================================================================
create table if not exists public.checkin_forms (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  name         text not null,
  questions    jsonb not null default '[]', -- [{id, type, label, required}]
  created_at   timestamptz not null default now()
);
create index if not exists checkin_forms_personal_idx on public.checkin_forms (personal_id);

create table if not exists public.checkin_assignments (
  id           uuid primary key default gen_random_uuid(),
  form_id      uuid not null references public.checkin_forms (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  weekday      smallint not null check (weekday between 0 and 6),
  remind_at    time not null default '18:00',
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (form_id, student_id)
);
create index if not exists checkin_assignments_student_idx on public.checkin_assignments (student_id);
create index if not exists checkin_assignments_personal_idx on public.checkin_assignments (personal_id);

create table if not exists public.checkin_responses (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  form_id      uuid references public.checkin_forms (id) on delete set null,
  week_start   date not null,
  answers      jsonb not null default '{}',
  photos       text[] not null default '{}',
  status       text not null default 'rascunho' check (status in ('rascunho', 'enviado', 'respondido')),
  coach_reply  text,
  replied_at   timestamptz,
  submitted_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (student_id, week_start)
);
create index if not exists checkin_responses_student_idx on public.checkin_responses (student_id, week_start desc);
create index if not exists checkin_responses_personal_idx on public.checkin_responses (personal_id, week_start desc);

create table if not exists public.monthly_reports (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  month        date not null, -- primeiro dia do mês
  metrics      jsonb not null default '{}',
  coach_note   text,
  status       text not null default 'rascunho' check (status in ('rascunho', 'liberado')),
  released_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (student_id, month)
);
create index if not exists monthly_reports_student_idx on public.monthly_reports (student_id, month desc);
create index if not exists monthly_reports_personal_idx on public.monthly_reports (personal_id, month desc);

alter table public.checkin_forms       enable row level security;
alter table public.checkin_assignments enable row level security;
alter table public.checkin_responses   enable row level security;
alter table public.monthly_reports     enable row level security;

drop policy if exists checkin_forms_personal_all on public.checkin_forms;
create policy checkin_forms_personal_all on public.checkin_forms
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists checkin_assignments_personal_all on public.checkin_assignments;
drop policy if exists checkin_assignments_aluno_select on public.checkin_assignments;
drop policy if exists checkin_assignments_select on public.checkin_assignments;
create policy checkin_assignments_select on public.checkin_assignments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
drop policy if exists checkin_assignments_insert on public.checkin_assignments;
create policy checkin_assignments_insert on public.checkin_assignments
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists checkin_assignments_update on public.checkin_assignments;
create policy checkin_assignments_update on public.checkin_assignments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists checkin_assignments_delete on public.checkin_assignments;
create policy checkin_assignments_delete on public.checkin_assignments
  for delete using (personal_id = (select auth.uid()));

-- Único caso em que os dois lados têm escrita de verdade (aluno responde/edita, personal comenta/libera).
drop policy if exists checkin_responses_personal_all on public.checkin_responses;
drop policy if exists checkin_responses_aluno_all on public.checkin_responses;
drop policy if exists checkin_responses_select on public.checkin_responses;
create policy checkin_responses_select on public.checkin_responses
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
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
drop policy if exists checkin_responses_delete on public.checkin_responses;
create policy checkin_responses_delete on public.checkin_responses
  for delete using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create index if not exists checkin_responses_form_idx on public.checkin_responses (form_id);

drop policy if exists monthly_reports_personal_all on public.monthly_reports;
drop policy if exists monthly_reports_aluno_select on public.monthly_reports;
drop policy if exists monthly_reports_select on public.monthly_reports;
create policy monthly_reports_select on public.monthly_reports
  for select using (
    personal_id = (select auth.uid())
    or (status = 'liberado' and student_id in (select public.my_student_ids()))
  );
drop policy if exists monthly_reports_insert on public.monthly_reports;
create policy monthly_reports_insert on public.monthly_reports
  for insert with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists monthly_reports_update on public.monthly_reports;
create policy monthly_reports_update on public.monthly_reports
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()) and public.is_my_student(student_id));
drop policy if exists monthly_reports_delete on public.monthly_reports;
create policy monthly_reports_delete on public.monthly_reports
  for delete using (personal_id = (select auth.uid()));

-- Fotos do check-in: bucket privado, caminho {student_id}/{arquivo}
insert into storage.buckets (id, name, public)
values ('checkin-photos', 'checkin-photos', false)
on conflict (id) do nothing;

drop policy if exists checkin_photos_all on storage.objects;
create policy checkin_photos_all on storage.objects
  for all using (
    bucket_id = 'checkin-photos'
    and (
      (storage.foldername(name))[1]::uuid in (select public.my_student_ids())
      or exists (
        select 1 from public.students s
        where s.id = ((storage.foldername(name))[1])::uuid
          and s.personal_id = (select auth.uid())
      )
    )
  )
  with check (
    bucket_id = 'checkin-photos'
    and (
      (storage.foldername(name))[1]::uuid in (select public.my_student_ids())
      or exists (
        select 1 from public.students s
        where s.id = ((storage.foldername(name))[1])::uuid
          and s.personal_id = (select auth.uid())
      )
    )
  );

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

-- =====================================================================
--  MÉTRICAS DO PAINEL (adesão + risco + adesão semanal por aluno)
-- =====================================================================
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

