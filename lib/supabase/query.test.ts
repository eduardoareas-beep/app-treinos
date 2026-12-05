import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAll, must, PAGE_ROWS } from "@/lib/supabase/query";

const table = Array.from({ length: PAGE_ROWS * 2 + 5 }, (_, i) => i);
const page = (from: number, to: number) => Promise.resolve({ data: table.slice(from, to + 1), error: null });

test("fetchAll junta todas as páginas e respeita o máximo", async () => {
  assert.deepEqual(await fetchAll(page), table);
  assert.equal((await fetchAll(page, PAGE_ROWS + 3)).length, PAGE_ROWS + 3);
});

test("erro do banco vira exceção", async () => {
  await assert.rejects(must(Promise.resolve({ data: null, error: { message: "fora do ar" } })), /fora do ar/);
});
