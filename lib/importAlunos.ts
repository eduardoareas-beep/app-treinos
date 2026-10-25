import { parsePhone } from "@/lib/phone";
import { toCsv } from "@/lib/csv";

// Importar alunos de planilha: mapeamento de colunas, validação, duplicados e
// plano de gravação. Tudo puro; a tela só chama e mostra.

export const MAX_IMPORT_ROWS = 500;

export type FieldKey = "full_name" | "email" | "phone" | "goal" | "notes";

export const FIELDS: { key: FieldKey; label: string; required?: boolean; aliases: string[] }[] = [
  { key: "full_name", label: "Nome", required: true, aliases: ["nome", "nomecompleto", "aluno", "cliente", "name"] },
  { key: "email", label: "E-mail", aliases: ["email", "mail", "correioeletronico"] },
  { key: "phone", label: "Telefone", aliases: ["telefone", "celular", "whatsapp", "whats", "fone", "tel", "phone"] },
  { key: "goal", label: "Objetivo", aliases: ["objetivo", "meta", "goal"] },
  { key: "notes", label: "Observações", aliases: ["observacoes", "observacao", "obs", "notas", "anotacoes"] },
];

export const TEMPLATE_HEADERS = ["nome", "e-mail", "telefone", "objetivo", "observações"];

export function templateCsv(): string {
  return toCsv([
    TEMPLATE_HEADERS,
    ["Maria Souza", "maria@exemplo.com", "(11) 99999-0001", "Hipertrofia", "Lesão antiga no joelho"],
    ["João Lima", "", "(21) 98888-0002", "Emagrecimento", ""],
  ]);
}

export type Mapping = Record<FieldKey, number | null>;

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Sugere a coluna de cada campo pelo nome do cabeçalho; cada coluna serve a um campo só. */
export function suggestMapping(headers: string[]): Mapping {
  const normalized = headers.map(norm);
  const mapping: Mapping = { full_name: null, email: null, phone: null, goal: null, notes: null };
  const used = new Set<number>();

  const take = (key: FieldKey, match: (h: string, alias: string) => boolean, aliases: string[]) => {
    if (mapping[key] != null) return;
    const idx = normalized.findIndex((h, i) => !used.has(i) && h !== "" && aliases.some((a) => match(h, a)));
    if (idx >= 0) {
      mapping[key] = idx;
      used.add(idx);
    }
  };
  // primeiro os nomes exatos, depois os que apenas contêm o termo
  for (const f of FIELDS) take(f.key, (h, a) => h === a, f.aliases);
  for (const f of FIELDS) take(f.key, (h, a) => a.length >= 3 && h.includes(a), f.aliases);
  return mapping;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(s: string): { value: string | null; valid: boolean } {
  const v = s.trim().toLowerCase();
  if (!v) return { value: null, valid: true };
  return { value: v, valid: EMAIL_RE.test(v) };
}

export type ParsedRow = {
  /** Linha na planilha (cabeçalho = 1), para o personal achar o erro. */
  line: number;
  full_name: string;
  email: string | null;
  phone: string | null; // formatado
  phoneKey: string | null; // só dígitos, para duplicados
  goal: string | null;
  notes: string | null;
  errors: string[];
};

export type BuildResult =
  | { ok: true; rows: ParsedRow[] }
  | { ok: false; error: string };

export function buildRows(table: string[][], mapping: Mapping, hasHeader = true): BuildResult {
  const body = hasHeader ? table.slice(1) : table;
  const offset = hasHeader ? 2 : 1;
  const get = (cells: string[], key: FieldKey) => {
    const i = mapping[key];
    return i == null ? "" : (cells[i] ?? "").trim();
  };

  const rows: ParsedRow[] = [];
  body.forEach((cells, idx) => {
    const raw = {
      full_name: get(cells, "full_name"),
      email: get(cells, "email"),
      phone: get(cells, "phone"),
      goal: get(cells, "goal"),
      notes: get(cells, "notes"),
    };
    if (Object.values(raw).every((v) => v === "")) return; // linha em branco

    const errors: string[] = [];
    if (!raw.full_name) errors.push("Nome obrigatório");
    const email = normalizeEmail(raw.email);
    if (!email.valid) errors.push("E-mail inválido");
    const phone = raw.phone ? parsePhone(raw.phone) : null;
    if (phone && !phone.valid) errors.push("Telefone inválido");

    rows.push({
      line: idx + offset,
      full_name: raw.full_name.replace(/\s+/g, " "),
      email: email.value,
      phone: phone ? phone.display : null,
      phoneKey: phone?.valid ? phone.digits : null,
      goal: raw.goal || null,
      notes: raw.notes || null,
      errors,
    });
  });

  if (rows.length === 0) return { ok: false, error: "Não encontramos nenhuma linha com dados." };
  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `A planilha tem ${rows.length} linhas e o limite é ${MAX_IMPORT_ROWS} por importação. Divida o arquivo em partes.`,
    };
  }
  return { ok: true, rows };
}

// ---------- duplicados ----------

export type ExistingStudent = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
};

export type RowStatus = "novo" | "erro" | "duplicado_arquivo" | "duplicado_existente";

export type ClassifiedRow = ParsedRow & {
  status: RowStatus;
  /** Aluno já cadastrado que casou (status duplicado_existente). */
  existingId?: string;
  /** Linha anterior da planilha que casou (status duplicado_arquivo). */
  firstLine?: number;
  /** Por que casou: e-mail, telefone ou, sem ambos, nome. */
  matchedBy?: "email" | "telefone" | "nome";
};

const nameKey = (s: string) => norm(s);

class Index<T> {
  email = new Map<string, T>();
  phone = new Map<string, T>();
  name = new Map<string, T>();

  find(r: { email: string | null; phoneKey: string | null; full_name: string }): { hit: T; by: "email" | "telefone" | "nome" } | null {
    if (r.email && this.email.has(r.email)) return { hit: this.email.get(r.email)!, by: "email" };
    if (r.phoneKey && this.phone.has(r.phoneKey)) return { hit: this.phone.get(r.phoneKey)!, by: "telefone" };
    // sem e-mail nem telefone, o nome é o único jeito de reconhecer a pessoa
    if (!r.email && !r.phoneKey && this.name.has(nameKey(r.full_name))) {
      return { hit: this.name.get(nameKey(r.full_name))!, by: "nome" };
    }
    return null;
  }

  add(r: { email: string | null; phoneKey: string | null; full_name: string }, v: T) {
    if (r.email && !this.email.has(r.email)) this.email.set(r.email, v);
    if (r.phoneKey && !this.phone.has(r.phoneKey)) this.phone.set(r.phoneKey, v);
    if (!this.name.has(nameKey(r.full_name))) this.name.set(nameKey(r.full_name), v);
  }
}

/** Marca cada linha como nova, com erro ou duplicada (no arquivo ou nos alunos já cadastrados). */
export function classifyRows(rows: ParsedRow[], existing: ExistingStudent[]): ClassifiedRow[] {
  const known = new Index<string>();
  for (const e of existing) {
    const p = e.phone ? parsePhone(e.phone) : null;
    known.add(
      { email: e.email ? e.email.trim().toLowerCase() : null, phoneKey: p?.valid ? p.digits : null, full_name: e.full_name },
      e.id,
    );
  }
  const seen = new Index<number>();
  return rows.map((r): ClassifiedRow => {
    if (r.errors.length) return { ...r, status: "erro" };
    const inFile = seen.find(r);
    if (inFile) return { ...r, status: "duplicado_arquivo", firstLine: inFile.hit, matchedBy: inFile.by };
    seen.add(r, r.line);
    const inDb = known.find(r);
    if (inDb) return { ...r, status: "duplicado_existente", existingId: inDb.hit, matchedBy: inDb.by };
    return { ...r, status: "novo" };
  });
}

export type DuplicateMode = "pular" | "atualizar";

export type ImportPlan = {
  inserts: ClassifiedRow[];
  updates: { id: string; line: number; patch: Partial<Pick<ParsedRow, "full_name" | "email" | "phone" | "goal" | "notes">> }[];
  skipped: ClassifiedRow[]; // duplicados que não serão gravados
  errors: ClassifiedRow[];
};

/** O que gravar. Em "atualizar", só os duplicados de alunos já cadastrados são atualizados (campos preenchidos). */
export function planImport(rows: ClassifiedRow[], mode: DuplicateMode): ImportPlan {
  const plan: ImportPlan = { inserts: [], updates: [], skipped: [], errors: [] };
  for (const r of rows) {
    if (r.status === "novo") plan.inserts.push(r);
    else if (r.status === "erro") plan.errors.push(r);
    else if (r.status === "duplicado_existente" && mode === "atualizar" && r.existingId) {
      const patch: ImportPlan["updates"][number]["patch"] = {};
      if (r.matchedBy !== "nome") patch.full_name = r.full_name;
      if (r.email) patch.email = r.email;
      if (r.phone) patch.phone = r.phone;
      if (r.goal) patch.goal = r.goal;
      if (r.notes) patch.notes = r.notes;
      plan.updates.push({ id: r.existingId, line: r.line, patch });
    } else plan.skipped.push(r);
  }
  return plan;
}

export function summarize(rows: ClassifiedRow[]) {
  const count = (s: RowStatus) => rows.filter((r) => r.status === s).length;
  return {
    total: rows.length,
    novos: count("novo"),
    erros: count("erro"),
    duplicadosArquivo: count("duplicado_arquivo"),
    duplicadosExistentes: count("duplicado_existente"),
    duplicados: count("duplicado_arquivo") + count("duplicado_existente"),
  };
}

export function resultText(r: { imported: number; updated: number; duplicates: number; errors: number }): string {
  const parts = [`${r.imported} ${r.imported === 1 ? "importado" : "importados"}`];
  if (r.updated) parts.push(`${r.updated} ${r.updated === 1 ? "atualizado" : "atualizados"}`);
  parts.push(`${r.duplicates} ${r.duplicates === 1 ? "duplicado" : "duplicados"}`);
  parts.push(`${r.errors} com erro`);
  return parts.join(", ");
}

const MOTIVO: Record<RowStatus, string> = {
  novo: "",
  erro: "",
  duplicado_arquivo: "Repetido na planilha",
  duplicado_existente: "Já cadastrado",
};

/** CSV para baixar com as linhas que não entraram (erros e duplicados) e o motivo de cada uma. */
export function problemsCsv(rows: ClassifiedRow[]): string {
  const out: string[][] = [["linha", "motivo", "nome", "e-mail", "telefone", "objetivo", "observações"]];
  for (const r of rows) {
    if (r.status === "novo") continue;
    const why =
      r.status === "erro"
        ? r.errors.join("; ")
        : `${MOTIVO[r.status]}${r.matchedBy ? ` (${r.matchedBy})` : ""}`;
    out.push([String(r.line), why, r.full_name, r.email ?? "", r.phone ?? "", r.goal ?? "", r.notes ?? ""]);
  }
  return toCsv(out);
}
