import { test } from "node:test";
import assert from "node:assert/strict";
import { wanted, type NotificationRow } from "@/lib/notifications";

const row = (type: NotificationRow["type"], user_id = "u1"): NotificationRow => ({
  user_id, type, title: "t", body: null, url: "/", dedupe_key: `${type}:${user_id}`,
});

test("wanted respeita a preferência de cada tipo e o padrão sem linha", () => {
  const prefs = new Map([["u1", { billing: false }]]);
  const out = wanted([row("billing"), row("billing_personal"), row("workout_reminder"), row("checkin_reminder")], prefs);
  assert.deepEqual(out.map((r) => r.type), ["workout_reminder", "checkin_reminder"]);
  // sem linha de preferências: student_finished vem desligado por padrão
  assert.deepEqual(wanted([row("student_finished", "u2")], prefs), []);
});
