import { test } from "node:test";
import assert from "node:assert/strict";
import { applySwap, groupOf, summarizeSwaps, swapCandidates, type LibraryExercise } from "@/lib/swap";
import type { WorkoutItem } from "@/lib/types";

const ex = (id: string, name: string, muscle_group: string | null): LibraryExercise => ({
  id,
  name,
  muscle_group,
  image_url: `${id}.jpg`,
  image2_url: null,
  media_url: null,
});

const library = [
  ex("e1", "Supino reto com barra", "Peito"),
  ex("e2", "Supino inclinado com halteres", "Peito"),
  ex("e3", "Crucifixo", "Peito"),
  ex("e4", "Crossover", "Peito"),
  ex("e5", "Flexão de braço", "Peito"),
  ex("l1", "Leg press 45", "Pernas"),
  ex("l2", "Agachamento hack", "Pernas"),
  ex("g1", "Elevação pélvica", "Glúteos"),
  ex("g2", "Abdução na máquina", "Glúteos"),
  ex("b1", "Rosca direta", "Bíceps"),
];

function item(extra: Partial<WorkoutItem>): WorkoutItem {
  return {
    id: "i1",
    day_id: "d1",
    exercise_id: null,
    name: "",
    muscle_group: null,
    image_url: null,
    image2_url: null,
    media_url: null,
    sets: "3",
    reps: "10",
    load: "40 kg",
    rest_seconds: 60,
    notes: "Pegada aberta",
    order_index: 0,
    kind: "strength",
    config: {},
    progression: { type: "double" },
    created_at: "2026-01-01T00:00:00Z",
    ...extra,
  };
}

test("mesmo grupo, sem o próprio exercício nem os outros do dia; termos em comum primeiro", () => {
  const supino = item({ id: "i1", exercise_id: "e1", name: "Supino reto com barra", muscle_group: "Peito" });
  const day = [supino, item({ id: "i2", exercise_id: "e4", name: "Crossover" })];
  const ids = swapCandidates(supino, library, day).map((e) => e.id);
  assert.deepEqual(ids, ["e2", "e3", "e5"]); // supino inclinado primeiro; crossover já está no dia
});

test("grupo vem da biblioteca quando o item não tem grupo", () => {
  const it = item({ exercise_id: "b1", name: "Rosca direta", muscle_group: null });
  assert.equal(groupOf(it, library), "Bíceps");
  assert.deepEqual(swapCandidates(it, library, [it]), []); // não há outro de bíceps
});

test("item sem grupo e sem ligação com a biblioteca: nenhuma opção", () => {
  assert.deepEqual(swapCandidates(item({ name: "Exercício novo" }), library, []), []);
});

test("pernas com poucas opções inclui glúteos, depois das de pernas", () => {
  const leg = item({ exercise_id: "l1", name: "Leg press 45", muscle_group: "Pernas" });
  const ids = swapCandidates(leg, library, [leg]).map((e) => e.id);
  assert.deepEqual(ids, ["l2", "g2", "g1"]);
});

test("item da ficha sem exercise_id: exclui pelo nome", () => {
  const it = item({ name: "Crucifixo", muscle_group: "Peito" });
  assert.ok(!swapCandidates(it, library, [it]).some((e) => e.id === "e3"));
});

test("applySwap troca exercício e mídia, limpa carga-alvo e observação", () => {
  const original = item({ exercise_id: "l1", name: "Leg press 45", muscle_group: "Pernas" });
  const swapped = applySwap(original, { exercise: library[6], reason: "ocupado", source: "lista" });
  assert.equal(swapped.exercise_id, "l2");
  assert.equal(swapped.name, "Agachamento hack");
  assert.equal(swapped.image_url, "l2.jpg");
  assert.equal(swapped.load, null);
  assert.equal(swapped.notes, null);
  assert.equal(swapped.sets, "3");
  assert.equal(swapped.id, original.id);
  assert.equal(applySwap(original, undefined), original);
});

test("resumo das trocas por exercício original", () => {
  const out = summarizeSwaps([
    { name: "Agachamento hack", swapped_from: "Leg press 45", swap_reason: "ocupado" },
    { name: "Agachamento hack", swapped_from: "Leg Press 45", swap_reason: "ocupado" },
    { name: "Elevação pélvica", swapped_from: "Leg press 45", swap_reason: "desconforto" },
    { name: "Crucifixo", swapped_from: "Crossover", swap_reason: "sem_equipamento" },
    { name: "Rosca direta" },
    null,
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].original, "Leg press 45");
  assert.equal(out[0].count, 3);
  assert.deepEqual(out[0].reasons, { ocupado: 2, desconforto: 1 });
  assert.deepEqual(out[0].to.sort(), ["Agachamento hack", "Elevação pélvica"]);
});
