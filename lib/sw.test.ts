import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SW_MESSAGE, SYNC_SEND_SESSIONS, offlinePageUrls } from "@/lib/sw";

const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

test("public/sw.js fala as mesmas mensagens que lib/sw.ts", () => {
  for (const type of Object.values(SW_MESSAGE)) assert.ok(sw.includes(`"${type}"`), `sw.js não conhece "${type}"`);
  assert.ok(sw.includes(`"${SYNC_SEND_SESSIONS}"`));
  assert.ok(sw.includes('get("cache") !== "0"'), "sw.js precisa ler ?cache=0 de SW_URL");
});

test("as páginas que o app pede para guardar são as que o sw.js aceita", () => {
  const match = sw.match(/const STUDENT_PAGE = (\/.*\/);/);
  assert.ok(match, "sw.js define STUDENT_PAGE");
  const re = new RegExp(match[1].slice(1, -1));
  for (const url of offlinePageUrls(["0b6c1f3e-8d2a-4c55-9f1e-2a7b3c4d5e6f"])) assert.ok(re.test(url), url);
});
