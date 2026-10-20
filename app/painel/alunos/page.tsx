import { requirePersonal } from "@/lib/auth";
import type { Student } from "@/lib/types";
import AlunosClient from "@/components/AlunosClient";
import { loadAdherence, type Adherence, type AdherenceStatus } from "@/lib/adherence";

export default async function AlunosPage({
  searchParams,
}: {
  searchParams: { status?: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { students, adherence } = await loadAdherence(supabase, user.id);
  const sorted = [...students].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <AlunosClient
      personalId={user.id}
      initialStudents={sorted as Student[]}
      adherence={Object.fromEntries(adherence) as Record<string, Adherence>}
      initialStatus={(searchParams.status as AdherenceStatus | undefined) ?? null}
    />
  );
}
