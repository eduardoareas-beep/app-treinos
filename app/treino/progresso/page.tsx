import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import ProgressoView from "@/components/ProgressoView";
import { ChevronLeft } from "@/components/Icons";
import type { SessionSet } from "@/lib/types";
import { withoutJoin } from "@/lib/withoutJoin";

export default async function ProgressoPage() {
  const { supabase, user } = await requireAluno();

  const [{ data: students }, { data: sets }] = await Promise.all([
    supabase.from("students").select("id").eq("user_id", user.id).limit(1),
    supabase
      .from("session_sets")
      .select("*, students!inner(user_id)")
      .eq("students.user_id", user.id)
      .order("performed_at", { ascending: true })
      .limit(5000),
  ]);
  if (!students?.[0]) redirect("/treino");
  const setList = withoutJoin(sets, "students") as SessionSet[];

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
      <ProgressoView sets={setList} />
    </div>
  );
}
