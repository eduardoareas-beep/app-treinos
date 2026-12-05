import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Exercise, ScheduleEntry, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import FichaBuilder from "@/components/FichaBuilder";
import { withoutJoin } from "@/lib/withoutJoin";

export default async function FichaPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user } = await requirePersonal();

  // Uma rodada só: os exercícios filtram pela ficha via join com os dias
  const [
    { data: workout },
    { data: days },
    { data: items },
    { data: exercises },
    { data: schedule },
    { data: siblings },
  ] = await Promise.all([
    supabase.from("workouts").select("*").eq("id", params.workoutId).eq("student_id", params.id).eq("personal_id", user.id).maybeSingle(),
    supabase
      .from("workout_days")
      .select("*")
      .eq("workout_id", params.workoutId)
      .order("order_index", { ascending: true }),
    supabase
      .from("workout_items")
      .select("*, workout_days!inner(workout_id)")
      .eq("workout_days.workout_id", params.workoutId)
      .order("order_index", { ascending: true }),
    supabase.from("exercises").select("*").eq("personal_id", user.id).order("name", { ascending: true }),
    supabase.from("workout_schedule").select("*").eq("workout_id", params.workoutId),
    supabase.from("workouts").select("*").eq("student_id", params.id),
  ]);

  if (!workout) notFound();

  return (
    <FichaBuilder
      initialSchedule={(schedule ?? []) as ScheduleEntry[]}
      siblings={(siblings ?? []) as Workout[]}
      studentId={params.id}
      workoutId={params.workoutId}
      initialWorkout={workout as Workout}
      initialDays={(days ?? []) as WorkoutDay[]}
      initialItems={withoutJoin(items, "workout_days") as WorkoutItem[]}
      library={(exercises ?? []) as Exercise[]}
    />
  );
}
