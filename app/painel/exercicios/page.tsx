import { requirePersonal } from "@/lib/auth";
import type { Exercise } from "@/lib/types";
import ExerciciosClient from "@/components/ExerciciosClient";

export default async function ExerciciosPage() {
  const { supabase, user } = await requirePersonal();

  const { data: exercises } = await supabase
    .from("exercises")
    .select("*")
    .eq("personal_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <ExerciciosClient
      personalId={user.id}
      initialExercises={(exercises ?? []) as Exercise[]}
    />
  );
}
