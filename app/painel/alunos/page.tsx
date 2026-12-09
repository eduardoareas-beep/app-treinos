import { requirePersonal } from "@/lib/auth";
import AlunosClient from "@/components/AlunosClient";
import { STATUS_INFO, type Adherence, type AdherenceStatus } from "@/lib/adherence";
import type { ChurnRisk } from "@/lib/churn";
import { loadPanelMetrics } from "@/lib/studentMetrics";

export default async function AlunosPage({
  searchParams,
}: {
  searchParams: { status?: string; risco?: string; novo?: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { students, adherence, risk } = await loadPanelMetrics(supabase, user.id);
  // Mais novos primeiro: a lista, o desempate das ordenações e o "aplicar ficha" seguem esta ordem
  const newestFirst = [...students].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <AlunosClient
      personalId={user.id}
      initialStudents={newestFirst}
      adherence={Object.fromEntries(adherence) as Record<string, Adherence>}
      initialStatus={(Object.keys(STATUS_INFO) as AdherenceStatus[]).find((s) => s === searchParams.status) ?? null}
      risk={Object.fromEntries(risk) as Record<string, ChurnRisk>}
      initialNew={searchParams.novo === "1"}
      initialRisk={(["alto", "medio", "baixo"] as const).find((l) => l === searchParams.risco) ?? null}
    />
  );
}
