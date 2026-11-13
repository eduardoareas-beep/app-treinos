-- Índices para as 8 chaves estrangeiras ainda sem cobertura, apontadas pelo
-- advisor de performance do Supabase (unindexed_foreign_keys). Evita full
-- table scan nos joins/filtros mais comuns dessas tabelas.
begin;

create index if not exists anamneses_personal_idx on public.anamneses (personal_id);
create index if not exists assessments_personal_idx on public.assessments (personal_id);
create index if not exists exercise_reports_catalog_idx on public.exercise_reports (catalog_id);
create index if not exists exercise_reports_reporter_idx on public.exercise_reports (reporter_id);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists messages_session_log_idx on public.messages (session_log_id);
create index if not exists session_sets_exercise_idx on public.session_sets (exercise_id) where exercise_id is not null;
create index if not exists webhook_events_personal_idx on public.webhook_events (personal_id);

commit;
