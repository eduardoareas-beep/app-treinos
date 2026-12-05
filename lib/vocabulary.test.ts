import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "@/lib/types";
import { BUCKETS } from "@/lib/supabase/storage";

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

const RANGES: [string, { min: number; max: number }][] = [
  ["due_day", T.LIMITS.dueDay],
  ["block_after_days", T.LIMITS.blockAfterDays],
  ["weeks", T.LIMITS.workoutWeeks],
  ["weekly_target", T.LIMITS.weeklyTarget],
  ["rpe", T.LIMITS.rpe],
  ["char_length(reason)", T.LIMITS.reportReason],
];

for (const [col, { min, max }] of RANGES) {
  test(`schema.sql limita ${col} entre ${min} e ${max}`, () => {
    assert.ok(schema.includes(`check (${col} between ${min} and ${max})`));
  });
}

test("schema.sql limita mensagens e vídeos de exercício como o app", () => {
  assert.ok(schema.includes(`check (char_length(body) <= ${T.LIMITS.messageMaxChars})`));
  assert.ok(schema.includes(`'exercise-media', false, ${T.LIMITS.exerciseVideoMaxBytes},`));
});

for (const [col, values] of CASES) {
  test(`schema.sql aceita ${col}: ${values.join(", ")}`, () => {
    assert.ok(schema.includes(check(col, values)), `faltou no schema.sql: ${check(col, values)}`);
  });
}

test("os buckets do app são os que o schema.sql protege", () => {
  for (const b of Object.values(BUCKETS)) assert.ok(schema.includes(`bucket_id = '${b}'`), b);
});
