import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Anamnese, Assessment, Student, Workout } from "@/lib/types";
import AlunoDetail from "@/components/AlunoDetail";

export default async function AlunoPage({
  params,
}: {
  params: { id: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", params.id)
    .eq("personal_id", user.id)
    .single();

  if (!student) notFound();

  const { data: workouts } = await supabase
    .from("workouts")
    .select("*")
    .eq("student_id", params.id)
    .order("created_at", { ascending: false });

  const { data: assessments } = await supabase
    .from("assessments")
    .select("*")
    .eq("student_id", params.id)
    .order("date");

  const { data: anamnese } = await supabase
    .from("anamneses")
    .select("*")
    .eq("student_id", params.id)
    .maybeSingle();

  return (
    <AlunoDetail
      personalId={user.id}
      student={student as Student}
      initialWorkouts={(workouts ?? []) as Workout[]}
      initialAssessments={(assessments ?? []) as Assessment[]}
      initialAnamnese={(anamnese ?? null) as Anamnese | null}
    />
  );
}
