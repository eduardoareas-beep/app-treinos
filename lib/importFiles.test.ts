import { test } from "node:test";
import assert from "node:assert/strict";
import { STUDENT_IMPORT, WORKOUT_IMPORT, acceptAttr, fileExt, rejectReason } from "@/lib/importFiles";

test("extensão em minúsculas, vazia sem ponto", () => {
  assert.equal(fileExt("Ficha.PDF"), "pdf");
  assert.equal(fileExt("semextensao"), "");
});

test("rejectReason: tamanho, formato antigo e aceito", () => {
  assert.equal(rejectReason(WORKOUT_IMPORT, "a.jpg", 1), null);
  assert.match(rejectReason(WORKOUT_IMPORT, "a.jpg", WORKOUT_IMPORT.maxBytes + 1)!, /10 MB/);
  assert.match(rejectReason(STUDENT_IMPORT, "a.csv", STUDENT_IMPORT.maxBytes + 1)!, /5 MB/);
  assert.match(rejectReason(STUDENT_IMPORT, "a.xls", 1)!, /\.xlsx/);
  assert.match(rejectReason(WORKOUT_IMPORT, "a.heic", 1)!, /HEIC/);
  assert.match(rejectReason(STUDENT_IMPORT, "a.pdf", 1)!, /CSV, XLSX, TXT/);
});

test("accept lista as extensões aceitas", () => {
  assert.equal(acceptAttr(STUDENT_IMPORT), ".csv,.xlsx,.txt");
});
