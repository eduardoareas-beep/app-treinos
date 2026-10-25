import { normalizeName } from "@/lib/progress";
import { MUSCLE_GROUPS } from "@/lib/types";
import type { Exercise, WorkoutItem } from "@/lib/types";

// Biblioteca global de exercícios (docs/specs-proximas-features.md, item 3).
// Lógica pura: usada pelo script de importação, pelas telas e pelos testes.

export type CatalogLevel = "iniciante" | "intermediario" | "avancado";
export type CatalogMechanic = "composto" | "isolado";

// Linha de public.exercise_catalog como a tela recebe.
export type CatalogExercise = {
  id: string;
  name: string;
  aliases: string[];
  muscle_group: string;
  secondary: string[];
  equipment: string | null;
  level: CatalogLevel | null;
  mechanic: CatalogMechanic | null;
  instructions: string | null;
  images: string[];
  video_url: string | null;
  source: string;
  license: string;
  reviewed: boolean;
};

// Linha pronta para gravar (sem id/created_at/search_text, que o banco preenche).
export type CatalogRow = Omit<CatalogExercise, "id"> & { source_id: string };

// ---------- Texto ----------

export const normalizeText = normalizeName;

// Todos os termos da busca precisam aparecer (sem acento) no nome ou nos apelidos.
export function matchesQuery(q: string, name: string, aliases: readonly string[] = []) {
  const terms = normalizeText(q).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeText([name, ...aliases].join(" "));
  return terms.every((t) => haystack.includes(t));
}

// ---------- Fonte: free-exercise-db ----------

// Formato do JSON de github.com/yuhonas/free-exercise-db (dist/exercises.json).
export type SourceExercise = {
  id: string;
  name: string;
  level: string | null;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  category: string;
  images: string[];
};

export const SOURCE_NAME = "free-exercise-db";
// Repositório declara "Open Public Domain Exercise Dataset" e traz a licença
// Unlicense (LICENSE.md). Ver docs/biblioteca-exercicios.md sobre a origem das imagens.
export const SOURCE_LICENSE = "Unlicense (domínio público)";

const GROUP_BY_MUSCLE: Record<string, (typeof MUSCLE_GROUPS)[number]> = {
  chest: "Peito",
  lats: "Costas",
  "middle back": "Costas",
  "lower back": "Costas",
  traps: "Costas",
  shoulders: "Ombros",
  neck: "Ombros",
  biceps: "Bíceps",
  forearms: "Bíceps",
  triceps: "Tríceps",
  quadriceps: "Pernas",
  hamstrings: "Pernas",
  calves: "Pernas",
  adductors: "Pernas",
  abductors: "Pernas",
  glutes: "Glúteos",
  abdominals: "Abdômen",
};

const MUSCLE_PT: Record<string, string> = {
  chest: "Peito",
  lats: "Dorsais",
  "middle back": "Meio das costas",
  "lower back": "Lombar",
  traps: "Trapézio",
  shoulders: "Ombros",
  neck: "Pescoço",
  biceps: "Bíceps",
  forearms: "Antebraços",
  triceps: "Tríceps",
  quadriceps: "Quadríceps",
  hamstrings: "Posteriores de coxa",
  calves: "Panturrilhas",
  adductors: "Adutores",
  abductors: "Abdutores",
  glutes: "Glúteos",
  abdominals: "Abdômen",
};

const EQUIPMENT_PT: Record<string, string> = {
  barbell: "Barra",
  dumbbell: "Halteres",
  "body only": "Peso corporal",
  cable: "Polia (cabo)",
  machine: "Máquina",
  kettlebells: "Kettlebell",
  bands: "Elástico",
  "medicine ball": "Medicine ball",
  "exercise ball": "Bola suíça",
  "e-z curl bar": "Barra W",
  "foam roll": "Rolo",
};

const LEVEL_PT: Record<string, CatalogLevel> = {
  beginner: "iniciante",
  intermediate: "intermediario",
  expert: "avancado",
};

const MECHANIC_PT: Record<string, CatalogMechanic> = {
  compound: "composto",
  isolation: "isolado",
};

export function groupFor(src: SourceExercise, override?: string): string | null {
  if (override) return (MUSCLE_GROUPS as readonly string[]).includes(override) ? override : null;
  if (src.category === "cardio") return "Cardio";
  if (src.category === "olympic weightlifting") return "Corpo inteiro";
  return GROUP_BY_MUSCLE[src.primaryMuscles[0] ?? ""] ?? null;
}

export function equipmentFor(src: SourceExercise, override?: string): string {
  if (override) return override;
  return EQUIPMENT_PT[src.equipment ?? ""] ?? "Outro";
}

export function secondaryFor(src: SourceExercise): string[] {
  const primary = src.primaryMuscles[0];
  const out: string[] = [];
  for (const m of src.secondaryMuscles) {
    const pt = MUSCLE_PT[m];
    if (pt && m !== primary && !out.includes(pt)) out.push(pt);
  }
  return out;
}

// ---------- Tradução em lote (data/catalog/pt/*.txt) ----------

// id|Nome|apelido1;apelido2|instruções|grupo (opcional)|equipamento (opcional)
export type Translation = {
  id: string;
  name: string;
  aliases: string[];
  instructions: string;
  group?: string;
  equipment?: string;
};

export function parseTranslationLine(line: string): Translation {
  const parts = line.split("|").map((p) => p.trim());
  if (parts.length < 4) throw new Error(`Linha com menos de 4 campos: ${line.slice(0, 60)}`);
  const [id, name, aliases, instructions, group, equipment] = parts;
  if (!id || !name || !instructions) throw new Error(`Linha sem id, nome ou instruções: ${line.slice(0, 60)}`);
  return {
    id,
    name,
    aliases: aliases ? aliases.split(";").map((a) => a.trim()).filter(Boolean) : [],
    instructions,
    group: group || undefined,
    equipment: equipment || undefined,
  };
}

// Apelidos sem repetir o nome nem entre si (comparação sem acento).
export function dedupeAliases(name: string, aliases: string[]): string[] {
  const seen = new Set([normalizeText(name)]);
  const out: string[] = [];
  for (const a of aliases) {
    const key = normalizeText(a);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(a.trim());
  }
  return out;
}

// Monta a linha do catálogo. `seedNames` são os nomes do seed antigo (lib/exercisesSeed.ts)
// que usam as fotos deste exercício: viram apelidos e permitem migrar quem já os carregou.
// `reviewed` fica false; quem decide é validateCatalogRow.
export function buildCatalogRow(
  src: SourceExercise,
  tr: Translation,
  opts: { seedNames?: string[]; allSeedNames?: string[]; imageBase?: string } = {},
): CatalogRow {
  const base = opts.imageBase ?? "/exercises";
  const seedKeys = new Set((opts.allSeedNames ?? opts.seedNames ?? []).map(normalizeText));
  // Se o apelido escrito à mão é nome de seed (de qualquer item), o mapeamento por foto manda.
  const own = tr.aliases.filter((a) => !seedKeys.has(normalizeText(a)));
  return {
    name: tr.name,
    aliases: dedupeAliases(tr.name, [...own, ...(opts.seedNames ?? [])]),
    muscle_group: groupFor(src, tr.group) ?? "",
    secondary: secondaryFor(src),
    equipment: equipmentFor(src, tr.equipment),
    level: LEVEL_PT[src.level ?? ""] ?? null,
    mechanic: MECHANIC_PT[src.mechanic ?? ""] ?? null,
    instructions: tr.instructions,
    images: src.images.map((_, i) => `${base}/${src.id}/${i}.jpg`),
    video_url: null,
    source: SOURCE_NAME,
    source_id: src.id,
    license: SOURCE_LICENSE,
    reviewed: false,
  };
}

// Palavras comuns do inglês que denunciam texto sem traduzir.
const ENGLISH_HINTS = /\b(the|and|your|then|until|with|while|repeat|hold|lie|stand|slowly|return|raise|lower|keep|body|arms?|legs?|back|bench|bar|grip)\b/i;
// Termos de academia que, em português do Brasil, ficam em inglês de propósito.
const ALLOWED_ENGLISH = /\b(press|row|curl|squat|clean|snatch|jerk|swing|thruster|burpee|plank|pull|push|wood chop|face pull|crossover|slam|halo|monster walk|hip thrust|deadlift|good morning|jump|fly|step up|sit-up|up|leg|hack|box|bound)\b/gi;

export function hasUntranslatedText(text: string): boolean {
  return ENGLISH_HINTS.test(text.replace(ALLOWED_ENGLISH, " "));
}

// Só vira `reviewed` o que passa por todas as checagens. Devolve os problemas.
export function validateCatalogRow(row: CatalogRow): string[] {
  const issues: string[] = [];
  if (row.name.length < 3 || row.name.length > 80) issues.push("nome fora de 3–80 caracteres");
  if (hasUntranslatedText(row.name)) issues.push("nome parece em inglês");
  if (!(MUSCLE_GROUPS as readonly string[]).includes(row.muscle_group)) issues.push("grupo muscular inválido");
  if (!row.equipment || row.equipment === "Outro") issues.push("equipamento não definido");
  const ins = row.instructions ?? "";
  if (ins.length < 60) issues.push("instruções com menos de 60 caracteres");
  if (ins.length > 800) issues.push("instruções com mais de 800 caracteres");
  if (hasUntranslatedText(ins)) issues.push("instruções parecem em inglês");
  if (row.images.length === 0) issues.push("sem imagem");
  if (!row.source || !row.license) issues.push("sem source/license");
  if (row.aliases.length > 12 || row.aliases.some((a) => a.length > 60)) issues.push("apelidos demais ou longos");
  return issues;
}

// Nomes e apelidos repetidos entre itens distintos: a busca fica ambígua e a
// migração "1:1" do seed deixa de ser segura.
export function findNameClashes(rows: Pick<CatalogRow, "source_id" | "name" | "aliases">[]) {
  const owners = new Map<string, Set<string>>();
  for (const r of rows) {
    for (const n of [r.name, ...r.aliases]) {
      const key = normalizeText(n);
      if (!owners.has(key)) owners.set(key, new Set());
      owners.get(key)!.add(r.source_id);
    }
  }
  return Array.from(owners)
    .filter(([, ids]) => ids.size > 1)
    .map(([name, ids]) => ({ name, ids: Array.from(ids) }));
}

// ---------- Usar o catálogo numa ficha (sem copiar) ----------

type ItemSnapshot = Pick<
  WorkoutItem,
  "exercise_id" | "catalog_id" | "name" | "muscle_group" | "image_url" | "image2_url" | "media_url"
>;

// Campos que o item da ficha guarda como foto do exercício. O aluno lê só isso
// (e nunca precisa consultar o catálogo), e a ficha antiga não muda.
export function itemFromCatalog(c: Pick<CatalogExercise, "id" | "name" | "muscle_group" | "images" | "video_url">): ItemSnapshot {
  return {
    exercise_id: null,
    catalog_id: c.id,
    name: c.name,
    muscle_group: c.muscle_group,
    image_url: c.images[0] ?? null,
    image2_url: c.images[1] ?? null,
    media_url: c.video_url,
  };
}

export function itemFromExercise(e: Pick<Exercise, "id" | "name" | "muscle_group" | "image_url" | "image2_url" | "media_url" | "catalog_id">): ItemSnapshot {
  return {
    exercise_id: e.id,
    catalog_id: e.catalog_id ?? null,
    name: e.name,
    muscle_group: e.muscle_group,
    image_url: e.image_url,
    image2_url: e.image2_url,
    media_url: e.media_url,
  };
}

// Cópia própria de um item do catálogo (botão "Personalizar"): só o personal que
// clicou recebe a linha, e o catálogo continua intacto para os outros.
export function personalizeFromCatalog(c: CatalogExercise, personalId: string) {
  return {
    personal_id: personalId,
    catalog_id: c.id,
    name: c.name,
    muscle_group: c.muscle_group,
    image_url: c.images[0] ?? null,
    image2_url: c.images[1] ?? null,
    media_url: c.video_url,
    instructions: c.instructions,
  };
}

// Opções do seletor da ficha: os exercícios do personal primeiro; do catálogo,
// só os que ele ainda não personalizou (senão apareceriam duas vezes).
export type PickerOption =
  | { kind: "mine"; exercise: Exercise }
  | { kind: "catalog"; exercise: CatalogExercise };

export function pickerOptions(mine: Exercise[], catalog: CatalogExercise[], q: string): PickerOption[] {
  const customized = new Set(mine.map((e) => e.catalog_id).filter(Boolean));
  const out: PickerOption[] = [];
  for (const e of mine) if (matchesQuery(q, e.name)) out.push({ kind: "mine", exercise: e });
  for (const c of catalog) {
    if (customized.has(c.id)) continue;
    out.push({ kind: "catalog", exercise: c });
  }
  return out;
}

// ---------- Vídeo do próprio personal ----------

export const MAX_VIDEO_BYTES = 3 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 10;

// Valida o arquivo escolhido antes de enviar. Devolve a mensagem de erro, ou null se ok.
export function videoProblem(file: { type: string; size: number }, durationSeconds: number | null): string | null {
  if (file.type !== "video/mp4") return "Envie um vídeo em MP4.";
  if (file.size > MAX_VIDEO_BYTES) return `O vídeo tem ${(file.size / 1048576).toFixed(1)} MB; o máximo é 3 MB. Grave um trecho mais curto ou em qualidade menor.`;
  if (durationSeconds == null || !Number.isFinite(durationSeconds)) return "Não foi possível ler a duração do vídeo.";
  if (durationSeconds > MAX_VIDEO_SECONDS) return `O vídeo tem ${Math.ceil(durationSeconds)} s; o máximo é ${MAX_VIDEO_SECONDS} s.`;
  return null;
}

// Vídeo que o navegador toca direto (MP4 enviado ou link .mp4), em oposição ao YouTube.
export function isDirectVideo(url: string): boolean {
  try {
    const u = new URL(url, "https://x.invalid");
    return /\.(mp4|webm|mov)$/i.test(u.pathname) || u.pathname.includes("/storage/v1/object/");
  } catch {
    return false;
  }
}
