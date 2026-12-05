// Texto livre digitado por pessoas: nomes de exercício, nomes de aluno, e-mails.

/** Chave sem acento nem maiúsculas: "Supino Reto " → "supino reto". */
export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const STOP_WORDS = new Set(["com", "de", "da", "do", "na", "no", "em", "e", "a", "o", "para", "maquina"]);

/** Palavras que identificam um exercício, sem conectivos: "Remada na máquina" → ["remada"]. */
export function searchTerms(text: string): string[] {
  return normalizeName(text)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** E-mail como é guardado: sem espaços e minúsculo (vazio vira null). */
export function normalizeEmail(s: string): { value: string | null; valid: boolean } {
  const v = s.trim().toLowerCase();
  if (!v) return { value: null, valid: true };
  return { value: v, valid: EMAIL_RE.test(v) };
}
