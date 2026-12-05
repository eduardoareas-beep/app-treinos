// Leitura e escrita de CSV/TSV sem dependências. Cobre o CSV do Excel
// brasileiro (separador ";", vírgula decimal, acentos em UTF-8 ou Windows-1252)
// e o texto colado direto da planilha (separado por tabulação).

/** Decodifica bytes de um CSV: UTF-8 (com ou sem BOM) ou, se falhar, Windows-1252. */
export function decodeCsvBytes(bytes: Uint8Array): string {
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const body = bytes.subarray(start);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    return new TextDecoder("windows-1252").decode(body);
  }
}

const DELIMITERS = [";", "\t", ","] as const;

/** Escolhe o separador pela primeira linha (fora de aspas). Empate → ";" (padrão do Excel BR). */
export function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ";": 0, "\t": 0, ",": 0 };
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) {
      if (DELIMITERS.some((d) => counts[d] > 0)) break;
    } else if (!inQuotes && ch in counts) counts[ch]++;
  }
  let best = ";";
  let max = 0;
  for (const d of DELIMITERS) {
    if (counts[d] > max) {
      max = counts[d];
      best = d;
    }
  }
  return best;
}

/** Quebra o texto em linhas e células. Aspas duplas escapam o separador, quebras de linha e `""`. */
export function parseDelimited(input: string, delimiter?: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    // descarta linhas totalmente vazias
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") inQuotes = true;
    else if (ch === delim) endCell();
    else if (ch === "\n") endRow();
    else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) endRow();
  return rows;
}

/** Gera CSV com ";" e BOM, no formato que o Excel brasileiro abre sem estragar acentos. */
export function toCsv(rows: string[][], delimiter = ";"): string {
  const esc = (c: string) =>
    c.includes(delimiter) || /["\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c;
  return "﻿" + rows.map((r) => r.map(esc).join(delimiter)).join("\r\n") + "\r\n";
}

/** Baixa um CSV no navegador. */
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
