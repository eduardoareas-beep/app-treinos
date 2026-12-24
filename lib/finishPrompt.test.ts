import { test } from "node:test";
import assert from "node:assert/strict";
import { canFinish, finishPrompt } from "@/lib/finishPrompt";

test("sem nada feito não dá para concluir (nem em dia sem exercícios)", () => {
  assert.equal(canFinish(0), false);
  assert.equal(canFinish(1), true);
});

test("treino completo conclui direto, sem confirmação", () => {
  assert.equal(finishPrompt(18, 18, "séries"), null);
});

test("com pendências, a confirmação diz quanto falta", () => {
  assert.equal(finishPrompt(11, 18, "séries")?.title, "Faltam 7 de 18 séries");
  assert.equal(finishPrompt(17, 18, "séries")?.title, "Falta 1 de 18 séries");
  assert.equal(finishPrompt(1, 3, "etapas")?.title, "Faltam 2 de 3 etapas");
});
