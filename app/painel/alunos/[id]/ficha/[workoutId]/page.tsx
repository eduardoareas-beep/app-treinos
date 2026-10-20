import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Exercise, ScheduleEntry, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import FichaBuilder from "@/components/FichaBuilder";

export default async function FichaPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { data: workout } = await supabase
    .from("workouts")
    .select("*")
    .eq("id", params.workoutId)
    .eq("personal_id", user.id)
    .single();

  if (!workout) notFound();

  const { data: days } = await supabase
    .from("workout_days")
    .select("*")
    .eq("workout_id", params.workoutId)
    .order("order_index", { ascending: true });

  const dayIds = (days ?? []).map((d) => d.id);

  const { data: items } = dayIds.length
    ? await supabase
        .from("workout_items")
        .select("*")
        .in("day_id", dayIds)
        .order("order_index", { ascending: true })
    : { data: [] };

  const { data: exercises } = await supabase
    .from("exercises")
    .select("*")
    .eq("personal_id", user.id)
    .order("name", { ascending: true });

  const [{ data: schedule }, { data: siblings }] = await Promise.all([
    supabase.from("workout_schedule").select("*").eq("workout_id", params.workoutId),
    supabase.from("workouts").select("*").eq("student_id", params.id),
  ]);

  return (
    <FichaBuilder
      initialSchedule={(schedule ?? []) as ScheduleEntry[]}
      siblings={(siblings ?? []) as Workout[]}
      studentId={params.id}
      workoutId={params.workoutId}
      initialWorkout={workout as Workout}
      initialDays={(days ?? []) as WorkoutDay[]}
      initialItems={(items ?? []) as WorkoutItem[]}
      library={(exercises ?? []) as Exercise[]}
    />
  );
}
