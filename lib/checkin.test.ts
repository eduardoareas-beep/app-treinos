import { test } from "node:test";
import assert from "node:assert/strict";
import { weekStartOf, DEFAULT_CHECKIN_QUESTIONS, questionLabel } from "@/lib/checkin";

test("weekStartOf: domingo retorna ele mesmo", () => {
  assert.equal(weekStartOf("2026-11-08"), "2026-11-08"); // domingo
});

test("weekStartOf: meio da semana volta pro domingo anterior", () => {
  assert.equal(weekStartOf("2026-11-11"), "2026-11-08"); // quarta
  assert.equal(weekStartOf("2026-11-14"), "2026-11-08"); // sábado
});

test("weekStartOf: atravessa mudança de mês", () => {
  assert.equal(weekStartOf("2026-12-01"), "2026-11-29"); // terça de dezembro, domingo é 29/11
});

test("questionLabel: acha o rótulo pelo id, senão devolve o id", () => {
  assert.equal(questionLabel(DEFAULT_CHECKIN_QUESTIONS, "peso"), "Peso (kg)");
  assert.equal(questionLabel(DEFAULT_CHECKIN_QUESTIONS, "inexistente"), "inexistente");
});
