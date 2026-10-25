import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto";
import type { AsaasEnv } from "@/lib/asaas";

/** Personal logado (papel conferido no banco) ou a resposta de erro pronta. */
export async function requirePersonalApi() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Faça login." }, { status: 401 }) } as const;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "personal") {
    return { error: NextResponse.json({ error: "Apenas para personal." }, { status: 403 }) } as const;
  }
  const admin = createAdminClient();
  if (!admin) return { error: NextResponse.json({ error: "Servidor sem SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 }) } as const;
  return { supabase, admin, user } as const;
}

export function paymentsConfigured() {
  return !!process.env.PAYMENT_KEY_SECRET && process.env.PAYMENT_KEY_SECRET.length >= 16;
}

/** Chave de API do personal, decifrada só na memória desta requisição. */
export async function loadAsaasAccount(admin: NonNullable<ReturnType<typeof createAdminClient>>, personalId: string) {
  const { data } = await admin
    .from("payment_accounts")
    .select("environment, api_key_enc, api_key_last4, webhook_token")
    .eq("personal_id", personalId)
    .maybeSingle();
  if (!data) return null;
  return {
    env: data.environment as AsaasEnv,
    apiKey: decryptSecret(data.api_key_enc as string),
    last4: data.api_key_last4 as string,
    webhookToken: data.webhook_token as string,
  };
}

export function webhookUrl(request: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (base) return `${base}/api/webhooks/asaas`;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}/api/webhooks/asaas`;
}
