import type { AiFeature } from "@/lib/types";
import Groq from "groq-sdk";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DAILY_LIMIT } from "@/lib/ai/limits";

// Camada de IA (só no servidor). A chave fica em GROQ_API_KEY.
// Texto/JSON: gpt-oss-120b, o único modelo da Groq com saída estruturada estrita
// (decodificação restrita ao schema). Fotos: modelo de visão só transcreve o
// conteúdo; quem monta a ficha é sempre o modelo de texto.
export const AI_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
export const VISION_MODEL = process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
const MAX_OUTPUT_TOKENS = 16000;

let client: Groq | null = null;

export function aiConfigured() {
  return Boolean(process.env.GROQ_API_KEY);
}

export function getGroq() {
  client ??= new Groq();
  return client;
}

export class AiLimitError extends Error {}
export class AiOutputError extends Error {}

export type AiUsage = { input_tokens: number; output_tokens: number };

function toUsage(usage: Groq.CompletionUsage | undefined): AiUsage {
  return { input_tokens: usage?.prompt_tokens ?? 0, output_tokens: usage?.completion_tokens ?? 0 };
}

export function addUsage(a: AiUsage, b: AiUsage): AiUsage {
  return { input_tokens: a.input_tokens + b.input_tokens, output_tokens: a.output_tokens + b.output_tokens };
}

// Schema do Zod no formato aceito pelo modo estrito: sem "$schema" e sem os
// limites de inteiro seguro que o Zod acrescenta em .int().
function strictJsonSchema(schema: z.ZodType) {
  return JSON.parse(
    JSON.stringify(z.toJSONSchema(schema), (key, value) =>
      key === "$schema" || (typeof value === "number" && Math.abs(value) === Number.MAX_SAFE_INTEGER)
        ? undefined
        : value,
    ),
  );
}

// Chamada com saída JSON garantida pelo schema. Ainda assim valida com o Zod,
// porque a resposta pode vir cortada pelo limite de tokens.
export async function generateStructured<T extends z.ZodType>(
  schema: T,
  name: string,
  system: string,
  user: string,
  effort: "low" | "medium" | "high" = "medium",
  maxTokens = MAX_OUTPUT_TOKENS,
): Promise<{ data: z.infer<T>; usage: AiUsage }> {
  const request = () =>
    getGroq().chat.completions.create({
      model: AI_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name, strict: true, schema: strictJsonSchema(schema) },
      },
      reasoning_effort: effort,
      include_reasoning: false,
      max_completion_tokens: maxTokens,
    });

  // Na prática a Groq às vezes devolve JSON fora do schema e recusa a própria
  // resposta (json_validate_failed); uma segunda tentativa costuma resolver.
  let response;
  try {
    response = await request();
  } catch (error) {
    if (!(error instanceof Groq.BadRequestError) || !String(error.message).includes("json_validate_failed")) throw error;
    response = await request();
  }

  const usage = toUsage(response.usage);
  const choice = response.choices[0];
  if (choice?.finish_reason === "length") throw new AiOutputError("A resposta da IA veio incompleta.");
  let json: unknown;
  try {
    json = JSON.parse(choice?.message.content ?? "");
  } catch {
    throw new AiOutputError("A resposta da IA veio em formato inválido.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AiOutputError("A resposta da IA veio em formato inválido.");
  return { data: parsed.data, usage };
}

// Transcreve uma foto (ficha impressa, manuscrita ou print) para texto.
export async function transcribeImage(imageUrl: string, instructions: string): Promise<{ text: string; usage: AiUsage }> {
  const response = await getGroq().chat.completions.create({
    model: VISION_MODEL,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: instructions },
          { type: "image_url", image_url: { url: imageUrl } },
        ],
      },
    ],
    reasoning_format: "hidden",
    temperature: 0.2,
    max_completion_tokens: 8000,
  });
  return { text: response.choices[0]?.message.content?.trim() ?? "", usage: toUsage(response.usage) };
}

export async function checkDailyLimit(supabase: SupabaseClient, personalId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("personal_id", personalId)
    .in("feature", ["generate_workout", "import_workout"]) // trocas do aluno têm cota própria
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) {
    throw new AiLimitError(`Limite de ${DAILY_LIMIT} usos de IA nas últimas 24 h atingido.`);
  }
}

export async function recordUsage(
  supabase: SupabaseClient,
  personalId: string,
  feature: Exclude<AiFeature, "substitute_exercise">,
  usage: AiUsage | undefined,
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
  if (error instanceof AiLimitError || error instanceof AiOutputError) return error.message;
  if (error instanceof Groq.RateLimitError) return "A IA está ocupada. Tente de novo em alguns segundos.";
  if (error instanceof Groq.AuthenticationError) return "Chave da IA inválida. Confira GROQ_API_KEY.";
  if (error instanceof Groq.BadRequestError) return "A IA não conseguiu processar este pedido.";
  if (error instanceof Groq.APIError) return "A IA está indisponível agora. Tente de novo.";
  return "Não foi possível falar com a IA.";
}
