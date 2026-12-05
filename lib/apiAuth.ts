import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

/**
 * Usuário de uma rota de API (papel conferido no banco quando pedido), ou a
 * resposta de erro pronta: `if ("error" in ctx) return ctx.error;`.
 * getUser confere o token no servidor de Auth (rotas que gastam dinheiro: IA, cobrança).
 */
export async function requireApiUser(role?: Role) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Faça login." }, { status: 401 }) } as const;
  if (role) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile?.role !== role) {
      const who = role === "personal" ? "personal" : "alunos";
      return { error: NextResponse.json({ error: `Apenas para ${who}.` }, { status: 403 }) } as const;
    }
  }
  return { supabase, user } as const;
}
