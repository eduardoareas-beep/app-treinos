import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import type { MonthlyReport } from "@/lib/types";
import { ChevronLeft } from "@/components/Icons";

function monthLabel(iso: string) {
  const [y, m] = iso.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export default async function MeuMesPage({ params }: { params: { month: string } }) {
  const { supabase, user } = await requireAluno();

  const { data: student } = await supabase.from("students").select("id, full_name").eq("user_id", user.id).maybeSingle();
  if (!student) notFound();

  const { data: report } = await supabase
    .from("monthly_reports")
    .select("*")
    .eq("student_id", student.id)
    .eq("month", `${params.month}-01`)
    .eq("status", "liberado")
    .maybeSingle();

  if (!report) notFound();
  const r = report as MonthlyReport;
  const m = r.metrics;

  return (
    <div className="space-y-4">
      <Link href="/treino" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
        <ChevronLeft width={16} height={16} />
        Treino
      </Link>
      <h1 className="text-xl font-bold capitalize">{monthLabel(r.month)}</h1>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <dt className="text-xs text-zinc-500">Treinos feitos</dt>
          <dd className="text-2xl font-bold">
            {m.workouts_done}
            {m.workouts_planned > 0 && <span className="text-sm text-zinc-500"> / {m.workouts_planned}</span>}
          </dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs text-zinc-500">Adesão</dt>
          <dd className="text-2xl font-bold">{m.adherence_pct}%</dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs text-zinc-500">Novos recordes</dt>
          <dd className="text-2xl font-bold">{m.new_records}</dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs text-zinc-500">Peso</dt>
          <dd className="text-2xl font-bold">
            {m.weight_change_kg == null ? "—" : `${m.weight_change_kg > 0 ? "+" : ""}${m.weight_change_kg} kg`}
          </dd>
        </div>
      </dl>

      {m.loads_up.length > 0 && (
        <div className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Cargas que subiram</h2>
          <ul className="space-y-1 text-sm">
            {m.loads_up.map((l) => (
              <li key={l.exercise_name} className="flex justify-between">
                <span>{l.exercise_name}</span>
                <span className="text-zinc-400">
                  {l.before_kg || "—"} → <span className="font-semibold text-brand-300">{l.after_kg} kg</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.coach_note && (
        <div className="card p-4">
          <h2 className="mb-1 text-sm font-semibold">Recado do seu personal</h2>
          <p className="text-sm text-zinc-300">{r.coach_note}</p>
        </div>
      )}
    </div>
  );
}
