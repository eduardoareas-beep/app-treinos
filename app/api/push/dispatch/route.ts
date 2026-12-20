import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushConfigured, sendPending } from "@/lib/push";
import { runAutomations } from "@/lib/automationsRun";

// Chamado pelo app logo depois de uma ação que gera notificação (mensagem,
// treino concluído, ficha nova, conta vinculada). Exige usuário logado.
// Antes do push, processa as automações dos eventos do próprio aluno
// (boas-vindas, recorde), para a mensagem chegar na hora.
export async function POST() {
  const auth = await requireApiUser();
  if ("error" in auth) return auth.error;

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ skipped: "SUPABASE_SERVICE_ROLE_KEY ausente" });

  let automations = null;
  try {
    const { data: mine } = await admin.from("students").select("id").eq("user_id", auth.user.id);
    const studentIds = (mine ?? []).map((s) => s.id as string);
    if (studentIds.length) automations = await runAutomations(admin, { studentIds, timeBased: false });
  } catch (e) {
    // Nunca bloqueia o app do aluno: o cron tenta de novo
    console.error("automações na rota falharam", e instanceof Error ? e.message : "erro");
  }

  if (!pushConfigured()) return NextResponse.json({ automations, skipped: "push não configurado" });
  return NextResponse.json({ automations, ...(await sendPending(admin)) });
}
