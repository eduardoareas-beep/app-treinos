import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, startOfDay, todayISO } from "@/lib/dates";
import { computeAdherence, loadTraining, type Adherence, type LogRow } from "@/lib/adherence";
import { computeChurn, type ChurnRisk } from "@/lib/churn";
import { portfolioFromStatuses, studentWeekStatuses, type PortfolioStatus, type PortfolioWeek } from "@/lib/charts";
import { OPEN_STATUSES } from "@/lib/billing";
import { fetchAll } from "@/lib/supabase/query";
import type { ScheduleEntry, Student, Workout } from "@/lib/types";

// Adesão, risco de abandono e adesão semanal de cada aluno, guardados em
// student_metrics (supabase/migrations/20261209_student_metrics.sql).
//
// O cálculo continua em lib/adherence.ts, lib/churn.ts e lib/charts.ts; o banco
// guarda o resultado e marca o aluno como desatualizado sempre que um treino,
// ficha, agenda, mensalidade ou dado do aluno muda. O painel lê o que está em
// dia e recalcula só o resto; o cron diário recalcula todo mundo.

/** Suba quando mudar o cálculo ou o formato guardado: tudo é recalculado na próxima leitura. */
export const METRICS_FORMAT = 1;
export const PORTFOLIO_WEEKS = 12;
/** Acima disso o recálculo busca o personal inteiro em vez de listar ids na URL. */
const MAX_IDS_IN_QUERY = 150;
const SAVE_CHUNK = 500;

export type Metrics = {
  adherence: Adherence;
  risk: ChurnRisk | null;
  weeks: (PortfolioStatus | null)[];
};

export type MetricsRow = {
  student_id: string;
  version: number;
  fresh: boolean;
  format: number;
  computed_on: string | null;
  adherence: Adherence | null;
  risk: ChurnRisk | null;
  weeks: (PortfolioStatus | null)[] | null;
};

export type StudentData = {
  students: Student[];
  workouts: Workout[];
  schedule: ScheduleEntry[];
  logs: LogRow[];
  ratings: { student_id: string; completed_at: string; rpe: number }[];
  payments: { student_id: string; due_date: string }[];
};

/** Linha guardada que ainda vale para hoje, ou null. */
export function usableMetrics(row: MetricsRow | undefined, today: string): Metrics | null {
  if (!row || !row.fresh || row.format !== METRICS_FORMAT || row.computed_on !== today) return null;
  if (!row.adherence || !Array.isArray(row.weeks) || row.weeks.length !== PORTFOLIO_WEEKS) return null;
  return { adherence: row.adherence, risk: row.risk, weeks: row.weeks };
}

function groupBy<T extends { student_id: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const list = map.get(r.student_id);
    if (list) list.push(r);
    else map.set(r.student_id, [r]);
  }
  return map;
}

/** Calcula as métricas de cada aluno de `data` (funções puras, iguais às do painel antigo). */
export function computeMetrics(data: StudentData, today = todayISO()): Map<string, Metrics> {
  const workouts = groupBy(data.workouts);
  const logs = groupBy(data.logs);
  const ratings = groupBy(data.ratings);
  const payments = groupBy(data.payments);
  const out = new Map<string, Metrics>();
  for (const s of data.students) {
    const ws = workouts.get(s.id) ?? [];
    const ls = logs.get(s.id) ?? [];
    const adherence = computeAdherence(s, ws, data.schedule, ls, today);
    const risk = computeChurn({
      student: s,
      adherence,
      logs: ls,
      ratings: ratings.get(s.id) ?? [],
      overdueDueDates: (payments.get(s.id) ?? []).map((p) => p.due_date),
      today,
    });
    out.set(s.id, {
      adherence,
      risk,
      weeks: studentWeekStatuses(s, ws, data.schedule, ls, today, PORTFOLIO_WEEKS),
    });
  }
  return out;
}

/** Tudo o que o cálculo precisa: de um personal, de alguns alunos dele, ou de todos (cron). */
export async function loadStudentData(
  supabase: SupabaseClient,
  today: string,
  personalId?: string,
  studentIds?: string[],
): Promise<StudentData> {
  const own = (column: string): Record<string, string> => (personalId ? { [column]: personalId } : {});
  const only = <Q,>(q: Q): Q =>
    studentIds ? (q as unknown as { in: (c: string, v: string[]) => Q }).in("student_id", studentIds) : q;
  const [training, ratings, payments] = await Promise.all([
    loadTraining(supabase, today, personalId, studentIds),
    fetchAll<{ student_id: string; completed_at: string; rpe: number }>((from, to) =>
      only(
        supabase
          .from("session_logs")
          .select("student_id, completed_at, rpe, students!inner(personal_id)")
          .match(own("students.personal_id")),
      )
        .not("rpe", "is", null)
        .gte("completed_at", startOfDay(addDays(today, -31)))
        .order("id")
        .range(from, to),
    ),
    fetchAll<{ student_id: string; due_date: string }>((from, to) =>
      only(supabase.from("payments").select("student_id, due_date").match(own("personal_id")))
        .in("status", OPEN_STATUSES)
        .lt("due_date", today)
        .order("id")
        .range(from, to),
    ),
  ]);
  return { ...training, ratings, payments };
}

/**
 * Grava o cálculo. version = a lida ANTES de carregar os dados: se algo mudou
 * no meio, o banco recusa a linha e ela é recalculada na próxima leitura.
 * Falha aqui não derruba a página: o cálculo já está em mãos.
 */
export async function saveMetrics(
  supabase: SupabaseClient,
  today: string,
  computed: Map<string, Metrics>,
  versions: Map<string, number>,
) {
  const rows = Array.from(computed, ([student_id, m]) => ({
    student_id,
    version: versions.get(student_id) ?? 0,
    format: METRICS_FORMAT,
    computed_on: today,
    adherence: m.adherence,
    risk: m.risk,
    weeks: m.weeks,
  }));
  let saved = 0;
  for (let i = 0; i < rows.length; i += SAVE_CHUNK) {
    const { data, error } = await supabase.rpc("save_student_metrics", { p_rows: rows.slice(i, i + SAVE_CHUNK) });
    if (error) {
      console.error("student_metrics: não gravou", error.message);
      break;
    }
    saved += (data as number | null) ?? 0;
  }
  return saved;
}

async function readMetrics(supabase: SupabaseClient, personalId?: string): Promise<MetricsRow[] | null> {
  try {
    return await fetchAll<MetricsRow>((from, to) =>
      supabase
        .from("student_metrics")
        .select("student_id, version, fresh, format, computed_on, adherence, risk, weeks")
        .match(personalId ? { personal_id: personalId } : {})
        .order("student_id")
        .range(from, to),
    );
  } catch (e) {
    // Tabela ainda não criada (app publicado antes da migração): calcula tudo como antes.
    console.error("student_metrics: leitura falhou", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Alunos do personal com adesão, risco e o gráfico de adesão semanal.
 * Caminho comum: 2 consultas leves (alunos + métricas guardadas). Só os alunos
 * desatualizados têm treinos, fichas e mensalidades carregados e recalculados.
 */
export async function loadPanelMetrics(supabase: SupabaseClient, personalId: string) {
  const today = todayISO();
  const [students, rows] = await Promise.all([
    fetchAll<Student>((from, to) =>
      supabase.from("students").select("*").eq("personal_id", personalId).order("id").range(from, to),
    ),
    readMetrics(supabase, personalId),
  ]);
  const stored = new Map((rows ?? []).map((r) => [r.student_id, r]));

  const metrics = new Map<string, Metrics>();
  const stale: string[] = [];
  for (const s of students) {
    const m = usableMetrics(stored.get(s.id), today);
    if (m) metrics.set(s.id, m);
    else stale.push(s.id);
  }

  if (stale.length > 0) {
    const data = await loadStudentData(
      supabase,
      today,
      personalId,
      stale.length <= MAX_IDS_IN_QUERY ? stale : undefined,
    );
    const staleSet = new Set(stale);
    data.students = data.students.filter((s) => staleSet.has(s.id));
    const computed = computeMetrics(data, today);
    computed.forEach((m, id) => metrics.set(id, m));
    if (rows) await saveMetrics(supabase, today, computed, new Map(rows.map((r) => [r.student_id, r.version])));
  }

  const adherence = new Map<string, Adherence>();
  const risk = new Map<string, ChurnRisk>();
  const weeks: (PortfolioStatus | null)[][] = [];
  for (const s of students) {
    const m = metrics.get(s.id);
    if (!m) continue;
    adherence.set(s.id, m.adherence);
    if (m.risk) risk.set(s.id, m.risk);
    weeks.push(m.weeks);
  }
  const portfolio: PortfolioWeek[] = portfolioFromStatuses(weeks, today, PORTFOLIO_WEEKS);
  return { students, adherence, risk, portfolio, recomputed: stale.length };
}

/** Cron: recalcula todos os alunos. Versões lidas antes dos dados (ver saveMetrics). */
export async function refreshAllMetrics(admin: SupabaseClient, today: string) {
  const rows = await readMetrics(admin);
  if (!rows) return { computed: 0, saved: 0 };
  const versions = new Map(rows.map((r) => [r.student_id, r.version]));
  const computed = computeMetrics(await loadStudentData(admin, today), today);
  const saved = await saveMetrics(admin, today, computed, versions);
  return { computed: computed.size, saved };
}
