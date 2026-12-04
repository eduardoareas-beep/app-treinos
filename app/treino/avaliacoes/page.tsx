import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import AssessmentCharts from "@/components/avaliacoes/AssessmentCharts";
import AssessmentCard from "@/components/avaliacoes/AssessmentCard";
import { ChevronLeft } from "@/components/Icons";
import { bmi } from "@/lib/assessment";
import { formatDateBR, formatDecimal } from "@/lib/format";
import type { Assessment } from "@/lib/types";
import { withoutJoin } from "@/lib/withoutJoin";

// "Minhas avaliações": o aluno vê (só leitura) as avaliações feitas pelo personal.
export default async function MinhasAvaliacoesPage() {
  const { supabase, user } = await requireAluno();

  const [{ data: students }, { data: rows }] = await Promise.all([
    supabase.from("students").select("id").eq("user_id", user.id).limit(1),
    supabase
      .from("assessments")
      .select("*, students!inner(user_id)")
      .eq("students.user_id", user.id)
      .order("date", { ascending: true }),
  ]);
  if (!students?.[0]) redirect("/treino");

  const assessments = withoutJoin(rows, "students") as Assessment[];
  const latest = assessments[assessments.length - 1] ?? null;
  const latestBmi = bmi(latest);

  return (
    <div className="space-y-4">
      <Link href="/treino" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
        <ChevronLeft width={16} height={16} />
        Início
      </Link>
      <h1 className="text-xl font-bold">Minhas avaliações</h1>

      {assessments.length === 0 ? (
        <div className="card p-8 text-center text-sm text-zinc-400">
          Você ainda não tem avaliações. Elas aparecem aqui depois que o seu personal registrar a primeira.
        </div>
      ) : (
        <>
          <div>
            <p className="mb-2 text-xs text-zinc-500">Última avaliação: {formatDateBR(latest.date)}</p>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Peso" value={latest.weight != null ? `${formatDecimal(latest.weight)} kg` : "—"} />
              <Stat label="% gordura" value={latest.body_fat != null ? `${formatDecimal(latest.body_fat)}%` : "—"} />
              <Stat label="IMC" value={latestBmi ? formatDecimal(latestBmi) : "—"} />
            </div>
          </div>

          <AssessmentCharts assessments={assessments} />

          <h2 className="pt-2 text-lg font-bold tracking-tight">Histórico</h2>
          <div className="space-y-3">
            {[...assessments].reverse().map((a) => (
              <AssessmentCard key={a.id} assessment={a} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3">
      <p className="label">{label}</p>
      <p className="text-lg font-bold text-zinc-100">{value}</p>
    </div>
  );
}
