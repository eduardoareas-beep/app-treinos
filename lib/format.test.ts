import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDateBR, formatTime } from "./format";

test("formatDateBR usa o dia de Brasília para timestamps", () => {
  assert.equal(formatDateBR("2026-03-05"), "05/03/2026");
  assert.equal(formatDateBR("2026-03-05T02:00:00Z"), "04/03/2026");
});

test("formatTime mostra a hora de Brasília", () => {
  assert.equal(formatTime("2026-03-05T15:05:00Z"), "12:05");
});
