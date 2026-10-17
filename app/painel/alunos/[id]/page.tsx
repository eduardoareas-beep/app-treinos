import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Student, Workout } from "@/lib/types";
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

  return (
    <AlunoDetail
      personalId={user.id}
      student={student as Student}
      initialWorkouts={(workouts ?? []) as Workout[]}
    />
  );
}
