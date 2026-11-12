import type { MonthlyReportMetrics } from "@/lib/types";
import { buildSeries, type ExerciseSeries } from "@/lib/progress";
import { diffDays } from "@/lib/dates";

type SetRow = Parameters<typeof buildSeries>[0][number];

export type MonthlyReportInput = {
  monthStart: string; // ISO date, primeiro dia do mês
  monthEnd: string; // ISO date, primeiro dia do mês seguinte (exclusivo)
  logs: { completed_at: string }[]; // sessões concluídas, qualquer período (filtra aqui dentro)
  setsBeforeAndDuring: SetRow[]; // sets de antes do mês (para comparar carga) + do mês
  assessments: { date: string; weight: number | null }[]; // qualquer período, ordenado por data
  checkinWeeks: { week_start: string; status: string }[]; // check-ins atribuídos no mês
  photos: { date: string; path: string | null }[]; // avaliações com foto, ordenado por data
  workoutsPlanned: number; // calculado pelo chamador (depende da agenda/schedule)
  bestStreakWeeks: number; // calculado pelo chamador (lib/churn ou adherence)
};

function inMonth(iso: string, start: string, end: string) {
  return iso >= start && iso < end;
}

// Melhor carga de cada exercício no mês vs. a melhor carga registrada antes do mês.
function loadsThatWentUp(series: ExerciseSeries[], start: string, end: string) {
  const out: MonthlyReportMetrics["loads_up"] = [];
  for (const s of series) {
    const before = s.points.filter((p) => p.date < start);
    const during = s.points.filter((p) => inMonth(p.date.slice(0, 10), start, end));
    if (!during.length) continue;
    const bestBefore = Math.max(0, ...before.map((p) => p.maxLoad ?? 0));
    const bestDuring = Math.max(0, ...during.map((p) => p.maxLoad ?? 0));
    if (bestDuring > bestBefore) {
      out.push({ exercise_name: s.name, before_kg: bestBefore, after_kg: bestDuring });
    }
  }
  return out.sort((a, b) => b.after_kg - b.before_kg - (a.after_kg - a.before_kg));
}

// Novo recorde = mês com carga maior que tudo que veio antes (1 por exercício, no máximo).
function countNewRecords(series: ExerciseSeries[], start: string, end: string) {
  return loadsThatWentUp(series, start, end).length;
}

export function computeMonthlyMetrics(input: MonthlyReportInput): MonthlyReportMetrics {
  const { monthStart, monthEnd } = input;

  const workoutsDone = input.logs.filter((l) => inMonth(l.completed_at.slice(0, 10), monthStart, monthEnd)).length;
  const adherencePct =
    input.workoutsPlanned > 0 ? Math.round((workoutsDone / input.workoutsPlanned) * 100) : workoutsDone > 0 ? 100 : 0;

  const series = buildSeries(input.setsBeforeAndDuring);
  const loadsUp = loadsThatWentUp(series, monthStart, monthEnd);
  const newRecords = countNewRecords(series, monthStart, monthEnd);

  const assessmentsInMonth = input.assessments.filter((a) => inMonth(a.date, monthStart, monthEnd));
  const weightBefore = [...input.assessments].reverse().find((a) => a.date < monthStart && a.weight != null)?.weight ?? null;
  const weightAfter = [...assessmentsInMonth].reverse().find((a) => a.weight != null)?.weight ?? null;
  const weightChange = weightBefore != null && weightAfter != null ? Math.round((weightAfter - weightBefore) * 10) / 10 : null;

  const checkinsInMonth = input.checkinWeeks.filter((w) => inMonth(w.week_start, monthStart, monthEnd));
  const checkinsResponded = checkinsInMonth.filter((w) => w.status !== "rascunho" && w.status !== "pendente").length;

  const photosInMonth = input.photos
    .filter((p) => inMonth(p.date, monthStart, monthEnd) && p.path)
    .sort((a, b) => diffDays(a.date, b.date));

  return {
    workouts_done: workoutsDone,
    workouts_planned: input.workoutsPlanned,
    adherence_pct: adherencePct,
    best_streak_weeks: input.bestStreakWeeks,
    loads_up: loadsUp,
    new_records: newRecords,
    weight_change_kg: weightChange,
    checkins_responded: checkinsResponded,
    checkins_total: checkinsInMonth.length,
    first_photo: photosInMonth[0]?.path ?? null,
    last_photo: photosInMonth[photosInMonth.length - 1]?.path ?? null,
  };
}
