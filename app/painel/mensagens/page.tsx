import { requirePersonal } from "@/lib/auth";
import ChatApp, { type LinkedStudent } from "@/components/chat/ChatApp";
import type { ThreadSummary } from "@/lib/types";

export default async function MensagensPersonalPage({
  searchParams,
}: {
  searchParams: { t?: string; aluno?: string };
}) {
  const { supabase, user } = await requirePersonal();

  // ?aluno=<id> abre (ou cria) a conversa direta com esse aluno
  let initialThreadId = searchParams.t ?? null;
  if (searchParams.aluno) {
    const { data } = await supabase.rpc("get_or_create_direct_thread", {
      p_student_id: searchParams.aluno,
    });
    if (data) initialThreadId = data as string;
  }

  const [{ data: threads }, { data: students }] = await Promise.all([
    supabase.rpc("my_threads"),
    supabase
      .from("students")
      .select("id, full_name, user_id")
      .eq("personal_id", user.id)
      .order("full_name"),
  ]);

  return (
    <ChatApp
      me={{ id: user.id, role: "personal" }}
      initialThreads={(threads ?? []) as ThreadSummary[]}
      initialThreadId={initialThreadId}
      students={(students ?? []) as LinkedStudent[]}
    />
  );
}
