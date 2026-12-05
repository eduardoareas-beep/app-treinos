import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { homeFor } from "@/lib/routes";
import type { Profile, Role, Student } from "@/lib/types";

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
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();

  return { supabase, user, profile: profile as Profile | null };
});

// Área de um papel: quem tem outro papel vai para a sua; sem perfil, para a raiz.
async function requireRole(role: Role) {
  const ctx = await requireUser();
  if (ctx.profile?.role !== role) redirect(homeFor(ctx.profile?.role));
  return ctx;
}

export const requirePersonal = () => requireRole("personal");
export const requireAluno = () => requireRole("aluno");

/** Cadastro do aluno logado (null se a conta ainda não foi vinculada a um personal). */
export const myStudent = cache(async (): Promise<Student | null> => {
  const { supabase, user } = await requireAluno();
  const { data } = await supabase.from("students").select("*").eq("user_id", user.id).limit(1).maybeSingle();
  return (data as Student | null) ?? null;
});

/** Situação da mensalidade do aluno logado ("ok", "atrasado", "bloqueado"); erro → null. */
export const myBillingStatus = cache(async (): Promise<string | null> => {
  const { supabase } = await requireAluno();
  return supabase.rpc("my_billing_status").then(
    (r) => r.data as string | null,
    () => null,
  );
});
