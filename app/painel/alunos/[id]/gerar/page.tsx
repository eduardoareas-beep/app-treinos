import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import WorkoutGenerator from "@/components/ai/WorkoutGenerator";
import { workoutState } from "@/lib/schedule";
import type { Student, Workout } from "@/lib/types";

export default async function GerarFichaPage({ params }: { params: { id: string } }) {
  const { supabase, user } = await requirePersonal();

  const [{ data: student }, { data: anamnese }, { data: workouts }] = await Promise.all([
    supabase.from("students").select("*").eq("id", params.id).eq("personal_id", user.id).maybeSingle(),
    supabase.from("anamneses").select("injuries, restrictions").eq("student_id", params.id).maybeSingle(),
    supabase.from("workouts").select("id, name, active, start_date, weeks").eq("student_id", params.id),
  ]);
  if (!student) notFound();

  const activeWorkoutNames = ((workouts ?? []) as Workout[])
    .filter((w) => workoutState(w) === "ativa")
    .map((w) => w.name);

  return (
    <WorkoutGenerator
      personalId={user.id}
      student={student as Student}
      hasAnamnese={Boolean(anamnese)}
      knownRestrictions={[anamnese?.injuries, anamnese?.restrictions].filter((v): v is string => Boolean(v?.trim()))}
      activeWorkoutNames={activeWorkoutNames}
    />
  );
}
