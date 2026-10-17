import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Student, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import FichaPrint from "@/components/FichaPrint";

export default async function FichaImprimirPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user, profile } = await requirePersonal();

  const { data: workout } = await supabase
    .from("workouts")
    .select("*")
    .eq("id", params.workoutId)
    .eq("personal_id", user.id)
    .single();

  if (!workout) notFound();

  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", params.id)
    .single();

  if (!student) notFound();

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

  return (
    <FichaPrint
      workout={workout as Workout}
      student={student as Student}
      days={(days ?? []) as WorkoutDay[]}
      items={(items ?? []) as WorkoutItem[]}
      personalName={profile?.full_name ?? "Personal"}
    />
  );
}
