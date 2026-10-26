import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCatalogRow,
  dedupeAliases,
  findNameClashes,
  groupFor,
  hasUntranslatedText,
  isDirectVideo,
  itemFromCatalog,
  itemFromExercise,
  matchesQuery,
  parseTranslationLine,
  personalizeFromCatalog,
  pickerOptions,
  validateCatalogRow,
  videoProblem,
  type CatalogExercise,
  type CatalogRow,
  type SourceExercise,
} from "@/lib/exerciseCatalog";
import { EXERCISES_SEED } from "@/lib/exercisesSeed";
import type { Exercise } from "@/lib/types";

const src = (over: Partial<SourceExercise> = {}): SourceExercise => ({
  id: "Close-Grip_Front_Lat_Pulldown",
  name: "Close-Grip Front Lat Pulldown",
  level: "beginner",
  mechanic: "compound",
  equipment: "cable",
  primaryMuscles: ["lats"],
  secondaryMuscles: ["biceps", "middle back", "lats"],
  category: "strength",
  images: ["Close-Grip_Front_Lat_Pulldown/0.jpg", "Close-Grip_Front_Lat_Pulldown/1.jpg"],
  ...over,
});

const INSTR =
  "Sente-se na máquina com as coxas presas e segure a barra. Puxe a barra até o peito levando os cotovelos para baixo. Retorne devagar.";

const tr = (over = {}) => ({
  id: "Close-Grip_Front_Lat_Pulldown",
  name: "Puxada frontal",
  aliases: ["pulley", "puxada alta"],
  instructions: INSTR,
  ...over,
});

test("matchesQuery: sem acento, sem caixa e por apelido", () => {
  assert.ok(matchesQuery("pulley", "Puxada frontal", ["pulley", "puxada alta"]));
  assert.ok(matchesQuery("PUXADA ALTA", "Puxada frontal", ["pulley", "puxada alta"]));
  assert.ok(matchesQuery("flexao", "Flexão de braço"));
  assert.ok(matchesQuery("supino inclinado", "Supino reto e inclinado"));
  assert.ok(!matchesQuery("agachamento", "Supino reto"));
  assert.ok(matchesQuery("   ", "qualquer"));
});

test("groupFor: músculo vira grupo, cardio e olímpico têm regra própria, override vale", () => {
  assert.equal(groupFor(src()), "Costas");
  assert.equal(groupFor(src({ primaryMuscles: ["quadriceps"] })), "Pernas");
  assert.equal(groupFor(src({ primaryMuscles: ["quadriceps"], category: "cardio" })), "Cardio");
  assert.equal(groupFor(src({ primaryMuscles: ["hamstrings"], category: "olympic weightlifting" })), "Corpo inteiro");
  assert.equal(groupFor(src(), "Ombros"), "Ombros");
  assert.equal(groupFor(src(), "Inexistente"), null);
});

test("parseTranslationLine lê campos opcionais e rejeita linha incompleta", () => {
  const t = parseTranslationLine("id1|Nome|a; b|Instruções aqui.|Costas|Barra fixa");
  assert.equal(t.id, "id1");
  assert.deepEqual(t.aliases, ["a", "b"]);
  assert.equal(t.group, "Costas");
  assert.equal(t.equipment, "Barra fixa");
  const t2 = parseTranslationLine("id2|Nome||Instruções aqui.||");
  assert.deepEqual(t2.aliases, []);
  assert.equal(t2.group, undefined);
  assert.throws(() => parseTranslationLine("id3|Nome|x"));
  assert.throws(() => parseTranslationLine("id4||x|instr"));
});

test("dedupeAliases remove o nome, repetidos e variações só de acento", () => {
  assert.deepEqual(dedupeAliases("Puxada frontal", ["puxada frontal", "Pulley", "pulley", "Puxáda"]), ["Pulley", "Puxáda"]);
});

test("buildCatalogRow: campos derivados, imagens locais, seed como apelido", () => {
  const row = buildCatalogRow(src(), tr({ aliases: ["pulley", "Puxada frontal (pulley)"] }), {
    seedNames: ["Puxada frontal (pulley)"],
    allSeedNames: ["Puxada frontal (pulley)", "Outro seed"],
  });
  assert.equal(row.muscle_group, "Costas");
  assert.equal(row.equipment, "Polia (cabo)");
  assert.equal(row.level, "iniciante");
  assert.equal(row.mechanic, "composto");
  assert.deepEqual(row.secondary, ["Bíceps", "Meio das costas"]); // sem repetir o principal
  assert.deepEqual(row.images, [
    "/exercises/Close-Grip_Front_Lat_Pulldown/0.jpg",
    "/exercises/Close-Grip_Front_Lat_Pulldown/1.jpg",
  ]);
  assert.deepEqual(row.aliases, ["pulley", "Puxada frontal (pulley)"]);
  assert.equal(row.source, "free-exercise-db");
  assert.match(row.license, /Unlicense/);
  assert.equal(row.reviewed, false);
  assert.equal(row.video_url, null);
});

test("buildCatalogRow: nome de seed de outro item não fica como apelido escrito à mão", () => {
  const row = buildCatalogRow(src(), tr({ aliases: ["Rosca martelo", "martelo"] }), {
    seedNames: [],
    allSeedNames: ["Rosca martelo"],
  });
  assert.deepEqual(row.aliases, ["martelo"]);
});

test("validateCatalogRow aprova linha boa e aponta os problemas", () => {
  const good = buildCatalogRow(src(), tr());
  assert.deepEqual(validateCatalogRow(good), []);

  const bad: CatalogRow = {
    ...good,
    name: "Lat pulldown with the bar",
    muscle_group: "Nada",
    equipment: "Outro",
    instructions: "Sit down and pull the bar slowly until your chest, then hold and return it.",
    images: [],
    license: "",
  };
  const issues = validateCatalogRow(bad).join(" | ");
  assert.match(issues, /nome parece em inglês/);
  assert.match(issues, /grupo muscular inválido/);
  assert.match(issues, /equipamento/);
  assert.match(issues, /instruções parecem em inglês/);
  assert.match(issues, /sem imagem/);
  assert.match(issues, /source\/license/);
});

test("hasUntranslatedText ignora termos de academia que ficam em inglês", () => {
  assert.equal(hasUntranslatedText("Crossover na polia"), false);
  assert.equal(hasUntranslatedText("Face pull com corda"), false);
  assert.equal(hasUntranslatedText("Rosca Scott com barra"), false);
  assert.equal(hasUntranslatedText("Hold the bar and return slowly"), true);
});

test("findNameClashes acha nome ou apelido que aponta para dois itens", () => {
  const clashes = findNameClashes([
    { source_id: "a", name: "Puxada frontal", aliases: ["pulley"] },
    { source_id: "b", name: "Puxada aberta", aliases: ["Pulley", "outra"] },
    { source_id: "c", name: "Remada", aliases: [] },
  ]);
  assert.deepEqual(clashes, [{ name: "pulley", ids: ["a", "b"] }]);
});

const catalogEx = (over: Partial<CatalogExercise> = {}): CatalogExercise => ({
  id: "c1",
  name: "Puxada frontal",
  aliases: ["pulley"],
  muscle_group: "Costas",
  secondary: [],
  equipment: "Polia (cabo)",
  level: "iniciante",
  mechanic: "composto",
  instructions: INSTR,
  images: ["/exercises/x/0.jpg", "/exercises/x/1.jpg"],
  video_url: null,
  source: "free-exercise-db",
  license: "Unlicense (domínio público)",
  reviewed: true,
  ...over,
});

const mine = (over: Partial<Exercise> = {}): Exercise => ({
  id: "e1",
  personal_id: "p1",
  name: "Remada",
  muscle_group: "Costas",
  image_url: null,
  image2_url: null,
  media_url: null,
  instructions: null,
  catalog_id: null,
  created_at: "2026-01-01",
  ...over,
});

test("itemFromCatalog guarda foto do catálogo no item, sem exercise_id", () => {
  const item = itemFromCatalog(catalogEx({ video_url: "https://v/x.mp4" }));
  assert.equal(item.exercise_id, null);
  assert.equal(item.catalog_id, "c1");
  assert.equal(item.image_url, "/exercises/x/0.jpg");
  assert.equal(item.image2_url, "/exercises/x/1.jpg");
  assert.equal(item.media_url, "https://v/x.mp4");
  assert.equal(itemFromCatalog(catalogEx({ images: [] })).image_url, null);
});

test("itemFromExercise mantém exercise_id e carrega catalog_id da personalização", () => {
  const item = itemFromExercise(mine({ catalog_id: "c9", media_url: "m.mp4" }));
  assert.equal(item.exercise_id, "e1");
  assert.equal(item.catalog_id, "c9");
  assert.equal(item.media_url, "m.mp4");
  // ficha antiga: exercício sem catalog_id (campo ausente na linha antiga)
  assert.equal(itemFromExercise({ ...mine(), catalog_id: undefined }).catalog_id, null);
});

test("personalizeFromCatalog cria cópia do personal que clicou, ligada ao catálogo", () => {
  const copy = personalizeFromCatalog(catalogEx({ video_url: "https://v/x.mp4" }), "p1");
  assert.equal(copy.personal_id, "p1");
  assert.equal(copy.catalog_id, "c1");
  assert.equal(copy.name, "Puxada frontal");
  assert.equal(copy.instructions, INSTR);
  assert.equal(copy.media_url, "https://v/x.mp4");
});

test("pickerOptions: meus primeiro; catálogo sem o que já foi personalizado", () => {
  const opts = pickerOptions(
    [mine({ id: "e1", name: "Remada" }), mine({ id: "e2", name: "Puxada frontal", catalog_id: "c1" })],
    [catalogEx({ id: "c1" }), catalogEx({ id: "c2", name: "Puxada aberta" })],
    "",
  );
  assert.deepEqual(
    opts.map((o) => `${o.kind}:${o.exercise.id}`),
    ["mine:e1", "mine:e2", "catalog:c2"],
  );
  const filtered = pickerOptions([mine({ id: "e1", name: "Remada" })], [catalogEx({ id: "c2" })], "rem");
  assert.deepEqual(filtered.map((o) => o.kind), ["mine", "catalog"]); // catálogo já vem filtrado do servidor
});

test("videoProblem: MP4, até 3 MB e 10 s", () => {
  const ok = { type: "video/mp4", size: 2 * 1048576 };
  assert.equal(videoProblem(ok, 8), null);
  assert.match(videoProblem({ type: "video/quicktime", size: 1 }, 5)!, /MP4/);
  assert.match(videoProblem({ ...ok, size: 4 * 1048576 }, 5)!, /3 MB/);
  assert.match(videoProblem(ok, 12.2)!, /10 s/);
  assert.match(videoProblem(ok, null)!, /duração/);
  assert.equal(videoProblem({ ...ok, size: 3 * 1048576 }, 10), null); // limites incluídos
});

test("isDirectVideo separa MP4/Storage de YouTube", () => {
  assert.equal(isDirectVideo("https://x.supabase.co/storage/v1/object/sign/exercise-media/p/a.mp4?token=1"), true);
  assert.equal(isDirectVideo("https://x.supabase.co/storage/v1/object/sign/exercise-media/p/a?token=1"), true);
  assert.equal(isDirectVideo("https://cdn.site/video.MP4"), true);
  assert.equal(isDirectVideo("https://www.youtube.com/watch?v=abc"), false);
  assert.equal(isDirectVideo("não é url"), false);
});

// Garantias do catálogo gerado (data/catalog/catalog.json), que vai para o banco.
const catalog = JSON.parse(readFileSync(join(__dirname, "..", "data/catalog/catalog.json"), "utf8")) as CatalogRow[];

test("catálogo gerado: ≥ 400 revisados, todos com grupo, instruções, source e license", () => {
  const reviewed = catalog.filter((r) => r.reviewed);
  assert.ok(reviewed.length >= 400, `só ${reviewed.length} revisados`);
  for (const r of reviewed) {
    assert.deepEqual(validateCatalogRow(r), [], r.source_id);
    assert.ok(r.source && r.license, r.source_id);
  }
});

test("catálogo gerado: sem nome/apelido repetido e todo item revisado tem imagem existente", () => {
  assert.deepEqual(findNameClashes(catalog), []);
  for (const r of catalog.filter((x) => x.reviewed)) {
    for (const img of r.images) assert.ok(existsSync(join(__dirname, "..", "public", img)), img);
  }
});

test("catálogo gerado: 'pulley' acha Puxada frontal e o seed antigo casa 1:1", () => {
  const hit = catalog.filter((r) => matchesQuery("pulley", r.name, r.aliases)).map((r) => r.name);
  assert.ok(hit.some((n) => n.startsWith("Puxada frontal")), hit.join(", "));
  const owners = new Map<string, number>();
  for (const r of catalog) for (const n of [r.name, ...r.aliases]) owners.set(n.toLowerCase(), (owners.get(n.toLowerCase()) ?? 0) + 1);
  const unmatched = EXERCISES_SEED.filter((s) => (owners.get(s.name.toLowerCase()) ?? 0) !== 1).map((s) => s.name);
  assert.deepEqual(unmatched, ["Burpee"]); // sem foto/fonte livre; permanece só como cópia do personal
});
