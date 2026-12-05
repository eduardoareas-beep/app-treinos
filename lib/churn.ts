import type { SupabaseClient } from "@supabase/supabase-js";
import { firstName } from "@/lib/text";
import { addDays, diffDays, localDateOf, startOfDay, todayISO } from "@/lib/dates";
import { loadAdherence, type Adherence } from "@/lib/adherence";
import { formatDecimal } from "@/lib/format";
import type { Student } from "@/lib/types";
import { OPEN_STATUSES } from "@/lib/billing";

// Risco de churn por aluno (docs/specs-churn-rpe.md, item 3).
// Pesos heurísticos: ainda não há histórico de cancelamentos para calibrar.

export const CHURN_HIGH = 50;
export const CHURN_MEDIUM = 25;

const W = {
  inactive14: 30,
  inactive10: 25,
  inactive7: 15,
  neverTrained: 25,
  drop60: 25,
  drop40: 15,
  drop25: 8,
  rateBelow50: 10,
  rateBelow80: 5,
  noWorkout: 15,
  rpe9: 15,
  rpe8: 8,
  overdue15: 20,
  overdue1: 12,
  appAway14: 15,
  appAway7: 8,
} as const;

export type ChurnLevel = "alto" | "medio" | "baixo";

export const CHURN_INFO: Record<ChurnLevel, { label: string; color: string }> = {
  alto: { label: "Risco alto", color: "bg-red-500" },
  medio: { label: "Risco médio", color: "bg-amber-300" },
  baixo: { label: "Risco baixo", color: "bg-brand-300" },
};

/** Do que o motivo trata: decide a ação sugerida ao personal. */
export type ChurnCategory = "inatividade" | "cobranca" | "outro";

export type ChurnRisk = {
  student_id: string;
  score: number; // 0–100
  level: ChurnLevel;
  reasons: string[]; // do sinal de maior peso para o menor
  categories: ChurnCategory[]; // sem repetição
};

export type ChurnInput = {
  student: Student;
  adherence: Adherence;
  logs: { completed_at: string }[]; // treinos dos últimos 56+ dias
  ratings: { completed_at: string; rpe: number }[]; // notas de esforço
  overdueDueDates: string[]; // vencimentos de mensalidades em aberto
  today?: string;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function levelOf(score: number): ChurnLevel {
  if (score >= CHURN_HIGH) return "alto";
  if (score >= CHURN_MEDIUM) return "medio";
  return "baixo";
}

// Treinos por semana: últimos 14 dias contra as 6 semanas anteriores.
// null quando não há base suficiente (aluno novo ou base < 1 treino/semana).
export function frequencyDrop(logs: { completed_at: string }[], createdAt: string, today = todayISO()) {
  const recentFrom = addDays(today, -13);
  const baseTo = addDays(today, -14);
  const created = localDateOf(createdAt);
  const baseFrom = created > addDays(today, -55) ? created : addDays(today, -55);
  const baseDays = diffDays(baseTo, baseFrom) + 1;
  if (baseDays < 14) return null;

  const dates = logs.map((l) => localDateOf(l.completed_at));
  const recent = dates.filter((d) => d >= recentFrom && d <= today).length;
  const base = dates.filter((d) => d >= baseFrom && d <= baseTo).length;
  const baseWeekly = (base * 7) / baseDays;
  if (baseWeekly < 1) return null;
  const recentWeekly = recent / 2;
  return { baseWeekly, recentWeekly, drop: Math.max(0, 1 - recentWeekly / baseWeekly) };
}

export function computeChurn({
  student,
  adherence,
  logs,
  ratings,
  overdueDueDates,
  today = todayISO(),
}: ChurnInput): ChurnRisk | null {
  // Sem conta vinculada não há uso a medir.
  if (!student.user_id || adherence.status === "nao_vinculado") return null;

  const signals: { points: number; reason: string; category: ChurnCategory }[] = [];
  const add = (points: number, category: ChurnCategory, reason: string) =>
    points > 0 && signals.push({ points, category, reason });

  // 1. Dias sem treinar
  const since = adherence.daysSince;
  if (since == null) {
    if (diffDays(today, localDateOf(student.created_at)) >= 7) add(W.neverTrained, "inatividade", "nunca treinou");
  } else if (since >= 14) add(W.inactive14, "inatividade", `${since} dias sem treinar`);
  else if (since >= 10) add(W.inactive10, "inatividade", `${since} dias sem treinar`);
  else if (since >= 7) add(W.inactive7, "inatividade", `${since} dias sem treinar`);

  // 2. Queda de frequência
  const freq = frequencyDrop(logs, student.created_at, today);
  if (freq) {
    const pct = Math.round(freq.drop * 100);
    const reason = `frequência caiu ${pct}% (${formatDecimal(freq.baseWeekly)} → ${formatDecimal(freq.recentWeekly)}/semana)`;
    if (freq.drop >= 0.6) add(W.drop60, "inatividade", reason);
    else if (freq.drop >= 0.4) add(W.drop40, "inatividade", reason);
    else if (freq.drop >= 0.25) add(W.drop25, "inatividade", reason);
  }

  // 3. Adesão baixa / 4. sem ficha
  if (adherence.status === "sem_ficha") add(W.noWorkout, "outro", "sem ficha ativa");
  else if (adherence.rate != null) {
    const pct = Math.round(adherence.rate * 100);
    if (adherence.rate < 0.5) add(W.rateBelow50, "outro", `adesão de ${pct}% em 30 dias`);
    else if (adherence.rate < 0.8) add(W.rateBelow80, "outro", `adesão de ${pct}% em 30 dias`);
  }

  // 5. Esforço alto: média das 3 últimas notas dos últimos 30 dias (mín. 2)
  const lastRatings = ratings
    .filter((r) => localDateOf(r.completed_at) > addDays(today, -30))
    .sort((a, b) => b.completed_at.localeCompare(a.completed_at))
    .slice(0, 3);
  if (lastRatings.length >= 2) {
    const avg = lastRatings.reduce((s, r) => s + r.rpe, 0) / lastRatings.length;
    const reason = `esforço médio ${avg.toFixed(1).replace(".", ",")}/10 nos últimos treinos`;
    if (avg >= 9) add(W.rpe9, "outro", reason);
    else if (avg >= 8) add(W.rpe8, "outro", reason);
  }

  // 6. Mensalidade vencida (a mais antiga em aberto)
  const overdue = overdueDueDates.filter((d) => d < today).sort();
  if (overdue.length > 0) {
    const days = diffDays(today, overdue[0]);
    const reason =
      overdue.length > 1
        ? `${overdue.length} mensalidades vencidas (a mais antiga há ${plural(days, "dia", "dias")})`
        : `mensalidade vencida há ${plural(days, "dia", "dias")}`;
    add(days >= 15 ? W.overdue15 : W.overdue1, "cobranca", reason);
  }

  // 7. Sumiu do app
  if (student.last_seen_at) {
    const away = diffDays(today, localDateOf(student.last_seen_at));
    if (away >= 14) add(W.appAway14, "inatividade", `não abre o app há ${away} dias`);
    else if (away >= 7) add(W.appAway7, "inatividade", `não abre o app há ${away} dias`);
  }

  signals.sort((a, b) => b.points - a.points);
  const score = Math.min(100, signals.reduce((s, x) => s + x.points, 0));
  return {
    student_id: student.id,
    score,
    level: levelOf(score),
    reasons: signals.map((s) => s.reason),
    categories: Array.from(new Set(signals.map((s) => s.category))),
  };
}

export function sortByRisk(a: ChurnRisk | undefined, b: ChurnRisk | undefined) {
  return (b?.score ?? -1) - (a?.score ?? -1);
}

// Uma rodada: adesão (que já traz alunos, fichas e treinos de 120 dias),
// notas de esforço e mensalidades vencidas, em paralelo.
export async function loadChurn(supabase: SupabaseClient, personalId: string) {
  const today = todayISO();
  const [base, ratingsRes, paymentsRes] = await Promise.all([
    loadAdherence(supabase, personalId),
    supabase
      .from("session_logs")
      .select("student_id, completed_at, rpe, students!inner(personal_id)")
      .eq("students.personal_id", personalId)
      .not("rpe", "is", null)
      .gte("completed_at", startOfDay(addDays(today, -31)))
      .limit(5000),
    supabase
      .from("payments")
      .select("student_id, due_date")
      .eq("personal_id", personalId)
      .in("status", OPEN_STATUSES)
      .lt("due_date", today),
  ]);

  // Se a coluna rpe ainda não existir (SQL não aplicado), o score segue sem esse sinal.
  const ratings = (ratingsRes.error ? [] : ratingsRes.data ?? []) as {
    student_id: string;
    completed_at: string;
    rpe: number;
  }[];
  const payments = (paymentsRes.data ?? []) as { student_id: string; due_date: string }[];

  const risk = new Map<string, ChurnRisk>();
  for (const s of base.students) {
    const adherence = base.adherence.get(s.id);
    if (!adherence) continue;
    const r = computeChurn({
      student: s,
      adherence,
      logs: base.logs.filter((l) => l.student_id === s.id),
      ratings: ratings.filter((x) => x.student_id === s.id),
      overdueDueDates: payments.filter((p) => p.student_id === s.id).map((p) => p.due_date),
      today,
    });
    if (r) risk.set(s.id, r);
  }
  return { ...base, risk };
}

// Reengajamento (aluno sumido/em risco): não é sobre vincular a conta, é só puxar assunto.
export function reengageMessage(personalName: string | null, studentName: string): string {
  const first = firstName(studentName);
  const who = personalName?.trim() || "seu personal";
  return `Oi${first ? `, ${first}` : ""}! Aqui é ${who}. Tudo bem? Faz um tempo que não vejo você treinar, aconteceu alguma coisa?`;
}
