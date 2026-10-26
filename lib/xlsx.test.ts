import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { parseXlsx } from "@/lib/xlsx";
import { buildRows, suggestMapping } from "@/lib/importAlunos";

test("lê a primeira aba do XLSX: acentos, hiperlink de e-mail e telefone numérico", async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Alunos");
  ws.addRow(["Nome", "E-mail", "Celular", "Objetivo"]);
  ws.addRow(["José Ângelo", { text: "jose@x.com", hyperlink: "mailto:jose@x.com" }, 11987654321, "Saúde"]);
  ws.addRow([]);
  ws.addRow(["Lúcia", "", "", "Força"]);
  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;

  const table = await parseXlsx(buf);
  const r = buildRows(table, suggestMapping(table[0]));
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.rows.length, 2);
    assert.equal(r.rows[0].full_name, "José Ângelo");
    assert.equal(r.rows[0].email, "jose@x.com");
    assert.equal(r.rows[0].phone, "(11) 98765-4321");
    assert.equal(r.rows[1].goal, "Força");
  }
});
