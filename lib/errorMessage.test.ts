import { test } from "node:test";
import assert from "node:assert/strict";
import { friendlyError } from "@/lib/errorMessage";

test("traduz violações comuns do Postgres pra PT-BR", () => {
  assert.equal(
    friendlyError(new Error('duplicate key value violates unique constraint "students_email_key"')),
    "Já existe um registro com esses dados.",
  );
  assert.equal(
    friendlyError(new Error('update or delete on table "students" violates foreign key constraint')),
    "Esse registro está em uso em outro lugar e não pode ser removido.",
  );
  assert.equal(
    friendlyError(new Error("new row violates row-level security policy")),
    "Você não tem permissão para fazer isso.",
  );
  assert.equal(
    friendlyError(new Error('new row for relation "payments" violates check constraint')),
    "Um dos valores informados não é válido.",
  );
  assert.equal(friendlyError(new Error("Failed to fetch")), "Sem conexão. Verifique a internet e tente de novo.");
  assert.equal(friendlyError(new Error("JWT expired")), "Sua sessão expirou. Atualize a página e entre de novo.");
});

test("sem padrão reconhecido cai no texto genérico, nunca mostra o erro cru", () => {
  assert.equal(friendlyError(new Error("some obscure postgres internal error code 23505")), "Não foi possível completar a ação. Tente de novo.");
  assert.equal(friendlyError("texto solto sem padrão"), "Não foi possível completar a ação. Tente de novo.");
  assert.equal(friendlyError(null), "Não foi possível completar a ação. Tente de novo.");
  assert.equal(friendlyError(new Error(""), "sem internet"), "sem internet");
});

test("traduz o erro do Supabase, que é um objeto simples e não um Error", () => {
  assert.equal(
    friendlyError({ message: 'duplicate key value violates unique constraint "x"', code: "23505", details: null, hint: null }),
    "Já existe um registro com esses dados.",
  );
});
