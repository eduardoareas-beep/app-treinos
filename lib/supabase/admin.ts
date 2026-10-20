import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Cliente com a service role: ignora a RLS. Usar SÓ em rotas de servidor
// (envio de push e cron). Retorna null se a chave não estiver configurada.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
