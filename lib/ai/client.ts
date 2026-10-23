import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";

// Camada de IA (só no servidor). A chave fica em ANTHROPIC_API_KEY.
export const AI_MODEL = "claude-opus-5-5";
import { DAILY_LIMIT } from "@/lib/ai/limits";

let client: Anthropic | null = null;

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function getAnthropic() {
  client ??= new Anthropic();
  return client;
}

// Parâmetros comuns: thinking é sempre adaptativo no Opus 5.5 (só o effort
// controla a profundidade) e, se o modelo recusar, o servidor tenta o
// fallback padrão na mesma chamada.
export const COMMON_PARAMS = {
  model: AI_MODEL,
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} as const;

export class AiLimitError extends Error {}

export async function checkDailyLimit(supabase: SupabaseClient, personalId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("personal_id", personalId)
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) {
    throw new AiLimitError(`Limite de ${DAILY_LIMIT} usos de IA nas últimas 24 h atingido.`);
  }
}

export async function recordUsage(
  supabase: SupabaseClient,
  personalId: string,
  feature: "generate_workout" | "import_workout",
  usage: { input_tokens?: number | null; output_tokens?: number | null } | undefined,
) {
  await supabase.from("ai_usage").insert({
    personal_id: personalId,
    feature,
    input_tokens: usage?.input_tokens ?? null,
    output_tokens: usage?.output_tokens ?? null,
  });
}

// Mensagem amigável para os erros da API.
export function aiErrorMessage(error: unknown): string {
  if (error instanceof AiLimitError) return error.message;
  if (error instanceof Anthropic.RateLimitError) return "A IA está ocupada. Tente de novo em alguns segundos.";
  if (error instanceof Anthropic.AuthenticationError) return "Chave da IA inválida. Confira ANTHROPIC_API_KEY.";
  if (error instanceof Anthropic.BadRequestError) return "A IA não conseguiu processar este pedido.";
  if (error instanceof Anthropic.APIError) return "A IA está indisponível agora. Tente de novo.";
  return "Não foi possível falar com a IA.";
}
