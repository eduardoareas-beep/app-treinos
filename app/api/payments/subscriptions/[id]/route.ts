import { NextResponse } from "next/server";
import { asaasFetch, AsaasError } from "@/lib/asaas";
import { loadAsaasAccount, requirePersonalApi } from "@/lib/paymentsServer";

export const dynamic = "force-dynamic";

// Cancela a assinatura no Asaas e marca `canceled`.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const ctx = await requirePersonalApi();
  if ("error" in ctx) return ctx.error;
  const { data: sub } = await ctx.admin
    .from("subscriptions")
    .select("id, personal_id, provider, provider_subscription_id, status")
    .eq("id", params.id)
    .maybeSingle();
  if (!sub || sub.personal_id !== ctx.user.id) return NextResponse.json({ error: "Mensalidade não encontrada." }, { status: 404 });

  if (sub.provider === "asaas" && sub.provider_subscription_id) {
    const account = await loadAsaasAccount(ctx.admin, ctx.user.id);
    if (!account) return NextResponse.json({ error: "Conecte o Asaas para cancelar esta assinatura." }, { status: 409 });
    try {
      await asaasFetch(account.env, account.apiKey, `/subscriptions/${sub.provider_subscription_id}`, { method: "DELETE" });
    } catch (e) {
      // 404 = já não existe no Asaas; segue e marca como cancelada
      if (!(e instanceof AsaasError && e.status === 404)) {
        return NextResponse.json({ error: e instanceof AsaasError ? e.message : "Falha ao cancelar no Asaas." }, { status: 502 });
      }
    }
  }
  const { error } = await ctx.admin.from("subscriptions").update({ status: "canceled" }).eq("id", sub.id);
  // Repetir o cancelamento é seguro: o Asaas responde 404 e seguimos
  if (error) return NextResponse.json({ error: "Não foi possível marcar como cancelada. Tente de novo." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
