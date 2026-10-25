import { test } from "node:test";
import assert from "node:assert/strict";
import { computeChurn, frequencyDrop, levelOf, sortByRisk, type ChurnInput } from "@/lib/churn";
import { computeAdherence } from "@/lib/adherence";
import { addDays } from "@/lib/dates";
import type { Student, Workout } from "@/lib/types";

const TODAY = "2026-10-16";
// Meio-dia em São Paulo (UTC−3), para não trocar de dia no fuso.
const at = (iso: string) => `${iso}T15:00:00Z`;

function student(extra: Partial<Student> = {}): Student {
  return {
    id: "s1",
    personal_id: "p1",
    user_id: "u1",
    full_name: "Ana",
    email: null,
    phone: null,
    goal: null,
    notes: null,
    invite_code: "X",
    sex: null,
    birth_date: null,
    weekly_target: 3,
    created_at: at("2026-01-01"),
    ...extra,
  };
}

const workout: Workout = {
  id: "w1",
  student_id: "s1",
  personal_id: "p1",
  name: "Ficha",
  goal: null,
  active: true,
  start_date: null,
  weeks: null,
  schedule_mode: "none",
  created_at: at("2026-01-01"),
};

// Treinos em dias "daysAgo" (0 = hoje)
const logsAt = (...daysAgo: number[]) =>
  daysAgo.map((n) => ({ day_id: null, completed_at: at(addDays(TODAY, -n)), scheduled_date: null }));

// 3 treinos/semana constantes nas últimas 8 semanas
const steady = logsAt(...Array.from({ length: 56 }, (_, i) => i).filter((i) => i % 7 === 1 || i % 7 === 3 || i % 7 === 5));

function input(over: Partial<ChurnInput> & { logs?: ReturnType<typeof logsAt>; workouts?: Workout[] } = {}): ChurnInput {
  const s = over.student ?? student();
  const logs = over.logs ?? steady;
  const adherence = computeAdherence(s, over.workouts ?? [workout], [], logs, TODAY);
  return {
    student: s,
    adherence,
    logs,
    ratings: over.ratings ?? [],
    overdueDueDates: over.overdueDueDates ?? [],
    today: TODAY,
  };
}

test("aluno constante, em dia e sem pendências: risco baixo e sem motivos", () => {
  const r = computeChurn(input())!;
  assert.equal(r.score, 0);
  assert.equal(r.level, "baixo");
  assert.deepEqual(r.reasons, []);
});

test("aluno sem conta vinculada não recebe score", () => {
  assert.equal(computeChurn(input({ student: student({ user_id: null }) })), null);
});

test("frequência: queda de 3/semana para 0,5/semana", () => {
  // base de 3/semana entre 14 e 55 dias atrás; só 1 treino nos últimos 14 dias
  const logs = [...steady.filter((l) => l.completed_at < at(addDays(TODAY, -13))), ...logsAt(12)];
  const f = frequencyDrop(logs, at("2026-01-01"), TODAY)!;
  assert.equal(f.recentWeekly, 0.5);
  assert.ok(f.drop > 0.8);
});

test("frequência: aluno novo (menos de 2 semanas de base) não conta queda", () => {
  assert.equal(frequencyDrop(logsAt(20), at(addDays(TODAY, -25)), TODAY), null);
});

test("frequência: base abaixo de 1 treino/semana não conta queda", () => {
  assert.equal(frequencyDrop(logsAt(20, 40), at("2026-01-01"), TODAY), null);
});

test("sumido com queda forte e mensalidade vencida: risco alto, motivos em ordem de peso", () => {
  const logs = steady.filter((l) => l.completed_at < at(addDays(TODAY, -15)));
  const r = computeChurn(input({ logs, overdueDueDates: [addDays(TODAY, -20)] }))!;
  assert.equal(r.level, "alto");
  assert.ok(r.score >= 75, `score ${r.score}`);
  assert.match(r.reasons[0], /dias sem treinar/);
  assert.ok(r.reasons.some((x) => /mensalidade vencida há 20 dias/.test(x)));
  assert.ok(r.reasons.some((x) => /frequência caiu 100%/.test(x)));
});

test("esforço alto: média das 3 últimas notas, exige no mínimo 2", () => {
  const one = computeChurn(input({ ratings: [{ completed_at: at(addDays(TODAY, -1)), rpe: 10 }] }))!;
  assert.equal(one.score, 0);

  const ratings = [9, 10, 9, 3].map((rpe, i) => ({ completed_at: at(addDays(TODAY, -(i + 1))), rpe }));
  const r = computeChurn(input({ ratings }))!; // usa 9, 10, 9 → 9,3
  assert.equal(r.score, 15);
  assert.match(r.reasons[0], /esforço médio 9,3\/10/);

  const old = ratings.map((x) => ({ ...x, completed_at: at(addDays(TODAY, -40)) }));
  assert.equal(computeChurn(input({ ratings: old }))!.score, 0);
});

test("mensalidade: vence hoje não conta; vencida há 3 dias soma 12", () => {
  assert.equal(computeChurn(input({ overdueDueDates: [TODAY] }))!.score, 0);
  const r = computeChurn(input({ overdueDueDates: [addDays(TODAY, -3), addDays(TODAY, -1)] }))!;
  assert.equal(r.score, 12);
  assert.match(r.reasons[0], /2 mensalidades vencidas \(a mais antiga há 3 dias\)/);
});

test("sem ficha ativa soma 15 e não pontua adesão", () => {
  const r = computeChurn(input({ workouts: [] }))!;
  assert.ok(r.reasons.includes("sem ficha ativa"));
  assert.ok(!r.reasons.some((x) => /adesão/.test(x)));
});

test("último acesso ao app: 8 dias soma 8; sem registro não pontua", () => {
  const away = computeChurn(input({ student: student({ last_seen_at: at(addDays(TODAY, -8)) }) }))!;
  assert.equal(away.score, 8);
  assert.equal(computeChurn(input({ student: student({ last_seen_at: null }) }))!.score, 0);
});

test("nunca treinou: só pontua depois de 7 dias de cadastro", () => {
  const novo = computeChurn(input({ logs: [], student: student({ created_at: at(addDays(TODAY, -3)) }) }))!;
  assert.ok(!novo.reasons.includes("nunca treinou"));
  const antigo = computeChurn(input({ logs: [], student: student({ created_at: at(addDays(TODAY, -20)) }) }))!;
  assert.ok(antigo.reasons.includes("nunca treinou"));
});

test("score limitado a 100", () => {
  const r = computeChurn(
    input({
      logs: steady.filter((l) => l.completed_at < at(addDays(TODAY, -15))),
      workouts: [],
      student: student({ last_seen_at: at(addDays(TODAY, -30)) }),
      overdueDueDates: [addDays(TODAY, -40)],
      ratings: [10, 10].map((rpe, i) => ({ completed_at: at(addDays(TODAY, -(i + 20))), rpe })),
    }),
  )!;
  assert.equal(r.score, 100);
});

test("níveis e ordenação", () => {
  assert.equal(levelOf(50), "alto");
  assert.equal(levelOf(49), "medio");
  assert.equal(levelOf(25), "medio");
  assert.equal(levelOf(24), "baixo");
  const list = [{ score: 10 }, undefined, { score: 70 }] as Parameters<typeof sortByRisk>[0][];
  assert.deepEqual(list.sort(sortByRisk).map((x) => x?.score), [70, 10, undefined]);
});
