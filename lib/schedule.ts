import { addDays, diffDays, localDateOf, todayISO, weekdayOf } from "@/lib/dates";
import type { ScheduleEntry, Workout, WorkoutDay } from "@/lib/types";

// Regras do programa por calendário num só lugar: home do aluno, adesão,
// e lembretes do cron usam estas funções.

export type PlannedDay = { date: string; day_id: string };

export type LogLite = {
  day_id: string | null;
  completed_at: string;
  scheduled_date: string | null;
};

export function endDate(w: Pick<Workout, "start_date" | "weeks">): string | null {
  if (!w.start_date || !w.weeks) return null;
  return addDays(w.start_date, w.weeks * 7 - 1);
}

export type WorkoutState = "inativa" | "agendada" | "ativa" | "encerrada";

export function workoutState(w: Workout, today = todayISO()): WorkoutState {
  if (!w.active) return "inativa";
  if (w.start_date && w.start_date > today) return "agendada";
  const end = endDate(w);
  if (end && end < today) return "encerrada";
  return "ativa";
}

export function isVisible(w: Workout, today = todayISO()) {
  return workoutState(w, today) === "ativa";
}

// Ficha que vale hoje: entre as visíveis, a de início mais recente.
export function currentWorkout(workouts: Workout[], today = todayISO()): Workout | null {
  const visible = workouts.filter((w) => isVisible(w, today));
  visible.sort((a, b) =>
    (b.start_date ?? b.created_at.slice(0, 10)).localeCompare(a.start_date ?? a.created_at.slice(0, 10)) ||
    b.created_at.localeCompare(a.created_at),
  );
  return visible[0] ?? null;
}

// Semana N de M (1-based), ou null se a ficha não tem agenda.
export function weekNumber(w: Workout, today = todayISO()) {
  if (!w.start_date || today < w.start_date) return null;
  const n = Math.floor(diffDays(today, w.start_date) / 7) + 1;
  return { n: w.weeks ? Math.min(n, w.weeks) : n, of: w.weeks };
}

// Dias planejados no intervalo [from, to] (só no modo dias fixos).
export function plannedDays(
  w: Workout,
  schedule: ScheduleEntry[],
  from: string,
  to: string,
): PlannedDay[] {
  if (w.schedule_mode !== "weekly" || !w.start_date || !w.active) return [];
  const end = endDate(w);
  const start = from > w.start_date ? from : w.start_date;
  const stop = end && end < to ? end : to;
  const byWeekday = new Map(
    schedule.filter((s) => s.workout_id === w.id).map((s) => [s.weekday, s.day_id]),
  );
  const out: PlannedDay[] = [];
  for (let d = start; d <= stop; d = addDays(d, 1)) {
    const dayId = byWeekday.get(weekdayOf(d));
    if (dayId) out.push({ date: d, day_id: dayId });
  }
  return out;
}

export type TodayInfo =
  | { kind: "train"; day: WorkoutDay; done: boolean }
  | { kind: "rest"; next: { date: string; day: WorkoutDay } | null }
  | { kind: "none" };

export function getToday(
  w: Workout,
  schedule: ScheduleEntry[],
  days: WorkoutDay[],
  logs: LogLite[],
  today = todayISO(),
): TodayInfo {
  const byId = new Map(days.map((d) => [d.id, d]));
  const doneToday = logs.some((l) => localDateOf(l.completed_at) === today);

  if (w.schedule_mode === "weekly") {
    const todayPlan = plannedDays(w, schedule, today, today)[0];
    if (todayPlan && byId.get(todayPlan.day_id)) {
      const done = logs.some(
        (l) => l.scheduled_date === today || (localDateOf(l.completed_at) === today && l.day_id === todayPlan.day_id),
      );
      return { kind: "train", day: byId.get(todayPlan.day_id)!, done };
    }
    const next = plannedDays(w, schedule, addDays(today, 1), addDays(today, 7))[0];
    return {
      kind: "rest",
      next: next && byId.get(next.day_id) ? { date: next.date, day: byId.get(next.day_id)! } : null,
    };
  }

  if (w.schedule_mode === "rotation" && days.length > 0) {
    const ordered = [...days].sort((a, b) => a.order_index - b.order_index);
    const last = [...logs]
      .filter((l) => l.day_id && byId.has(l.day_id))
      .sort((a, b) => b.completed_at.localeCompare(a.completed_at))[0];
    if (doneToday && last) {
      return { kind: "train", day: byId.get(last.day_id!)!, done: true };
    }
    const idx = last ? ordered.findIndex((d) => d.id === last.day_id) : -1;
    return { kind: "train", day: ordered[(idx + 1) % ordered.length], done: false };
  }

  return { kind: "none" };
}

// Qual data planejada este treino cumpre (gravado em session_logs.scheduled_date).
export function resolveScheduledDate(
  w: Workout,
  schedule: ScheduleEntry[],
  logs: LogLite[],
  dayId: string,
  today = todayISO(),
): string | null {
  if (w.schedule_mode === "rotation") {
    return logs.some((l) => l.scheduled_date === today) ? null : today;
  }
  if (w.schedule_mode !== "weekly") return null;

  const fulfilled = new Set(logs.map((l) => l.scheduled_date).filter(Boolean));
  const todayPlan = plannedDays(w, schedule, today, today)[0];
  if (todayPlan && todayPlan.day_id === dayId && !fulfilled.has(today)) return today;

  // Reposição: o dia perdido mais recente (últimos 7 dias) com este treino
  const missed = plannedDays(w, schedule, addDays(today, -7), addDays(today, -1))
    .filter((p) => p.day_id === dayId && !fulfilled.has(p.date))
    .pop();
  if (missed) return missed.date;

  if (todayPlan && !fulfilled.has(today)) return today;
  return null;
}

/** Nome do dia como o aluno vê: o título dado pelo personal, ou "Treino A". */
export function dayTitle(day: { title: string | null; label: string }): string {
  return day.title || `Treino ${day.label}`;
}
