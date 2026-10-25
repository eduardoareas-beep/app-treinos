import { normalizeName } from "@/lib/progress";
import type { Exercise, WorkoutItem } from "@/lib/types";

// Troca de exercício pelo aluno durante o treino (docs/specs-troca-exercicio.md).
// Arquivo sem dependências de servidor: usado pela tela do aluno e pela rota de IA.

export type SwapReason = "ocupado" | "sem_equipamento" | "desconforto";

export const SWAP_REASONS: Record<SwapReason, string> = {
  ocupado: "Equipamento ocupado",
  sem_equipamento: "Não tem na academia",
  desconforto: "Desconforto",
};

export type LibraryExercise = Pick<
  Exercise,
  "id" | "name" | "muscle_group" | "image_url" | "image2_url" | "media_url"
>;

// Troca aplicada a um item da ficha, só neste treino.
export type Swap = {
  exercise: LibraryExercise;
  reason: SwapReason;
  source: "ia" | "lista";
};

const RELATED: Record<string, string[]> = {
  Pernas: ["Glúteos"],
  Glúteos: ["Pernas"],
};
const MIN_SAME_GROUP = 3;

const STOP = new Set(["com", "de", "da", "do", "na", "no", "em", "e", "a", "o", "para", "maquina"]);
const terms = (s: string) => normalizeName(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t));

// Grupo do item: o da ficha ou, se vazio, o do exercício da biblioteca ligado a ele.
export function groupOf(item: Pick<WorkoutItem, "muscle_group" | "exercise_id">, library: LibraryExercise[]) {
  return item.muscle_group ?? library.find((e) => e.id === item.exercise_id)?.muscle_group ?? null;
}

// Opções de troca vindas da biblioteca, sem IA (funciona offline).
export function swapCandidates(
  item: Pick<WorkoutItem, "id" | "name" | "muscle_group" | "exercise_id">,
  library: LibraryExercise[],
  dayItems: Pick<WorkoutItem, "id" | "name" | "exercise_id">[],
): LibraryExercise[] {
  const group = groupOf(item, library);
  if (!group) return [];

  const takenIds = new Set(dayItems.map((i) => i.exercise_id).filter(Boolean) as string[]);
  const takenNames = new Set(dayItems.map((i) => normalizeName(i.name)));
  const available = library.filter(
    (e) => e.id !== item.exercise_id && !takenIds.has(e.id) && !takenNames.has(normalizeName(e.name)),
  );

  let pool = available.filter((e) => e.muscle_group === group);
  if (pool.length < MIN_SAME_GROUP && RELATED[group]) {
    pool = [...pool, ...available.filter((e) => e.muscle_group && RELATED[group].includes(e.muscle_group))];
  }

  const want = new Set(terms(item.name));
  const shared = (e: LibraryExercise) => terms(e.name).filter((t) => want.has(t)).length;
  const sameGroup = (e: LibraryExercise) => (e.muscle_group === group ? 1 : 0);
  return [...pool].sort(
    (a, b) => sameGroup(b) - sameGroup(a) || shared(b) - shared(a) || a.name.localeCompare(b.name, "pt-BR"),
  );
}

// Item como será exibido e registrado com a troca aplicada.
export function applySwap<T extends WorkoutItem>(item: T, swap: Swap | undefined): T {
  if (!swap) return item;
  const e = swap.exercise;
  return {
    ...item,
    exercise_id: e.id,
    name: e.name,
    muscle_group: e.muscle_group ?? item.muscle_group,
    image_url: e.image_url,
    image2_url: e.image2_url,
    media_url: e.media_url,
    load: null, // a carga-alvo era do exercício original
    notes: null,
  };
}

// Trocas registradas no detail dos treinos, agrupadas pelo exercício original.
export function summarizeSwaps(
  details: ({ name: string; swapped_from?: string | null; swap_reason?: SwapReason | null } | null | undefined)[],
) {
  const byOriginal = new Map<string, { original: string; count: number; reasons: Partial<Record<SwapReason, number>>; to: Set<string> }>();
  for (const d of details) {
    if (!d?.swapped_from) continue;
    const key = normalizeName(d.swapped_from);
    const entry = byOriginal.get(key) ?? { original: d.swapped_from, count: 0, reasons: {}, to: new Set<string>() };
    entry.count++;
    if (d.swap_reason) entry.reasons[d.swap_reason] = (entry.reasons[d.swap_reason] ?? 0) + 1;
    entry.to.add(d.name);
    byOriginal.set(key, entry);
  }
  return Array.from(byOriginal.values())
    .map((e) => ({ ...e, to: Array.from(e.to) }))
    .sort((a, b) => b.count - a.count || a.original.localeCompare(b.original, "pt-BR"));
}
