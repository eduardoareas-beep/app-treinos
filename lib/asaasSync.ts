import type { PaymentStatus } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentRow, type AsaasPayment } from "@/lib/asaas";
import { isPaid } from "@/lib/billing";
import { notify } from "@/lib/notify";
import type { NotificationRow } from "@/lib/notifications";
import { formatBRL, formatDateBR } from "@/lib/format";
import { firstName } from "@/lib/text";

type Ctx = { personalId: string; subscriptionRowId: string; studentId: string; description: string };

/**
 * Espelha uma cobrança do Asaas em `payments` (upsert por provider_payment_id) e
 * avisa o personal quando ela passa a paga. Idempotente: repetir não duplica nem reavisa.
 */
export async function mirrorPayment(admin: SupabaseClient, p: AsaasPayment, event: string, ctx: Ctx) {
  const { data: existing } = await admin
    .from("payments")
    .select("id, status")
    .eq("provider_payment_id", p.id)
    .maybeSingle();
  const row = paymentRow(p, event, (existing?.status as PaymentStatus | undefined) ?? null);

  const { data: saved, error } = await admin
    .from("payments")
    .upsert(
      {
        ...row,
        personal_id: ctx.personalId,
        student_id: ctx.studentId,
        subscription_id: ctx.subscriptionRowId,
        description: p.description || ctx.description,
        provider: "asaas",
        provider_payment_id: p.id,
        // created_at/amount/due_date vêm do payload; sem eles o insert falha e o evento é reprocessado
        amount: row.amount ?? p.value ?? 0,
        due_date: row.due_date ?? p.dueDate,
      },
      { onConflict: "provider_payment_id" },
    )
    .select("id, amount, status")
    .single();
  if (error || !saved) throw new Error("falha ao gravar cobrança");

  // Sem olhar o estado anterior: se notify falhar, o Asaas reenvia o evento e a
  // linha já está paga. A dedupe_key impede o aviso repetido.
  const becamePaid = isPaid(row);
  const created = !existing && !isPaid(row);
  if (becamePaid || created) {
    const { data: s } = await admin.from("students").select("full_name, user_id").eq("id", ctx.studentId).maybeSingle();
    const rows: NotificationRow[] = [];
    if (becamePaid) {
      rows.push({
        user_id: ctx.personalId,
        type: "billing_personal",
        title: `${firstName(s?.full_name) || "Aluno"} pagou ${formatBRL(Number(saved.amount))}`,
        body: ctx.description,
        url: "/painel/financeiro",
        dedupe_key: `pagamento:${saved.id}:pago`,
      });
    }
    if (created && s?.user_id) {
      rows.push({
        user_id: s.user_id,
        type: "billing",
        title: "Mensalidade disponível",
        body: `${formatBRL(Number(saved.amount))} com vencimento em ${formatDateBR(String(row.due_date ?? p.dueDate))}.`,
        url: "/treino/pagamentos",
        dedupe_key: `pagamento:${saved.id}:criada`,
      });
    }
    await notify(admin, rows);
  }
  return saved.id as string;
}
