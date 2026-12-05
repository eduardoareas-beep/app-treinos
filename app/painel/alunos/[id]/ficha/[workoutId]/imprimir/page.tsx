import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Student, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import FichaPrint from "@/components/FichaPrint";
import { withoutJoin } from "@/lib/withoutJoin";

export default async function FichaImprimirPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user, profile } = await requirePersonal();

  // Uma rodada só (antes eram 4 em sequência)
  const [{ data: workout }, { data: student }, { data: days }, { data: items }] = await Promise.all([
    supabase
      .from("workouts")
      .select("*")
      .eq("id", params.workoutId)
      .eq("student_id", params.id)
      .eq("personal_id", user.id)
      .maybeSingle(),
    supabase.from("students").select("*").eq("id", params.id).eq("personal_id", user.id).maybeSingle(),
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
  ]);

  if (!workout || !student) notFound();

  return (
    <FichaPrint
      workout={workout as Workout}
      student={student as Student}
      days={(days ?? []) as WorkoutDay[]}
      items={withoutJoin(items, "workout_days") as WorkoutItem[]}
      personalName={profile?.full_name ?? "Personal"}
    />
  );
}
