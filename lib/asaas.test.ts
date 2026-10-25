import { test } from "node:test";
import assert from "node:assert/strict";
import { decryptSecret, encryptSecret, newWebhookToken, safeEqual } from "@/lib/crypto";
import { mapStatus, paymentRow, parseEvent, resolveStatus, validCpfCnpj } from "@/lib/asaas";
import { nextDueDate } from "@/lib/billing";

const SECRET = "segredo-de-teste-com-mais-de-16-chars";

test("criptografia: ida e volta, IV aleatório e adulteração falha", () => {
  const key = "$aact_hmlg_000000000000000000000000";
  const a = encryptSecret(key, SECRET);
  const b = encryptSecret(key, SECRET);
  assert.notEqual(a, b);
  assert.ok(!a.includes("aact"));
  assert.equal(decryptSecret(a, SECRET), key);
  assert.throws(() => decryptSecret(a, "outro-segredo-qualquer-123"));
  const tampered = a.slice(0, -2) + (a.endsWith("AA") ? "BB" : "AA");
  assert.throws(() => decryptSecret(tampered, SECRET));
  assert.throws(() => encryptSecret("x", undefined));
});

test("token do webhook: 64 hex, único; safeEqual compara", () => {
  const t = newWebhookToken();
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.notEqual(t, newWebhookToken());
  assert.ok(safeEqual(t, t));
  assert.ok(!safeEqual(t, t.slice(0, -1) + "x"));
  assert.ok(!safeEqual(t, ""));
});

test("mapStatus: confirmado e recebido contam como pagos", () => {
  assert.equal(mapStatus("PENDING"), "pending");
  assert.equal(mapStatus("CONFIRMED"), "confirmed");
  assert.equal(mapStatus("RECEIVED"), "received");
  assert.equal(mapStatus("RECEIVED_IN_CASH"), "received");
  assert.equal(mapStatus("OVERDUE"), "overdue");
  assert.equal(mapStatus("REFUNDED"), "refunded");
  assert.equal(mapStatus("PENDING", "PAYMENT_DELETED"), "canceled");
  assert.equal(mapStatus("STATUS_NOVO_DESCONHECIDO"), "pending");
});

test("resolveStatus: evento atrasado não desfaz pagamento", () => {
  assert.equal(resolveStatus("received", "pending", "PAYMENT_CREATED"), "received");
  assert.equal(resolveStatus("received", "overdue", "PAYMENT_OVERDUE"), "received");
  assert.equal(resolveStatus("confirmed", "received"), "received");
  assert.equal(resolveStatus("received", "refunded"), "refunded");
  assert.equal(resolveStatus("overdue", "received"), "received");
  assert.equal(resolveStatus("overdue", "pending", "PAYMENT_UPDATED"), "pending");
  assert.equal(resolveStatus("canceled", "pending", "PAYMENT_RESTORED"), "pending");
  assert.equal(resolveStatus(null, "pending"), "pending");
});

test("parseEvent: aceita campos novos e rejeita payload sem id/event", () => {
  assert.equal(parseEvent(null), null);
  assert.equal(parseEvent({ event: "X" }), null);
  const e = parseEvent({ id: "evt_1", event: "PAYMENT_RECEIVED", novoCampo: { a: 1 }, payment: { id: "pay_1", status: "RECEIVED", extra: true } });
  assert.equal(e?.payment?.id, "pay_1");
  assert.equal(parseEvent({ id: "evt_2", event: "SUBSCRIPTION_CREATED", subscription: { id: "sub_1" } })?.payment, undefined);
});

test("paymentRow: pago preenche paid, data e valor líquido", () => {
  const row = paymentRow(
    { id: "pay_1", status: "RECEIVED", value: 250, netValue: 247.51, dueDate: "2026-11-10", invoiceUrl: "https://www.asaas.com/i/1", paymentDate: "2026-11-09" },
    "PAYMENT_RECEIVED",
    "pending",
  );
  assert.equal(row.paid, true);
  assert.equal(row.status, "received");
  assert.equal(row.paid_date, "2026-11-09T12:00:00Z");
  assert.equal(row.net_amount, 247.51);
  assert.equal(row.amount, 250);
  const open = paymentRow({ id: "pay_2", status: "PENDING", value: 100 }, "PAYMENT_CREATED", null);
  assert.equal(open.paid, false);
  assert.equal(open.paid_date, null);
});

test("CPF/CNPJ: dígitos verificadores", () => {
  assert.ok(validCpfCnpj("529.982.247-25"));
  assert.ok(!validCpfCnpj("529.982.247-24"));
  assert.ok(!validCpfCnpj("111.111.111-11"));
  assert.ok(validCpfCnpj("11.222.333/0001-81"));
  assert.ok(!validCpfCnpj("123"));
});

test("nextDueDate: hoje conta; dia que passou vai para o mês seguinte", () => {
  assert.equal(nextDueDate(20, "2026-10-16"), "2026-10-20");
  assert.equal(nextDueDate(16, "2026-10-16"), "2026-10-16");
  assert.equal(nextDueDate(5, "2026-10-16"), "2026-11-05");
  assert.equal(nextDueDate(5, "2026-12-16"), "2027-01-05");
});
