import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

// Retorna o usuário logado e seu profile, ou redireciona para /login.
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return { supabase, user, profile: profile as Profile | null };
}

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
