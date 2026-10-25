import { addDays, toISODate, todayISO, weekdayOf } from "@/lib/dates";
import { computeAdherence, type AdherenceStatus } from "@/lib/adherence";
import { normalizeName } from "@/lib/progress";
import { currentWorkout, plannedDays, type LogLite } from "@/lib/schedule";
import type { ScheduleEntry, SessionSet, Student, Workout } from "@/lib/types";

// Cálculos dos gráficos (docs/specs-graficos.md). Funções puras: recebem os
// dados já carregados e "hoje", para serem testáveis.

const localDate = (ts: string) => toISODate(new Date(ts));

// Segunda-feira da semana de uma data.
export function mondayOf(iso: string) {
  return addDays(iso, -((weekdayOf(iso) + 6) % 7));
}

// ---------------------------------------------------------------------------
// 1. Adesão da carteira por semana
// ---------------------------------------------------------------------------

export const PORTFOLIO_STATUSES = ["em_dia", "atencao", "em_risco", "sumido"] as const;
export type PortfolioStatus = (typeof PORTFOLIO_STATUSES)[number];

export type PortfolioWeek = {
  weekStart: string; // segunda-feira
  asOf: string; // domingo da semana, ou hoje na semana atual
  partial: boolean;
  counts: Record<PortfolioStatus, number>;
  total: number;
  pctEmDia: number | null; // 0–100
};

// Status de cada aluno no fim de cada uma das últimas N semanas, com a mesma
// regra do painel (computeAdherence). Só entram alunos vinculados que já
// existiam e tinham ficha vigente naquela data.
export function weeklyPortfolio(
  students: Student[],
  workouts: Workout[],
  schedule: ScheduleEntry[],
  logs: (LogLite & { student_id: string })[],
  today = todayISO(),
  weeks = 12,
): PortfolioWeek[] {
  const thisMonday = mondayOf(today);
  const out: PortfolioWeek[] = [];

  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(thisMonday, -7 * i);
    const partial = i === 0;
    const asOf = partial ? today : addDays(weekStart, 6);
    const counts: Record<PortfolioStatus, number> = { em_dia: 0, atencao: 0, em_risco: 0, sumido: 0 };

    for (const s of students) {
      if (!s.user_id || localDate(s.created_at) > asOf) continue;
      const ws = workouts.filter((w) => w.student_id === s.id);
      if (!currentWorkout(ws, asOf)) continue;
      const ls = logs.filter((l) => l.student_id === s.id && localDate(l.completed_at) <= asOf);
      const status = computeAdherence(s, ws, schedule, ls, asOf).status as AdherenceStatus;
      if ((PORTFOLIO_STATUSES as readonly string[]).includes(status)) counts[status as PortfolioStatus]++;
    }

    const total = PORTFOLIO_STATUSES.reduce((n, st) => n + counts[st], 0);
    out.push({
      weekStart,
      asOf,
      partial,
      counts,
      total,
      pctEmDia: total ? Math.round((counts.em_dia / total) * 100) : null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. Equilíbrio muscular
// ---------------------------------------------------------------------------

export const OTHER_GROUP = "Outros";
const UPPER = ["Peito", "Costas", "Ombros", "Bíceps", "Tríceps"];
const LOWER = ["Pernas", "Glúteos"];
export const PAIR_MIN_SETS = 8;
export const BALANCE_MIN_SETS = 10;

export type GroupSource = {
  library: { id: string; name?: string; muscle_group: string | null }[];
  items: { name: string; muscle_group: string | null }[];
};

// Grupo muscular de uma série: biblioteca (exercise_id) → item da ficha ou
// exercício da biblioteca com o mesmo nome → "Outros".
export function makeGroupResolver({ library, items }: GroupSource) {
  const byId = new Map(library.filter((e) => e.muscle_group).map((e) => [e.id, e.muscle_group!]));
  const byName = new Map(
    [...library.map((e) => ({ name: e.name ?? "", muscle_group: e.muscle_group })), ...items]
      .filter((i) => i.name && i.muscle_group)
      .map((i) => [normalizeName(i.name), i.muscle_group!]),
  );
  return (s: Pick<SessionSet, "exercise_id" | "exercise_name">) =>
    (s.exercise_id && byId.get(s.exercise_id)) || byName.get(normalizeName(s.exercise_name)) || OTHER_GROUP;
}

export type BalancePair = {
  left: string;
  right: string;
  leftSets: number;
  rightSets: number;
  alert: string | null;
};

export type MuscleBalance = {
  groups: { group: string; sets: number; prev: number }[];
  total: number;
  othersPct: number;
  pairs: BalancePair[];
};

// Séries feitas por dia e grupo muscular. É o que vai para o navegador: poucas
// linhas, em vez de todas as séries do aluno.
export type GroupDayCount = { date: string; group: string; n: number };

export function groupCountsByDay(
  sets: Pick<SessionSet, "exercise_id" | "exercise_name" | "done" | "performed_at">[],
  groupOf: (s: Pick<SessionSet, "exercise_id" | "exercise_name">) => string,
): GroupDayCount[] {
  const counts = new Map<string, number>();
  for (const s of sets) {
    if (!s.done) continue;
    const key = `${localDate(s.performed_at)}|${groupOf(s)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([key, n]) => {
    const [date, group] = key.split("|");
    return { date, group, n };
  });
}

export function muscleBalance(counts: GroupDayCount[], today = todayISO(), days = 28): MuscleBalance {
  const start = addDays(today, -(days - 1));
  const prevStart = addDays(start, -days);
  const cur = new Map<string, number>();
  const prev = new Map<string, number>();

  for (const { date: d, group: g, n } of counts) {
    if (d > today || d < prevStart) continue;
    const target = d >= start ? cur : prev;
    target.set(g, (target.get(g) ?? 0) + n);
  }

  const groups = Array.from(new Set(Array.from(cur.keys()).concat(Array.from(prev.keys()))))
    .map((group) => ({ group, sets: cur.get(group) ?? 0, prev: prev.get(group) ?? 0 }))
    .filter((g) => g.sets > 0 || g.prev > 0)
    .sort((a, b) => b.sets - a.sets || b.prev - a.prev);
  const total = groups.reduce((n, g) => n + g.sets, 0);
  const n = (g: string) => cur.get(g) ?? 0;
  const sum = (gs: string[]) => gs.reduce((acc, g) => acc + n(g), 0);

  const pair = (left: string, right: string, l: number, r: number): BalancePair => {
    const big = Math.max(l, r);
    const small = Math.min(l, r);
    const weak = l < r ? left : right;
    const alert =
      big >= PAIR_MIN_SETS && big > 2 * small
        ? `${left} ${l} ${l === 1 ? "série" : "séries"} × ${right} ${r} ${r === 1 ? "série" : "séries"}: ${weak.toLowerCase()} com menos da metade.`
        : null;
    return { left, right, leftSets: l, rightSets: r, alert };
  };

  return {
    groups,
    total,
    othersPct: total ? Math.round((n(OTHER_GROUP) / total) * 100) : 0,
    pairs: [
      pair("Peito", "Costas", n("Peito"), n("Costas")),
      pair("Bíceps", "Tríceps", n("Bíceps"), n("Tríceps")),
      pair("Superiores", "Inferiores", sum(UPPER), sum(LOWER)),
    ],
  };
}

// ---------------------------------------------------------------------------
// 3. Sequência de semanas na meta
// ---------------------------------------------------------------------------

// fromPlan: meta veio dos dias fixos da ficha (e não da meta semanal do aluno)
export type WeekGoal = { weekStart: string; done: number; goal: number; met: boolean; fromPlan: boolean };

export type Streak = {
  current: number;
  best: number;
  thisWeek: { done: number; goal: number; fromPlan: boolean };
  weeks: WeekGoal[];
};

// Semana cumprida: dias treinados ≥ meta (dois treinos no mesmo dia contam
// como um). Com dias fixos, a meta é o número de treinos planejados na
// semana; sem, a meta semanal do aluno.
export function weeklyStreak(
  logs: LogLite[],
  workouts: Workout[],
  schedule: ScheduleEntry[],
  target: number,
  today = todayISO(),
  weeks = 26,
): Streak {
  const thisMonday = mondayOf(today);
  const daysByWeek = new Map<string, Set<string>>();
  for (const l of logs) {
    const d = localDate(l.completed_at);
    const wk = mondayOf(d);
    if (!daysByWeek.has(wk)) daysByWeek.set(wk, new Set());
    daysByWeek.get(wk)!.add(d);
  }

  const list: WeekGoal[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(thisMonday, -7 * i);
    const weekEnd = addDays(weekStart, 6);
    const planned = new Set<string>();
    for (const w of workouts) plannedDays(w, schedule, weekStart, weekEnd).forEach((p) => planned.add(p.date));
    const goal = planned.size > 0 ? planned.size : target;
    const done = daysByWeek.get(weekStart)?.size ?? 0;
    list.push({ weekStart, done, goal, met: done >= goal, fromPlan: planned.size > 0 });
  }

  const thisWeek = list[list.length - 1];
  // Atual: semanas cumpridas seguidas até a passada; a semana em andamento soma
  // se já estiver cumprida e não quebra a sequência enquanto não terminar.
  let current = 0;
  for (let i = list.length - 2; i >= 0 && list[i].met; i--) current++;
  if (thisWeek.met) current++;

  let best = 0;
  let run = 0;
  list.forEach((w, i) => {
    if (w.met) best = Math.max(best, ++run);
    else if (i < list.length - 1) run = 0;
  });

  return {
    current,
    best: Math.max(best, current),
    thisWeek: { done: thisWeek.done, goal: thisWeek.goal, fromPlan: thisWeek.fromPlan },
    weeks: list,
  };
}
