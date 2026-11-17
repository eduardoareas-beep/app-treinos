// Cliente Supabase autenticado como o personal de teste, só pra limpar o que
// os testes criam em produção (RLS permite ao personal apagar os próprios
// alunos). Nunca usado para alterar as contas de teste em si.
import { createClient } from "@supabase/supabase-js";
import { TEST_PERSONAL } from "./env";
import { E2E_PREFIX } from "./fixtures";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export async function deleteE2EStudents() {
  if (!url || !anonKey) return; // sem .env.local carregado — nada a fazer
  const supabase = createClient(url, anonKey);
  const { error: signInError } = await supabase.auth.signInWithPassword(TEST_PERSONAL);
  if (signInError) return;
  await supabase.from("students").delete().like("full_name", `${E2E_PREFIX}%`);
  await supabase.auth.signOut();
}
