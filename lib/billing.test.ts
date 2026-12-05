import { test } from "node:test";
import assert from "node:assert/strict";
import { whatsappNumber, whatsappUrl } from "@/lib/phone";
import {
  billingStatus,
  buildReminders,
  chargeMessage,
  debtors,
  dueDatesToCreate,
  paymentsCsv,
  revenueByMonth,
  summarizeMonth,
  type BillingPayment,
  type ReminderStudent,
} from "@/lib/billing";

const TODAY = "2026-10-16";
const pay = (extra: Partial<BillingPayment> = {}): BillingPayment => ({
  id: "p1",
  student_id: "s1",
  amount: 250,
  due_date: TODAY,
  status: "pending",
  ...extra,
});

test("billingStatus: sem atraso é ok; vence hoje não é atraso", () => {
  const base = { policy: "bloquear" as const, blockAfterDays: 7, waivedUntil: null, today: TODAY };
  assert.equal(billingStatus({ ...base, payments: [] }), "ok");
  assert.equal(billingStatus({ ...base, payments: [pay()] }), "ok");
  assert.equal(billingStatus({ ...base, payments: [pay({ due_date: "2026-10-01", status: "received" })] }), "ok");
});

test("billingStatus: política avisar nunca bloqueia", () => {
  const s = billingStatus({
    payments: [pay({ due_date: "2026-08-01" })],
    policy: "avisar",
    blockAfterDays: 7,
    waivedUntil: null,
    today: TODAY,
  });
  assert.equal(s, "atrasado");
});

test("billingStatus: bloqueia só depois de N dias (estritamente maior)", () => {
  const mk = (due: string) =>
    billingStatus({ payments: [pay({ due_date: due })], policy: "bloquear", blockAfterDays: 7, waivedUntil: null, today: TODAY });
  assert.equal(mk("2026-10-09"), "atrasado"); // 7 dias
  assert.equal(mk("2026-10-08"), "bloqueado"); // 8 dias
});

test("billingStatus: cortesia libera e expira", () => {
  const input = { payments: [pay({ due_date: "2026-09-01" })], policy: "bloquear" as const, blockAfterDays: 7, today: TODAY };
  assert.equal(billingStatus({ ...input, waivedUntil: TODAY }), "atrasado");
  assert.equal(billingStatus({ ...input, waivedUntil: "2026-10-15" }), "bloqueado");
});

test("billingStatus: cobrança cancelada não conta", () => {
  const s = billingStatus({
    payments: [pay({ due_date: "2026-08-01", status: "canceled" })],
    policy: "bloquear",
    blockAfterDays: 7,
    waivedUntil: null,
    today: TODAY,
  });
  assert.equal(s, "ok");
});

const sample: BillingPayment[] = [
  pay({ id: "a", amount: 200, due_date: "2026-10-05", status: "received" }),
  pay({ id: "b", amount: 150.5, due_date: "2026-10-10", status: "pending" }), // vencida
  pay({ id: "c", amount: 100, due_date: "2026-10-25", status: "pending" }), // a vencer
  pay({ id: "d", amount: 999, due_date: "2026-10-12", status: "canceled" }),
  pay({ id: "e", amount: 80, due_date: "2026-09-30", status: "received" }),
];

test("summarizeMonth: bate com a soma das cobranças", () => {
  const r = summarizeMonth(sample, "2026-10", TODAY);
  assert.equal(r.cobrado, 450.5);
  assert.equal(r.recebido, 200);
  assert.equal(r.aReceber, 250.5);
  assert.equal(r.atrasado, 150.5);
  assert.equal(r.inadimplencia, 33.4);
  assert.equal(r.recebido + r.aReceber, r.cobrado);
});

test("summarizeMonth: mês vazio dá inadimplência 0", () => {
  assert.equal(summarizeMonth(sample, "2026-01", TODAY).inadimplencia, 0);
});

test("revenueByMonth: janela de meses atravessa o ano", () => {
  const r = revenueByMonth(sample, "2026-10", 3);
  assert.deepEqual(r.map((x) => x.month), ["2026-08", "2026-09", "2026-10"]);
  assert.deepEqual(r.map((x) => x.recebido), [0, 80, 200]);
  assert.equal(revenueByMonth([], "2026-01", 2)[0].month, "2025-12");
});

test("debtors: agrupa por aluno e ordena pelo mais atrasado", () => {
  const list = debtors(
    [
      pay({ id: "1", student_id: "x", amount: 100, due_date: "2026-10-10" }),
      pay({ id: "2", student_id: "x", amount: 100, due_date: "2026-09-10" }),
      pay({ id: "3", student_id: "y", amount: 300, due_date: "2026-10-14" }),
      pay({ id: "4", student_id: "z", amount: 50, due_date: "2026-10-20" }),
    ],
    TODAY,
  );
  assert.deepEqual(list.map((d) => d.student_id), ["x", "y"]);
  assert.equal(list[0].total, 200);
  assert.equal(list[0].daysLate, 36);
  assert.equal(list[0].count, 2);
});

test("dueDatesToCreate: cria 5 dias antes e é idempotente", () => {
  const sub = { id: "u", due_day: 20, cycle: "MONTHLY" as const, start_date: "2026-09-01", status: "active" as const };
  assert.deepEqual(dueDatesToCreate(sub, "2026-10-14"), []); // 6 dias antes
  assert.deepEqual(dueDatesToCreate(sub, "2026-10-15"), ["2026-10-20"]); // 5 dias antes
  assert.deepEqual(dueDatesToCreate(sub, "2026-10-15"), dueDatesToCreate(sub, "2026-10-15"));
  assert.deepEqual(dueDatesToCreate(sub, "2026-10-21"), []); // já passou, só o próximo ciclo
});

test("dueDatesToCreate: não cria retroativo na criação e respeita ciclo e virada de ano", () => {
  const created = { id: "u", due_day: 5, cycle: "MONTHLY" as const, start_date: "2026-10-16", status: "active" as const };
  assert.deepEqual(dueDatesToCreate(created, "2026-10-16"), []); // dia 5 já passou
  assert.deepEqual(dueDatesToCreate(created, "2026-10-31"), ["2026-11-05"]);
  const tri = { id: "t", due_day: 10, cycle: "QUARTERLY" as const, start_date: "2026-10-01", status: "active" as const };
  assert.deepEqual(dueDatesToCreate(tri, "2026-11-07"), []);
  assert.deepEqual(dueDatesToCreate(tri, "2027-01-06"), ["2027-01-10"]);
  assert.deepEqual(dueDatesToCreate({ ...created, status: "canceled" }, "2026-10-31"), []);
});

const students: ReminderStudent[] = [
  { id: "s1", user_id: "u1", personal_id: "p", full_name: "Ana Souza" },
  { id: "s2", user_id: "u2", personal_id: "p", full_name: "Beto Lima" },
];

test("buildReminders: marcos D-3, D0, D+1, D+3, D+7 e nada nos outros dias", () => {
  const offs: [string, string | null][] = [
    ["2026-10-19", "d_minus_3"],
    ["2026-10-16", "d0"],
    ["2026-10-15", "d_plus_1"],
    ["2026-10-13", "d_plus_3"],
    ["2026-10-09", "d_plus_7"],
    ["2026-10-18", null],
    ["2026-10-14", null],
    ["2026-10-01", null],
  ];
  for (const [due, key] of offs) {
    const rows = buildReminders({
      payments: [pay({ due_date: due })],
      students,
      settingsByPersonal: new Map(),
      today: TODAY,
    }).filter((r) => r.type === "billing");
    assert.equal(rows.length, key ? 1 : 0, due);
    if (key) assert.equal(rows[0].dedupe_key, `pagamento:p1:${key}`);
  }
});

test("buildReminders: no máximo 1 push por aluno por dia (vence a mais antiga)", () => {
  const rows = buildReminders({
    payments: [
      pay({ id: "novo", due_date: "2026-10-15" }),
      pay({ id: "velho", due_date: "2026-10-09" }),
    ],
    students,
    settingsByPersonal: new Map(),
    today: TODAY,
  }).filter((r) => r.user_id === "u1");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dedupe_key, "pagamento:velho:d_plus_7");
});

test("buildReminders: aviso ao personal no D+1 e texto editado com variáveis", () => {
  const rows = buildReminders({
    payments: [pay({ due_date: "2026-10-15", amount: 250 })],
    students,
    settingsByPersonal: new Map([["p", { reminders: {}, texts: { d_plus_1: { title: "Oi {nome}, atrasou", body: "{valor} / {vencimento}" } } }]]),
    today: TODAY,
  });
  const personal = rows.find((r) => r.type === "billing_personal")!;
  assert.equal(personal.user_id, "p");
  assert.match(personal.title, /^Ana está em atraso \(R\$\s250,00\)$/);
  const aluno = rows.find((r) => r.type === "billing")!;
  assert.equal(aluno.title, "Oi Ana, atrasou");
  assert.match(aluno.body, /250,00 \/ 15\/10\/2026/);
});

test("buildReminders: lembrete desligado, pago ou cancelado não envia", () => {
  const off = buildReminders({
    payments: [pay({ due_date: "2026-10-15" })],
    students,
    settingsByPersonal: new Map([["p", { reminders: { d_plus_1: false } }]]),
    today: TODAY,
  });
  assert.equal(off.filter((r) => r.type === "billing").length, 0);
  for (const extra of [{ status: "received" as const }, { status: "canceled" as const }]) {
    assert.equal(
      buildReminders({
        payments: [pay({ due_date: "2026-10-15", ...extra })],
        students,
        settingsByPersonal: new Map(),
        today: TODAY,
      }).length,
      0,
    );
  }
});

test("buildReminders: preferência do aluno desligada", () => {
  const rows = buildReminders({
    payments: [pay({ due_date: TODAY })],
    students,
    settingsByPersonal: new Map(),
    today: TODAY,
    studentWants: () => false,
  });
  assert.equal(rows.length, 0);
});

test("whatsapp e mensagem de cobrança", () => {
  assert.equal(whatsappNumber(null), null);
  assert.equal(whatsappNumber("123"), null);
  assert.match(whatsappUrl("(11) 98888-7777", "oi"), /^https:\/\/wa\.me\/5511988887777\?text=oi$/);
  assert.match(whatsappUrl("5511988887777", "oi"), /wa\.me\/5511988887777/);
  const msg = chargeMessage({ name: "Ana Souza", total: 250, oldestDue: "2026-10-10", payUrl: "https://pay/x" });
  assert.match(msg, /Oi, Ana!/);
  assert.match(msg, /10\/10\/2026/);
  assert.match(msg, /https:\/\/pay\/x/);
  assert.match(chargeMessage({ name: "Ana", total: 1, oldestDue: "2026-10-10", pixKey: "a@b.c" }), /Chave Pix: a@b\.c/);
});

test("paymentsCsv: separador ; e vírgula decimal", () => {
  const csv = paymentsCsv([
    { student: 'Ana "A"', description: "Mensalidade", amount: 250.5, due_date: "2026-10-10", paid: true, paid_date: "2026-10-09T12:00:00Z" },
  ]);
  assert.ok(csv.startsWith("﻿Aluno;Descrição;Valor"));
  assert.match(csv, /"Ana ""A""";Mensalidade;250,50;10\/10\/2026;Pago;09\/10\/2026/);
});
