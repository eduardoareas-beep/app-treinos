// Grava data/catalog/catalog.json em public.exercise_catalog (service role) e liga
// os exercícios já carregados do seed ao catálogo.
//
//   npm run catalog:import -- --dry-run   só mostra o que faria
//   npm run catalog:import                upsert por (source, source_id) + link do seed
//
// Precisa de NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (em .env.local ou no ambiente).
// Pode ser repetido: o upsert não duplica e o link só preenche catalog_id vazio.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { CatalogRow } from "../../lib/exerciseCatalog";

const ROOT = join(__dirname, "..", "..");
const envFile = join(ROOT, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const dry = process.argv.includes("--dry-run");
const rows = JSON.parse(readFileSync(join(ROOT, "data/catalog/catalog.json"), "utf8")) as CatalogRow[];
// Só entra no banco o que foi revisado; o resto fica de fora até alguém revisar.
const publish = rows.filter((r) => r.reviewed);
console.log(`${rows.length} no arquivo, ${publish.length} revisados para publicar.`);
if (dry) process.exit(0);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function main() {
  for (let i = 0; i < publish.length; i += 100) {
    const batch = publish.slice(i, i + 100);
    const { error } = await supabase.from("exercise_catalog").upsert(batch, { onConflict: "source,source_id" });
    if (error) throw new Error(`lote ${i / 100 + 1}: ${error.message}`);
    console.log(`  ${Math.min(i + 100, publish.length)}/${publish.length}`);
  }
  const { data, error } = await supabase.rpc("link_seed_exercises_to_catalog");
  if (error) throw new Error(`link do seed: ${error.message}`);
  const r = Array.isArray(data) ? data[0] : data;
  console.log(`Seed ligado ao catálogo: ${r?.exercises_linked ?? 0} exercícios, ${r?.items_linked ?? 0} itens de ficha.`);
}

main().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
