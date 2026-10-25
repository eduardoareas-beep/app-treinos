// Gera data/catalog/catalog.json a partir de:
//   data/catalog/source/free-exercise-db.json  (base aberta, Unlicense)
//   data/catalog/pt/*.txt                      (tradução/padronização em português)
// e baixa/reduz as imagens que ainda não estão em public/exercises/.
//
//   npm run catalog:build            monta o JSON e lista os problemas
//   npm run catalog:build -- --images   também baixa as imagens que faltam (precisa de rede e do `sips` do macOS)
//
// `reviewed` só é true para a linha que passa em validateCatalogRow.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCatalogRow,
  findNameClashes,
  parseTranslationLine,
  validateCatalogRow,
  type CatalogRow,
  type SourceExercise,
} from "../../lib/exerciseCatalog";
import { EXERCISE_MEDIA } from "../../lib/exerciseMedia";

const ROOT = join(__dirname, "..", "..");
const SOURCE = join(ROOT, "data/catalog/source/free-exercise-db.json");
const PT_DIR = join(ROOT, "data/catalog/pt");
const OUT = join(ROOT, "data/catalog/catalog.json");
const PUBLIC_EX = join(ROOT, "public/exercises");
const RAW = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises";

const withImages = process.argv.includes("--images");

const source = JSON.parse(readFileSync(SOURCE, "utf8")) as SourceExercise[];
const byId = new Map(source.map((s) => [s.id, s]));

// nome do seed antigo -> pasta de foto; invertido para pasta -> nomes
const seedByFolder = new Map<string, string[]>();
for (const [seedName, m] of Object.entries(EXERCISE_MEDIA)) {
  const folder = m.image.split("/")[2];
  seedByFolder.set(folder, [...(seedByFolder.get(folder) ?? []), seedName]);
}

const allSeedNames = Object.keys(EXERCISE_MEDIA);

const lines = readdirSync(PT_DIR)
  .filter((f) => f.endsWith(".txt"))
  .sort()
  .flatMap((f) => readFileSync(join(PT_DIR, f), "utf8").split("\n").filter((l) => l.trim()));

const rows: CatalogRow[] = [];
const problems: string[] = [];
const seen = new Set<string>();
for (const line of lines) {
  let tr;
  try {
    tr = parseTranslationLine(line);
  } catch (e) {
    problems.push(String(e));
    continue;
  }
  const src = byId.get(tr.id);
  if (!src) {
    problems.push(`${tr.id}: id não existe na base de origem`);
    continue;
  }
  if (seen.has(tr.id)) {
    problems.push(`${tr.id}: traduzido duas vezes`);
    continue;
  }
  seen.add(tr.id);
  const row = buildCatalogRow(src, tr, { seedNames: seedByFolder.get(tr.id), allSeedNames });
  const issues = validateCatalogRow(row);
  if (issues.length) problems.push(`${tr.id} (${row.name}): ${issues.join("; ")}`);
  else row.reviewed = true;
  rows.push(row);
}

for (const c of findNameClashes(rows)) problems.push(`nome/apelido repetido "${c.name}": ${c.ids.join(", ")}`);

if (withImages) {
  for (const row of rows) {
    for (let i = 0; i < row.images.length; i++) {
      const dir = join(PUBLIC_EX, row.source_id);
      const file = join(dir, `${i}.jpg`);
      if (existsSync(file)) continue;
      mkdirSync(dir, { recursive: true });
      execFileSync("curl", ["-sfL", `${RAW}/${row.source_id}/${i}.jpg`, "-o", file]);
      // principal em 480 px e miniatura de 160 px, como as imagens que já existiam
      execFileSync("sips", ["-Z", "480", "-s", "formatOptions", "60", file, "--out", file], { stdio: "ignore" });
      execFileSync("sips", ["-Z", "160", "-s", "formatOptions", "60", file, "--out", join(dir, `${i}-thumb.jpg`)], { stdio: "ignore" });
    }
  }
}

const missingImages = rows.flatMap((r) => r.images.filter((p) => !existsSync(join(ROOT, "public", p))).map((p) => `${r.source_id}: ${p}`));
if (missingImages.length) problems.push(`${missingImages.length} imagens faltando (rode com --images): ${missingImages.slice(0, 3).join(", ")}…`);

rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
writeFileSync(OUT, JSON.stringify(rows, null, 1) + "\n");

const reviewed = rows.filter((r) => r.reviewed).length;
console.log(`${rows.length} linhas, ${reviewed} revisadas (reviewed=true).`);
const groups = new Map<string, number>();
for (const r of rows.filter((x) => x.reviewed)) groups.set(r.muscle_group, (groups.get(r.muscle_group) ?? 0) + 1);
console.log("por grupo:", Object.fromEntries(groups));
if (problems.length) {
  console.log(`\n${problems.length} problemas:`);
  for (const p of problems) console.log(" -", p);
  process.exitCode = 1;
}
