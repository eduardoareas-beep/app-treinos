"use client";

import { useMemo } from "react";
import type { SessionLog } from "@/lib/types";

const WINDOW_DAYS = 56;

// Quantas sugestões de carga o aluno aceitou nas últimas 8 semanas, por exercício.
// Aceita = maior carga feita igual à sugerida; acima/abaixo contam como ignoradas.
export default function SuggestionStats({ logs }: { logs: SessionLog[] }) {
  const stats = useMemo(() => {
    const since = Date.now() - WINDOW_DAYS * 86_400_000;
    const byName = new Map<string, { total: number; accepted: number; above: number }>();
    for (const log of logs) {
      if (new Date(log.completed_at).getTime() < since) continue;
      for (const d of log.detail ?? []) {
        if (d.suggested_kg == null || d.done_kg == null) continue;
        const s = byName.get(d.name) ?? { total: 0, accepted: 0, above: 0 };
        s.total++;
        if (Math.abs(d.done_kg - d.suggested_kg) < 0.01) s.accepted++;
        else if (d.done_kg > d.suggested_kg) s.above++;
        byName.set(d.name, s);
      }
    }
    const rows = Array.from(byName.entries())
      .map(([name, s]) => ({ name, ...s }))
      .sort((a, b) => b.total - a.total);
    const total = rows.reduce((n, r) => n + r.total, 0);
    const accepted = rows.reduce((n, r) => n + r.accepted, 0);
    return { rows, total, accepted };
  }, [logs]);

  if (stats.total === 0) return null;

  return (
    <div className="card p-4">
      <p className="font-semibold">Sugestões de carga</p>
      <p className="text-xs text-zinc-500">Últimas 8 semanas</p>
      <p className="mt-2 text-sm text-zinc-300">
        Aceitas: <span className="font-bold text-brand-300">{stats.accepted}</span> de {stats.total} (
        {Math.round((stats.accepted / stats.total) * 100)}%)
      </p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {stats.rows.slice(0, 8).map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-3">
            <span className="truncate text-zinc-300">{r.name}</span>
            <span className="shrink-0 text-xs text-zinc-400">
              {r.accepted}/{r.total} aceitas{r.above ? ` · ${r.above} acima` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
