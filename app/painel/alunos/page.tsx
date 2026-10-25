import { requirePersonal } from "@/lib/auth";
import type { Student } from "@/lib/types";
import AlunosClient from "@/components/AlunosClient";
import { type Adherence, type AdherenceStatus } from "@/lib/adherence";
import { loadChurn, type ChurnRisk } from "@/lib/churn";

export default async function AlunosPage({
  searchParams,
}: {
  searchParams: { status?: string; risco?: string; novo?: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { students, adherence, risk } = await loadChurn(supabase, user.id);
  const sorted = [...students].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <AlunosClient
      personalId={user.id}
      initialStudents={sorted as Student[]}
      adherence={Object.fromEntries(adherence) as Record<string, Adherence>}
      initialStatus={(searchParams.status as AdherenceStatus | undefined) ?? null}
      risk={Object.fromEntries(risk) as Record<string, ChurnRisk>}
      initialNew={searchParams.novo === "1"}
      initialRisk={(["alto", "medio", "baixo"] as const).find((l) => l === searchParams.risco) ?? null}
    />
  );
}
