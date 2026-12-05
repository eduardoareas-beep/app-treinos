import { test } from "node:test";
import assert from "node:assert/strict";
import { localDateOf, startOfDay, zonedInstant } from "@/lib/dates";

test("startOfDay: meia-noite de Brasília em UTC", () => {
  assert.equal(startOfDay("2026-12-01"), "2026-12-01T03:00:00.000Z");
  assert.equal(localDateOf(startOfDay("2026-12-01")), "2026-12-01");
});

test("zonedInstant: hora digitada vale no relógio do Brasil", () => {
  assert.equal(zonedInstant("2026-03-05", "22:30"), "2026-03-06T01:30:00.000Z");
  assert.throws(() => zonedInstant("2026-13-40", "22:30"));
});
