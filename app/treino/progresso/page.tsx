import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import ProgressoView from "@/components/ProgressoView";
import { ChevronLeft } from "@/components/Icons";
import type { SessionSet } from "@/lib/types";

export default async function ProgressoPage() {
  const { supabase, user } = await requireAluno();

  const { data: students } = await supabase
    .from("students")
    .select("id")
    .eq("user_id", user.id)
    .limit(1);
  const student = students?.[0];
  if (!student) redirect("/treino");

  const { data: sets } = await supabase
    .from("session_sets")
    .select("*")
    .eq("student_id", student.id)
    .order("performed_at", { ascending: true })
    .limit(5000);

  return (
    <div className="space-y-4">
      <Link
        href="/treino"
        className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
      >
        <ChevronLeft width={16} height={16} />
        Início
      </Link>
      <h1 className="text-xl font-bold">Minha evolução</h1>
      <ProgressoView sets={(sets ?? []) as SessionSet[]} />
    </div>
  );
}
