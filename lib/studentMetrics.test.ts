import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMetrics, METRICS_FORMAT, PORTFOLIO_WEEKS, usableMetrics, type MetricsRow, type StudentData } from "@/lib/studentMetrics";
import { computeAdherence, withWeeklyTarget } from "@/lib/adherence";
import { computeChurn } from "@/lib/churn";
import { portfolioFromStatuses, weeklyPortfolio } from "@/lib/charts";
import { addDays } from "@/lib/dates";
import type { ScheduleEntry, Student, Workout } from "@/lib/types";

const TODAY = "2026-10-16";
const at = (iso: string) => `${iso}T15:00:00Z`;

function student(id: string, extra: Partial<Student> = {}): Student {
  return {
    id,
    personal_id: "p1",
    user_id: `u-${id}`,
    full_name: id,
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

function workout(id: string, studentId: string, extra: Partial<Workout> = {}): Workout {
  return {
    id,
    student_id: studentId,
    personal_id: "p1",
    name: "Ficha",
    goal: null,
    active: true,
    start_date: null,
    weeks: null,
    schedule_mode: "none",
    created_at: at("2026-01-01"),
    ...extra,
  };
}

const log = (studentId: string, date: string) => ({
  student_id: studentId,
  day_id: null,
  completed_at: at(date),
  scheduled_date: null,
});

// Carteira variada: em dia, sumido, nunca treinou, sem conta, sem ficha, agenda fixa, mensalidade vencida e esforço alto.
function fixture(): StudentData {
  const students = [
    student("a"),
    student("b"),
    student("c", { created_at: at(addDays(TODAY, -20)) }),
    student("d", { user_id: null }),
    student("e"),
    student("f", { weekly_target: 5 }),
  ];
  const workouts = [
    workout("wa", "a"),
    workout("wb", "b"),
    workout("wc", "c"),
    workout("wd", "d"),
    workout("wf", "f", { schedule_mode: "weekly" }),
  ];
  const schedule: ScheduleEntry[] = [
    { workout_id: "wf", weekday: 1, day_id: "d1" },
    { workout_id: "wf", weekday: 3, day_id: "d1" },
  ];
  const logs = [
    ...Array.from({ length: 40 }, (_, i) => log("a", addDays(TODAY, -i * 2))),
    ...Array.from({ length: 10 }, (_, i) => log("b", addDays(TODAY, -25 - i * 3))),
    ...Array.from({ length: 8 }, (_, i) => log("f", addDays(TODAY, -i * 4))),
  ];
  return {
    students,
    workouts,
    schedule,
    logs,
    ratings: [
      { student_id: "a", completed_at: at(addDays(TODAY, -1)), rpe: 9 },
      { student_id: "a", completed_at: at(addDays(TODAY, -3)), rpe: 10 },
    ],
    payments: [{ student_id: "b", due_date: addDays(TODAY, -20) }],
  };
}

test("métricas: mesmo resultado do cálculo direto (adesão, risco e semanas)", () => {
  const data = fixture();
  const computed = computeMetrics(data, TODAY);
  assert.equal(computed.size, data.students.length);
  for (const s of data.students) {
    const ws = data.workouts.filter((w) => w.student_id === s.id);
    const ls = data.logs.filter((l) => l.student_id === s.id);
    const adherence = computeAdherence(s, ws, data.schedule, ls, TODAY);
    const m = computed.get(s.id)!;
    assert.deepEqual(m.adherence, adherence, s.id);
    assert.deepEqual(
      m.risk,
      computeChurn({
        student: s,
        adherence,
        logs: ls,
        ratings: data.ratings.filter((r) => r.student_id === s.id),
        overdueDueDates: data.payments.filter((p) => p.student_id === s.id).map((p) => p.due_date),
        today: TODAY,
      }),
      s.id,
    );
    assert.equal(m.weeks.length, PORTFOLIO_WEEKS);
  }
  // risco calculado de fato para quem tem sinais
  assert.ok(computed.get("b")!.risk!.score > 0);
  assert.equal(computed.get("d")!.risk, null);
});

test("métricas: gráfico somado das semanas por aluno = gráfico da carteira", () => {
  const data = fixture();
  const computed = computeMetrics(data, TODAY);
  const summed = portfolioFromStatuses(
    data.students.map((s) => computed.get(s.id)!.weeks),
    TODAY,
    PORTFOLIO_WEEKS,
  );
  assert.deepEqual(summed, weeklyPortfolio(data.students, data.workouts, data.schedule, data.logs, TODAY, PORTFOLIO_WEEKS));
});

test("métricas: sobrevive à ida e volta em JSON (o que o banco guarda)", () => {
  const computed = computeMetrics(fixture(), TODAY);
  for (const [, m] of Array.from(computed)) assert.deepEqual(JSON.parse(JSON.stringify(m)), m);
});

test("métricas guardadas: só valem se em dia, do formato atual e de hoje", () => {
  const m = computeMetrics(fixture(), TODAY).get("a")!;
  const row: MetricsRow = {
    student_id: "a",
    version: 3,
    fresh: true,
    format: METRICS_FORMAT,
    computed_on: TODAY,
    adherence: m.adherence,
    risk: m.risk,
    weeks: m.weeks,
  };
  assert.deepEqual(usableMetrics(row, TODAY), m);
  assert.equal(usableMetrics(undefined, TODAY), null);
  assert.equal(usableMetrics({ ...row, fresh: false }, TODAY), null);
  assert.equal(usableMetrics({ ...row, computed_on: addDays(TODAY, -1) }, TODAY), null);
  assert.equal(usableMetrics({ ...row, format: METRICS_FORMAT - 1 }, TODAY), null);
  assert.equal(usableMetrics({ ...row, adherence: null }, TODAY), null);
  assert.equal(usableMetrics({ ...row, weeks: m.weeks.slice(1) }, TODAY), null);
});

test("meta semanal trocada na tela = adesão recalculada no servidor", () => {
  const data = fixture();
  for (const s of data.students) {
    const ws = data.workouts.filter((w) => w.student_id === s.id);
    const ls = data.logs.filter((l) => l.student_id === s.id);
    const before = computeAdherence(s, ws, data.schedule, ls, TODAY);
    for (const target of [1, 2, 4, 7, null]) {
      const expected = computeAdherence({ ...s, weekly_target: target }, ws, data.schedule, ls, TODAY);
      assert.deepEqual(withWeeklyTarget(before, s, target, TODAY), expected, `${s.id} meta ${target}`);
    }
  }
});
