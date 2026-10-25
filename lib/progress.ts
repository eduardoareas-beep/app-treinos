import type { SessionSet } from "@/lib/types";

// Primeiro número de um texto livre: "22,5 kg" → 22.5, "8-12" → 8.
export function firstNumber(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = text.replace(",", ".").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

export function normalizeName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

// Mesmo exercício entre fichas diferentes: pelo id da biblioteca, ou pelo nome.
export function exerciseKey(s: { exercise_id: string | null; exercise_name: string }) {
  return s.exercise_id ?? `n:${normalizeName(s.exercise_name)}`;
}

export function epley(load: number, reps: number) {
  return load * (1 + reps / 30);
}

export type SessionPoint = {
  session_id: string;
  date: string; // ISO timestamp
  maxLoad: number | null;
  volume: number; // Σ reps × kg
  totalReps: number;
  est1rm: number | null;
  sets: { reps: number | null; load_kg: number | null }[];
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
      const loads = sets.map((s) => (s.load_kg == null ? null : Number(s.load_kg)));
      const withLoad = loads.filter((l): l is number => l != null);
      let best1rm: number | null = null;
      let volume = 0;
      let totalReps = 0;
      sets.forEach((s, i) => {
        const reps = s.reps ?? 0;
        const load = loads[i];
        totalReps += reps;
        if (load != null) volume += reps * load;
        if (load != null && s.reps && s.reps <= 12) {
          const e = epley(load, s.reps);
          if (best1rm == null || e > best1rm) best1rm = e;
        }
      });
      points.push({
        session_id: sessionId,
        date: sets[0].performed_at,
        maxLoad: withLoad.length ? Math.max(...withLoad) : null,
        volume,
        totalReps,
        est1rm: best1rm,
        sets: sets.map((s, i) => ({ reps: s.reps, load_kg: loads[i] })),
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

export function formatSets(sets: { reps: number | null; load_kg: number | null }[]) {
  if (sets.length === 0) return "";
  const loads = sets.map((s) => s.load_kg);
  const sameLoad = loads.every((l) => l === loads[0]);
  const reps = sets.map((s) => (s.reps == null ? "?" : String(s.reps))).join(", ");
  if (sameLoad && loads[0] != null) return `${fmtKg(loads[0])} kg × ${reps}`;
  if (sameLoad) return `${reps} reps`;
  return sets
    .map((s) => `${s.load_kg == null ? "-" : fmtKg(s.load_kg)}×${s.reps ?? "?"}`)
    .join(", ");
}

export function fmtKg(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}
