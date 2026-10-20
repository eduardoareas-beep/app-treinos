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

  const { data: students } = await supabase
    .from("students")
    .select("id")
    .eq("user_id", user.id)
    .limit(1);
  const student = students?.[0];
  if (!student) redirect("/treino");

  // Garante que a conversa com o personal existe
  const { data: directId } = await supabase.rpc("get_or_create_direct_thread", {
    p_student_id: student.id,
  });
  const { data: threads } = await supabase.rpc("my_threads");

  return (
    <ChatApp
      me={{ id: user.id, role: "aluno" }}
      heightClass="h-[calc(100dvh-7.5rem)]"
      initialThreads={(threads ?? []) as ThreadSummary[]}
      initialThreadId={searchParams.t ?? (directId as string | null) ?? null}
    />
  );
}
