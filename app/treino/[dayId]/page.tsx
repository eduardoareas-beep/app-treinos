import { notFound } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import TreinoExec from "@/components/TreinoExec";
import type { Student, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";

export default async function TreinoDayPage({
  params,
}: {
  params: { dayId: string };
}) {
  const { supabase, user } = await requireAluno();

  const { data: dayData } = await supabase
    .from("workout_days")
    .select("*")
    .eq("id", params.dayId)
    .single();

  const day = dayData as WorkoutDay | null;
  if (!day) notFound();

  const { data: itemsData } = await supabase
    .from("workout_items")
    .select("*")
    .eq("day_id", day.id)
    .order("order_index", { ascending: true });

  const items = (itemsData as WorkoutItem[] | null) ?? [];

  const { data: workoutData } = await supabase
    .from("workouts")
    .select("*")
    .eq("id", day.workout_id)
    .single();

  const workout = workoutData as Workout | null;
  if (!workout) notFound();

  const { data: studentData } = await supabase
    .from("students")
    .select("*")
    .eq("id", workout.student_id)
    .eq("user_id", user.id)
    .single();

  const student = studentData as Student | null;
  if (!student) notFound();

  return <TreinoExec day={day} items={items} studentId={student.id} />;
}
