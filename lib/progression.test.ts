import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRepRange, suggestLoad } from "@/lib/progression";

const sets = (n: number, reps: number, load: number) => Array.from({ length: n }, () => ({ reps, load_kg: load }));
const peito = { sets: "3", reps: "8-12", muscle_group: "Peito" };

test("faixa de reps", () => {
  assert.deepEqual(parseRepRange("8-12"), { min: 8, max: 12 });
  assert.deepEqual(parseRepRange("10"), { min: 10, max: 10 });
  assert.equal(parseRepRange("30s"), null);
  assert.equal(parseRepRange("até a falha"), null);
});

test("dupla progressão: 3×12 com 40 kg sobe para 42,5 × 8", () => {
  const s = suggestLoad(peito, [sets(3, 12, 40)]);
  assert.equal(s.kind, "up");
  assert.equal(s.load, 42.5);
  assert.equal(s.reps, 8);
});

test("dupla progressão: faltou 1 série no topo mantém a carga", () => {
  const s = suggestLoad(peito, [[...sets(2, 12, 40), { reps: 10, load_kg: 40 }]]);
  assert.equal(s.kind, "same");
  assert.equal(s.load, 40);
  assert.match(s.reason ?? "", /faltou 1 série/);
});

test("pernas sobem 5 kg; incremento do personal tem prioridade", () => {
  assert.equal(suggestLoad({ ...peito, muscle_group: "Pernas" }, [sets(3, 12, 100)]).load, 105);
  assert.equal(
    suggestLoad({ ...peito, progression: { type: "double", step_kg: 1 } }, [sets(3, 12, 40)]).load,
    41,
  );
});

test("linear e reps fixas: todas as séries feitas sobe", () => {
  const s = suggestLoad({ sets: "5", reps: "5", muscle_group: "Pernas", progression: { type: "linear" } }, [
    sets(5, 5, 60),
  ]);
  assert.deepEqual([s.kind, s.load, s.reps], ["up", 65, 5]);
});

test("duas sessões abaixo do mínimo reduz 10%", () => {
  const fail = [...sets(2, 8, 50), { reps: 6, load_kg: 50 }];
  const s = suggestLoad(peito, [fail, fail]);
  assert.equal(s.kind, "down");
  assert.equal(s.load, 45);
  // uma falha só não reduz
  assert.equal(suggestLoad(peito, [fail, sets(3, 10, 50)]).kind, "same");
});

test("sem progressão, sem carga anterior ou sem faixa: não sugere", () => {
  assert.equal(suggestLoad({ ...peito, progression: { type: "none" } }, [sets(3, 12, 40)]).kind, "none");
  assert.equal(suggestLoad(peito, []).kind, "none");
  assert.equal(suggestLoad({ ...peito, reps: "30s" }, [sets(3, 1, 10)]).kind, "none");
});
