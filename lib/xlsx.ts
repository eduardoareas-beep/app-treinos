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

export type Sheet = { name: string; rows: string[][] };

/** Lê todas as abas de um .xlsx como matrizes de textos. exceljs é pesado: só carrega quando preciso. */
export async function readSheets(buffer: ArrayBuffer): Promise<Sheet[]> {
  const mod = await import("exceljs");
  // CJS: conforme o empacotador, a API vem em `default` ou direto no módulo
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb.worksheets.map((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(cellText(row.getCell(c).value).replace(/\s+/g, " ").trim());
      if (cells.some((c) => c !== "")) rows.push(cells);
    });
    return { name: ws.name, rows };
  });
}

/** A primeira aba de um .xlsx. */
export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  return (await readSheets(buffer))[0]?.rows ?? [];
}
