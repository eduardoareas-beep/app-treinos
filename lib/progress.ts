import type { SessionSet } from "@/lib/types";
import { normalizeName } from "@/lib/text";
import { formatKg } from "@/lib/format";

// Primeiro número de um texto livre: "22,5 kg" → 22.5, "8-12" → 8.
export function firstNumber(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.replace(",", ".").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

// Mesmo exercício entre fichas diferentes: pelo id da biblioteca, ou pelo nome.
export function exerciseKey(s: { exercise_id: string | null; exercise_name: string }) {
  return s.exercise_id ?? `n:${normalizeName(s.exercise_name)}`;
}

export function epley(load: number, reps: number) {
  return load * (1 + reps / 30);
}

/** Uma série feita: o que o aluno registrou. */
export type SetPerf = { reps: number | null; load_kg: number | null };
/** As séries de uma sessão de um exercício, em ordem. */
export type PrevSets = SetPerf[];

/** 1RM estimado de uma série; só vale até 12 reps (acima disso a fórmula erra demais). */
export function est1rmOf(s: SetPerf): number | null {
  if (s.load_kg == null || s.reps == null || s.reps <= 0 || s.reps > 12) return null;
  return epley(s.load_kg, s.reps);
}

/** numeric chega do Postgres como texto: normaliza ao ler. */
export function toSetPerf(r: { reps: number | null; load_kg: number | string | null }): SetPerf {
  return { reps: r.reps, load_kg: r.load_kg == null ? null : Number(r.load_kg) };
}

/** Número de séries prescrito: "4" ou "3-4" → o maior; ilegível → 1. */
export function setsTotal(sets: string | null): number {
  const nums = (sets?.match(/\d+/g) ?? []).map(Number);
  return nums.length ? Math.max(...nums) : 1;
}

export type Best = { maxLoad: number | null; est1rm: number | null };

function max(a: number | null, b: number | null) {
  return a == null ? b : b == null ? a : Math.max(a, b);
}

export function bestOf(sets: SetPerf[]): Best {
  let best: Best = { maxLoad: null, est1rm: null };
  for (const s of sets) best = { maxLoad: max(best.maxLoad, s.load_kg), est1rm: max(best.est1rm, est1rmOf(s)) };
  return best;
}

type SetRowLite = {
  exercise_id: string | null;
  exercise_name: string;
  session_id: string;
  set_index: number;
  reps: number | null;
  load_kg: number | string | null;
};

/**
 * Histórico por exercício a partir de séries feitas (mais recentes primeiro):
 * as últimas `keep` sessões (para pré-preencher e sugerir carga) e o melhor de sempre.
 */
export function historyByKey(rows: SetRowLite[], keep = 2) {
  const sessionIds: Record<string, string[]> = {};
  const bySession: Record<string, SetRowLite[]> = {};
  const best: Record<string, Best> = {};
  for (const row of rows) {
    const key = exerciseKey(row);
    const b = bestOf([toSetPerf(row)]);
    const prev = best[key];
    best[key] = prev ? { maxLoad: max(prev.maxLoad, b.maxLoad), est1rm: max(prev.est1rm, b.est1rm) } : b;
    const ids = (sessionIds[key] ??= []);
    if (!ids.includes(row.session_id)) {
      if (ids.length >= keep) continue;
      ids.push(row.session_id);
    }
    (bySession[`${key}|${row.session_id}`] ??= []).push(row);
  }
  const recent: Record<string, PrevSets[]> = {};
  for (const [key, ids] of Object.entries(sessionIds)) {
    recent[key] = ids.map((id) =>
      bySession[`${key}|${id}`].sort((a, b) => a.set_index - b.set_index).map(toSetPerf),
    );
  }
  return { recent, best };
}

export type NewRecord = { kind: "load" | "1rm"; value: number; prev: number };

/** Recorde da sessão: maior carga, ou senão maior 1RM estimado, acima do melhor anterior. */
export function newRecord(sets: SetPerf[], prev: Best | undefined): NewRecord | null {
  if (!prev) return null;
  const now = bestOf(sets);
  if (prev.maxLoad != null && now.maxLoad != null && now.maxLoad > prev.maxLoad) {
    return { kind: "load", value: now.maxLoad, prev: prev.maxLoad };
  }
  if (prev.est1rm != null && now.est1rm != null && now.est1rm > prev.est1rm) {
    return { kind: "1rm", value: now.est1rm, prev: prev.est1rm };
  }
  return null;
}

export type SessionPoint = {
  session_id: string;
  date: string; // ISO timestamp
  maxLoad: number | null;
  volume: number; // Σ reps × kg
  totalReps: number;
  est1rm: number | null;
  sets: SetPerf[];
};

export type ExerciseSeries = {
  key: string;
  name: string;
  points: SessionPoint[]; // ordem cronológica
};

export function buildSeries(rows: SessionSet[]): ExerciseSeries[] {
  const byKey = new Map<string, { name: string; sessions: Map<string, SessionSet[]> }>();
  for (const r of rows) {
    if (!r.done) continue;
    const key = exerciseKey(r);
    let entry = byKey.get(key);
    if (!entry) {
      entry = { name: r.exercise_name, sessions: new Map() };
      byKey.set(key, entry);
    }
    const list = entry.sessions.get(r.session_id) ?? [];
    list.push(r);
    entry.sessions.set(r.session_id, list);
  }

  const out: ExerciseSeries[] = [];
  byKey.forEach((entry, key) => {
    const points: SessionPoint[] = [];
    entry.sessions.forEach((sets, sessionId) => {
      sets.sort((a, b) => a.set_index - b.set_index);
      const perf = sets.map(toSetPerf);
      const best = bestOf(perf);
      points.push({
        session_id: sessionId,
        date: sets[0].performed_at,
        maxLoad: best.maxLoad,
        volume: perf.reduce((v, s) => v + (s.load_kg == null ? 0 : (s.reps ?? 0) * s.load_kg), 0),
        totalReps: perf.reduce((t, s) => t + (s.reps ?? 0), 0),
        est1rm: best.est1rm,
        sets: perf,
      });
    });
    points.sort((a, b) => a.date.localeCompare(b.date));
    out.push({ key, name: entry.name, points });
  });

  // Mais feitos primeiro
  out.sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));
  return out;
}

// Para enviar ao navegador: as séries detalhadas só ficam no último ponto de
// cada exercício ("Último treino"); os gráficos usam só os números do ponto.
export function compactSeries(series: ExerciseSeries[]): ExerciseSeries[] {
  return series.map((s) => ({
    ...s,
    points: s.points.map((p, i) => (i === s.points.length - 1 ? p : { ...p, sets: [] })),
  }));
}

export function formatSets(sets: SetPerf[]) {
  if (sets.length === 0) return "";
  const loads = sets.map((s) => s.load_kg);
  const sameLoad = loads.every((l) => l === loads[0]);
  const reps = sets.map((s) => (s.reps == null ? "?" : String(s.reps))).join(", ");
  if (sameLoad && loads[0] != null) return `${formatKg(loads[0])} kg × ${reps}`;
  if (sameLoad) return `${reps} reps`;
  return sets
    .map((s) => `${s.load_kg == null ? "-" : formatKg(s.load_kg)}×${s.reps ?? "?"}`)
    .join(", ");
}
