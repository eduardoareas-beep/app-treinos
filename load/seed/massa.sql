-- Massa de dados para teste de carga. SOMENTE base local/descartável (ver seed.sh).
-- ATENÇÃO: NÃO VALIDADO. A carga completa nunca terminou (interrompida em session_sets).
--
-- Parâmetros (psql -v):
--   personals  total de personais            (100)
--   baleia     alunos do personal 1          (1500)  → estoura o teto de 1000 linhas do PostgREST
--   grandes    alunos dos personais 2 a 10   (200)
--   medios     alunos dos demais             (40)
--   meses      meses de histórico            (12)
--
-- Contas: personalN@carga.invalid e alunoN@carga.invalid, senha "Carga1234".
-- Ids determinísticos (md5): a mesma entrada gera a mesma massa.

\set ON_ERROR_STOP on
\if :{?personals} \else \set personals 100 \endif
\if :{?baleia}    \else \set baleia 1500 \endif
\if :{?grandes}   \else \set grandes 200 \endif
\if :{?medios}    \else \set medios 40 \endif
\if :{?meses}     \else \set meses 12 \endif

-- Trava: qualquer usuário que não seja da massa indica uma base de verdade.
do $$
begin
  if exists (select 1 from auth.users where email is null or email not like '%@carga.invalid') then
    raise exception 'A base tem usuários reais. A massa só roda em base local vazia.';
  end if;
  if exists (select 1 from auth.users) then
    raise exception 'A massa já foi carregada. Recrie a base (supabase db reset) antes.';
  end if;
end $$;

begin;
set local session_replication_role = replica;  -- sem gatilhos (notificações, eventos) na carga
set local synchronous_commit = off;
select setseed(0.42);

create function pg_temp.id(k text) returns uuid language sql immutable as $$ select md5(k)::uuid $$;

-- ---------- Plano: quantos alunos por personal ----------
create temp table p as
select n as p, pg_temp.id('P' || n) as id,
       case when n = 1 then :baleia when n <= 10 then :grandes else :medios end as alunos
  from generate_series(1, :personals) n;

create temp table s as
select row_number() over (order by p.p, k) as n, p.p, p.id as personal_id, k,
       pg_temp.id('S' || p.p || ':' || k) as id,
       pg_temp.id('U' || p.p || ':' || k) as user_id,
       k % 10 <> 0 as vinculado
  from p cross join lateral generate_series(1, p.alunos) k;

-- ---------- Auth e perfis ----------
create temp table u as
select id, 'personal' || p || '@carga.invalid' as email, 'personal' as role, 'Personal ' || p as nome from p
union all
select user_id, 'aluno' || n || '@carga.invalid', 'aluno', 'Aluno ' || n from s where vinculado;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, h.senha, now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('role', u.role, 'full_name', u.nome), now(), now(),
  '', '', '', ''
  from u, (select extensions.crypt('Carga1234', extensions.gen_salt('bf', 6)) as senha) h;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now(), now() from u;

insert into public.profiles (id, role, full_name) select id, role, nome from u;

-- invite_code explícito: o padrão do schema (6 hex) colide com alguns milhares de alunos.
insert into public.students (id, personal_id, user_id, full_name, email, phone, goal, weekly_target, sex, created_at, last_seen_at, invite_code)
select id, personal_id, case when vinculado then user_id end, 'Aluno ' || n, 'aluno' || n || '@carga.invalid',
       '119' || lpad(n::text, 8, '0'), (array['Hipertrofia','Emagrecimento','Condicionamento'])[1 + n % 3],
       2 + n % 4, (array['M','F'])[1 + n % 2],
       now() - make_interval(days => (random() * 30 * :meses)::int), now() - make_interval(days => (random() * 20)::int),
       upper(substr(md5('I' || n), 1, 12))
  from s;

-- ---------- Biblioteca (150 exercícios por personal) ----------
insert into public.exercises (id, personal_id, name, muscle_group, instructions)
select pg_temp.id('E' || p.p || ':' || e), p.id, 'Exercício ' || e,
       (array['Peito','Costas','Pernas','Ombros','Bíceps','Tríceps','Abdômen'])[1 + e % 7], repeat('Execução controlada. ', 5)
  from p cross join generate_series(1, 150) e;

-- ---------- Fichas: 3 por aluno (só a última ativa), 4 dias, 7 itens ----------
create temp table w as
select pg_temp.id('W' || s.n || ':' || f) as id, s.id as student_id, s.personal_id, s.p, s.n, f, f = 3 as active,
       current_date - (3 - f) * 90 - 45 as start_date
  from s cross join generate_series(1, 3) f;

insert into public.workouts (id, student_id, personal_id, name, goal, active, start_date, weeks, schedule_mode, created_at)
select id, student_id, personal_id, 'Ficha ' || f, 'Hipertrofia', active, start_date, 12,
       case when n % 3 = 0 then 'rotation' else 'weekly' end, start_date
  from w;

create temp table d as
select pg_temp.id('D' || w.n || ':' || w.f || ':' || i) as id, w.id as workout_id, w.n, w.p, w.f, i
  from w cross join generate_series(0, 3) i;

insert into public.workout_days (id, workout_id, label, title, order_index)
select id, workout_id, chr(65 + i), 'Treino ' || chr(65 + i), i from d;

insert into public.workout_items (day_id, exercise_id, name, muscle_group, sets, reps, load, rest_seconds, order_index)
select d.id, pg_temp.id('E' || d.p || ':' || e.e), 'Exercício ' || e.e,
       (array['Peito','Costas','Pernas','Ombros','Bíceps','Tríceps','Abdômen'])[1 + e.e % 7],
       '3', '8-12', '20', 60, j
  from d cross join generate_series(0, 6) j
  cross join lateral (select 1 + (d.n * 7 + d.i * 7 + j) % 150 as e) e;

insert into public.workout_schedule (workout_id, weekday, day_id)
select d.workout_id, (array[1,2,4,5])[d.i + 1], d.id from d join w on w.id = d.workout_id where w.n % 3 <> 0;

-- ---------- Histórico: ~3 treinos/semana, 18 séries por treino ----------
-- Frequência varia por aluno; 5% sumiram há 2 a 6 semanas (alimenta churn e automações).
create temp table l as
select pg_temp.id('L' || s.n || ':' || g) as id, s.n, s.p, s.id as student_id, g,
       now() - make_interval(days => g, hours => (random() * 10)::int) as em
  from s cross join generate_series(1, 30 * :meses) g
 where random() < (0.2 + (s.n % 7) * 0.07)
   and (s.n % 20 <> 0 or g > 14 + s.n % 30);

insert into public.session_logs (id, student_id, day_id, completed_at, started_at, scheduled_date, client_id, rpe, detail)
select l.id, l.student_id,
       pg_temp.id('D' || l.n || ':' || greatest(1, 3 - l.g / 90) || ':' || (l.g % 4)),
       l.em, l.em - interval '55 minutes', l.em::date, l.id,
       case when random() < 0.6 then 3 + (random() * 6)::int end, '[]'::jsonb
  from l;

insert into public.session_sets (session_id, student_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at)
select l.id, l.student_id, pg_temp.id('E' || l.p || ':' || e.e), 'Exercício ' || e.e,
       k, 8 + (random() * 4)::int, round((10 + e.e % 60 + random() * 10)::numeric, 1), random() < 0.95, l.em
  from l cross join generate_series(0, 5) j
  cross join lateral (select 1 + (l.n * 7 + (l.g % 4) * 7 + j) % 150 as e) e
  cross join generate_series(1, 3) k;

-- ---------- Avaliação, anamnese, agenda, financeiro ----------
insert into public.assessments (student_id, personal_id, date, weight, height, body_fat, waist, hip)
select id, personal_id, current_date - g * 90, 70 + random() * 20, 170, 15 + random() * 15, 80 + random() * 10, 95 + random() * 10
  from s cross join generate_series(0, 3) g;

insert into public.anamneses (student_id, personal_id, objective, restrictions) select id, personal_id, 'Hipertrofia', 'Nenhuma' from s;

insert into public.appointments (personal_id, student_id, datetime, status)
select personal_id, id, now() + make_interval(days => 45 - g * 7, mins => (n % 600)::int),
       case when g > 6 then 'realizado' else 'agendado' end
  from s cross join generate_series(0, 19) g;

insert into public.subscriptions (id, personal_id, student_id, amount, due_day)
select pg_temp.id('A' || n), personal_id, id, 150 + n % 100, 1 + (n % 28)::int from s;

insert into public.payments (personal_id, student_id, subscription_id, amount, due_date, status)
select personal_id, id, pg_temp.id('A' || n), 150 + n % 100,
       (date_trunc('month', current_date) - make_interval(months => g))::date + (n % 28)::int,
       case when g = 0 then 'pending' when g = 1 and n % 12 = 0 then 'overdue' else 'received' end
  from s cross join generate_series(0, :meses - 1) g;

insert into public.billing_settings (personal_id) select id from p;

-- ---------- Check-ins e devolutivas ----------
insert into public.checkin_forms (id, personal_id, name) select pg_temp.id('F' || p), id, 'Semanal' from p;

insert into public.checkin_assignments (form_id, personal_id, student_id, weekday)
select pg_temp.id('F' || p), personal_id, id, (n % 7)::int from s;

insert into public.checkin_responses (student_id, personal_id, form_id, week_start, answers, status, submitted_at)
select id, personal_id, pg_temp.id('F' || p), date_trunc('week', current_date)::date - g * 7, '{"sono":4}', 'respondido', now()
  from s cross join generate_series(1, 26) g;

insert into public.monthly_reports (student_id, personal_id, month, metrics, status)
select id, personal_id, (date_trunc('month', current_date) - make_interval(months => g))::date, '{"workouts_done":10}', 'liberado'
  from s cross join generate_series(1, :meses) g;

-- ---------- Chat: 1 conversa por aluno vinculado, 60 mensagens ----------
insert into public.threads (id, personal_id, kind, student_id)
select pg_temp.id('T' || n), personal_id, 'direct', id from s where vinculado;

insert into public.thread_members (thread_id, user_id, last_read_at)
select pg_temp.id('T' || n), m.uid, now() - interval '3 days'
  from s cross join lateral (values (s.personal_id), (s.user_id)) m(uid) where s.vinculado;

insert into public.messages (thread_id, sender_id, sender_name, body, created_at)
select pg_temp.id('T' || n), case when g % 2 = 0 then personal_id else user_id end, 'x', 'Mensagem de carga ' || g,
       now() - make_interval(hours => g * 9)
  from s cross join generate_series(1, 60) g where s.vinculado;

-- ---------- Notificações: 100 por aluno vinculado, 300 por personal ----------
insert into public.notifications (user_id, type, title, body, url, dedupe_key, read_at, pushed_at, created_at)
select u.id, 'workout_reminder', 'Hoje tem treino', 'Treino A', '/treino', u.id || ':' || g,
       case when g > 5 then now() end, now(), now() - make_interval(days => g)
  from u cross join lateral generate_series(1, case when u.role = 'personal' then 300 else 100 end) g;

commit;

vacuum (analyze);

select relname as tabela, n_live_tup as linhas, pg_size_pretty(pg_total_relation_size(relid)) as tamanho
  from pg_stat_user_tables where schemaname = 'public' and n_live_tup > 0 order by n_live_tup desc;
select pg_size_pretty(pg_database_size(current_database())) as base;
