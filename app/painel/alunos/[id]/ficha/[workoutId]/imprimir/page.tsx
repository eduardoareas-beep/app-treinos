import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type { Student } from "@/lib/types";
import FichaPrint from "@/components/FichaPrint";
import { loadWorkoutTree } from "@/lib/workouts";

export default async function FichaImprimirPage({
  params,
}: {
  params: { id: string; workoutId: string };
}) {
  const { supabase, user, profile } = await requirePersonal();

  const [tree, { data: student }] = await Promise.all([
    loadWorkoutTree(supabase, { workoutId: params.workoutId, studentId: params.id, personalId: user.id }),
    supabase.from("students").select("*").eq("id", params.id).eq("personal_id", user.id).maybeSingle(),
  ]);

  if (!tree || !student) notFound();

  return (
    <FichaPrint
      workout={tree.workout}
      student={student as Student}
      days={tree.days}
      items={tree.items}
      personalName={profile?.full_name ?? "Personal"}
    />
  );
}
