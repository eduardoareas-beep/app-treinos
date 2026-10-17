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
--  FUNÇÃO: aluno reivindica um cadastro via código de convite
-- =====================================================================
create or replace function public.claim_student(code text)
returns public.students
language plpgsql
security definer set search_path = public
as $$
declare
  s public.students;
begin
  update public.students
     set user_id = auth.uid()
   where upper(invite_code) = upper(code)
     and user_id is null
  returning * into s;

  if s.id is null then
    raise exception 'Código inválido ou já utilizado';
  end if;

  update public.profiles set role = 'aluno' where id = auth.uid();

  return s;
end;
$$;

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

-- ---------- PROFILES ----------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_upsert_own on public.profiles;
create policy profiles_upsert_own on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid());

-- ---------- STUDENTS ----------
drop policy if exists students_personal_all on public.students;
create policy students_personal_all on public.students
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists students_aluno_select on public.students;
create policy students_aluno_select on public.students
  for select using (user_id = auth.uid());

-- ---------- EXERCISES ----------
drop policy if exists exercises_personal_all on public.exercises;
create policy exercises_personal_all on public.exercises
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists exercises_aluno_select on public.exercises;
create policy exercises_aluno_select on public.exercises
  for select using (public.is_my_personal(personal_id));

-- ---------- WORKOUTS ----------
drop policy if exists workouts_personal_all on public.workouts;
create policy workouts_personal_all on public.workouts
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists workouts_aluno_select on public.workouts;
create policy workouts_aluno_select on public.workouts
  for select using (student_id in (select public.my_student_ids()));

-- ---------- WORKOUT_DAYS ----------
drop policy if exists days_personal_all on public.workout_days;
create policy days_personal_all on public.workout_days
  for all using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = auth.uid())
  )
  with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = auth.uid())
  );

drop policy if exists days_aluno_select on public.workout_days;
create policy days_aluno_select on public.workout_days
  for select using (
    exists (select 1 from public.workouts w
            where w.id = workout_id
              and w.student_id in (select public.my_student_ids()))
  );

-- ---------- WORKOUT_ITEMS ----------
drop policy if exists items_personal_all on public.workout_items;
create policy items_personal_all on public.workout_items
  for all using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = auth.uid())
  )
  with check (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = auth.uid())
  );

drop policy if exists items_aluno_select on public.workout_items;
create policy items_aluno_select on public.workout_items
  for select using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id
              and w.student_id in (select public.my_student_ids()))
  );

-- ---------- SESSION_LOGS ----------
drop policy if exists logs_aluno_all on public.session_logs;
create policy logs_aluno_all on public.session_logs
  for all using (student_id in (select public.my_student_ids()))
  with check (student_id in (select public.my_student_ids()));

drop policy if exists logs_personal_select on public.session_logs;
create policy logs_personal_select on public.session_logs
  for select using (
    exists (select 1 from public.students s
            where s.id = student_id and s.personal_id = auth.uid())
  );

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
  paid          boolean not null default false,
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

drop policy if exists assessments_personal_all on public.assessments;
create policy assessments_personal_all on public.assessments
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists anamneses_personal_all on public.anamneses;
create policy anamneses_personal_all on public.anamneses
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists appointments_personal_all on public.appointments;
create policy appointments_personal_all on public.appointments
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

drop policy if exists payments_personal_all on public.payments;
create policy payments_personal_all on public.payments
  for all using (personal_id = auth.uid())
  with check (personal_id = auth.uid());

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
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
