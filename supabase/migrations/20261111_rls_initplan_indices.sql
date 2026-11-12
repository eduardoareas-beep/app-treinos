-- Desempenho do RLS e índices (11/11/2026)
--
-- 1. Políticas: auth.uid() passa a ser (select auth.uid()). O Postgres avalia a
--    subconsulta uma vez por consulta (initPlan) em vez de uma vez por linha.
--    A regra de acesso de cada política é a mesma de antes.
-- 2. Índices para chaves estrangeiras usadas em filtros, joins e no próprio RLS.
--
-- Pode rodar mais de uma vez. Tudo em uma transação: se algo falhar, nada muda.

begin;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = (select auth.uid()));

drop policy if exists profiles_upsert_own on public.profiles;
create policy profiles_upsert_own on public.profiles
  for insert with check (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = (select auth.uid()));

drop policy if exists students_personal_all on public.students;
create policy students_personal_all on public.students
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists students_aluno_select on public.students;
create policy students_aluno_select on public.students
  for select using (user_id = (select auth.uid()));

drop policy if exists exercises_personal_all on public.exercises;
create policy exercises_personal_all on public.exercises
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists workouts_personal_all on public.workouts;
create policy workouts_personal_all on public.workouts
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists days_personal_all on public.workout_days;
create policy days_personal_all on public.workout_days
  for all using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

drop policy if exists items_personal_all on public.workout_items;
create policy items_personal_all on public.workout_items
  for all using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );

drop policy if exists logs_personal_select on public.session_logs;
create policy logs_personal_select on public.session_logs
  for select using (
    exists (select 1 from public.students s
            where s.id = student_id and s.personal_id = (select auth.uid()))
  );

drop policy if exists assessments_personal_all on public.assessments;
create policy assessments_personal_all on public.assessments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists anamneses_personal_all on public.anamneses;
create policy anamneses_personal_all on public.anamneses
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists appointments_personal_all on public.appointments;
create policy appointments_personal_all on public.appointments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

drop policy if exists payments_personal_all on public.payments;
create policy payments_personal_all on public.payments
  for all using (personal_id = (select auth.uid()))
  with check (personal_id = (select auth.uid()));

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

drop policy if exists profiles_select_related on public.profiles;
create policy profiles_select_related on public.profiles
  for select using (
    public.is_my_personal(id)
    or exists (select 1 from public.students s
               where s.user_id = profiles.id and s.personal_id = (select auth.uid()))
  );

drop policy if exists schedule_personal_all on public.workout_schedule;
create policy schedule_personal_all on public.workout_schedule
  for all using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

drop policy if exists sets_personal_select on public.session_sets;
create policy sets_personal_select on public.session_sets
  for select using (
    exists (select 1 from public.students s
            where s.id = student_id and s.personal_id = (select auth.uid()))
  );

drop policy if exists threads_member_select on public.threads;
create policy threads_member_select on public.threads
  for select using (public.is_thread_member(id) or personal_id = (select auth.uid()));

drop policy if exists members_update_own on public.thread_members;
create policy members_update_own on public.thread_members
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists messages_member_insert on public.messages;
create policy messages_member_insert on public.messages
  for insert with check (
    sender_id = (select auth.uid())
    and public.is_thread_member(thread_id)
    and exists (select 1 from public.threads t
                where t.id = thread_id
                  and (not t.announce_only or t.personal_id = (select auth.uid())))
  );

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

drop policy if exists ai_usage_own_select on public.ai_usage;
create policy ai_usage_own_select on public.ai_usage
  for select using (personal_id = (select auth.uid()));

drop policy if exists ai_usage_own_insert on public.ai_usage;
create policy ai_usage_own_insert on public.ai_usage
  for insert with check (personal_id = (select auth.uid()));

drop policy if exists import_jobs_own_all on public.import_jobs;
create policy import_jobs_own_all on public.import_jobs
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

drop policy if exists imports_own_all on storage.objects;
create policy imports_own_all on storage.objects
  for all using (
    bucket_id = 'imports' and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'imports' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists workout_templates_own_all on public.workout_templates;
create policy workout_templates_own_all on public.workout_templates
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

drop policy if exists subscriptions_personal_all on public.subscriptions;
create policy subscriptions_personal_all on public.subscriptions
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

drop policy if exists billing_settings_personal_all on public.billing_settings;
create policy billing_settings_personal_all on public.billing_settings
  for all using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));

drop policy if exists invites_personal_select on public.student_invites;
create policy invites_personal_select on public.student_invites
  for select using (personal_id = (select auth.uid()));

drop policy if exists exercise_reports_insert on public.exercise_reports;
create policy exercise_reports_insert on public.exercise_reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));

drop policy if exists exercise_reports_own_select on public.exercise_reports;
create policy exercise_reports_own_select on public.exercise_reports
  for select to authenticated using (reporter_id = (select auth.uid()));

drop policy if exists exercise_media_personal_all on storage.objects;
create policy exercise_media_personal_all on storage.objects
  for all using (
    bucket_id = 'exercise-media' and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'exercise-media' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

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

commit;
