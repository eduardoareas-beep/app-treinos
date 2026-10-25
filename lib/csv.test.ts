import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeCsvBytes, detectDelimiter, parseDelimited, toCsv } from "@/lib/csv";

test("CSV do Excel brasileiro: ponto e vírgula, acentos e BOM", () => {
  const text = "﻿nome;e-mail;objetivo\r\nJoão Antônio;joao@x.com;Emagrecimento\r\nAna;ana@x.com;Força\r\n";
  const rows = parseDelimited(text);
  assert.deepEqual(rows, [
    ["nome", "e-mail", "objetivo"],
    ["João Antônio", "joao@x.com", "Emagrecimento"],
    ["Ana", "ana@x.com", "Força"],
  ]);
});

test("detecta separador: ; , e tabulação (colar da planilha)", () => {
  assert.equal(detectDelimiter("a;b;c\n1;2;3"), ";");
  assert.equal(detectDelimiter("a,b,c\n1,2,3"), ",");
  assert.equal(detectDelimiter("a\tb\tc\n1\t2\t3"), "\t");
  assert.equal(detectDelimiter("só uma coluna"), ";");
});

test("aspas protegem separador, quebra de linha e aspas duplas", () => {
  const rows = parseDelimited('nome;obs\n"Silva; José";"disse ""oi""\nlinha 2"\n');
  assert.deepEqual(rows, [
    ["nome", "obs"],
    ["Silva; José", 'disse "oi"\nlinha 2'],
  ]);
});

test("ignora linhas em branco e aceita arquivo sem quebra final", () => {
  assert.deepEqual(parseDelimited("a;b\n\n;\n1;2"), [["a", "b"], ["1", "2"]]);
});

test("decodifica UTF-8 e cai para Windows-1252 (CSV 'ANSI' do Excel)", () => {
  const utf8 = new TextEncoder().encode("João;Ação");
  assert.equal(decodeCsvBytes(utf8), "João;Ação");
  // "João;Ação" em Windows-1252: ã = 0xE3, ç = 0xE7
  const ansi = Uint8Array.from([0x4a, 0x6f, 0xe3, 0x6f, 0x3b, 0x41, 0xe7, 0xe3, 0x6f]);
  assert.equal(decodeCsvBytes(ansi), "João;Ação");
  const withBom = Uint8Array.from([0xef, 0xbb, 0xbf, ...Array.from(utf8)]);
  assert.equal(decodeCsvBytes(withBom), "João;Ação");
});

test("toCsv escapa e volta igual no parse", () => {
  const rows = [["nome", "obs"], ["Silva; José", 'disse "oi"']];
  const csv = toCsv(rows);
  assert.ok(csv.startsWith("﻿"));
  assert.deepEqual(parseDelimited(csv), rows);
});
