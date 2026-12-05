import type { SupabaseClient } from "@supabase/supabase-js";
import { addUsage, AiLimitError, AiOutputError, type AiUsage } from "@/lib/ai/client";
import { DAILY_LIMIT, SWAP_DAILY_LIMIT } from "@/lib/ai/limits";
import type { AiFeature } from "@/lib/types";

// Cota e registro de uso da IA (tabela ai_usage). Cotas em 24 h corridas:
// o personal tem uma para gerar e importar fichas; cada aluno, uma para trocas.

const PERSONAL_FEATURES: AiFeature[] = ["generate_workout", "import_workout"];
const since24h = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

/** Lança AiLimitError se o personal já usou a cota de gerar/importar. */
export async function checkPersonalLimit(supabase: SupabaseClient, personalId: string) {
  const { count, error } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("personal_id", personalId)
    .in("feature", PERSONAL_FEATURES)
    .gte("created_at", since24h());
  if (error) throw new Error(error.message); // sem saber o uso, não libera
  if ((count ?? 0) >= DAILY_LIMIT) {
    throw new AiLimitError(`Limite de ${DAILY_LIMIT} usos de IA nas últimas 24 h atingido.`);
  }
}

/** Lança AiLimitError se o aluno já usou a cota de trocas com IA. */
export async function checkStudentSwapLimit(admin: SupabaseClient, studentId: string) {
  const { count, error } = await admin
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("student_id", studentId)
    .eq("feature", "substitute_exercise")
    .gte("created_at", since24h());
  if (error) throw new Error(error.message);
  if ((count ?? 0) >= SWAP_DAILY_LIMIT) {
    throw new AiLimitError(`Limite de ${SWAP_DAILY_LIMIT} sugestões da IA por dia atingido. Escolha pela lista.`);
  }
}

/** Resposta inutilizável também gasta tokens: conta na cota. */
export async function recordFailedUsage(
  supabase: SupabaseClient,
  use: { personalId: string; studentId?: string; feature: AiFeature },
  error: unknown,
  alreadySpent: AiUsage = { input_tokens: 0, output_tokens: 0 },
) {
  const usage = error instanceof AiOutputError ? addUsage(alreadySpent, error.usage) : alreadySpent;
  if (usage.input_tokens + usage.output_tokens > 0) await recordUsage(supabase, { ...use, usage });
}

export async function recordUsage(
  supabase: SupabaseClient,
  use: { personalId: string; studentId?: string; feature: AiFeature; usage: AiUsage },
) {
  const { error } = await supabase.from("ai_usage").insert({
    personal_id: use.personalId,
    student_id: use.studentId ?? null,
    feature: use.feature,
    input_tokens: use.usage.input_tokens,
    output_tokens: use.usage.output_tokens,
  });
  // A IA já respondeu: falhar aqui só tiraria a resposta do usuário. Fica no log.
  if (error) console.error("ai_usage não gravado", error.message);
}
