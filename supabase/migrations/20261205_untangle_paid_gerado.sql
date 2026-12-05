-- Passo 2 da refatoração "untangle": aplicar só DEPOIS de a versão nova do app
-- estar no ar (a antiga grava paid, e coluna gerada recusa a gravação).
-- paid passa a ser gerado a partir de status; o gatilho de transição sai.
begin;

drop trigger if exists payments_paid_from_status on public.payments;
drop function if exists public.payments_paid_from_status();

do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'payments'
               and column_name = 'paid' and is_generated = 'NEVER') then
    alter table public.payments drop column paid;
    alter table public.payments add column paid boolean
      generated always as (status in ('confirmed', 'received')) stored;
  end if;
end $$;

commit;
