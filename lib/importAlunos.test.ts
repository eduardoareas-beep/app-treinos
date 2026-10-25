import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRows,
  classifyRows,
  MAX_IMPORT_ROWS,
  planImport,
  problemsCsv,
  resultText,
  suggestMapping,
  summarize,
  templateCsv,
  type ParsedRow,
} from "@/lib/importAlunos";
import { parseDelimited } from "@/lib/csv";
import { parsePhone, whatsappNumber } from "@/lib/phone";

const FULL = { full_name: 0, email: 1, phone: 2, goal: 3, notes: 4 };

test("sugere o mapeamento pelo cabeçalho, com acentos e variações", () => {
  assert.deepEqual(suggestMapping(["Nome completo", "E-mail", "Celular", "Objetivo", "Observações"]), FULL);
  assert.deepEqual(suggestMapping(["Aluno", "Mail", "WhatsApp", "Meta", "Obs."]), FULL);
  const m = suggestMapping(["X", "Nome"]);
  assert.equal(m.full_name, 1);
  assert.equal(m.email, null);
});

test("o modelo para baixar é lido de volta com o mapeamento automático", () => {
  const table = parseDelimited(templateCsv());
  assert.deepEqual(suggestMapping(table[0]), FULL);
  const r = buildRows(table, suggestMapping(table[0]));
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.rows.length, 2);
    assert.ok(r.rows.every((x) => x.errors.length === 0));
  }
});

test("telefone brasileiro: formata, aceita +55 e rejeita curtos", () => {
  assert.deepEqual(parsePhone("11999990001"), { valid: true, digits: "11999990001", display: "(11) 99999-0001" });
  assert.equal(parsePhone("+55 (21) 98888-0002").digits, "21988880002");
  assert.equal(parsePhone("(11) 3333-4444").display, "(11) 3333-4444");
  assert.equal(parsePhone("99999-0001").valid, false);
  assert.equal(whatsappNumber("(11) 99999-0001"), "5511999990001");
  assert.equal(whatsappNumber("123"), null);
});

function rowsOf(lines: string[]): ParsedRow[] {
  const table = parseDelimited(["nome;email;telefone", ...lines].join("\n"));
  const r = buildRows(table, suggestMapping(table[0]));
  assert.ok(r.ok);
  return r.ok ? r.rows : [];
}

test("valida linha a linha: nome obrigatório, e-mail e telefone válidos", () => {
  const rows = rowsOf(["Ana;ana@x.com;11999990001", ";b@x.com;", "Caio;caio-sem-arroba;", "Duda;;123"]);
  assert.deepEqual(rows.map((r) => r.errors), [
    [],
    ["Nome obrigatório"],
    ["E-mail inválido"],
    ["Telefone inválido"],
  ]);
  assert.equal(rows[0].line, 2); // número da linha na planilha (cabeçalho = 1)
  assert.equal(rows[3].line, 5);
});

test("duplicados: no arquivo (e-mail, telefone) e contra os já cadastrados", () => {
  const rows = rowsOf([
    "Ana;ANA@x.com;11999990001",
    "Ana de novo;ana@x.com;", // mesmo e-mail (case-insensitive)
    "Bia;;(21) 98888-0002",
    "Bia 2;;21988880002", // mesmo telefone, outra formatação
    "Caio;caio@x.com;11977770003", // já cadastrado por e-mail
    "Duda;;11966660004", // já cadastrada por telefone
    "Eva;eva@x.com;",
  ]);
  const out = classifyRows(rows, [
    { id: "e1", full_name: "Caio Souza", email: "Caio@x.com", phone: null },
    { id: "e2", full_name: "Duda", email: null, phone: "(11) 96666-0004" },
  ]);
  assert.deepEqual(
    out.map((r) => r.status),
    ["novo", "duplicado_arquivo", "novo", "duplicado_arquivo", "duplicado_existente", "duplicado_existente", "novo"],
  );
  assert.equal(out[1].firstLine, 2);
  assert.equal(out[4].existingId, "e1");
  assert.equal(out[4].matchedBy, "email");
  assert.equal(out[5].matchedBy, "telefone");
});

test("sem e-mail nem telefone, o nome identifica o duplicado (reimportar não duplica)", () => {
  const rows = rowsOf(["José da Silva;;", "jose da silva;;", "Maria;;"]);
  const out = classifyRows(rows, [{ id: "e1", full_name: "José da Silva", email: "j@x.com", phone: null }]);
  assert.equal(out[0].status, "duplicado_existente");
  assert.equal(out[0].matchedBy, "nome");
  assert.equal(out[1].status, "duplicado_arquivo");
  assert.equal(out[2].status, "novo");
});

test("reimportar o mesmo arquivo não cria ninguém", () => {
  const lines = ["Ana;ana@x.com;11999990001", "Bia;;21988880002", "Caio;;"];
  const first = classifyRows(rowsOf(lines), []);
  assert.equal(planImport(first, "pular").inserts.length, 3);
  const existing = first.map((r, i) => ({ id: `n${i}`, full_name: r.full_name, email: r.email, phone: r.phone }));
  const second = classifyRows(rowsOf(lines), existing);
  assert.equal(planImport(second, "pular").inserts.length, 0);
  assert.equal(planImport(second, "atualizar").inserts.length, 0);
});

test("200 linhas, 5 duplicados e 3 erros: pré-visualização e resultado certos", () => {
  const lines: string[] = [];
  for (let i = 0; i < 192; i++) lines.push(`Aluno ${i};aluno${i}@x.com;`);
  for (let i = 0; i < 5; i++) lines.push(`Repetido ${i};aluno${i}@x.com;`);
  lines.push(";sem-nome@x.com;", "Mau;mau-email;", "Fone;;12");
  const out = classifyRows(rowsOf(lines), []);
  const s = summarize(out);
  assert.deepEqual(
    { total: s.total, novos: s.novos, duplicados: s.duplicados, erros: s.erros },
    { total: 200, novos: 192, duplicados: 5, erros: 3 },
  );
  const plan = planImport(out, "pular");
  assert.equal(resultText({ imported: plan.inserts.length, updated: 0, duplicates: plan.skipped.length, errors: plan.errors.length }),
    "192 importados, 5 duplicados, 3 com erro");
});

test("modo atualizar: só duplicados já cadastrados, só campos preenchidos", () => {
  const rows = rowsOf(["Caio Novo Nome;caio@x.com;", "Caio;caio@x.com;"]);
  const out = classifyRows(rows, [{ id: "e1", full_name: "Caio", email: "caio@x.com", phone: "(11) 97777-0003" }]);
  const plan = planImport(out, "atualizar");
  assert.equal(plan.updates.length, 1);
  assert.deepEqual(plan.updates[0], { id: "e1", line: 2, patch: { full_name: "Caio Novo Nome", email: "caio@x.com" } });
  assert.equal(plan.skipped.length, 1); // o repetido no arquivo
});

test("limite de 500 linhas", () => {
  const lines = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `A${i};a${i}@x.com;`);
  const table = parseDelimited(["nome;email;telefone", ...lines].join("\n"));
  const r = buildRows(table, suggestMapping(table[0]));
  assert.equal(r.ok, false);
  const ok = buildRows(table.slice(0, MAX_IMPORT_ROWS + 1), suggestMapping(table[0]));
  assert.ok(ok.ok);
});

test("planilha sem dados devolve erro claro; linhas em branco são ignoradas", () => {
  const r = buildRows([["nome", "email"], ["", ""]], { full_name: 0, email: 1, phone: null, goal: null, notes: null });
  assert.equal(r.ok, false);
});

test("lista de problemas em CSV inclui erros e duplicados com o motivo", () => {
  const out = classifyRows(rowsOf(["Ana;ana@x.com;", "Ana;ana@x.com;", ";x@x.com;"]), []);
  const csv = problemsCsv(out);
  const table = parseDelimited(csv);
  assert.equal(table.length, 3); // cabeçalho + duplicado + erro
  assert.equal(table[1][1], "Repetido na planilha (email)");
  assert.equal(table[2][1], "Nome obrigatório");
});

test("CSV brasileiro de ponta a ponta (; e acentos)", () => {
  const csv = "﻿Nome;E-mail;Telefone;Objetivo\r\nJosé Ângelo;jose@x.com;(11) 98765-4321;Hipertrofia\r\nLúcia;;;Saúde\r\n";
  const table = parseDelimited(csv);
  const r = buildRows(table, suggestMapping(table[0]));
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.rows[0].full_name, "José Ângelo");
    assert.equal(r.rows[0].phone, "(11) 98765-4321");
    assert.equal(r.rows[1].goal, "Saúde");
  }
});
