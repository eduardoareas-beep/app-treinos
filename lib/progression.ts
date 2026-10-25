import type { WorkoutItem } from "@/lib/types";

// Sugestão automática de carga (docs/specs-progressao-offline-saude.md, 2a).

export type ProgressionType = "double" | "linear" | "none";
export type Progression = { type: ProgressionType; step_kg?: number };

export const PROGRESSION_LABEL: Record<ProgressionType, string> = {
  double: "Dupla (faixa de reps)",
  linear: "Linear",
  none: "Sem progressão",
};

export type PrevSet = { reps: number | null; load_kg: number | null };

export type Suggestion = {
  kind: "up" | "same" | "down" | "none";
  load: number | null;
  reps: number | null;
  reason: string | null;
};

const LOWER_BODY = ["Pernas", "Glúteos"];

export function defaultStep(muscleGroup: string | null) {
  return muscleGroup && LOWER_BODY.includes(muscleGroup) ? 5 : 2.5;
}

// "8-12" → 8..12 · "10" → 10..10 · "30s", "até a falha" → null
export function parseRepRange(reps: string | null): { min: number; max: number } | null {
  if (!reps || /s\b|seg|min|falha/i.test(reps)) return null;
  const nums = (reps.match(/\d+/g) ?? []).map(Number);
  if (!nums.length) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

function setsTotal(sets: string | null) {
  const nums = (sets?.match(/\d+/g) ?? []).map(Number);
  return nums.length ? Math.max(...nums) : 1;
}

function fmt(n: number) {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

// sessions: últimas sessões do exercício, mais recente primeiro (séries feitas).
export function suggestLoad(
  item: Pick<WorkoutItem, "sets" | "reps" | "muscle_group"> & { progression?: Progression | null },
  sessions: PrevSet[][],
): Suggestion {
  const progression = item.progression ?? { type: "double" };
  const last = sessions[0] ?? [];
  const loads = last.map((s) => s.load_kg).filter((n): n is number => n != null);
  if (!loads.length) return { kind: "none", load: null, reps: null, reason: null };

  const lastLoad = Math.max(...loads);
  if (progression.type === "none") return { kind: "none", load: lastLoad, reps: null, reason: null };

  const step = progression.step_kg && progression.step_kg > 0 ? progression.step_kg : defaultStep(item.muscle_group);
  const range = parseRepRange(item.reps);
  const total = setsTotal(item.sets);
  const isDouble = progression.type === "double" && range != null && range.max > range.min;
  const target = range ? range.max : null;
  if (target == null) return { kind: "none", load: lastLoad, reps: null, reason: null };

  // Séries com a carga de trabalho (a maior da sessão)
  const working = last.filter((s) => s.load_kg === lastLoad);
  const atTarget = working.filter((s) => (s.reps ?? 0) >= target).length;

  if (working.length >= total && atTarget >= total) {
    return {
      kind: "up",
      load: lastLoad + step,
      reps: isDouble ? range!.min : target,
      reason: `você fez ${total}×${target} com ${fmt(lastLoad)} kg`,
    };
  }

  // Falha em 2 sessões seguidas com a mesma carga: abaixo do mínimo da faixa
  const floor = range!.min;
  const failed = (session: PrevSet[] | undefined) =>
    !!session &&
    session.some((s) => s.load_kg === lastLoad) &&
    session.filter((s) => s.load_kg === lastLoad).some((s) => (s.reps ?? 0) < floor);
  if (failed(last) && failed(sessions[1])) {
    let reduced = roundTo(lastLoad * 0.9, step);
    if (reduced >= lastLoad) reduced = lastLoad - step;
    if (reduced > 0) {
      return {
        kind: "down",
        load: reduced,
        reps: isDouble ? range!.min : target,
        reason: "carga reduzida para recuperar (2 treinos abaixo da meta)",
      };
    }
  }

  const missing = total - atTarget;
  return {
    kind: "same",
    load: lastLoad,
    reps: null,
    reason: `falt${missing === 1 ? "ou 1 série" : `aram ${missing} séries`} em ${target} reps`,
  };
}
