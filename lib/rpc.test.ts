import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// Cada .rpc("nome") do app precisa de uma função com esse nome no schema.sql.
const schema = readFileSync(join(ROOT, "supabase/schema.sql"), "utf8");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

test("toda RPC chamada pelo app existe no schema", () => {
  const called = new Set<string>();
  for (const file of ["app", "components", "lib"].map((d) => join(ROOT, d)).flatMap(sources)) {
    for (const m of Array.from(readFileSync(file, "utf8").matchAll(/\.rpc\(\s*"(\w+)"/g))) called.add(m[1]);
  }
  assert.ok(called.size > 10);
  const missing = Array.from(called).filter((name) => !new RegExp(`function public\\.${name}\\(`).test(schema));
  assert.deepEqual(missing, []);
});
