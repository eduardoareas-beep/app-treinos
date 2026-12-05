import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushConfigured, sendPending } from "@/lib/push";

// Chamado pelo app logo depois de uma ação que gera notificação (mensagem,
// treino concluído, ficha nova). Exige usuário logado.
export async function POST() {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;

  const admin = createAdminClient();
  if (!admin || !pushConfigured()) return NextResponse.json({ skipped: "push não configurado" });

  return NextResponse.json(await sendPending(admin));
}
