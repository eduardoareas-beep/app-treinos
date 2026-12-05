import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Exercise, ScheduleEntry, Workout } from "@/lib/types";
import FichaBuilder from "@/components/FichaBuilder";
import { loadWorkoutTree } from "@/lib/workouts";

export default async function FichaPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user } = await requirePersonal();

  // Uma rodada só: os exercícios filtram pela ficha via join com os dias
  const [tree, { data: exercises }, { data: schedule }, { data: siblings }] = await Promise.all([
    loadWorkoutTree(supabase, { workoutId: params.workoutId, studentId: params.id, personalId: user.id }),
    supabase.from("exercises").select("*").eq("personal_id", user.id).order("name", { ascending: true }),
    supabase.from("workout_schedule").select("*").eq("workout_id", params.workoutId),
    supabase.from("workouts").select("*").eq("student_id", params.id),
  ]);

  if (!tree) notFound();

  return (
    <FichaBuilder
      initialSchedule={(schedule ?? []) as ScheduleEntry[]}
      siblings={(siblings ?? []) as Workout[]}
      studentId={params.id}
      workoutId={params.workoutId}
      initialWorkout={tree.workout}
      initialDays={tree.days}
      initialItems={tree.items}
      library={(exercises ?? []) as Exercise[]}
    />
  );
}
