import { test } from "node:test";
import assert from "node:assert/strict";
import { localDateOf, startOfDay } from "@/lib/dates";

test("startOfDay: meia-noite de Brasília em UTC", () => {
  assert.equal(startOfDay("2026-12-01"), "2026-12-01T03:00:00.000Z");
  assert.equal(localDateOf(startOfDay("2026-12-01")), "2026-12-01");
});
