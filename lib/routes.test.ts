import { test } from "node:test";
import assert from "node:assert/strict";
import { homeFor, safeNext } from "@/lib/routes";

test("safeNext só aceita caminhos deste site", () => {
  assert.equal(safeNext("/painel/alunos", "/x"), "/painel/alunos");
  assert.equal(safeNext("https://evil.com", "/x"), "/x");
  assert.equal(safeNext("//evil.com", "/x"), "/x");
  assert.equal(safeNext("/\\evil.com", "/x"), "/x");
  assert.equal(safeNext(null, "/x"), "/x");
});

test("homeFor: cada papel na sua área; sem perfil, a raiz", () => {
  assert.equal(homeFor("aluno"), "/treino");
  assert.equal(homeFor("personal"), "/painel");
  assert.equal(homeFor(null), "/");
});
