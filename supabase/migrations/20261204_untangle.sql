-- Refatoração "untangle": correções de banco que o app passa a exigir.
-- Aplicar no Supabase (SQL editor) ANTES de publicar esta versão do app.
-- Cada bloco também está em supabase/schema.sql, que segue sendo a fonte da verdade.
begin;

-- ======================= PAYMENTS: paid derivado de status =======================
-- Antes: paid e status gravados à parte e podiam divergir (cobrança excluída no
-- Asaas ficava "canceled" mas continuava paid = true). Agora paid é gerado.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'payments'
               and column_name = 'paid' and is_generated = 'NEVER') then
    update public.payments set status = 'received' where paid and status = 'pending';
    alter table public.payments drop column paid;
    alter table public.payments add column paid boolean
      generated always as (status in ('confirmed', 'received')) stored;
  end if;
end $$;

commit;
