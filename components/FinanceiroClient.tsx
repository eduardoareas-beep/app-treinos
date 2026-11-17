"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { BillingSettings, Payment, Subscription } from "@/lib/types";
import { Check, Money, Plus, Trash } from "@/components/Icons";
import { addDays, todayISO } from "@/lib/dates";
import {
  chargeMessage,
  CYCLE_LABEL,
  debtors,
  dueDatesToCreate,
  formatBRL,
  formatDateBR,
  isActive,
  monthOf,
  paymentsCsv,
  revenueByMonth,
  summarizeMonth,
  whatsappLink,
  type Cycle,
} from "@/lib/billing";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { omitId } from "@/lib/omit";

export type FinStudent = {
  id: string;
  full_name: string;
  phone: string | null;
  billing_waived_until: string | null;
  has_cpf?: boolean;
};

type Filter = "todas" | "abertas" | "pagas" | "atrasadas";

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export default function FinanceiroClient({
  personalId,
  initialPayments,
  students,
  initialSubscriptions,
  settings,
  asaasConnected,
}: {
  personalId: string;
  initialPayments: Payment[];
  students: FinStudent[];
  initialSubscriptions: Subscription[];
  settings: BillingSettings | null;
  asaasConnected: boolean;
}) {
  const today = todayISO();
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const [subs, setSubs] = useState<Subscription[]>(initialSubscriptions);
  const [waived, setWaived] = useState<Record<string, string | null>>(
    Object.fromEntries(students.map((s) => [s.id, s.billing_waived_until])),
  );
  const [month, setMonth] = useState(monthOf(today));
  const [filter, setFilter] = useState<Filter>("todas");
  const [form, setForm] = useState<null | "avulso" | "mensalidade">(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [studentId, setStudentId] = useState<string>(students[0]?.id ?? "");
  const [description, setDescription] = useState("Mensalidade");
  const [valor, setValor] = useState("");
  const [dueDate, setDueDate] = useState(today);
  const [dueDay, setDueDay] = useState("10");
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [provider, setProvider] = useState<"manual" | "asaas">("manual");
  const [cpf, setCpf] = useState("");

  const studentsById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const name = (id: string) => studentsById.get(id)?.full_name ?? "Aluno";

  const summary = useMemo(() => summarizeMonth(payments, month, today), [payments, month, today]);
  const history = useMemo(() => revenueByMonth(payments, monthOf(today), 6), [payments, today]);
  const maxRevenue = Math.max(1, ...history.map((h) => h.recebido));
  const devedores = useMemo(() => debtors(payments, today), [payments, today]);
  const totalDevido = devedores.reduce((s, d) => s + d.total, 0);

  const list = useMemo(() => {
    return payments
      .filter((p) => isActive(p) && monthOf(p.due_date) === month)
      .filter((p) => {
        if (filter === "abertas") return !p.paid;
        if (filter === "pagas") return p.paid;
        if (filter === "atrasadas") return !p.paid && p.due_date < today;
        return true;
      })
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }, [payments, month, filter, today]);

  function resetForm() {
    setStudentId(students[0]?.id ?? "");
    setDescription("Mensalidade");
    setValor("");
    setDueDate(today);
    setDueDay("10");
    setCycle("MONTHLY");
    setProvider("manual");
    setCpf("");
    setError(null);
  }

  function parseAmount() {
    const amount = parseFloat(valor.replace(",", "."));
    return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null;
  }

  async function handleSaveAvulso() {
    if (!studentId) return setError("Selecione um aluno.");
    if (!description.trim()) return setError("Informe a descrição.");
    const amount = parseAmount();
    if (amount == null) return setError("Informe um valor válido.");
    setSaving(true);
    setError(null);
    const { data, error: insertError } = await createClient()
      .from("payments")
      .insert({ personal_id: personalId, student_id: studentId, description: description.trim(), amount, due_date: dueDate })
      .select()
      .single();
    setSaving(false);
    if (insertError || !data) return setError(insertError?.message ?? "Não foi possível salvar o lançamento.");
    setPayments((prev) => [...prev, data as Payment]);
    setForm(null);
    resetForm();
  }

  async function handleSaveMensalidade() {
    if (!studentId) return setError("Selecione um aluno.");
    const amount = parseAmount();
    if (amount == null) return setError("Informe um valor válido.");
    const day = parseInt(dueDay, 10);
    if (!(day >= 1 && day <= 28)) return setError("O dia de vencimento vai de 1 a 28.");
    setSaving(true);
    setError(null);
    const supabase = createClient();
    if (provider === "asaas") {
      const res = await fetch("/api/payments/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          amount,
          dueDay: day,
          cycle,
          description: description.trim() || "Mensalidade",
          ...(cpf.trim() ? { cpf: cpf.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaving(false);
        return setError(json.error ?? "Não foi possível criar a mensalidade no Asaas.");
      }
      const [{ data: newSub }, { data: newPays }] = await Promise.all([
        supabase.from("subscriptions").select("*").eq("id", json.id).maybeSingle(),
        supabase.from("payments").select("*").eq("subscription_id", json.id),
      ]);
      if (newSub) setSubs((prev) => [...prev, newSub as Subscription]);
      if (newPays?.length) setPayments((prev) => [...prev, ...(newPays as Payment[])]);
      setSaving(false);
      setForm(null);
      resetForm();
      return;
    }
    const { data: sub, error: subError } = await supabase
      .from("subscriptions")
      .insert({
        personal_id: personalId,
        student_id: studentId,
        description: description.trim() || "Mensalidade",
        amount,
        due_day: day,
        cycle,
        start_date: today,
        provider: "manual",
      })
      .select()
      .single();
    if (subError || !sub) {
      setSaving(false);
      return setError(subError?.message ?? "Não foi possível criar a mensalidade.");
    }
    // Se o vencimento cai nos próximos 5 dias, já gera a cobrança (o cron faria só amanhã).
    const first = dueDatesToCreate(sub as Subscription, today);
    if (first.length) {
      const { data: created } = await supabase
        .from("payments")
        .upsert(
          first.map((due) => ({
            personal_id: personalId,
            student_id: studentId,
            subscription_id: (sub as Subscription).id,
            description: (sub as Subscription).description,
            amount,
            due_date: due,
            provider: "manual",
          })),
          { onConflict: "subscription_id,due_date", ignoreDuplicates: true },
        )
        .select();
      if (created?.length) setPayments((prev) => [...prev, ...(created as Payment[])]);
    }
    setSaving(false);
    setSubs((prev) => [...prev, sub as Subscription]);
    setForm(null);
    resetForm();
  }

  async function handleCancelSub(sub: Subscription) {
    const ok = await confirmDialog({
      title: `Encerrar a mensalidade de ${name(sub.student_id)}?`,
      description: "As cobranças já criadas continuam.",
      confirmLabel: "Encerrar",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/payments/subscriptions/${sub.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error((await res.json().catch(() => ({}))).error ?? "Não foi possível encerrar.");
      return;
    }
    setSubs((prev) => prev.filter((s) => s.id !== sub.id));
  }

  async function handleTogglePaid(payment: Payment) {
    const nextPaid = !payment.paid;
    const patch = {
      paid: nextPaid,
      paid_date: nextPaid ? new Date().toISOString() : null,
      status: nextPaid ? "received" : "pending",
    } as const;
    const { error: e } = await createClient().from("payments").update(patch).eq("id", payment.id);
    if (e) return toast.error(friendlyError(e));
    setPayments((prev) => prev.map((p) => (p.id === payment.id ? { ...p, ...patch } : p)));
  }

  async function handleDelete(payment: Payment) {
    const ok = await confirmDialog({ title: "Excluir este lançamento?", confirmLabel: "Excluir", danger: true });
    if (!ok) return;
    const supabase = createClient();
    const { error: e } = await supabase.from("payments").delete().eq("id", payment.id);
    if (e) return toast.error(friendlyError(e));
    setPayments((prev) => prev.filter((p) => p.id !== payment.id));
    toast.undo("Lançamento excluído.", async () => {
      const rest = omitId(payment);
      const { data } = await supabase.from("payments").insert(rest).select().single();
      if (data) setPayments((prev) => [...prev, data as Payment]);
    });
  }

  async function setWaiver(id: string, until: string | null) {
    const { error: e } = await createClient().from("students").update({ billing_waived_until: until }).eq("id", id);
    if (e) return toast.error(friendlyError(e));
    setWaived((prev) => ({ ...prev, [id]: until }));
  }

  function exportCsv() {
    const csv = paymentsCsv(
      payments
        .filter((p) => isActive(p) && monthOf(p.due_date) === month)
        .sort((a, b) => a.due_date.localeCompare(b.due_date))
        .map((p) => ({
          student: name(p.student_id),
          description: p.description,
          amount: p.amount,
          due_date: p.due_date,
          paid: p.paid,
          paid_date: p.paid_date,
        })),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `financeiro-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const chips: [Filter, string][] = [
    ["todas", "Todas"],
    ["abertas", "Em aberto"],
    ["atrasadas", "Atrasadas"],
    ["pagas", "Pagas"],
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="mt-1 text-sm text-zinc-400">Mensalidades, atrasos e cobrança</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setForm(form === "mensalidade" ? null : "mensalidade");
            }}
            disabled={students.length === 0}
            className="btn-primary"
          >
            <Plus width={18} height={18} />
            Nova mensalidade
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setForm(form === "avulso" ? null : "avulso");
            }}
            disabled={students.length === 0}
            className="btn-ghost"
          >
            Avulsa
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button type="button" className="btn-ghost px-3 py-2" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <p className="text-sm font-semibold capitalize">{monthLabel(month)}</p>
        <button type="button" className="btn-ghost px-3 py-2" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="label">A receber</p>
          <p className="mt-1 text-lg font-bold text-brand-300">{formatBRL(summary.aReceber)}</p>
        </div>
        <div className="card p-4">
          <p className="label">Recebido</p>
          <p className="mt-1 text-lg font-bold text-emerald-400">{formatBRL(summary.recebido)}</p>
        </div>
        <div className="card p-4">
          <p className="label">Em atraso</p>
          <p className="mt-1 text-lg font-bold text-red-400">{formatBRL(summary.atrasado)}</p>
        </div>
        <div className="card p-4">
          <p className="label">Inadimplência</p>
          <p className="mt-1 text-lg font-bold text-zinc-100">
            {summary.inadimplencia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">em atraso ÷ cobrado ({formatBRL(summary.cobrado)})</p>
        </div>
      </div>

      <div className="card mt-3 p-4">
        <p className="label">Faturamento (recebido) nos últimos 6 meses</p>
        <div className="mt-2 flex h-20 items-end gap-2" role="img" aria-label="Faturamento por mês">
          {history.map((h) => (
            <div key={h.month} className="flex flex-1 flex-col items-center justify-end gap-1">
              <div
                className="w-full rounded-t bg-brand-300/70"
                style={{ height: `${Math.max(2, (h.recebido / maxRevenue) * 100)}%` }}
                title={formatBRL(h.recebido)}
              />
              <span className="text-[10px] text-zinc-500">{h.month.slice(5)}/{h.month.slice(2, 4)}</span>
            </div>
          ))}
        </div>
      </div>

      {form && (
        <div className="card mt-4 p-5">
          <p className="mb-3 text-sm font-semibold">
            {form === "mensalidade" ? "Nova mensalidade recorrente" : "Lançamento avulso"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="fin-aluno">Aluno*</label>
              <select id="fin-aluno" className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="fin-desc">Descrição</label>
              <input id="fin-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex: Mensalidade" />
            </div>
            <div>
              <label className="label" htmlFor="fin-valor">Valor (R$)</label>
              <input id="fin-valor" className="input" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex: 250,00" />
            </div>
            {form === "avulso" ? (
              <div>
                <label className="label" htmlFor="fin-venc">Vencimento</label>
                <input id="fin-venc" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            ) : (
              <>
                {asaasConnected && (
                  <div className="sm:col-span-2">
                    <p className="label">Cobrança</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["manual", "Manual (eu dou baixa)"],
                          ["asaas", "Asaas (Pix e cartão)"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={provider === value}
                          onClick={() => setProvider(value)}
                          className={`btn-ghost ${provider === value ? "border-brand-300 text-brand-300" : ""}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {provider === "asaas" && !studentsById.get(studentId)?.has_cpf && (
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="fin-cpf">CPF do aluno (exigido pelo Asaas)</label>
                    <input id="fin-cpf" className="input" inputMode="numeric" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="fin-dia">Dia do vencimento (1 a 28)</label>
                  <input id="fin-dia" className="input" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor="fin-ciclo">Plano</label>
                  <select id="fin-ciclo" className="input" value={cycle} onChange={(e) => setCycle(e.target.value as Cycle)}>
                    {(Object.keys(CYCLE_LABEL) as Cycle[]).map((c) => (
                      <option key={c} value={c}>{CYCLE_LABEL[c]}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
          {form === "mensalidade" && (
            <p className="mt-3 text-xs text-zinc-500">
              {provider === "asaas"
                ? "O Asaas gera a cobrança, o aluno paga por Pix ou cartão no link e o app dá baixa sozinho."
                : "O app cria a cobrança 5 dias antes de cada vencimento e avisa o aluno. Você dá baixa com um toque."}
            </p>
          )}
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={form === "avulso" ? handleSaveAvulso : handleSaveMensalidade} disabled={saving} className="btn-primary">
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => { setForm(null); resetForm(); }} className="btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {students.length === 0 && (
        <p className="mt-3 text-sm text-zinc-500">Cadastre um aluno para poder lançar mensalidades.</p>
      )}

      {devedores.length > 0 && (
        <section className="mt-6" aria-label="Devedores">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
              Em atraso ({devedores.length})
            </h2>
            <span className="text-sm font-semibold text-red-400">{formatBRL(totalDevido)}</span>
          </div>
          <div className="mt-2 space-y-2">
            {devedores.map((d) => {
              const s = studentsById.get(d.student_id);
              const open = payments.filter((p) => d.paymentIds.includes(p.id));
              const payUrl = open.find((p) => p.invoice_url)?.invoice_url ?? null;
              const link = whatsappLink(
                s?.phone,
                chargeMessage({
                  name: s?.full_name ?? "",
                  total: d.total,
                  oldestDue: d.oldestDue,
                  payUrl,
                  pixKey: settings?.pix_key_manual,
                }),
              );
              const until = waived[d.student_id];
              const hasWaiver = !!until && until >= today;
              return (
                <div key={d.student_id} className="card p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s?.full_name ?? "Aluno"}</p>
                      <p className="text-xs text-zinc-400">
                        {d.count} cobrança{d.count === 1 ? "" : "s"} · {d.daysLate} dia{d.daysLate === 1 ? "" : "s"} de atraso
                      </p>
                    </div>
                    <p className="shrink-0 font-bold text-red-400">{formatBRL(d.total)}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {link ? (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="btn-primary px-3 py-2 text-xs">
                        Cobrar no WhatsApp
                      </a>
                    ) : (
                      <span className="text-xs text-zinc-500">Sem telefone cadastrado</span>
                    )}
                    {hasWaiver ? (
                      <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={() => setWaiver(d.student_id, null)}>
                        Cortesia até {formatDateBR(until!)} · remover
                      </button>
                    ) : (
                      <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={() => setWaiver(d.student_id, addDays(today, 7))}>
                        Liberar por 7 dias
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subs.length > 0 && (
        <section className="mt-6" aria-label="Mensalidades ativas">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">Mensalidades ativas ({subs.length})</h2>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {subs.map((s) => (
              <div key={s.id} className="card flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{name(s.student_id)}</p>
                  <p className="text-xs text-zinc-400">
                    {formatBRL(Number(s.amount))} · {CYCLE_LABEL[s.cycle]} · dia {s.due_day}
                    {s.provider === "asaas" ? " · Asaas" : ""}
                  </p>
                </div>
                <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={() => handleCancelSub(s)}>
                  Encerrar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {chips.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`chip ${filter === key ? "border-brand-300 text-brand-300" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-ghost px-3 py-2 text-xs" onClick={exportCsv}>
          Exportar CSV
        </button>
      </div>

      {list.length === 0 ? (
        <div className="card mt-3 flex flex-col items-center gap-3 p-10 text-center">
          <Money width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhuma cobrança neste mês</p>
          <p className="text-sm text-zinc-400">Crie uma mensalidade recorrente ou um lançamento avulso.</p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.map((payment) => {
            const isLate = !payment.paid && payment.due_date < today;
            return (
              <div key={payment.id} className="card flex items-center gap-3 p-4">
                <button
                  type="button"
                  onClick={() => handleTogglePaid(payment)}
                  aria-label={payment.paid ? "Marcar como não pago" : "Marcar como pago"}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${
                    payment.paid
                      ? "border-emerald-400 bg-emerald-400/10 text-emerald-400"
                      : "border-ink-700 text-zinc-500 hover:bg-ink-800"
                  }`}
                >
                  <Check width={16} height={16} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-100">{name(payment.student_id)}</p>
                  <p className="truncate text-sm text-zinc-400">{payment.description}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Vence {formatDateBR(payment.due_date)}
                    {isLate && <span className="text-red-400"> (atrasado)</span>}
                    {payment.paid && <span className="text-emerald-400"> (pago)</span>}
                  </p>
                </div>
                <p className="shrink-0 font-bold text-zinc-100">{formatBRL(Number(payment.amount))}</p>
                <button
                  type="button"
                  onClick={() => handleDelete(payment)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                  aria-label="Excluir lançamento"
                >
                  <Trash width={16} height={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
