import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSeries, epley, exerciseKey, firstNumber, formatSets, historyByKey, newRecord } from "@/lib/progress";
import { normalizeName } from "@/lib/text";
import type { SessionSet } from "@/lib/types";

const row = (over: Partial<SessionSet>): SessionSet => ({
  id: crypto.randomUUID(),
  session_id: "s1",
  student_id: "aluno-1",
  exercise_id: "ex-supino",
  exercise_name: "Supino reto",
  set_index: 1,
  reps: 10,
  load_kg: 40,
  done: true,
  performed_at: "2026-11-01T12:00:00Z",
  ...over,
});

test("supino com 3 séries: carga máxima 42,5 e volume 1140", () => {
  const rows = [
    row({ set_index: 1, reps: 10, load_kg: 40 }),
    row({ set_index: 2, reps: 10, load_kg: 40 }),
    row({ set_index: 3, reps: 8, load_kg: 42.5 }),
  ];
  const [series] = buildSeries(rows);
  assert.equal(series.points.length, 1);
  const [point] = series.points;
  assert.equal(point.maxLoad, 42.5);
  assert.equal(point.volume, 10 * 40 + 10 * 40 + 8 * 42.5);
  assert.equal(point.volume, 1140);
});

test("mesmo exercise_id junta sessões de fichas diferentes", () => {
  const rows = [
    row({ session_id: "s1", performed_at: "2026-10-01T12:00:00Z", exercise_name: "Supino reto" }),
    row({ session_id: "s2", performed_at: "2026-11-01T12:00:00Z", exercise_name: "Supino reto (nova ficha)" }),
  ];
  const [series] = buildSeries(rows);
  assert.equal(series.points.length, 2);
  // ordem cronológica
  assert.equal(series.points[0].session_id, "s1");
  assert.equal(series.points[1].session_id, "s2");
});

test("sem exercise_id, agrupa pelo nome normalizado", () => {
  const rows = [
    row({ session_id: "s1", exercise_id: null, exercise_name: "Rosca Direta" }),
    row({ session_id: "s2", exercise_id: null, exercise_name: "rosca direta" }),
  ];
  const [series] = buildSeries(rows);
  assert.equal(series.points.length, 2);
});

test("exercício sem carga mostra total de reps, sem 1RM", () => {
  const rows = [
    row({ set_index: 1, reps: 15, load_kg: null }),
    row({ set_index: 2, reps: 12, load_kg: null }),
  ];
  const [series] = buildSeries(rows);
  const [point] = series.points;
  assert.equal(point.maxLoad, null);
  assert.equal(point.totalReps, 27);
  assert.equal(point.est1rm, null);
});

test("1RM estimado (Epley) só conta séries com até 12 reps", () => {
  const rows = [
    row({ set_index: 1, reps: 10, load_kg: 40 }), // epley: 40 * (1 + 10/30) ≈ 53.33
    row({ set_index: 2, reps: 20, load_kg: 50 }), // reps > 12: fora do 1RM
  ];
  const [series] = buildSeries(rows);
  const [point] = series.points;
  assert.ok(point.est1rm != null);
  assert.equal(Math.round(point.est1rm! * 100) / 100, Math.round(epley(40, 10) * 100) / 100);
});

test("série não feita (done: false) não entra nas métricas", () => {
  const rows = [row({ set_index: 1, reps: 10, load_kg: 40, done: false })];
  assert.equal(buildSeries(rows).length, 0);
});

test("firstNumber lê o primeiro número de um texto livre", () => {
  assert.equal(firstNumber("22,5 kg"), 22.5);
  assert.equal(firstNumber("8-12"), 8);
  assert.equal(firstNumber("elástico"), null);
  assert.equal(firstNumber(null), null);
});

test("normalizeName ignora caixa e acento", () => {
  assert.equal(normalizeName("Bíceps"), "biceps");
  assert.equal(normalizeName(" Supino Reto "), "supino reto");
});

test("exerciseKey usa exercise_id quando existe, senão o nome normalizado", () => {
  assert.equal(exerciseKey({ exercise_id: "abc", exercise_name: "Qualquer" }), "abc");
  assert.equal(exerciseKey({ exercise_id: null, exercise_name: "Supino Reto" }), "n:supino reto");
});

test("formatSets resume a mesma carga, carga mista e peso do corpo", () => {
  assert.equal(
    formatSets([
      { reps: 10, load_kg: 40 },
      { reps: 8, load_kg: 40 },
    ]),
    "40 kg × 10, 8",
  );
  assert.equal(
    formatSets([
      { reps: 10, load_kg: 40 },
      { reps: 8, load_kg: 42.5 },
    ]),
    "40×10, 42,5×8",
  );
  assert.equal(
    formatSets([
      { reps: 15, load_kg: null },
      { reps: 12, load_kg: null },
    ]),
    "15, 12 reps",
  );
  assert.equal(formatSets([]), "");
});

test("historyByKey guarda as 2 últimas sessões e o melhor de sempre", () => {
  const row = (session_id: string, set_index: number, reps: number, load_kg: string) => ({
    exercise_id: "ex1", exercise_name: "Supino", session_id, set_index, reps, load_kg,
  });
  const { recent, best } = historyByKey([row("s3", 1, 8, "40"), row("s2", 1, 10, "42,5".replace(",", ".")), row("s1", 1, 5, "50")]);
  assert.deepEqual(recent.ex1, [[{ reps: 8, load_kg: 40 }], [{ reps: 10, load_kg: 42.5 }]]);
  assert.equal(best.ex1.maxLoad, 50);
});

test("newRecord: carga maior vence; senão 1RM estimado só com até 12 reps", () => {
  const prev = { maxLoad: 50, est1rm: 60 };
  assert.deepEqual(newRecord([{ reps: 3, load_kg: 52 }], prev), { kind: "load", value: 52, prev: 50 });
  assert.equal(newRecord([{ reps: 20, load_kg: 45 }], prev), null);
  assert.equal(newRecord([{ reps: 12, load_kg: 46 }], prev)?.kind, "1rm");
  assert.equal(newRecord([{ reps: 12, load_kg: 46 }], undefined), null);
});
