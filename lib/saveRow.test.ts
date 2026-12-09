import { test } from "node:test";
import assert from "node:assert/strict";
import { hasChanges } from "./saveRow";

test("hasChanges: campo igual não conta como mudança", () => {
  assert.equal(hasChanges({ id: "1", sets: "3" }, { sets: "3" }), false);
  assert.equal(hasChanges({ id: "1", notes: null }, { notes: null }), false);
});

test("hasChanges: valor diferente ou objeto novo conta como mudança", () => {
  assert.equal(hasChanges({ id: "1", sets: "3" }, { sets: "4" }), true);
  assert.equal(hasChanges({ id: "1", notes: null as string | null }, { notes: "" }), true);
  assert.equal(hasChanges({ id: "1", config: {} }, { config: {} }), true);
});
