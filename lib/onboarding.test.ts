import { test } from "node:test";
import assert from "node:assert/strict";
import { computeChecklist, type OnboardingFacts } from "@/lib/onboarding";

const empty: OnboardingFacts = {
  students: 0,
  workouts: 0,
  invited: false,
  finishedSessions: 0,
  pushSubscribed: false,
  dismissedAt: null,
  firstStudentId: null,
};

test("personal novo: nada concluído, cada passo tem destino", () => {
  const c = computeChecklist(empty);
  assert.equal(c.doneCount, 0);
  assert.equal(c.hidden, false);
  assert.equal(c.steps.length, 5);
  assert.ok(c.steps.every((s) => s.href.startsWith("/painel")));
});

test("os passos concluem sozinhos conforme os dados", () => {
  const c = computeChecklist({ ...empty, students: 2, workouts: 1, firstStudentId: "s1" });
  assert.deepEqual(c.steps.map((s) => s.done), [true, true, false, false, false]);
  assert.equal(c.steps[1].href, "/painel/alunos/s1");
});

test("some quando completo ou dispensado", () => {
  const all = { ...empty, students: 1, workouts: 1, invited: true, finishedSessions: 3, pushSubscribed: true };
  assert.equal(computeChecklist(all).hidden, true);
  assert.equal(computeChecklist({ ...empty, dismissedAt: "2026-10-25T00:00:00Z" }).hidden, true);
  assert.equal(computeChecklist({ ...all, pushSubscribed: false }).hidden, false);
});
