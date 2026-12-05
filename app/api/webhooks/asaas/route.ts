import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseEvent } from "@/lib/asaas";
import { mirrorPayment } from "@/lib/asaasSync";
import { safeEqual } from "@/lib/crypto";
import { DEFAULT_SUBSCRIPTION_DESCRIPTION } from "@/lib/billing";

export const dynamic = "force-dynamic";

// Webhook do Asaas. O token do header `asaas-access-token` identifica a conta do personal.
// Entrega at-least-once: o id do evento é gravado antes de processar; repetido não reprocessa.
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "indisponível" }, { status: 503 });

  const token = request.headers.get("asaas-access-token") ?? "";
  if (token.length < 32 || token.length > 255) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: account } = await admin
    .from("payment_accounts")
    .select("personal_id, webhook_token")
    .eq("webhook_token", token)
    .maybeSingle();
  if (!account || !safeEqual(account.webhook_token as string, token)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const personalId = account.personal_id as string;

  const body = await request.json().catch(() => null);
  const evt = parseEvent(body);
  if (!evt) return NextResponse.json({ error: "payload inválido" }, { status: 400 });

  // Persiste antes de processar. Se já existe e foi processado, é repetição: 200 sem refazer.
  const { error: insertError } = await admin
    .from("webhook_events")
    .insert({ id: evt.id, personal_id: personalId, event: evt.event, payload: body });
  if (insertError) {
    const { data: prev } = await admin.from("webhook_events").select("personal_id, processed_at").eq("id", evt.id).maybeSingle();
    if (!prev) return NextResponse.json({ error: "falha ao registrar" }, { status: 500 });
    if (prev.personal_id !== personalId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (prev.processed_at) return NextResponse.json({ received: true, duplicate: true });
    // gravado mas não concluído (falha anterior): processa de novo
  }

  try {
    const p = evt.payment;
    if (p?.subscription && evt.event.startsWith("PAYMENT_")) {
      const { data: sub } = await admin
        .from("subscriptions")
        .select("id, student_id, description, personal_id")
        .eq("provider_subscription_id", p.subscription)
        .eq("personal_id", personalId)
        .maybeSingle();
      // Cobrança que não é de uma assinatura do app: ignora (200)
      if (sub) {
        await mirrorPayment(admin, p, evt.event, {
          personalId,
          subscriptionRowId: sub.id as string,
          studentId: sub.student_id as string,
          description: (sub.description as string) || DEFAULT_SUBSCRIPTION_DESCRIPTION,
        });
      }
    }
    await admin.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("id", evt.id);
  } catch {
    // 500 faz o Asaas reenviar; o evento já está salvo e será reprocessado
    return NextResponse.json({ error: "falha ao processar" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
