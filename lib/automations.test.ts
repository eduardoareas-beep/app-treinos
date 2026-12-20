import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RECIPES,
  appliesTo,
  bestRecord,
  dedupeKey,
  firstName,
  isQuietHour,
  limitReason,
  renderMessage,
  repliedRecently,
  sumidoDays,
  validateDays,
  validateMessage,
  varsIn,
} from "@/lib/automations";

// Meio-dia em São Paulo (UTC−3), para não trocar de dia no fuso.
const at = (iso: string, h = 15) => `${iso}T${String(h).padStart(2, "0")}:00:00Z`;

test("receitas prontas são válidas para o próprio gatilho", () => {
  for (const r of RECIPES) assert.equal(validateMessage(r.message, r.trigger), null, r.key);
});

test("variável inexistente ou mensagem vazia impedem ligar a regra", () => {
  assert.match(validateMessage("Oi {nome}, {dias} dias", "vinculou")!, /\{dias\}/);
  assert.match(validateMessage("Parabéns {apelido}", "recorde")!, /\{apelido\}/);
  assert.equal(validateMessage("   ", "vinculou"), "Escreva a mensagem.");
  assert.equal(validateMessage("Oi {nome}", "sem_treinar"), null);
});

test("dias do sumido ficam entre 2 e 30", () => {
  assert.equal(validateDays(5), null);
  assert.notEqual(validateDays(1), null);
  assert.notEqual(validateDays(31), null);
  assert.notEqual(validateDays(2.5), null);
});

test("renderMessage troca as variáveis e limpa as que faltam", () => {
  assert.equal(renderMessage("Oi {nome}! {dias} dias.", { nome: "Ana", dias: "5" }), "Oi Ana! 5 dias.");
  assert.equal(renderMessage("Oi {nome} {personal}", { nome: "Ana" }), "Oi Ana");
  assert.deepEqual(varsIn("{nome} e {nome} e {carga}"), ["nome", "carga"]);
  assert.equal(firstName("  Ana Paula Souza "), "Ana");
});

test("escopo e exclusões", () => {
  assert.equal(appliesTo({ scope: "all", student_ids: [], excluded_ids: [] }, "s1"), true);
  assert.equal(appliesTo({ scope: "all", student_ids: [], excluded_ids: ["s1"] }, "s1"), false);
  assert.equal(appliesTo({ scope: "student", student_ids: ["s2"], excluded_ids: [] }, "s1"), false);
});

test("anti-spam: 1 por dia e 3 por semana", () => {
  const now = new Date(at("2026-12-10"));
  assert.equal(limitReason([], now), null);
  assert.equal(limitReason([at("2026-12-10", 11)], now), "limite diário");
  // ontem conta para a semana, não para o dia
  assert.equal(limitReason([at("2026-12-09")], now), null);
  assert.equal(limitReason([at("2026-12-09"), at("2026-12-08"), at("2026-12-06")], now), "limite semanal");
  // mais de 7 dias atrás não conta
  assert.equal(limitReason([at("2026-12-09"), at("2026-12-08"), at("2026-12-02")], now), null);
});

test("silêncio das 22h às 7h", () => {
  assert.equal(isQuietHour(22), true);
  assert.equal(isQuietHour(6), true);
  assert.equal(isQuietHour(7), false);
  assert.equal(isQuietHour(21), false);
});

test("aluno que falou há menos de 24 h pausa o sumido", () => {
  const now = new Date(at("2026-12-10"));
  assert.equal(repliedRecently(at("2026-12-09", 18), now), true);
  assert.equal(repliedRecently(at("2026-12-09", 14), now), false);
  assert.equal(repliedRecently(null, now), false);
});

test("sumido: dispara ao completar N dias, com folga de 2, e nunca para quem nunca treinou", () => {
  assert.equal(sumidoDays(at("2026-12-05"), "2026-12-10", 5), 5);
  assert.equal(sumidoDays(at("2026-12-06"), "2026-12-10", 5), null);
  assert.equal(sumidoDays(at("2026-12-03"), "2026-12-10", 5), 7);
  assert.equal(sumidoDays(at("2026-12-02"), "2026-12-10", 5), null);
  assert.equal(sumidoDays(null, "2026-12-10", 5), null);
});

test("sumido não repete enquanto o aluno não treinar de novo (chave pelo último treino)", () => {
  // O cron de dois dias seguidos acha o mesmo último treino: mesma chave, um envio só.
  assert.equal(dedupeKey("a1", "s1", "sumido:log9"), dedupeKey("a1", "s1", "sumido:log9"));
  assert.notEqual(dedupeKey("a1", "s1", "sumido:log9"), dedupeKey("a1", "s1", "sumido:log10"));
});

test("recorde: carga acima do melhor anterior; exercício novo não conta", () => {
  const prev = [
    { exercise_id: "e1", exercise_name: "Supino", reps: 8, load_kg: "40.00" },
    { exercise_id: "e1", exercise_name: "Supino", reps: 8, load_kg: "42.50" },
    { exercise_id: null, exercise_name: "Remada", reps: 10, load_kg: 30 },
  ];
  assert.equal(bestRecord([{ exercise_id: "e1", exercise_name: "Supino", reps: 6, load_kg: 42.5 }], prev), null);
  assert.deepEqual(bestRecord([{ exercise_id: "e1", exercise_name: "Supino", reps: 6, load_kg: 45 }], prev), {
    exercise: "Supino",
    load: 45,
    prev: 42.5,
  });
  assert.equal(bestRecord([{ exercise_id: "e9", exercise_name: "Agachamento", reps: 6, load_kg: 80 }], prev), null);
  // com vários recordes, o de maior ganho percentual (remada +33% > supino +6%)
  assert.equal(
    bestRecord(
      [
        { exercise_id: "e1", exercise_name: "Supino", reps: 6, load_kg: 45 },
        { exercise_id: null, exercise_name: "remada", reps: 8, load_kg: 40 },
      ],
      prev,
    )?.exercise,
    "remada",
  );
  // série não feita não conta
  assert.equal(bestRecord([{ exercise_id: "e1", exercise_name: "Supino", reps: 6, load_kg: 50, done: false }], prev), null);
});
