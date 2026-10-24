import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

// Retorna o usuário logado e seu profile, ou redireciona para /login.
// cache(): layout e página chamam isto no mesmo request; com cache a sessão e o
// profile são buscados uma vez só. getClaims valida o JWT localmente (sem ida
// ao servidor de Auth); o RLS do banco continua validando cada consulta.
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub) redirect("/login");

  const user = { id: claims.sub, email: claims.email as string | undefined };
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return { supabase, user, profile: profile as Profile | null };
});

// Garante que o usuário é personal.
export async function requirePersonal() {
  const ctx = await requireUser();
  if (ctx.profile?.role !== "personal") redirect("/treino");
  return ctx;
}

// Garante que o usuário é aluno com cadastro vinculado.
export async function requireAluno() {
  const ctx = await requireUser();
  if (ctx.profile?.role !== "aluno") redirect("/painel");
  return ctx;
}
