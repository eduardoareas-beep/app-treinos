import { test } from "node:test";
import assert from "node:assert/strict";
import { groupCountsByDay, makeGroupResolver, mondayOf, muscleBalance, weeklyPortfolio, weeklyStreak } from "@/lib/charts";
import { computeAdherence } from "@/lib/adherence";
import { addDays } from "@/lib/dates";
import type { ScheduleEntry, Student, Workout } from "@/lib/types";

// Sexta-feira; a semana começa na segunda 12/10.
const TODAY = "2026-10-16";
// Meio-dia em São Paulo (UTC−3), para não trocar de dia no fuso.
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

test("mondayOf devolve a segunda da semana", () => {
  assert.equal(mondayOf("2026-10-16"), "2026-10-12");
  assert.equal(mondayOf("2026-10-12"), "2026-10-12");
  assert.equal(mondayOf("2026-10-19"), "2026-10-19");
  assert.equal(mondayOf("2026-10-18"), "2026-10-12"); // domingo
});

test("adesão semanal: última semana bate com o painel de hoje", () => {
  const students = [student("a"), student("b"), student("c")];
  const workouts = students.map((s) => workout(`w-${s.id}`, s.id));
  const logs = [
    // a treina 3x por semana: em dia
    ...Array.from({ length: 30 }, (_, i) => log("a", addDays(TODAY, -i * 2))),
    // b treinou só há 20 dias: sumido
    log("b", addDays(TODAY, -20)),
  ];
  const weeks = weeklyPortfolio(students, workouts, [], logs, TODAY, 12);
  assert.equal(weeks.length, 12);
  const last = weeks[11];
  assert.equal(last.partial, true);
  assert.equal(last.asOf, TODAY);
  const today = students.map(
    (s) => computeAdherence(s, workouts.filter((w) => w.student_id === s.id), [], logs.filter((l) => l.student_id === s.id), TODAY).status,
  );
  for (const st of ["em_dia", "atencao", "em_risco", "sumido"] as const) {
    assert.equal(last.counts[st], today.filter((x) => x === st).length, st);
  }
});

test("adesão semanal: aluno criado há 3 semanas não aparece antes", () => {
  const created = addDays(TODAY, -17);
  const s = student("novo", { created_at: at(created) });
  const weeks = weeklyPortfolio([s], [workout("w", "novo")], [], [], TODAY, 12);
  for (const w of weeks) {
    const expected = w.asOf >= created ? 1 : 0;
    assert.equal(w.total, expected, w.weekStart);
  }
});

test("adesão semanal: ignora não vinculado e sem ficha", () => {
  const weeks = weeklyPortfolio(
    [student("x", { user_id: null }), student("y")],
    [workout("wx", "x")],
    [],
    [],
    TODAY,
    2,
  );
  assert.deepEqual(weeks.map((w) => w.total), [0, 0]);
  assert.equal(weeks[1].pctEmDia, null);
});

test("equilíbrio: soma das barras = séries feitas no período", () => {
  const groupOf = makeGroupResolver({
    library: [{ id: "e1", muscle_group: "Peito" }, { id: "e2", muscle_group: "Costas" }],
    items: [{ name: "Rosca Direta", muscle_group: "Bíceps" }],
  });
  const set = (exercise_id: string | null, exercise_name: string, date: string, done = true) => ({
    exercise_id,
    exercise_name,
    done,
    performed_at: at(date),
  });
  const sets = [
    ...Array.from({ length: 10 }, () => set("e1", "Supino", addDays(TODAY, -3))),
    ...Array.from({ length: 4 }, () => set("e2", "Remada", addDays(TODAY, -5))),
    set(null, "rosca direta", addDays(TODAY, -1)), // pelo nome do item, sem acento/maiúscula
    set(null, "Exercício novo", addDays(TODAY, -1)),
    set("e1", "Supino", addDays(TODAY, -2), false), // não feita
    set("e1", "Supino", addDays(TODAY, -40)), // período anterior
    set("e1", "Supino", addDays(TODAY, -80)), // fora dos dois períodos
  ];
  const b = muscleBalance(groupCountsByDay(sets, groupOf), TODAY, 28);
  assert.equal(b.total, 16);
  assert.equal(b.groups.reduce((n, g) => n + g.sets, 0), b.total);
  assert.deepEqual(
    b.groups.map((g) => [g.group, g.sets, g.prev]),
    [
      ["Peito", 10, 1],
      ["Costas", 4, 0],
      ["Bíceps", 1, 0],
      ["Outros", 1, 0],
    ],
  );
  assert.equal(b.othersPct, 6);
  const peitoCostas = b.pairs[0];
  assert.match(peitoCostas.alert ?? "", /costas com menos da metade/);
  assert.equal(b.pairs[1].alert, null); // bíceps × tríceps: poucas séries
});

test("equilíbrio: exercício da biblioteca com grupo nunca cai em Outros", () => {
  const groupOf = makeGroupResolver({ library: [{ id: "e1", muscle_group: "Pernas" }], items: [] });
  assert.equal(groupOf({ exercise_id: "e1", exercise_name: "Nome qualquer" }), "Pernas");
  assert.equal(groupOf({ exercise_id: null, exercise_name: "Nome qualquer" }), "Outros");
  // Sem id, mas com o mesmo nome de um exercício da biblioteca
  const byName = makeGroupResolver({ library: [{ id: "e2", name: "Remada Curvada", muscle_group: "Costas" }], items: [] });
  assert.equal(byName({ exercise_id: null, exercise_name: "remada curvada" }), "Costas");
});

test("equilíbrio: alerta só com lado maior ≥ 8 e razão > 2", () => {
  const groupOf = makeGroupResolver({
    library: [{ id: "p", muscle_group: "Peito" }, { id: "c", muscle_group: "Costas" }],
    items: [],
  });
  const make = (peito: number, costas: number) => [
    ...Array.from({ length: peito }, () => ({ exercise_id: "p", exercise_name: "", done: true, performed_at: at(TODAY) })),
    ...Array.from({ length: costas }, () => ({ exercise_id: "c", exercise_name: "", done: true, performed_at: at(TODAY) })),
  ];
  assert.equal(muscleBalance(groupCountsByDay(make(7, 1), groupOf), TODAY).pairs[0].alert, null); // maior < 8
  assert.equal(muscleBalance(groupCountsByDay(make(8, 4), groupOf), TODAY).pairs[0].alert, null); // razão = 2
  assert.notEqual(muscleBalance(groupCountsByDay(make(9, 4), groupOf), TODAY).pairs[0].alert, null);
});

test("sequência: semana atual incompleta não zera", () => {
  const logs = [];
  // 4 semanas anteriores com 3 treinos cada; esta semana com 1
  for (let w = 1; w <= 4; w++) {
    const monday = addDays(mondayOf(TODAY), -7 * w);
    logs.push(log("a", monday), log("a", addDays(monday, 2)), log("a", addDays(monday, 4)));
  }
  logs.push(log("a", mondayOf(TODAY)));
  const s = weeklyStreak(logs, [], [], 3, TODAY, 26);
  assert.equal(s.current, 4);
  assert.equal(s.best, 4);
  assert.deepEqual(s.thisWeek, { done: 1, goal: 3, fromPlan: false });
});

test("sequência: semana atual cumprida soma; semana falhada quebra", () => {
  const logs = [];
  const thisMonday = mondayOf(TODAY);
  // há 3 semanas: cumprida; há 2: falhou; semana passada e esta: cumpridas
  for (const w of [3, 1, 0]) {
    const monday = addDays(thisMonday, -7 * w);
    logs.push(log("a", monday), log("a", addDays(monday, 1)));
  }
  logs.push(log("a", addDays(thisMonday, -14)));
  const s = weeklyStreak(logs, [], [], 2, TODAY, 26);
  assert.equal(s.current, 2);
  assert.equal(s.best, 2);
});

test("sequência: com dias fixos a meta é o número de treinos planejados", () => {
  const w = workout("w", "a", { schedule_mode: "weekly", start_date: "2026-01-05" });
  const schedule: ScheduleEntry[] = [
    { workout_id: "w", weekday: 1, day_id: "A" },
    { workout_id: "w", weekday: 4, day_id: "B" },
  ];
  const lastMonday = addDays(mondayOf(TODAY), -7);
  const logs = [log("a", lastMonday), log("a", addDays(lastMonday, 3))];
  const s = weeklyStreak(logs, [w], schedule, 5, TODAY, 4);
  assert.equal(s.weeks[2].goal, 2);
  assert.equal(s.weeks[2].met, true);
  assert.equal(s.thisWeek.goal, 2);
  assert.equal(s.thisWeek.fromPlan, true);
  assert.equal(s.current, 1);
});

test("sequência: dois treinos no mesmo dia contam como um dia", () => {
  const monday = mondayOf(TODAY);
  const logs = [log("a", monday), log("a", monday), log("a", monday), log("a", addDays(monday, 2))];
  const s = weeklyStreak(logs, [], [], 3, TODAY, 2);
  assert.deepEqual(s.thisWeek, { done: 2, goal: 3, fromPlan: false });
  assert.equal(s.current, 0);
});
