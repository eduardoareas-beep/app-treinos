"use client";

import { useMemo, useState } from "react";
import LineChart from "@/components/LineChart";
import { TrendUp } from "@/components/Icons";
import { formatSets, type ExerciseSeries, type SessionPoint } from "@/lib/progress";
import { formatKg } from "@/lib/format";

type Metric = "maxLoad" | "volume" | "est1rm" | "totalReps";
type Period = "3m" | "6m" | "1a" | "tudo";

const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: "maxLoad", label: "Carga máx.", unit: "kg" },
  { id: "volume", label: "Volume", unit: "kg (reps × carga)" },
  { id: "est1rm", label: "1RM est.", unit: "kg" },
  { id: "totalReps", label: "Reps", unit: "repetições" },
];

const PERIOD_DAYS: Record<Period, number | null> = { "3m": 90, "6m": 180, "1a": 365, tudo: null };

function shortDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function valueOf(p: SessionPoint, m: Metric): number | null {
  return p[m];
}

/** Evolução de carga/volume por exercício. Usado pelo personal e pelo aluno. */
// series: calculadas no servidor (compactSeries), não as séries cruas.
export default function ProgressoView({ series }: { series: ExerciseSeries[] }) {
  const [selected, setSelected] = useState<string | null>(series[0]?.key ?? null);
  const [metric, setMetric] = useState<Metric>("maxLoad");
  const [period, setPeriod] = useState<Period>("6m");

  const current = series.find((s) => s.key === selected) ?? series[0];

  const points = useMemo(() => {
    if (!current) return [];
    const days = PERIOD_DAYS[period];
    const cutoff = days ? Date.now() - days * 86_400_000 : 0;
    return current.points.filter((p) => new Date(p.date).getTime() >= cutoff);
  }, [current, period]);

  if (series.length === 0) {
    return (
      <div className="card flex flex-col items-center gap-2 p-10 text-center">
        <TrendUp width={28} height={28} className="text-zinc-500" />
        <p className="font-medium text-zinc-200">Sem treinos registrados ainda</p>
        <p className="text-sm text-zinc-400">
          A evolução aparece depois dos primeiros treinos concluídos com carga e repetições.
        </p>
      </div>
    );
  }

  // Exercício sem carga (peso do corpo): mostra repetições.
  const hasLoad = current.points.some((p) => p.maxLoad != null);
  const activeMetric: Metric = hasLoad ? metric : "totalReps";
  const metricInfo = METRICS.find((m) => m.id === activeMetric)!;

  const chartData = points
    .map((p) => ({ label: shortDate(p.date), value: valueOf(p, activeMetric) }))
    .filter((d): d is { label: string; value: number } => d.value != null)
    .map((d) => ({ ...d, value: Math.round(d.value * 10) / 10 }));

  const allLoads = current.points.map((p) => p.maxLoad).filter((n): n is number => n != null);
  const record = allLoads.length ? Math.max(...allLoads) : null;
  const first = allLoads[0] ?? null;
  const last = allLoads[allLoads.length - 1] ?? null;
  const change = first && last ? Math.round(((last - first) / first) * 100) : null;
  const lastPoint = current.points[current.points.length - 1];

  return (
    <div className="space-y-4">
      <div>
        <label className="label" htmlFor="progress-exercise">
          Exercício
        </label>
        <select
          id="progress-exercise"
          className="input"
          value={current.key}
          onChange={(e) => setSelected(e.target.value)}
        >
          {series.map((s) => (
            <option key={s.key} value={s.key}>
              {s.name} ({s.points.length} {s.points.length === 1 ? "treino" : "treinos"})
            </option>
          ))}
        </select>
      </div>

      {hasLoad && (
        <div className="grid grid-cols-3 gap-3">
          <div className="card p-3">
            <p className="text-xs text-zinc-400">Recorde</p>
            <p className="mt-1 text-lg font-bold">{record != null ? `${formatKg(record)} kg` : "—"}</p>
          </div>
          <div className="card p-3">
            <p className="text-xs text-zinc-400">Primeira → última</p>
            <p className="mt-1 text-lg font-bold">
              {first != null && last != null ? `${formatKg(first)} → ${formatKg(last)}` : "—"}
            </p>
          </div>
          <div className="card p-3">
            <p className="text-xs text-zinc-400">Variação</p>
            <p
              className={`mt-1 text-lg font-bold ${
                change == null ? "" : change >= 0 ? "text-brand-300" : "text-red-400"
              }`}
            >
              {change == null ? "—" : `${change > 0 ? "+" : ""}${change}%`}
            </p>
          </div>
        </div>
      )}

      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasLoad ? (
            <div className="flex gap-1 rounded-xl border border-ink-700 bg-ink-850 p-1">
              {METRICS.filter((m) => m.id !== "totalReps").map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    activeMetric === m.id ? "bg-brand-300 text-on-brand" : "text-zinc-400"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs text-zinc-400">Sem carga registrada — mostrando repetições</span>
          )}
          <div className="flex gap-1">
            {(Object.keys(PERIOD_DAYS) as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                  period === p ? "bg-ink-700 text-zinc-100" : "text-zinc-500"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3">
          <LineChart data={chartData} unit={metricInfo.unit} />
        </div>
      </div>

      {lastPoint && (
        <p className="text-sm text-zinc-400">
          Último treino ({shortDate(lastPoint.date)}):{" "}
          <span className="font-semibold text-zinc-200">{formatSets(lastPoint.sets)}</span>
        </p>
      )}
    </div>
  );
}
