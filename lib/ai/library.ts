import { normalizeName } from "@/lib/progress";
import type { Exercise } from "@/lib/types";
import type { DraftWorkout } from "@/lib/ai/workoutSchema";

// Lista compacta da biblioteca para o prompt: "id | nome | grupo".
export function libraryForPrompt(library: Pick<Exercise, "id" | "name" | "muscle_group">[]) {
  if (library.length === 0) return "(biblioteca vazia)";
  return [...library]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => `${e.id} | ${e.name} | ${e.muscle_group ?? "-"}`)
    .join("\n");
}

const STOP = new Set(["com", "de", "da", "do", "na", "no", "em", "e", "a", "o"]);
const tokens = (s: string) => normalizeName(s).split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t));

// Garante que exercise_id aponte para um exercício real do personal. Se a IA
// não ligou (ou ligou errado), tenta casar pelo nome; senão fica null ("novo").
export function linkToLibrary<T extends DraftWorkout>(
  workout: T,
  library: Pick<Exercise, "id" | "name" | "muscle_group">[],
): T {
  const byId = new Map(library.map((e) => [e.id, e]));
  const byName = new Map(library.map((e) => [normalizeName(e.name), e]));

  const findByName = (name: string) => {
    const exact = byName.get(normalizeName(name));
    if (exact) return exact;
    // Todos os termos do nome da IA presentes no nome da biblioteca (ou vice-versa)
    const want = tokens(name);
    if (want.length === 0) return undefined;
    return library.find((e) => {
      const have = tokens(e.name);
      return want.every((t) => have.includes(t)) || (have.length > 1 && have.every((t) => want.includes(t)));
    });
  };

  return {
    ...workout,
    days: workout.days.map((d) => ({
      ...d,
      items: d.items.map((it) => {
        const match = (it.exercise_id && byId.get(it.exercise_id)) || findByName(it.name);
        return match
          ? { ...it, exercise_id: match.id, name: match.name, muscle_group: (match.muscle_group as typeof it.muscle_group) ?? it.muscle_group }
          : { ...it, exercise_id: null };
      }),
    })),
  };
}
