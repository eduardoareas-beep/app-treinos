import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/apiAuth";
import {
  AI_NOT_CONFIGURED,
  aiConfigured,
  aiErrorMessage,
  generateStructured,
} from "@/lib/ai/client";
import { GENERATE_SYSTEM } from "@/lib/ai/prompts";
import { libraryForPrompt, linkToLibrary } from "@/lib/ai/library";
import { DraftWorkoutSchema } from "@/lib/ai/workoutSchema";
import { ageFromBirthDate } from "@/lib/bodyfat";
import { LEVELS, PARQ_QUESTIONS, type Anamnese, type Assessment, type Exercise, type Student } from "@/lib/types";
import { todayISO } from "@/lib/dates";
import { checkPersonalLimit, recordFailedUsage, recordUsage } from "@/lib/ai/usage";

export const maxDuration = 120;

const BodySchema = z.object({
  studentId: z.string().uuid(),
  description: z.string().min(3).max(4000),
  daysPerWeek: z.number().int().min(1).max(7),
  sessionMinutes: z.number().int().min(15).max(180),
  level: z.enum(LEVELS),
  // Ajuste de um rascunho já gerado
  adjustment: z.string().max(2000).optional(),
  currentDraft: DraftWorkoutSchema.optional(),
});

// Monta o contexto do aluno sem nome, e-mail, telefone ou CPF.
function studentContext(student: Student, anamnese: Anamnese | null, assessment: Assessment | null) {
  const lines: string[] = [];
  if (student.sex) lines.push(`Sexo: ${student.sex === "F" ? "feminino" : "masculino"}`);
  if (student.birth_date) {
    lines.push(`Idade: ${ageFromBirthDate(student.birth_date, todayISO())} anos`);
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
    return NextResponse.json({ error: AI_NOT_CONFIGURED }, { status: 503 });
  }

  const auth = await requireApiUser("personal");
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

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
    await checkPersonalLimit(supabase, user.id);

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

    const { data, usage } = await generateStructured(
      DraftWorkoutSchema,
      "ficha_de_treino",
      `${GENERATE_SYSTEM}\n\nBiblioteca de exercícios do personal (id | nome | grupo):\n${libraryForPrompt(lib)}`,
      userContent,
    );
    await recordUsage(supabase, { personalId: user.id, feature: "generate_workout", usage });

    const workout = linkToLibrary(data, lib);
    return NextResponse.json({ workout });
  } catch (error) {
    console.error("generate-workout", error);
    await recordFailedUsage(supabase, { personalId: user.id, feature: "generate_workout" }, error);
    return NextResponse.json({ error: aiErrorMessage(error) }, { status: 502 });
  }
}
