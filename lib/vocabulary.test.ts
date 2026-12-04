import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "@/lib/types";

// Cada lista do vocabulário tem que ser exatamente um CHECK do schema.sql.
const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const check = (col: string, values: readonly string[]) =>
  `check (${col} in (${values.map((v) => `'${v}'`).join(", ")}))`;

const CASES: [string, readonly string[]][] = [
  ["role", T.ROLES],
  ["sex", T.SEXES],
  ["schedule_mode", T.SCHEDULE_MODES],
  ["kind", T.ITEM_KINDS],
  ["level", T.LEVELS],
  ["mechanic", T.MECHANICS],
  ["feature", T.AI_FEATURES],
  ["status", T.APPOINTMENT_STATUSES],
  ["provider", T.PAYMENT_PROVIDERS],
  ["status", T.PAYMENT_STATUSES],
  ["cycle", T.CYCLES],
  ["status", T.SUBSCRIPTION_STATUSES],
  ["billing_type", T.BILLING_TYPES],
  ["policy", T.BILLING_POLICIES],
  ["environment", T.ASAAS_ENVIRONMENTS],
  ["status", T.CHECKIN_RESPONSE_STATUSES],
  ["status", T.MONTHLY_REPORT_STATUSES],
];

for (const [col, values] of CASES) {
  test(`schema.sql aceita ${col}: ${values.join(", ")}`, () => {
    assert.ok(schema.includes(check(col, values)), `faltou no schema.sql: ${check(col, values)}`);
  });
}
