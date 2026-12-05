import { test } from "node:test";
import assert from "node:assert/strict";
import { homeFor, safeNext, isActiveRoute } from "@/lib/routes";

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

test("isActiveRoute: home só exata, seções por prefixo", () => {
  assert.equal(isActiveRoute("/painel", "/painel"), true);
  assert.equal(isActiveRoute("/painel/alunos/1", "/painel"), false);
  assert.equal(isActiveRoute("/painel/alunos/1", "/painel/alunos"), true);
  assert.equal(isActiveRoute("/treino/progresso", "/treino"), false);
});
