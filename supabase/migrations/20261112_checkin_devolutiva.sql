-- Check-in semanal e devolutiva mensal: tabelas, RLS e bucket de fotos.
begin;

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
create policy checkin_assignments_personal_all on public.checkin_assignments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists checkin_assignments_aluno_select on public.checkin_assignments;
create policy checkin_assignments_aluno_select on public.checkin_assignments
  for select using (student_id in (select public.my_student_ids()));

drop policy if exists checkin_responses_personal_all on public.checkin_responses;
create policy checkin_responses_personal_all on public.checkin_responses
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists checkin_responses_aluno_all on public.checkin_responses;
create policy checkin_responses_aluno_all on public.checkin_responses
  for all using (student_id in (select public.my_student_ids()))
  with check (student_id in (select public.my_student_ids()));

drop policy if exists monthly_reports_personal_all on public.monthly_reports;
create policy monthly_reports_personal_all on public.monthly_reports
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists monthly_reports_aluno_select on public.monthly_reports;
create policy monthly_reports_aluno_select on public.monthly_reports
  for select using (status = 'liberado' and student_id in (select public.my_student_ids()));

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

commit;
