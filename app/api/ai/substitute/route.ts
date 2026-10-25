import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured, aiErrorMessage, generateStructured } from "@/lib/ai/client";
import { SWAP_DAILY_LIMIT } from "@/lib/ai/limits";
import { libraryForPrompt } from "@/lib/ai/library";
import { SUBSTITUTE_SYSTEM } from "@/lib/ai/prompts";
import { SWAP_REASONS, swapCandidates, type LibraryExercise } from "@/lib/swap";
import type { WorkoutItem } from "@/lib/types";

// Sugestões de troca de exercício para o aluno (docs/specs-troca-exercicio.md, item 3).
export const maxDuration = 30;

const BodySchema = z.object({
  itemId: z.string().uuid(),
  reason: z.enum(["ocupado", "sem_equipamento", "desconforto"]),
});

const OutputSchema = z.object({
  suggestions: z.array(z.object({ exercise_id: z.string(), why: z.string() })),
});

const MAX_SUGGESTIONS = 3;

export async function POST(request: NextRequest) {
  if (!aiConfigured()) {
    return NextResponse.json({ error: "IA não configurada." }, { status: 503 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "IA indisponível agora." }, { status: 503 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Faça login." }, { status: 401 });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const { itemId, reason } = parsed.data;

  // Com a sessão do aluno: o RLS só devolve itens de fichas dele.
  const [{ data: itemRow }, { data: student }] = await Promise.all([
    supabase
      .from("workout_items")
      .select("*, workout_days!inner(id, workouts!inner(student_id, personal_id))")
      .eq("id", itemId)
      .maybeSingle(),
    supabase.from("students").select("id, personal_id").eq("user_id", user.id).limit(1).maybeSingle(),
  ]);
  const owner = (itemRow as { workout_days?: { workouts?: { student_id: string; personal_id: string } } } | null)
    ?.workout_days?.workouts;
  if (!itemRow || !student || !owner || owner.student_id !== student.id) {
    return NextResponse.json({ error: "Exercício não encontrado." }, { status: 404 });
  }
  const item = itemRow as WorkoutItem;

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ data: libraryData }, { data: dayItems }, { count: used }, { data: anamnese }] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, name, muscle_group, image_url, image2_url, media_url")
      .eq("personal_id", owner.personal_id),
    supabase.from("workout_items").select("id, name, exercise_id").eq("day_id", item.day_id),
    admin
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("student_id", student.id)
      .eq("feature", "substitute_exercise")
      .gte("created_at", since),
    // Só lesões e restrições, sem identificar o aluno.
    admin.from("anamneses").select("injuries, restrictions").eq("student_id", student.id).maybeSingle(),
  ]);

  const library = (libraryData ?? []) as LibraryExercise[];
  const candidates = swapCandidates(item, library, (dayItems ?? []) as Pick<WorkoutItem, "id" | "name" | "exercise_id">[]);
  // Com 0 ou 1 opção a IA não tem o que escolher; a lista da tela basta.
  if (candidates.length < 2) return NextResponse.json({ suggestions: [] });

  if ((used ?? 0) >= SWAP_DAILY_LIMIT) {
    return NextResponse.json(
      { error: `Limite de ${SWAP_DAILY_LIMIT} sugestões da IA por dia atingido. Escolha pela lista.` },
      { status: 429 },
    );
  }

  const context = [
    `Exercício da ficha: ${item.name}${item.muscle_group ? ` (${item.muscle_group})` : ""}`,
    `Prescrição: ${[item.sets && `${item.sets} séries`, item.reps && `${item.reps} repetições`].filter(Boolean).join(", ") || "-"}`,
    `Motivo da troca: ${SWAP_REASONS[reason].toLowerCase()}`,
    anamnese?.injuries ? `Lesões/dores informadas: ${anamnese.injuries}` : null,
    anamnese?.restrictions ? `Restrições: ${anamnese.restrictions}` : null,
    "",
    "Candidatos (id | nome | grupo):",
    libraryForPrompt(candidates),
  ]
    .filter((l) => l != null)
    .join("\n");

  try {
    const { data, usage } = await generateStructured(OutputSchema, "substituicao", SUBSTITUTE_SYSTEM, context, "low", 4000);
    await admin.from("ai_usage").insert({
      personal_id: owner.personal_id,
      student_id: student.id,
      feature: "substitute_exercise",
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
    });

    // Só ids da lista, sem repetição.
    const allowed = new Set(candidates.map((c) => c.id));
    const seen = new Set<string>();
    const suggestions = data.suggestions
      .filter((s) => allowed.has(s.exercise_id) && !seen.has(s.exercise_id) && seen.add(s.exercise_id))
      .slice(0, MAX_SUGGESTIONS)
      .map((s) => ({ exercise_id: s.exercise_id, why: s.why.trim().slice(0, 90) }));
    return NextResponse.json({ suggestions });
  } catch (error) {
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 502 });
  }
}
