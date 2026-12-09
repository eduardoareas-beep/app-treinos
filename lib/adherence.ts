import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, diffDays, localDateOf, startOfDay, todayISO, weekdayOf } from "@/lib/dates";
import { currentWorkout, plannedDays, type LogLite } from "@/lib/schedule";
import type { ScheduleEntry, Student, Workout } from "@/lib/types";
import { fetchAll } from "@/lib/supabase/query";

export const DEFAULT_WEEKLY_TARGET = 3;
export const SUMIDO_DAYS = 10;
const WINDOW = 30;

export type AdherenceStatus =
  | "nao_vinculado"
  | "sem_ficha"
  | "sumido"
  | "em_risco"
  | "atencao"
  | "em_dia";

export const STATUS_INFO: Record<AdherenceStatus, { label: string; color: string; order: number }> = {
  sumido: { label: "Sumido", color: "bg-red-500", order: 0 },
  em_risco: { label: "Em risco", color: "bg-orange-400", order: 1 },
  atencao: { label: "Atenção", color: "bg-amber-300", order: 2 },
  em_dia: { label: "Em dia", color: "bg-brand-300", order: 3 },
  sem_ficha: { label: "Sem ficha", color: "bg-zinc-500", order: 4 },
  nao_vinculado: { label: "Não vinculado", color: "bg-zinc-600", order: 5 },
};

export type Adherence = {
  student_id: string;
  status: AdherenceStatus;
  done7: number;
  done30: number;
  planned30: number;
  missed30: number | null; // só quando a ficha tem dias fixos
  rate: number | null; // 0–1
  lastDate: string | null;
  daysSince: number | null;
  usesCalendar: boolean;
  target: number;
};

export type DayState = "done" | "missed" | "extra" | "planned" | "rest";

export type LogRow = LogLite & { student_id: string };


function plannedDates(workouts: Workout[], schedule: ScheduleEntry[], from: string, to: string) {
  const map = new Map<string, string>();
  for (const w of workouts) {
    for (const p of plannedDays(w, schedule, from, to)) map.set(p.date, p.day_id);
  }
  return map;
}

export function computeAdherence(
  student: Student,
  workouts: Workout[],
  schedule: ScheduleEntry[],
  logs: LogLite[],
  today = todayISO(),
): Adherence {
  const target = student.weekly_target ?? DEFAULT_WEEKLY_TARGET;
  const logDates = logs.map((l) => localDateOf(l.completed_at)).sort();
  const lastDate = logDates[logDates.length - 1] ?? null;
  const daysSince = lastDate ? diffDays(today, lastDate) : null;
  const done7 = logDates.filter((d) => d > addDays(today, -7)).length;
  const done30 = logDates.filter((d) => d > addDays(today, -WINDOW)).length;

  const created = localDateOf(student.created_at);
  const from = created > addDays(today, -(WINDOW - 1)) ? created : addDays(today, -(WINDOW - 1));
  const planned = plannedDates(workouts, schedule, from, today);
  const fulfilled = new Set<string>();
  logs.forEach((l) => {
    if (l.scheduled_date) fulfilled.add(l.scheduled_date);
    else if (planned.has(localDateOf(l.completed_at))) fulfilled.add(localDateOf(l.completed_at));
  });

  let rate: number | null;
  let planned30: number;
  let missed30: number | null = null;
  const usesCalendar = planned.size > 0;

  if (usesCalendar) {
    // Hoje ainda não conta como perdido.
    const due = Array.from(planned.keys()).filter((d) => d < today || fulfilled.has(d));
    planned30 = due.length;
    const ok = due.filter((d) => fulfilled.has(d)).length;
    missed30 = planned30 - ok;
    rate = planned30 > 0 ? ok / planned30 : null;
  } else {
    const days = diffDays(today, from) + 1;
    planned30 = Math.max(1, Math.round((target * days) / 7));
    rate = Math.min(1, done30 / planned30);
  }

  let status: AdherenceStatus;
  const hasWorkout = currentWorkout(workouts, today) != null;
  if (!student.user_id) status = "nao_vinculado";
  else if (!hasWorkout) status = "sem_ficha";
  else if ((daysSince ?? diffDays(today, created)) >= SUMIDO_DAYS) status = "sumido";
  else if (rate == null) status = "em_dia";
  else if (rate < 0.5) status = "em_risco";
  else if (rate < 0.8) status = "atencao";
  else status = "em_dia";

  return {
    student_id: student.id,
    status,
    done7,
    done30,
    planned30,
    missed30,
    rate,
    lastDate,
    daysSince,
    usesCalendar,
    target,
  };
}

// Heatmap de N semanas terminando na semana de hoje. weekStart 0 = domingo →
// sábado (aba Frequência); 1 = segunda → domingo (calendário do aluno).
export function buildHeatmap(
  workouts: Workout[],
  schedule: ScheduleEntry[],
  logs: LogLite[],
  weeks = 12,
  today = todayISO(),
  weekStart: 0 | 1 = 0,
): { date: string; state: DayState; future: boolean }[] {
  const end = addDays(today, 6 - ((weekdayOf(today) - weekStart + 7) % 7));
  const start = addDays(end, -(weeks * 7 - 1));
  const planned = plannedDates(workouts, schedule, start, end);
  const fulfilled = new Set(logs.map((l) => l.scheduled_date).filter(Boolean) as string[]);
  const logged = new Set(logs.map((l) => localDateOf(l.completed_at)));
  logged.forEach((d) => planned.has(d) && fulfilled.add(d));

  const out: { date: string; state: DayState; future: boolean }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    let state: DayState = "rest";
    if (planned.has(d)) {
      state = fulfilled.has(d) ? "done" : d < today ? "missed" : "planned";
    } else if (logged.has(d)) {
      state = "extra";
    }
    out.push({ date: d, state, future: d > today });
  }
  return out;
}

/** Quantos dias de treinos alimentam adesão, risco e gráficos (lista, página do aluno e cron iguais). */
export const LOG_WINDOW_DAYS = 120;

/**
 * Alunos, fichas, agenda e treinos recentes: de um personal, ou de todos (cron,
 * com o cliente admin). studentIds restringe a esses alunos (recalcular só os
 * desatualizados no painel).
 */
export async function loadTraining(
  supabase: SupabaseClient,
  today: string,
  personalId?: string,
  studentIds?: string[],
) {
  const since = startOfDay(addDays(today, -LOG_WINDOW_DAYS));
  const own = (column: string): Record<string, string> => (personalId ? { [column]: personalId } : {});
  // .in() só com a lista; o tipo do builder é recursivo demais para um genérico com restrição
  const only = <Q,>(q: Q, column: string): Q =>
    studentIds ? (q as unknown as { in: (c: string, v: string[]) => Q }).in(column, studentIds) : q;

  // Uma rodada só: agenda e treinos feitos filtram pelo personal via join,
  // sem esperar as listas de alunos e fichas.
  const [students, workouts, schedule, logs] = await Promise.all([
    fetchAll<Student>((from, to) =>
      only(supabase.from("students").select("*").match(own("personal_id")), "id").order("id").range(from, to),
    ),
    fetchAll<Workout>((from, to) =>
      only(supabase.from("workouts").select("*").match(own("personal_id")), "student_id").order("id").range(from, to),
    ),
    fetchAll<ScheduleEntry>((from, to) =>
      only(
        supabase
          .from("workout_schedule")
          .select("*, workouts!inner(personal_id, student_id)")
          .match(own("workouts.personal_id")),
        "workouts.student_id",
      )
        .order("workout_id")
        .order("weekday")
        .range(from, to),
    ),
    fetchAll<LogRow>((from, to) =>
      only(
        supabase
          .from("session_logs")
          .select("student_id, day_id, completed_at, scheduled_date, students!inner(personal_id)")
          .match(own("students.personal_id")),
        "student_id",
      )
        .gte("completed_at", since)
        .order("id")
        .range(from, to),
    ),
  ]);
  return { students, workouts, schedule, logs };
}

/**
 * Adesão com outra meta semanal, sem ir ao servidor. A meta só pesa quando a
 * ficha não tem dias fixos (usesCalendar false): muda a taxa e, com ela, o
 * status entre em dia / atenção / em risco. Os demais status não dependem dela.
 */
export function withWeeklyTarget(
  adherence: Adherence,
  student: Pick<Student, "created_at">,
  weeklyTarget: number | null,
  today = todayISO(),
): Adherence {
  const target = weeklyTarget ?? DEFAULT_WEEKLY_TARGET;
  if (adherence.usesCalendar) return { ...adherence, target };
  const created = localDateOf(student.created_at);
  const from = created > addDays(today, -(WINDOW - 1)) ? created : addDays(today, -(WINDOW - 1));
  const planned30 = Math.max(1, Math.round((target * (diffDays(today, from) + 1)) / 7));
  const rate = Math.min(1, adherence.done30 / planned30);
  const keeps = adherence.status === "nao_vinculado" || adherence.status === "sem_ficha" || adherence.status === "sumido";
  const status: AdherenceStatus = keeps
    ? adherence.status
    : rate < 0.5
      ? "em_risco"
      : rate < 0.8
        ? "atencao"
        : "em_dia";
  return { ...adherence, target, planned30, rate, status };
}

export function sortByAttention(a: Adherence, b: Adherence) {
  return (
    STATUS_INFO[a.status].order - STATUS_INFO[b.status].order ||
    (b.daysSince ?? 999) - (a.daysSince ?? 999)
  );
}
