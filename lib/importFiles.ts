// Arquivos que o personal envia para importar: fichas (IA) e alunos (planilha).
// O navegador e o servidor leem as mesmas regras daqui.

const MB = 1024 * 1024;

export type ImportKind = {
  exts: readonly string[];
  maxBytes: number;
};

export const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"] as const;

export const WORKOUT_IMPORT = {
  exts: [...IMAGE_EXTS, "pdf", "xlsx", "csv"],
  maxBytes: 10 * MB,
  maxFiles: 10,
  retentionDays: 7,
} as const satisfies ImportKind & { maxFiles: number; retentionDays: number };

export const STUDENT_IMPORT = {
  exts: ["csv", "xlsx", "txt"],
  maxBytes: 5 * MB,
} as const satisfies ImportKind;

export function fileExt(name: string): string {
  return name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
}

/** Valor do atributo `accept` do input de arquivo. */
export function acceptAttr(kind: ImportKind): string {
  return kind.exts.map((e) => `.${e}`).join(",");
}

export function sizeLabel(bytes: number): string {
  return `${Math.round(bytes / MB)} MB`;
}

export function tooBigMessage(kind: ImportKind): string {
  return `Arquivo acima de ${sizeLabel(kind.maxBytes)}.`;
}

/** Por que este arquivo não serve, ou null se o tamanho e o formato são aceitos. */
export function rejectReason(kind: ImportKind, name: string, size: number): string | null {
  if (size > kind.maxBytes) return tooBigMessage(kind);
  const ext = fileExt(name);
  if (kind.exts.includes(ext)) return null;
  if (ext === "xls") return "Planilha .xls antiga não suportada. Salve como .xlsx e envie de novo.";
  if (ext === "heic" || ext === "heif") {
    return "Foto HEIC não suportada. Envie como JPG (no iPhone: Ajustes → Câmera → Formatos → Mais compatível).";
  }
  return `Formato não suportado. Envie ${kind.exts.map((e) => e.toUpperCase()).join(", ")}.`;
}
