import { requirePersonal } from "@/lib/auth";
import AlunosClient from "@/components/AlunosClient";
import { STATUS_INFO, type Adherence, type AdherenceStatus } from "@/lib/adherence";
import { loadChurn, type ChurnRisk } from "@/lib/churn";

export default async function AlunosPage({
  searchParams,
}: {
  searchParams: { status?: string; risco?: string; novo?: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { students, adherence, risk } = await loadChurn(supabase, user.id);

  return (
    <AlunosClient
      personalId={user.id}
      initialStudents={students}
      adherence={Object.fromEntries(adherence) as Record<string, Adherence>}
      initialStatus={(Object.keys(STATUS_INFO) as AdherenceStatus[]).find((s) => s === searchParams.status) ?? null}
      risk={Object.fromEntries(risk) as Record<string, ChurnRisk>}
      initialNew={searchParams.novo === "1"}
      initialRisk={(["alto", "medio", "baixo"] as const).find((l) => l === searchParams.risco) ?? null}
    />
  );
}
