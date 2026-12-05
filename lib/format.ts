// Como números, dinheiro e datas aparecem para quem usa o app (pt-BR, horário de Brasília).
import { TIMEZONE, localDateOf } from "@/lib/dates";

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "2026-03-05" → "05/03/2026". Timestamp ISO vira o dia dele em Brasília. */
export function formatDateBR(iso: string): string {
  const [y, m, d] = (iso.length > 10 ? localDateOf(iso) : iso).split("-");
  return `${d}/${m}/${y}`;
}

/** Timestamp ISO → "14:05" em Brasília. */
export function formatTime(ts: string): string {
  return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIMEZONE });
}

/** "2026-03" ou "2026-03-01" → "março de 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Uma casa decimal com vírgula, sem ",0": 22.5 → "22,5", 40 → "40". */
export function formatDecimal(n: number): string {
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

/** Carga em kg: até duas casas (anilhas de 1,25 kg), sem zeros sobrando. */
export function formatKg(n: number): string {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

/** Número digitado com vírgula ou ponto; vazio ou inválido vira null. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Centavos exatos: evita 0.1 + 0.2 = 0.30000000000000004 em somas de dinheiro. */
export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}
