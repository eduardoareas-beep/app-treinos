-- Reordenação de exercícios da ficha numa chamada só (FichaBuilder).
-- Idempotente; pode ser aplicada antes ou depois do deploy do app:
-- sem a função, o app volta a gravar uma linha por vez.

-- Reordena os exercícios de um dia numa chamada só (e numa transação): p_ids
-- traz os ids na ordem nova; cada um recebe order_index = posição - 1.
-- security invoker: o RLS de workout_items (items_update) continua valendo.
create or replace function public.reorder_workout_items(p_day_id uuid, p_ids uuid[])
returns int
language sql
security invoker set search_path = public
as $$
  with updated as (
    update public.workout_items i
       set order_index = o.ord - 1
      from unnest(p_ids) with ordinality as o(id, ord)
     where i.id = o.id
       and i.day_id = p_day_id
       and i.order_index is distinct from o.ord - 1
    returning 1
  )
  select count(*)::int from updated;
$$;
revoke execute on function public.reorder_workout_items(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_workout_items(uuid, uuid[]) to authenticated;
