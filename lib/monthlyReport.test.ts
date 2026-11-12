import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMonthlyMetrics, type MonthlyReportInput } from "@/lib/monthlyReport";

const MONTH_START = "2026-11-01";
const MONTH_END = "2026-12-01";

function set(over: Partial<MonthlyReportInput["setsBeforeAndDuring"][number]>) {
  return {
    id: "x",
    session_id: over.session_id ?? "sess",
    student_id: "s1",
    exercise_id: "ex1",
    exercise_name: "Supino",
    set_index: 1,
    reps: 10,
    load_kg: 20,
    done: true,
    performed_at: "2026-11-10T12:00:00Z",
    ...over,
  };
}

function base(over: Partial<MonthlyReportInput> = {}): MonthlyReportInput {
  return {
    monthStart: MONTH_START,
    monthEnd: MONTH_END,
    logs: [],
    setsBeforeAndDuring: [],
    assessments: [],
    checkinWeeks: [],
    photos: [],
    workoutsPlanned: 0,
    bestStreakWeeks: 0,
    ...over,
  };
}

test("conta treinos feitos só dentro do mês", () => {
  const m = computeMonthlyMetrics(
    base({
      logs: [{ completed_at: "2026-10-31T23:00:00Z" }, { completed_at: "2026-11-05T10:00:00Z" }, { completed_at: "2026-11-20T10:00:00Z" }],
    }),
  );
  assert.equal(m.workouts_done, 2);
});

test("adesão em % quando há planejamento, 100% quando treinou mas não há planejamento", () => {
  const withPlan = computeMonthlyMetrics(
    base({ logs: [{ completed_at: "2026-11-05T10:00:00Z" }], workoutsPlanned: 4 }),
  );
  assert.equal(withPlan.adherence_pct, 25);

  const withoutPlan = computeMonthlyMetrics(base({ logs: [{ completed_at: "2026-11-05T10:00:00Z" }], workoutsPlanned: 0 }));
  assert.equal(withoutPlan.adherence_pct, 100);

  const nothing = computeMonthlyMetrics(base());
  assert.equal(nothing.adherence_pct, 0);
});

test("carga que subiu: melhor carga do mês maior que a melhor de antes", () => {
  const m = computeMonthlyMetrics(
    base({
      setsBeforeAndDuring: [
        set({ session_id: "antes", performed_at: "2026-10-01T12:00:00Z", load_kg: 20 }),
        set({ session_id: "durante", performed_at: "2026-11-10T12:00:00Z", load_kg: 25 }),
      ],
    }),
  );
  assert.equal(m.loads_up.length, 1);
  assert.deepEqual(m.loads_up[0], { exercise_name: "Supino", before_kg: 20, after_kg: 25 });
  assert.equal(m.new_records, 1);
});

test("carga que não subiu não aparece", () => {
  const m = computeMonthlyMetrics(
    base({
      setsBeforeAndDuring: [
        set({ session_id: "antes", performed_at: "2026-10-01T12:00:00Z", load_kg: 30 }),
        set({ session_id: "durante", performed_at: "2026-11-10T12:00:00Z", load_kg: 25 }),
      ],
    }),
  );
  assert.equal(m.loads_up.length, 0);
  assert.equal(m.new_records, 0);
});

test("exercício novo no mês (sem histórico anterior) também conta como recorde", () => {
  const m = computeMonthlyMetrics(
    base({ setsBeforeAndDuring: [set({ performed_at: "2026-11-10T12:00:00Z", load_kg: 25 })] }),
  );
  assert.equal(m.loads_up[0].before_kg, 0);
  assert.equal(m.loads_up[0].after_kg, 25);
});

test("mudança de peso: compara a última avaliação antes do mês com a última dentro do mês", () => {
  const m = computeMonthlyMetrics(
    base({
      assessments: [
        { date: "2026-10-01", weight: 80 },
        { date: "2026-10-28", weight: 79 },
        { date: "2026-11-25", weight: 77.5 },
      ],
    }),
  );
  assert.equal(m.weight_change_kg, -1.5);
});

test("sem avaliação de antes ou de dentro do mês, mudança de peso é nula", () => {
  assert.equal(computeMonthlyMetrics(base({ assessments: [{ date: "2026-11-05", weight: 80 }] })).weight_change_kg, null);
  assert.equal(computeMonthlyMetrics(base()).weight_change_kg, null);
});

test("check-ins do mês: conta total e respondidos (rascunho não conta)", () => {
  const m = computeMonthlyMetrics(
    base({
      checkinWeeks: [
        { week_start: "2026-11-01", status: "respondido" },
        { week_start: "2026-11-08", status: "enviado" },
        { week_start: "2026-11-15", status: "rascunho" },
        { week_start: "2026-10-25", status: "respondido" }, // fora do mês
      ],
    }),
  );
  assert.equal(m.checkins_total, 3);
  assert.equal(m.checkins_responded, 2);
});

test("primeira e última foto do mês, ignorando avaliações sem foto", () => {
  const m = computeMonthlyMetrics(
    base({
      photos: [
        { date: "2026-11-02", path: "a.jpg" },
        { date: "2026-11-15", path: null },
        { date: "2026-11-28", path: "b.jpg" },
      ],
    }),
  );
  assert.equal(m.first_photo, "a.jpg");
  assert.equal(m.last_photo, "b.jpg");
});
