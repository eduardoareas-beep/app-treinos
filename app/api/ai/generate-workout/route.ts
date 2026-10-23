import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createClient } from "@/lib/supabase/server";
import {
  aiConfigured,
  aiErrorMessage,
  checkDailyLimit,
  COMMON_PARAMS,
  getAnthropic,
  recordUsage,
} from "@/lib/ai/client";
import { GENERATE_SYSTEM } from "@/lib/ai/prompts";
import { libraryForPrompt, linkToLibrary } from "@/lib/ai/library";
import { DraftWorkoutSchema, GenerateOutputSchema } from "@/lib/ai/workoutSchema";
import { ageFromBirthDate } from "@/lib/bodyfat";
import { PARQ_QUESTIONS, type Anamnese, type Assessment, type Exercise, type Student } from "@/lib/types";

export const maxDuration = 120;

const BodySchema = z.object({
  studentId: z.string().uuid(),
  description: z.string().min(3).max(4000),
  daysPerWeek: z.number().int().min(1).max(7),
  sessionMinutes: z.number().int().min(15).max(180),
  level: z.enum(["iniciante", "intermediario", "avancado"]),
  // Ajuste de um rascunho já gerado
  adjustment: z.string().max(2000).optional(),
  currentDraft: DraftWorkoutSchema.optional(),
});

// Monta o contexto do aluno sem nome, e-mail, telefone ou CPF.
function studentContext(student: Student, anamnese: Anamnese | null, assessment: Assessment | null) {
  const lines: string[] = [];
  if (student.sex) lines.push(`Sexo: ${student.sex === "F" ? "feminino" : "masculino"}`);
  if (student.birth_date) {
    lines.push(`Idade: ${ageFromBirthDate(student.birth_date, new Date().toISOString().slice(0, 10))} anos`);
  }
  if (student.goal) lines.push(`Objetivo cadastrado: ${student.goal}`);
  if (anamnese) {
    const a = anamnese;
    if (a.objective) lines.push(`Objetivo (anamnese): ${a.objective}`);
    if (a.injuries) lines.push(`Lesões/dores: ${a.injuries}`);
    if (a.restrictions) lines.push(`Restrições: ${a.restrictions}`);
    if (a.medical_history) lines.push(`Histórico médico: ${a.medical_history}`);
    if (a.medications) lines.push(`Medicamentos: ${a.medications}`);
    if (a.surgeries) lines.push(`Cirurgias: ${a.surgeries}`);
    const yes = (a.parq ?? []).map((v, i) => (v ? PARQ_QUESTIONS[i] : null)).filter(Boolean);
    lines.push(yes.length ? `PAR-Q com "sim" em: ${yes.join(" | ")}` : "PAR-Q: todas as respostas não");
  }
  if (assessment) {
    const parts = [
      assessment.weight && `peso ${assessment.weight} kg`,
      assessment.height && `altura ${assessment.height} cm`,
      assessment.body_fat && `gordura ${assessment.body_fat}%`,
    ].filter(Boolean);
    if (parts.length) lines.push(`Última avaliação (${assessment.date}): ${parts.join(", ")}`);
  }
  return lines.join("\n") || "(sem dados cadastrados)";
}

export async function POST(request: NextRequest) {
  if (!aiConfigured()) {
    return NextResponse.json({ error: "IA não configurada (falta ANTHROPIC_API_KEY)." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Faça login." }, { status: 401 });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const body = parsed.data;

  // RLS garante que só volta aluno deste personal
  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", body.studentId)
    .eq("personal_id", user.id)
    .maybeSingle();
  if (!student) return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });

  const [{ data: anamnese }, { data: assessments }, { data: library }] = await Promise.all([
    supabase.from("anamneses").select("*").eq("student_id", body.studentId).maybeSingle(),
    supabase
      .from("assessments")
      .select("*")
      .eq("student_id", body.studentId)
      .order("date", { ascending: false })
      .limit(1),
    supabase.from("exercises").select("id, name, muscle_group").eq("personal_id", user.id),
  ]);
  const lib = (library ?? []) as Pick<Exercise, "id" | "name" | "muscle_group">[];

  try {
    await checkDailyLimit(supabase, user.id);

    const request_ = [
      `Aluno:\n${studentContext(student as Student, anamnese as Anamnese | null, (assessments?.[0] as Assessment) ?? null)}`,
      `Nível: ${body.level}`,
      `Treinos por semana: ${body.daysPerWeek}`,
      `Duração da sessão: ${body.sessionMinutes} min`,
      `Pedido do personal:\n${body.description}`,
    ].join("\n\n");

    const userContent = body.currentDraft
      ? `${request_}\n\nRascunho atual (JSON):\n${JSON.stringify(body.currentDraft)}\n\nAjuste pedido pelo personal: ${
          body.adjustment ?? "(nenhum)"
        }\nDevolva a ficha completa já com o ajuste.`
      : request_;

    const response = await getAnthropic().beta.messages.parse({
      ...COMMON_PARAMS,
      betas: [...COMMON_PARAMS.betas],
      max_tokens: 16000,
      output_config: { effort: "medium", format: betaZodOutputFormat(GenerateOutputSchema) },
      system: [
        { type: "text", text: GENERATE_SYSTEM },
        {
          type: "text",
          text: `Biblioteca de exercícios do personal (id | nome | grupo):\n${libraryForPrompt(lib)}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: userContent }],
    });

    await recordUsage(supabase, user.id, "generate_workout", response.usage);

    if (response.stop_reason === "refusal") {
      return NextResponse.json({ error: "A IA não pôde montar essa ficha. Reformule o pedido." }, { status: 422 });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return NextResponse.json({ error: "A resposta da IA veio incompleta. Tente de novo." }, { status: 502 });
    }

    const workout = linkToLibrary(response.parsed_output.workout, lib);
    return NextResponse.json({ workout });
  } catch (error) {
    console.error("generate-workout", error);
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 502 });
  }
}
