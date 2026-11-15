-- Consolida as políticas RLS permissivas duplicadas (advisor: multiple_permissive_policies).
-- Nenhuma permissão efetiva muda: só passa de "2 políticas permissivas avaliadas e OR'adas
-- pelo Postgres" para "1 política por ação", que é mais barato por linha candidata.
begin;

-- ============================= PROFILES =============================
-- Duas policies de select (própria + relacionada) viram uma só.
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_select_related on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    id = (select auth.uid())
    or public.is_my_personal(id)
    or exists (select 1 from public.students s
               where s.user_id = profiles.id and s.personal_id = (select auth.uid()))
  );
-- profiles_upsert_own / profiles_update_own ficam como estão (não duplicadas).

-- ============================= STUDENTS =============================
drop policy if exists students_personal_all on public.students;
drop policy if exists students_aluno_select on public.students;
create policy students_select on public.students
  for select using (personal_id = (select auth.uid()) or user_id = (select auth.uid()));
create policy students_insert on public.students
  for insert with check (personal_id = (select auth.uid()));
create policy students_update on public.students
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy students_delete on public.students
  for delete using (personal_id = (select auth.uid()));

-- ============================= EXERCISES =============================
drop policy if exists exercises_personal_all on public.exercises;
drop policy if exists exercises_aluno_select on public.exercises;
create policy exercises_select on public.exercises
  for select using (personal_id = (select auth.uid()) or public.is_my_personal(personal_id));
create policy exercises_insert on public.exercises
  for insert with check (personal_id = (select auth.uid()));
create policy exercises_update on public.exercises
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy exercises_delete on public.exercises
  for delete using (personal_id = (select auth.uid()));

-- ============================= WORKOUTS =============================
drop policy if exists workouts_personal_all on public.workouts;
drop policy if exists workouts_aluno_select on public.workouts;
create policy workouts_select on public.workouts
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy workouts_insert on public.workouts
  for insert with check (personal_id = (select auth.uid()));
create policy workouts_update on public.workouts
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy workouts_delete on public.workouts
  for delete using (personal_id = (select auth.uid()));

-- ============================= WORKOUT_DAYS =============================
drop policy if exists days_personal_all on public.workout_days;
drop policy if exists days_aluno_select on public.workout_days;
create policy days_select on public.workout_days
  for select using (
    exists (select 1 from public.workouts w
            where w.id = workout_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
create policy days_insert on public.workout_days
  for insert with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
create policy days_update on public.workout_days
  for update using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
create policy days_delete on public.workout_days
  for delete using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

-- ============================= WORKOUT_ITEMS =============================
drop policy if exists items_personal_all on public.workout_items;
drop policy if exists items_aluno_select on public.workout_items;
create policy items_select on public.workout_items
  for select using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
create policy items_insert on public.workout_items
  for insert with check (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );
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
create policy items_delete on public.workout_items
  for delete using (
    exists (select 1 from public.workout_days d
            join public.workouts w on w.id = d.workout_id
            where d.id = day_id and w.personal_id = (select auth.uid()))
  );

-- ============================= WORKOUT_SCHEDULE =============================
drop policy if exists schedule_personal_all on public.workout_schedule;
drop policy if exists schedule_aluno_select on public.workout_schedule;
create policy schedule_select on public.workout_schedule
  for select using (
    exists (select 1 from public.workouts w
            where w.id = workout_id
              and (w.personal_id = (select auth.uid())
                   or w.student_id in (select public.my_student_ids())))
  );
create policy schedule_insert on public.workout_schedule
  for insert with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
create policy schedule_update on public.workout_schedule
  for update using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );
create policy schedule_delete on public.workout_schedule
  for delete using (
    exists (select 1 from public.workouts w
            where w.id = workout_id and w.personal_id = (select auth.uid()))
  );

-- ============================= SESSION_LOGS =============================
-- Aqui é o aluno quem tem "for all" (registra os próprios treinos); o personal só lê.
drop policy if exists logs_aluno_all on public.session_logs;
drop policy if exists logs_personal_select on public.session_logs;
create policy logs_select on public.session_logs
  for select using (
    student_id in (select public.my_student_ids())
    or exists (select 1 from public.students s
               where s.id = student_id and s.personal_id = (select auth.uid()))
  );
create policy logs_insert on public.session_logs
  for insert with check (student_id in (select public.my_student_ids()));
create policy logs_update on public.session_logs
  for update using (student_id in (select public.my_student_ids()))
  with check (student_id in (select public.my_student_ids()));
create policy logs_delete on public.session_logs
  for delete using (student_id in (select public.my_student_ids()));

-- ============================= SESSION_SETS =============================
drop policy if exists sets_aluno_all on public.session_sets;
drop policy if exists sets_personal_select on public.session_sets;
create policy sets_select on public.session_sets
  for select using (
    student_id in (select public.my_student_ids())
    or exists (select 1 from public.students s
               where s.id = student_id and s.personal_id = (select auth.uid()))
  );
create policy sets_insert on public.session_sets
  for insert with check (student_id in (select public.my_student_ids()));
create policy sets_update on public.session_sets
  for update using (student_id in (select public.my_student_ids()))
  with check (student_id in (select public.my_student_ids()));
create policy sets_delete on public.session_sets
  for delete using (student_id in (select public.my_student_ids()));

-- ============================= ASSESSMENTS =============================
drop policy if exists assessments_personal_all on public.assessments;
drop policy if exists assessments_aluno_select on public.assessments;
create policy assessments_select on public.assessments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy assessments_insert on public.assessments
  for insert with check (personal_id = (select auth.uid()));
create policy assessments_update on public.assessments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy assessments_delete on public.assessments
  for delete using (personal_id = (select auth.uid()));

-- ============================= PAYMENTS =============================
drop policy if exists payments_personal_all on public.payments;
drop policy if exists payments_aluno_select on public.payments;
create policy payments_select on public.payments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy payments_insert on public.payments
  for insert with check (personal_id = (select auth.uid()));
create policy payments_update on public.payments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy payments_delete on public.payments
  for delete using (personal_id = (select auth.uid()));

-- ============================= SUBSCRIPTIONS =============================
drop policy if exists subscriptions_personal_all on public.subscriptions;
drop policy if exists subscriptions_aluno_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy subscriptions_insert on public.subscriptions
  for insert with check (personal_id = (select auth.uid()));
create policy subscriptions_update on public.subscriptions
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy subscriptions_delete on public.subscriptions
  for delete using (personal_id = (select auth.uid()));

-- ============================= CHECKIN_ASSIGNMENTS =============================
drop policy if exists checkin_assignments_personal_all on public.checkin_assignments;
drop policy if exists checkin_assignments_aluno_select on public.checkin_assignments;
create policy checkin_assignments_select on public.checkin_assignments
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy checkin_assignments_insert on public.checkin_assignments
  for insert with check (personal_id = (select auth.uid()));
create policy checkin_assignments_update on public.checkin_assignments
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy checkin_assignments_delete on public.checkin_assignments
  for delete using (personal_id = (select auth.uid()));

-- ============================= CHECKIN_RESPONSES =============================
-- Único caso em que os dois lados têm "for all" de verdade (aluno responde/edita, personal comenta/libera).
drop policy if exists checkin_responses_personal_all on public.checkin_responses;
drop policy if exists checkin_responses_aluno_all on public.checkin_responses;
create policy checkin_responses_select on public.checkin_responses
  for select using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy checkin_responses_insert on public.checkin_responses
  for insert with check (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy checkin_responses_update on public.checkin_responses
  for update using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  ) with check (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );
create policy checkin_responses_delete on public.checkin_responses
  for delete using (
    personal_id = (select auth.uid())
    or student_id in (select public.my_student_ids())
  );

-- ============================= MONTHLY_REPORTS =============================
drop policy if exists monthly_reports_personal_all on public.monthly_reports;
drop policy if exists monthly_reports_aluno_select on public.monthly_reports;
create policy monthly_reports_select on public.monthly_reports
  for select using (
    personal_id = (select auth.uid())
    or (status = 'liberado' and student_id in (select public.my_student_ids()))
  );
create policy monthly_reports_insert on public.monthly_reports
  for insert with check (personal_id = (select auth.uid()));
create policy monthly_reports_update on public.monthly_reports
  for update using (personal_id = (select auth.uid())) with check (personal_id = (select auth.uid()));
create policy monthly_reports_delete on public.monthly_reports
  for delete using (personal_id = (select auth.uid()));

-- ============================= ÍNDICE DE FK NOVO =============================
create index if not exists checkin_responses_form_idx on public.checkin_responses (form_id);

commit;
