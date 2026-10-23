import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import WorkoutGenerator from "@/components/ai/WorkoutGenerator";
import type { Student } from "@/lib/types";

export default async function GerarFichaPage({ params }: { params: { id: string } }) {
  const { supabase, user } = await requirePersonal();

  const [{ data: student }, { data: anamnese }] = await Promise.all([
    supabase.from("students").select("*").eq("id", params.id).eq("personal_id", user.id).maybeSingle(),
    supabase.from("anamneses").select("student_id").eq("student_id", params.id).maybeSingle(),
  ]);
  if (!student) notFound();

  return (
    <WorkoutGenerator personalId={user.id} student={student as Student} hasAnamnese={Boolean(anamnese)} />
  );
}
