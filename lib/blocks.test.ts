import { test } from "node:test";
import assert from "node:assert/strict";
import { blockResult, buildPhases, describeBlock, resolveConfig } from "@/lib/blocks";

test("resolveConfig completa campos vazios sem inventar os opcionais", () => {
  const c = resolveConfig("run", { run_mode: "intervalado", reps: null as unknown as number, distance_m: 400 });
  assert.equal(c.reps, 6);
  assert.equal(c.warmup_min, undefined); // aquecimento apagado continua apagado
});

test("describeBlock e buildPhases usam os mesmos padrões", () => {
  assert.equal(describeBlock("tabata", {}), "8 rounds · 20s trabalho / 10s descanso");
  assert.equal(buildPhases("tabata", {}).filter((p) => p.type === "work").length, 8);
});

test("blockResult: For Time interrompido mostra o tempo gasto", () => {
  const r = { completedNaturally: false, workDone: 0, workPhases: 1, amrapRounds: 0, leftMs: 20 * 60_000 - 75_000, splitsMs: [] };
  assert.equal(blockResult("fortime", {}, r), "1:15");
  assert.equal(blockResult("fortime", {}, { ...r, completedNaturally: true }), "limite de 20 min atingido");
});
