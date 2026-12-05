import { ASAAS_ENVIRONMENTS } from "@/lib/types";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { asaasFetch, AsaasError } from "@/lib/asaas";
import { encryptSecret, newWebhookToken, secretUsable } from "@/lib/crypto";
import { requirePersonalApi, webhookUrl } from "@/lib/paymentsServer";

export const dynamic = "force-dynamic";

const Body = z.object({
  apiKey: z.string().trim().min(20).max(300).regex(/^\S+$/, "Chave inválida."),
  environment: z.enum(ASAAS_ENVIRONMENTS),
});

// Estado da conexão + dados para cadastrar o webhook. Nunca devolve a chave de API.
export async function GET(request: NextRequest) {
  const ctx = await requirePersonalApi();
  if ("error" in ctx) return ctx.error;
  const { data } = await ctx.admin
    .from("payment_accounts")
    .select("environment, api_key_last4, webhook_token")
    .eq("personal_id", ctx.user.id)
    .maybeSingle();
  if (!data) return NextResponse.json({ connected: false, configured: secretUsable() });
  return NextResponse.json({
    connected: true,
    configured: true,
    environment: data.environment,
    last4: data.api_key_last4,
    webhookUrl: webhookUrl(request),
    webhookToken: data.webhook_token,
  });
}

// Valida a chave no Asaas, criptografa e salva.
export async function POST(request: NextRequest) {
  const ctx = await requirePersonalApi();
  if ("error" in ctx) return ctx.error;
  if (!secretUsable()) {
    return NextResponse.json({ error: "Cobrança não configurada no servidor (falta PAYMENT_KEY_SECRET)." }, { status: 503 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Informe a chave de API e o ambiente." }, { status: 400 });
  const { apiKey, environment } = parsed.data;

  try {
    await asaasFetch(environment, apiKey, "/customers?limit=1");
  } catch (e) {
    const status = e instanceof AsaasError && e.status === 401 ? 400 : 502;
    return NextResponse.json({ error: e instanceof AsaasError ? e.message : "Falha ao validar a chave." }, { status });
  }

  const { data: previous } = await ctx.admin
    .from("payment_accounts")
    .select("environment, webhook_token")
    .eq("personal_id", ctx.user.id)
    .maybeSingle();
  // Trocar só a chave mantém o token: o webhook já cadastrado no Asaas continua valendo
  const webhookToken = (previous?.webhook_token as string | null) ?? newWebhookToken();
  // Outro ambiente/conta = outros clientes: os ids antigos deixam de valer. Antes
  // de salvar a conta, para uma falha aqui ser refeita na próxima tentativa.
  if (!previous || previous.environment !== environment) {
    const { error: clearError } = await ctx.admin.from("students").update({ asaas_customer_id: null }).eq("personal_id", ctx.user.id);
    if (clearError) return NextResponse.json({ error: "Não foi possível salvar a conexão." }, { status: 500 });
  }

  const { error } = await ctx.admin.from("payment_accounts").upsert({
    personal_id: ctx.user.id,
    provider: "asaas",
    environment,
    api_key_enc: encryptSecret(apiKey),
    api_key_last4: apiKey.slice(-4),
    webhook_token: webhookToken,
    connected_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: "Não foi possível salvar a conexão." }, { status: 500 });

  return NextResponse.json({
    connected: true,
    environment,
    last4: apiKey.slice(-4),
    webhookUrl: webhookUrl(request),
    webhookToken,
  });
}

// Desconecta: apaga a chave. Assinaturas já criadas continuam no Asaas.
export async function DELETE() {
  const ctx = await requirePersonalApi();
  if ("error" in ctx) return ctx.error;
  const { error } = await ctx.admin.from("payment_accounts").delete().eq("personal_id", ctx.user.id);
  if (error) return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });
  return NextResponse.json({ connected: false });
}
