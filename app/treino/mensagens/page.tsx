import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import ChatApp from "@/components/chat/ChatApp";
import type { ThreadSummary } from "@/lib/types";

export default async function MensagensAlunoPage({
  searchParams,
}: {
  searchParams: { t?: string };
}) {
  const { supabase, user } = await requireAluno();

  const [{ data: students }, { data: existing }] = await Promise.all([
    supabase.from("students").select("id").eq("user_id", user.id).limit(1),
    supabase.rpc("my_threads"),
  ]);
  const student = students?.[0];
  if (!student) redirect("/treino");

  // A conversa com o personal só precisa ser criada na primeira visita
  let threads = (existing ?? []) as ThreadSummary[];
  let directId = threads.find((t) => t.kind === "direct" && t.student_id === student.id)?.id ?? null;
  if (!directId) {
    const { data } = await supabase.rpc("get_or_create_direct_thread", { p_student_id: student.id });
    directId = (data as string | null) ?? null;
    threads = ((await supabase.rpc("my_threads")).data ?? []) as ThreadSummary[];
  }

  return (
    <ChatApp
      me={{ id: user.id, role: "aluno" }}
      heightClass="h-[calc(100dvh-7.5rem)]"
      initialThreads={threads}
      initialThreadId={searchParams.t ?? directId}
    />
  );
}
