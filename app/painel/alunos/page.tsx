import { requirePersonal } from "@/lib/auth";
import type { Student } from "@/lib/types";
import AlunosClient from "@/components/AlunosClient";

export default async function AlunosPage() {
  const { supabase, user } = await requirePersonal();

  const { data: students } = await supabase
    .from("students")
    .select("*")
    .eq("personal_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <AlunosClient
      personalId={user.id}
      initialStudents={(students ?? []) as Student[]}
    />
  );
}
