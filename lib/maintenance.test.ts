import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAINTENANCE_ERROR, isMaintenanceOn, maintenanceResponse } from "@/lib/maintenance";
import { isNetworkError } from "@/lib/offline";

test("só liga com MAINTENANCE_MODE=1", () => {
  assert.equal(isMaintenanceOn("1"), true);
  for (const v of [undefined, "", "0", "false"]) assert.equal(isMaintenanceOn(v), false);
});

test("páginas recebem aviso em HTML com 503 sem cache", async () => {
  const res = maintenanceResponse("/treino", "GET");
  assert.ok(res);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.ok(res.headers.get("retry-after"));
  assert.match(res.headers.get("content-type") ?? "", /text\/html/);
  assert.match(await res.text(), /manutenção/i);
});

test("API, cron, webhook e ações (POST) recebem JSON 503", async () => {
  for (const [path, method] of [
    ["/api/cron/daily", "GET"],
    ["/api/webhooks/asaas", "POST"],
    ["/painel", "POST"],
  ]) {
    const res = maintenanceResponse(path, method);
    assert.ok(res, path);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: MAINTENANCE_ERROR });
  }
});

test("service worker e manifest continuam acessíveis", () => {
  for (const path of ["/sw.js", "/manifest.webmanifest"]) assert.equal(maintenanceResponse(path, "GET"), null);
});

test("erro do banco congelado mantém o treino na fila, como falta de rede", () => {
  // No Node o navigator existe sem onLine, o que contaria como "sem rede"
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  assert.equal(isNetworkError({ message: MAINTENANCE_ERROR }), true);
  assert.equal(isNetworkError({ message: "new row violates row-level security policy" }), false);
});

test("o SQL de congelamento levanta o mesmo erro que o app reconhece", () => {
  const sql = readFileSync(new URL("../supabase/maintenance/freeze.sql", import.meta.url), "utf8");
  assert.ok(sql.includes(`'${MAINTENANCE_ERROR}'`));
});

// Executa o public/sw.js com rede e cache falsos.
async function navigate(network: Response, cached?: Response) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { href: "https://app.test/sw.js", origin: "https://app.test" },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
  };
  const caches = { open: async () => ({ put: async () => {}, match: async () => cached?.clone() }) };
  const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  new Function("self", "caches", "fetch", source)(self, caches, async () => network);
  let response: Promise<Response> | undefined;
  handlers.fetch({
    request: { method: "GET", mode: "navigate", url: "https://app.test/treino" },
    respondWith: (p: Promise<Response>) => (response = p),
  });
  assert.ok(response);
  return (await response).text();
}

test("durante a manutenção o aluno segue vendo o treino já salvo no aparelho", async () => {
  assert.equal(await navigate(new Response("aviso", { status: 503 }), new Response("treino salvo")), "treino salvo");
  assert.equal(await navigate(new Response("aviso", { status: 503 })), "aviso");
  assert.equal(await navigate(new Response("novo"), new Response("velho")), "novo");
});
