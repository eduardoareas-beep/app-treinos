// Datas "de calendário" (YYYY-MM-DD) sempre no fuso do Brasil — nunca a data
// UTC do servidor, senão "hoje" vira amanhã depois das 21h.
export const TIMEZONE = "America/Sao_Paulo";

export function toISODate(d: Date, timeZone = TIMEZONE): string {
  // en-CA formata como YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function todayISO(): string {
  return toISODate(new Date());
}

// Diferença (min) entre o relógio do Brasil e UTC num instante: -180 em Brasília.
function offsetMinutes(at: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIMEZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at.getTime()) / 60_000;
}

/** Instante (ISO, UTC) do relógio do Brasil marcando `time` ("HH:mm") no dia `date`. Data inválida → erro. */
export function zonedInstant(date: string, time: string): string {
  const asUtc = new Date(`${date}T${time}:00Z`);
  return new Date(asUtc.getTime() - offsetMinutes(asUtc) * 60_000).toISOString();
}

/** Instante em que começa o dia `iso` no Brasil: limite de consultas por data local. */
export function startOfDay(iso: string): string {
  return zonedInstant(iso, "00:00");
}

/** Dia (no fuso do Brasil) em que um timestamp aconteceu. */
export function localDateOf(ts: string): string {
  return toISODate(new Date(ts));
}

// Aritmética em UTC meio-dia para não sofrer com horário de verão.
function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekdayOf(iso: string): number {
  return parse(iso).getUTCDay();
}

/** Segunda-feira da semana de uma data. */
export function mondayOf(iso: string): string {
  return addDays(iso, -((weekdayOf(iso) + 6) % 7));
}

/** Mês "YYYY-MM" deslocado: shiftMonth("2026-01", -1) → "2025-12". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

export function diffDays(a: string, b: string): number {
  return Math.round((parse(a).getTime() - parse(b).getTime()) / 86_400_000);
}

// Hora local (0–23) no fuso do Brasil.
export function hourNow(): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" }).format(
      new Date(),
    ),
  );
}

export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const WEEKDAYS_LONG = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];

export function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}
