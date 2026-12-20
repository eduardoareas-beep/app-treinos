-- Autorização: entrada em conversa alheia, vínculo forçado de conta de aluno
-- e RPC de conversa chamável sem login.
begin;

-- A policy acima limita a linha; o grant limita a coluna. O membro só precisa
-- gravar last_read_at; thread_id e user_id não podem depender só da policy.
revoke update on public.thread_members from anon, authenticated;
grant update (last_read_at) on public.thread_members to authenticated;

-- user_id (a conta do aluno) só muda pelas RPCs de convite/desvínculo, que são
-- security definer e por isso não rodam como anon/authenticated. Sem isto o
-- personal vincularia a conta de qualquer pessoa a um aluno seu.
-- A função é security invoker de propósito: current_user precisa ser o de quem grava.
create or replace function public.students_guard_user_id()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated')
     and new.user_id is distinct from (case when tg_op = 'UPDATE' then old.user_id end)
  then
    raise exception 'A conta do aluno só é vinculada pelo convite' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists students_guard_user_id on public.students;
create trigger students_guard_user_id before insert or update on public.students
  for each row execute function public.students_guard_user_id();

create or replace function public.get_or_create_direct_thread(p_student_id uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  s public.students;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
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
revoke execute on function public.get_or_create_direct_thread(uuid) from public, anon;
grant execute on function public.get_or_create_direct_thread(uuid) to authenticated, service_role;

commit;
