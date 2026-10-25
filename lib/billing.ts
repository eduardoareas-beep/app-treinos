import { addDays, diffDays } from "@/lib/dates";

// Cobrança: lógica pura (sem banco), usada pelo cron, pelo Financeiro e pelos testes.
// O SQL `my_billing_status()` espelha billingStatus(); mantenha os dois iguais.

export type BillingPayment = {
  id: string;
  student_id: string;
  amount: number;
  due_date: string; // YYYY-MM-DD
  paid: boolean;
  status?: string | null;
};

export type BillingPolicy = "avisar" | "bloquear";
export type BillingStatus = "ok" | "atrasado" | "bloqueado";
export type Cycle = "MONTHLY" | "QUARTERLY" | "SEMIANNUALLY";

export const CYCLE_MONTHS: Record<Cycle, number> = { MONTHLY: 1, QUARTERLY: 3, SEMIANNUALLY: 6 };
export const CYCLE_LABEL: Record<Cycle, string> = {
  MONTHLY: "Mensal",
  QUARTERLY: "Trimestral",
  SEMIANNUALLY: "Semestral",
};

export type ReminderKey = "d_minus_3" | "d0" | "d_plus_1" | "d_plus_3" | "d_plus_7";
export const REMINDER_OFFSET: Record<ReminderKey, number> = {
  d_minus_3: -3, // dias de atraso (negativo = ainda vai vencer)
  d0: 0,
  d_plus_1: 1,
  d_plus_3: 3,
  d_plus_7: 7,
};
export const REMINDER_LABEL: Record<ReminderKey, string> = {
  d_minus_3: "3 dias antes do vencimento",
  d0: "No dia do vencimento",
  d_plus_1: "1 dia depois",
  d_plus_3: "3 dias depois",
  d_plus_7: "7 dias depois",
};
export const DEFAULT_REMINDERS: Record<ReminderKey, boolean> = {
  d_minus_3: true,
  d0: true,
  d_plus_1: true,
  d_plus_3: true,
  d_plus_7: true,
};
export const DEFAULT_TEXTS: Record<ReminderKey, { title: string; body: string }> = {
  d_minus_3: { title: "Sua mensalidade vence em 3 dias", body: "{valor} com vencimento em {vencimento}." },
  d0: { title: "Sua mensalidade vence hoje", body: "{valor}. Toque para pagar." },
  d_plus_1: { title: "Mensalidade em atraso", body: "{valor} venceu em {vencimento}. Toque para pagar." },
  d_plus_3: { title: "Mensalidade em atraso", body: "{valor} venceu em {vencimento}. Toque para pagar." },
  d_plus_7: { title: "Mensalidade em atraso", body: "{valor} venceu em {vencimento}. Toque para pagar." },
};

export const BLOCK_DAYS_MIN = 3;
export const BLOCK_DAYS_MAX = 30;

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Cobrança que conta no financeiro (cancelada/estornada fica de fora). */
export function isActive(p: Pick<BillingPayment, "status">): boolean {
  return p.status !== "canceled" && p.status !== "refunded";
}

export function isOpen(p: BillingPayment): boolean {
  return !p.paid && isActive(p);
}

/** Dias de atraso (0 no vencimento; negativo antes dele). */
export function daysLate(dueDate: string, today: string): number {
  return diffDays(today, dueDate);
}

export function isOverdue(p: BillingPayment, today: string): boolean {
  return isOpen(p) && p.due_date < today;
}

export function clampBlockDays(n: number): number {
  if (!Number.isFinite(n)) return 7;
  return Math.min(BLOCK_DAYS_MAX, Math.max(BLOCK_DAYS_MIN, Math.round(n)));
}

/**
 * Situação de cobrança do aluno.
 * - ok: nada em atraso;
 * - atrasado: há cobrança vencida (ou o personal deu cortesia);
 * - bloqueado: política "bloquear" e a mais antiga passou de N dias de atraso, sem cortesia.
 */
export function billingStatus(input: {
  payments: BillingPayment[];
  policy: BillingPolicy;
  blockAfterDays: number;
  waivedUntil: string | null;
  today: string;
}): BillingStatus {
  const overdue = input.payments.filter((p) => isOverdue(p, input.today));
  if (!overdue.length) return "ok";
  if (input.policy !== "bloquear") return "atrasado";
  if (input.waivedUntil && input.waivedUntil >= input.today) return "atrasado";
  const oldest = overdue.reduce((a, b) => (a.due_date <= b.due_date ? a : b));
  return daysLate(oldest.due_date, input.today) > input.blockAfterDays ? "bloqueado" : "atrasado";
}

// ---------- Painel financeiro ----------

export type MonthSummary = {
  cobrado: number; // soma das cobranças do mês (vencimento no mês), sem canceladas
  recebido: number;
  aReceber: number; // ainda não pago, inclui as vencidas do mês
  atrasado: number; // não pago e já vencido (do mês)
  inadimplencia: number; // atrasado ÷ cobrado, em % (0 se nada cobrado)
};

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function summarizeMonth(payments: BillingPayment[], month: string, today: string): MonthSummary {
  let cobrado = 0;
  let recebido = 0;
  let aReceber = 0;
  let atrasado = 0;
  for (const p of payments) {
    if (!isActive(p) || monthOf(p.due_date) !== month) continue;
    const amount = Number(p.amount);
    cobrado += amount;
    if (p.paid) recebido += amount;
    else {
      aReceber += amount;
      if (p.due_date < today) atrasado += amount;
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    cobrado: round(cobrado),
    recebido: round(recebido),
    aReceber: round(aReceber),
    atrasado: round(atrasado),
    inadimplencia: cobrado > 0 ? Math.round((atrasado / cobrado) * 1000) / 10 : 0,
  };
}

/** Faturamento (recebido) dos últimos `count` meses, do mais antigo ao mais novo. */
export function revenueByMonth(payments: BillingPayment[], endMonth: string, count: number) {
  const months: string[] = [];
  let [y, m] = endMonth.split("-").map(Number);
  for (let i = 0; i < count; i++) {
    months.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return months.map((month) => ({
    month,
    recebido: Math.round(
      payments
        .filter((p) => p.paid && isActive(p) && monthOf(p.due_date) === month)
        .reduce((s, p) => s + Number(p.amount), 0) * 100,
    ) / 100,
  }));
}

export type Debtor = {
  student_id: string;
  total: number;
  count: number;
  oldestDue: string;
  daysLate: number;
  paymentIds: string[];
};

/** Alunos com cobrança vencida e não paga, do mais atrasado para o menos. */
export function debtors(payments: BillingPayment[], today: string): Debtor[] {
  const map = new Map<string, Debtor>();
  for (const p of payments) {
    if (!isOverdue(p, today)) continue;
    const cur = map.get(p.student_id);
    if (!cur) {
      map.set(p.student_id, {
        student_id: p.student_id,
        total: Number(p.amount),
        count: 1,
        oldestDue: p.due_date,
        daysLate: daysLate(p.due_date, today),
        paymentIds: [p.id],
      });
    } else {
      cur.total = Math.round((cur.total + Number(p.amount)) * 100) / 100;
      cur.count += 1;
      cur.paymentIds.push(p.id);
      if (p.due_date < cur.oldestDue) {
        cur.oldestDue = p.due_date;
        cur.daysLate = daysLate(p.due_date, today);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.daysLate - a.daysLate || b.total - a.total);
}

// ---------- Mensalidade recorrente (manual) ----------

export type SubscriptionLite = {
  id: string;
  due_day: number; // 1..28
  cycle: Cycle;
  start_date: string; // primeira competência
  status: "active" | "canceled";
};

/** Antecedência com que a cobrança do ciclo é criada. */
export const CHARGE_LEAD_DAYS = 5;

function addMonths(year: number, month: number, n: number): [number, number] {
  const idx = year * 12 + (month - 1) + n;
  return [Math.floor(idx / 12), (idx % 12) + 1];
}

/**
 * Vencimentos da assinatura que devem virar cobrança hoje: os que vencem entre
 * hoje e hoje + 5 dias, e não antes do início da assinatura. Quem roda duas vezes
 * obtém as mesmas datas; a unicidade (subscription_id, due_date) no banco evita duplicar.
 */
export function dueDatesToCreate(sub: SubscriptionLite, today: string): string[] {
  if (sub.status !== "active") return [];
  const day = Math.min(28, Math.max(1, sub.due_day));
  const step = CYCLE_MONTHS[sub.cycle];
  const horizon = addDays(today, CHARGE_LEAD_DAYS);
  const [sy, sm] = sub.start_date.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < 120; i++) {
    const [y, m] = addMonths(sy, sm, i * step);
    const due = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (due > horizon) break;
    if (due >= today && due >= sub.start_date) out.push(due);
  }
  return out;
}

/** Próximo vencimento a partir de hoje (hoje conta) para o dia escolhido; usado ao criar no Asaas. */
export function nextDueDate(dueDay: number, today: string): string {
  const day = Math.min(28, Math.max(1, dueDay));
  const [y, m] = today.split("-").map(Number);
  const thisMonth = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (thisMonth >= today) return thisMonth;
  const [ny, nm] = addMonths(y, m, 1);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ---------- Régua de lembretes ----------

export type ReminderSettings = {
  reminders: Partial<Record<ReminderKey, boolean>>;
  texts?: Partial<Record<ReminderKey, { title?: string; body?: string }>>;
};

export type ReminderRow = {
  user_id: string;
  type: "billing" | "billing_personal";
  title: string;
  body: string;
  url: string;
  dedupe_key: string;
};

export function reminderKeyFor(late: number): ReminderKey | null {
  for (const [key, off] of Object.entries(REMINDER_OFFSET) as [ReminderKey, number][]) {
    if (off === late) return key;
  }
  return null;
}

export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

export type ReminderStudent = {
  id: string;
  user_id: string | null;
  personal_id: string;
  full_name: string;
};

/**
 * Lembretes de hoje. Regras:
 * - aluno: no máximo 1 por dia (vence a cobrança mais atrasada);
 * - personal: 1 aviso no D+1 de cada cobrança, não conta no limite do aluno;
 * - `dedupe_key` por cobrança e tipo, então rodar o cron de novo não reenvia.
 * `studentWants` / `personalWants` aplicam as preferências de notificação.
 */
export function buildReminders(input: {
  payments: BillingPayment[];
  students: ReminderStudent[];
  settingsByPersonal: Map<string, ReminderSettings>;
  today: string;
  studentWants?: (userId: string) => boolean;
  personalWants?: (userId: string) => boolean;
}): ReminderRow[] {
  const rows: ReminderRow[] = [];
  const studentById = new Map(input.students.map((s) => [s.id, s]));
  const chosen = new Map<string, { p: BillingPayment; key: ReminderKey }>();

  for (const p of input.payments) {
    if (!isOpen(p)) continue;
    const s = studentById.get(p.student_id);
    if (!s) continue;
    const key = reminderKeyFor(daysLate(p.due_date, input.today));
    if (!key) continue;
    const cfg = input.settingsByPersonal.get(s.personal_id);
    const enabled = { ...DEFAULT_REMINDERS, ...(cfg?.reminders ?? {}) };

    if (key === "d_plus_1" && (input.personalWants?.(s.personal_id) ?? true)) {
      rows.push({
        user_id: s.personal_id,
        type: "billing_personal",
        title: `${s.full_name.split(" ")[0]} está em atraso (${formatBRL(Number(p.amount))})`,
        body: `Venceu em ${formatDateBR(p.due_date)}.`,
        url: "/painel/financeiro",
        dedupe_key: `pagamento:${p.id}:personal_d1`,
      });
    }

    if (!enabled[key] || !s.user_id || !(input.studentWants?.(s.user_id) ?? true)) continue;
    const cur = chosen.get(s.id);
    if (!cur || p.due_date < cur.p.due_date) chosen.set(s.id, { p, key });
  }

  for (const [studentId, { p, key }] of Array.from(chosen.entries())) {
    const s = studentById.get(studentId)!;
    const cfg = input.settingsByPersonal.get(s.personal_id);
    const text = { ...DEFAULT_TEXTS[key], ...(cfg?.texts?.[key] ?? {}) };
    const vars = {
      nome: s.full_name.split(" ")[0],
      valor: formatBRL(Number(p.amount)),
      vencimento: formatDateBR(p.due_date),
    };
    rows.push({
      user_id: s.user_id!,
      type: "billing",
      title: fillTemplate(text.title || DEFAULT_TEXTS[key].title, vars),
      body: fillTemplate(text.body || DEFAULT_TEXTS[key].body, vars),
      url: "/treino/pagamentos",
      dedupe_key: `pagamento:${p.id}:${key}`,
    });
  }
  return rows;
}

// ---------- WhatsApp e CSV ----------

export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const full = digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function chargeMessage(input: {
  name: string;
  total: number;
  oldestDue: string;
  payUrl?: string | null;
  pixKey?: string | null;
}): string {
  const lines = [
    `Oi, ${input.name.split(" ")[0]}! Tudo bem? Sua mensalidade de ${formatBRL(input.total)} venceu em ${formatDateBR(input.oldestDue)}.`,
  ];
  if (input.payUrl) lines.push(`Você paga por Pix ou cartão aqui: ${input.payUrl}`);
  else if (input.pixKey) lines.push(`Chave Pix: ${input.pixKey}`);
  lines.push("Qualquer dúvida, é só chamar. Obrigado!");
  return lines.join("\n");
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV com `;` e vírgula decimal, para abrir direto no Excel brasileiro. */
export function paymentsCsv(
  rows: { student: string; description: string; amount: number; due_date: string; paid: boolean; paid_date: string | null }[],
): string {
  const head = ["Aluno", "Descrição", "Valor", "Vencimento", "Situação", "Pago em"];
  const body = rows.map((r) =>
    [
      r.student,
      r.description,
      Number(r.amount).toFixed(2).replace(".", ","),
      formatDateBR(r.due_date),
      r.paid ? "Pago" : "Em aberto",
      r.paid_date ? formatDateBR(r.paid_date.slice(0, 10)) : "",
    ]
      .map(csvCell)
      .join(";"),
  );
  return "﻿" + [head.join(";"), ...body].join("\r\n");
}
