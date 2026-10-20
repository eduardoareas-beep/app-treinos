import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushConfigured, sendPending } from "@/lib/push";

// Chamado pelo app logo depois de uma ação que gera notificação (mensagem,
// treino concluído, ficha nova). Exige usuário logado.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  if (!admin || !pushConfigured()) return NextResponse.json({ skipped: "push não configurado" });

  return NextResponse.json(await sendPending(admin));
}
