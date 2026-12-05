import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/apiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto";
import type { AsaasEnv } from "@/lib/asaas";

/** Personal logado (papel conferido no banco) ou a resposta de erro pronta. */
export async function requirePersonalApi() {
  const auth = await requireApiUser("personal");
  if ("error" in auth) return { error: auth.error } as const;
  const { supabase, user } = auth;
  const admin = createAdminClient();
  if (!admin) return { error: NextResponse.json({ error: "Servidor sem SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 }) } as const;
  return { supabase, admin, user } as const;
}

export function paymentsConfigured() {
  return !!process.env.PAYMENT_KEY_SECRET && process.env.PAYMENT_KEY_SECRET.length >= 16;
}

/** Chave de API do personal, decifrada só na memória desta requisição. */
export async function loadAsaasAccount(admin: NonNullable<ReturnType<typeof createAdminClient>>, personalId: string) {
  // null só quando não há conta; erro de banco ou de chave (PAYMENT_KEY_SECRET
  // trocada) sobe, para não virar "conecte o Asaas".
  const { data, error } = await admin
    .from("payment_accounts")
    .select("environment, api_key_enc")
    .eq("personal_id", personalId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    env: data.environment as AsaasEnv,
    apiKey: decryptSecret(data.api_key_enc as string),
  };
}

export function webhookUrl(request: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (base) return `${base}/api/webhooks/asaas`;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}/api/webhooks/asaas`;
}
