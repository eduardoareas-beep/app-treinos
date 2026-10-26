// Cliente e regras do Asaas (conta própria do personal). Conferido na documentação oficial:
// - base: sandbox https://api-sandbox.asaas.com/v3 · produção https://api.asaas.com/v3
// - autenticação: header `access_token`; User-Agent obrigatório
// - webhook: header `asaas-access-token` (authToken do webhook), `id` único do evento
//   (entrega at-least-once), objeto `payment` com subscription, status, value, netValue,
//   dueDate, invoiceUrl, billingType, paymentDate.
// A chave de API nunca é logada nem devolvida.

export type AsaasEnv = "sandbox" | "production";

export const ASAAS_BASE: Record<AsaasEnv, string> = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  production: "https://api.asaas.com/v3",
};

export class AsaasError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function asaasFetch<T = unknown>(
  env: AsaasEnv,
  apiKey: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${ASAAS_BASE[env]}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "TreinoApp/1.0",
        access_token: apiKey,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new AsaasError("Não foi possível falar com o Asaas. Tente de novo.", 502);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    if (res.status === 401) throw new AsaasError("Chave de API inválida para este ambiente.", 401);
    const errors = (json as { errors?: { description?: string }[] } | null)?.errors;
    throw new AsaasError(errors?.[0]?.description ?? `Asaas respondeu ${res.status}.`, res.status);
  }
  return json as T;
}

// ---------- Status ----------

export type AppPaymentStatus = "pending" | "confirmed" | "received" | "overdue" | "refunded" | "canceled";

/** Status do Asaas → status do app. */
export function mapStatus(asaasStatus: string | undefined, event?: string): AppPaymentStatus {
  if (event === "PAYMENT_DELETED") return "canceled";
  switch (asaasStatus) {
    case "CONFIRMED":
      return "confirmed";
    case "RECEIVED":
    case "RECEIVED_IN_CASH":
      return "received";
    case "OVERDUE":
      return "overdue";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "refunded";
    default:
      return "pending"; // PENDING, AWAITING_RISK_ANALYSIS, AUTHORIZED, etc.
  }
}

export const isPaidStatus = (s: AppPaymentStatus) => s === "confirmed" || s === "received";

const RANK: Record<AppPaymentStatus, number> = {
  pending: 0,
  overdue: 1,
  confirmed: 2,
  received: 3,
  refunded: 4,
  canceled: 5,
};

/**
 * Eventos podem chegar fora de ordem. Um status mais "avançado" não é desfeito por um
 * evento atrasado (ex.: PAYMENT_CREATED depois de PAYMENT_RECEIVED), salvo restauração.
 */
export function resolveStatus(current: AppPaymentStatus | null, incoming: AppPaymentStatus, event?: string): AppPaymentStatus {
  if (!current) return incoming;
  if (event === "PAYMENT_RESTORED") return incoming;
  if (RANK[current] <= RANK.overdue) return incoming; // em aberto aceita qualquer mudança
  return RANK[incoming] >= RANK[current] ? incoming : current;
}

// ---------- Payload do webhook ----------

export type AsaasPayment = {
  id: string;
  subscription?: string | null;
  status?: string;
  value?: number;
  netValue?: number | null;
  dueDate?: string;
  invoiceUrl?: string | null;
  billingType?: string;
  paymentDate?: string | null;
  confirmedDate?: string | null;
  clientPaymentDate?: string | null;
  description?: string | null;
};

export type AsaasEvent = { id: string; event: string; payment?: AsaasPayment };

/** Aceita campos novos (ignora o que não conhece) e rejeita só o que impede o processamento. */
export function parseEvent(body: unknown): AsaasEvent | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.id !== "string" || !b.id || typeof b.event !== "string") return null;
  const p = b.payment;
  if (p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string") {
    return { id: b.id, event: b.event, payment: p as AsaasPayment };
  }
  return { id: b.id, event: b.event };
}

export function paymentRow(p: AsaasPayment, event: string, current: AppPaymentStatus | null) {
  const status = resolveStatus(current, mapStatus(p.status, event), event);
  const paid = isPaidStatus(status);
  const paidDay = p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? null;
  return {
    status,
    paid,
    paid_date: paid ? (paidDay ? `${paidDay}T12:00:00Z` : new Date().toISOString()) : null,
    ...(p.value != null ? { amount: p.value } : {}),
    ...(p.netValue != null ? { net_amount: p.netValue } : {}),
    ...(p.dueDate ? { due_date: p.dueDate } : {}),
    ...(p.invoiceUrl ? { invoice_url: p.invoiceUrl } : {}),
  };
}

// ---------- Cliente (CPF/CNPJ) e datas ----------

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Valida CPF (11) ou CNPJ (14) pelos dígitos verificadores. */
export function validCpfCnpj(raw: string): boolean {
  const d = onlyDigits(raw);
  if (/^(\d)\1+$/.test(d)) return false;
  const calc = (base: string, weights: number[]) => {
    const sum = base.split("").reduce((acc, ch, i) => acc + Number(ch) * weights[i], 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  if (d.length === 11) {
    const w1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
    const d1 = calc(d.slice(0, 9), w1);
    const d2 = calc(d.slice(0, 9) + d1, w2);
    return d === d.slice(0, 9) + d1 + d2;
  }
  if (d.length === 14) {
    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const d1 = calc(d.slice(0, 12), w1);
    const d2 = calc(d.slice(0, 12) + d1, w2);
    return d === d.slice(0, 12) + d1 + d2;
  }
  return false;
}
