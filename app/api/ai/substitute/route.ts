import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/apiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured, aiErrorMessage, AiLimitError, generateStructured } from "@/lib/ai/client";
import { checkStudentSwapLimit, recordFailedUsage, recordUsage } from "@/lib/ai/usage";
import { libraryForPrompt } from "@/lib/ai/library";
import { SUBSTITUTE_SYSTEM, SUBSTITUTE_MAX_SUGGESTIONS, SUBSTITUTE_WHY_MAX } from "@/lib/ai/prompts";
import { SWAP_REASON_LABEL, swapCandidates, type LibraryExercise } from "@/lib/swap";
import { SWAP_REASONS, type WorkoutItem } from "@/lib/types";

// Sugestões de troca de exercício para o aluno (docs/specs-troca-exercicio.md, item 3).
export const maxDuration = 30;

const BodySchema = z.object({
  itemId: z.string().uuid(),
  reason: z.enum(SWAP_REASONS),
});

const OutputSchema = z.object({
  suggestions: z.array(z.object({ exercise_id: z.string(), why: z.string() })),
});


export async function POST(request: NextRequest) {
  if (!aiConfigured()) {
    return NextResponse.json({ error: "IA não configurada." }, { status: 503 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "IA indisponível agora." }, { status: 503 });

  const auth = await requireApiUser("aluno");
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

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

  const [{ data: libraryData }, { data: dayItems }, { data: anamnese }] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, name, muscle_group, image_url, image2_url, media_url")
      .eq("personal_id", owner.personal_id),
    supabase.from("workout_items").select("id, name, exercise_id").eq("day_id", item.day_id),
    // Só lesões e restrições, sem identificar o aluno.
    admin.from("anamneses").select("injuries, restrictions").eq("student_id", student.id).maybeSingle(),
  ]);

  const library = (libraryData ?? []) as LibraryExercise[];
  const candidates = swapCandidates(item, library, (dayItems ?? []) as Pick<WorkoutItem, "id" | "name" | "exercise_id">[]);
  // Com 0 ou 1 opção a IA não tem o que escolher; a lista da tela basta.
  if (candidates.length < 2) return NextResponse.json({ suggestions: [] });

  try {
    await checkStudentSwapLimit(admin, student.id);
  } catch (error) {
    // Cota estourada é 429; falha ao consultar a cota, 503
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: error instanceof AiLimitError ? 429 : 503 });
  }

  const context = [
    `Exercício da ficha: ${item.name}${item.muscle_group ? ` (${item.muscle_group})` : ""}`,
    `Prescrição: ${[item.sets && `${item.sets} séries`, item.reps && `${item.reps} repetições`].filter(Boolean).join(", ") || "-"}`,
    `Motivo da troca: ${SWAP_REASON_LABEL[reason].toLowerCase()}`,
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
    await recordUsage(admin, { personalId: owner.personal_id, studentId: student.id, feature: "substitute_exercise", usage });

    // Só ids da lista, sem repetição.
    const allowed = new Set(candidates.map((c) => c.id));
    const seen = new Set<string>();
    const suggestions = data.suggestions
      .filter((s) => allowed.has(s.exercise_id) && !seen.has(s.exercise_id) && seen.add(s.exercise_id))
      .slice(0, SUBSTITUTE_MAX_SUGGESTIONS)
      .map((s) => ({ exercise_id: s.exercise_id, why: s.why.trim().slice(0, SUBSTITUTE_WHY_MAX + 10) }));
    return NextResponse.json({ suggestions });
  } catch (error) {
    await recordFailedUsage(admin, { personalId: owner.personal_id, studentId: student.id, feature: "substitute_exercise" }, error);
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 502 });
  }
}
