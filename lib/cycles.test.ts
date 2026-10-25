import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseFromPreset, planCycle } from "@/lib/cycles";

test("ciclo encadeia as datas (exemplo da spec)", () => {
  const phases = planCycle("ABC", "2026-11-03", [
    { ...phaseFromPreset("adaptacao"), weeks: 4 },
    { ...phaseFromPreset("hipertrofia"), weeks: 6 },
    phaseFromPreset("deload"),
  ]);
  assert.deepEqual(
    phases.map((p) => [p.start_date, p.end_date]),
    [
      ["2026-11-03", "2026-11-30"],
      ["2026-12-01", "2027-01-11"],
      ["2027-01-12", "2027-01-18"],
    ],
  );
  assert.equal(phases[0].name, "Adaptação (fase 1) — ABC");
});

test("deload usa as séries da fase anterior", () => {
  const [, deload] = planCycle("X", "2026-11-03", [phaseFromPreset("forca"), phaseFromPreset("deload")]);
  assert.equal(deload.sets_factor, 0.6);
  assert.equal(deload.base_sets, "4-5");
  assert.equal(deload.sets, null);
});
