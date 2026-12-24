import { test } from "node:test";
import assert from "node:assert/strict";
import { PERSONAL_ITEMS, PERSONAL_MORE, PERSONAL_TABS } from "@/lib/nav";

test("barra do celular: no máximo 5 destinos, contando o Mais", () => {
  assert.ok(PERSONAL_TABS.length + 1 <= 5);
});

test("toda tela do menu lateral tem caminho no celular, uma vez só", () => {
  const mobile = [...PERSONAL_TABS, ...PERSONAL_MORE].map((i) => i.href).sort();
  assert.deepEqual(mobile, PERSONAL_ITEMS.map((i) => i.href).sort());
  assert.ok(mobile.includes("/painel/checkins") && mobile.includes("/painel/automacoes"));
});
