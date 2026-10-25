import type { CellValue } from "exceljs";

function cellText(v: CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v && v.text != null) return cellText(v.text as CellValue); // hiperlink (e-mail clicável)
    if ("result" in v && v.result != null) return cellText(v.result as CellValue); // fórmula
    if ("error" in v) return "";
  }
  return String(v);
}

/** Lê a primeira aba de um .xlsx como matriz de textos. exceljs é pesado: só carrega quando preciso. */
export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const mod = await import("exceljs");
  // CJS: conforme o empacotador, a API vem em `default` ou direto no módulo
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let c = 1; c <= row.cellCount; c++) cells.push(cellText(row.getCell(c).value).trim());
    if (cells.some((c) => c !== "")) rows.push(cells);
  });
  return rows;
}
