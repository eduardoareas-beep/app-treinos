"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Payment, Student } from "@/lib/types";
import { Check, Money, Plus, Trash } from "@/components/Icons";

type StudentLite = Pick<Student, "id" | "full_name">;

function todayISODate() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function formatBRL(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function FinanceiroClient({
  personalId,
  initialPayments,
  students,
}: {
  personalId: string;
  initialPayments: Payment[];
  students: StudentLite[];
}) {
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [studentId, setStudentId] = useState<string>(students[0]?.id ?? "");
  const [description, setDescription] = useState("Mensalidade");
  const [valor, setValor] = useState("");
  const [dueDate, setDueDate] = useState(todayISODate());

  const studentsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) map.set(s.id, s.full_name);
    return map;
  }, [students]);

  const today = todayISODate();

  const { recebido, aReceber, atrasado } = useMemo(() => {
    let recebido = 0;
    let aReceber = 0;
    let atrasado = 0;
    for (const p of payments) {
      if (p.paid) {
        recebido += p.amount;
      } else {
        aReceber += p.amount;
        if (p.due_date < today) atrasado += p.amount;
      }
    }
    return { recebido, aReceber, atrasado };
  }, [payments, today]);

  const sorted = useMemo(
    () =>
      [...payments].sort((a, b) =>
        b.due_date.localeCompare(a.due_date),
      ),
    [payments],
  );

  function resetForm() {
    setStudentId(students[0]?.id ?? "");
    setDescription("Mensalidade");
    setValor("");
    setDueDate(todayISODate());
    setError(null);
  }

  async function handleSave() {
    if (!studentId) {
      setError("Selecione um cliente.");
      return;
    }
    if (!description.trim()) {
      setError("Informe a descrição.");
      return;
    }

    const amount = parseFloat(valor.replace(",", "."));
    if (Number.isNaN(amount)) {
      setError("Informe um valor válido.");
      return;
    }

    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("payments")
      .insert({
        personal_id: personalId,
        student_id: studentId,
        description: description.trim(),
        amount,
        due_date: dueDate,
      })
      .select()
      .single();

    setSaving(false);

    if (insertError || !data) {
      setError(insertError?.message ?? "Não foi possível salvar o lançamento.");
      return;
    }

    setPayments((prev) => [...prev, data as Payment]);
    setShowForm(false);
    resetForm();
  }

  async function handleTogglePaid(payment: Payment) {
    const nextPaid = !payment.paid;
    const supabase = createClient();
    const { error: updateError } = await supabase
      .from("payments")
      .update({
        paid: nextPaid,
        paid_date: nextPaid ? new Date().toISOString() : null,
      })
      .eq("id", payment.id);

    if (updateError) {
      alert(updateError.message);
      return;
    }

    setPayments((prev) =>
      prev.map((p) =>
        p.id === payment.id
          ? { ...p, paid: nextPaid, paid_date: nextPaid ? new Date().toISOString() : null }
          : p,
      ),
    );
  }

  async function handleDelete(id: string) {
    if (!confirm("Excluir este lançamento?")) return;

    const supabase = createClient();
    const { error: deleteError } = await supabase
      .from("payments")
      .delete()
      .eq("id", id);

    if (deleteError) {
      alert(deleteError.message);
      return;
    }

    setPayments((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="mt-1 text-sm text-zinc-400">Controle de mensalidades</p>
          <p className="mt-1 text-xs text-zinc-500">
            Apenas controle/registro — o app não processa cobranças ou pagamentos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          disabled={students.length === 0}
          className="btn-primary"
        >
          <Plus width={18} height={18} />
          Lançar
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="label">Recebido</p>
          <p className="mt-1 text-xl font-bold text-emerald-400">
            {formatBRL(recebido)}
          </p>
        </div>
        <div className="card p-4">
          <p className="label">A receber</p>
          <p className="mt-1 text-xl font-bold text-brand-300">
            {formatBRL(aReceber)}
          </p>
        </div>
        <div className="card p-4">
          <p className="label">Atrasado</p>
          <p className="mt-1 text-xl font-bold text-red-400">
            {formatBRL(atrasado)}
          </p>
        </div>
      </div>

      {showForm && (
        <div className="card mt-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Cliente*</label>
              <select
                className="input"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Descrição</label>
              <input
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Mensalidade"
              />
            </div>
            <div>
              <label className="label">Valor (R$)</label>
              <input
                className="input"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="Ex: 150,00"
              />
            </div>
            <div>
              <label className="label">Vencimento</label>
              <input
                type="date"
                className="input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary"
            >
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="btn-ghost"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && !showForm && <p className="mt-3 text-sm text-red-400">{error}</p>}

      {students.length === 0 && (
        <p className="mt-3 text-sm text-zinc-500">
          Cadastre um cliente para poder lançar mensalidades.
        </p>
      )}

      {sorted.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
          <Money width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhum lançamento cadastrado</p>
          <p className="text-sm text-zinc-400">
            Lance a primeira mensalidade de um cliente.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sorted.map((payment) => {
            const isLate = !payment.paid && payment.due_date < today;
            const studentName = studentsById.get(payment.student_id) ?? "Aluno";
            const dueDateLabel = new Date(
              `${payment.due_date}T00:00:00`,
            ).toLocaleDateString("pt-BR");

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
                  <p className="truncate font-semibold text-zinc-100">{studentName}</p>
                  <p className="truncate text-sm text-zinc-400">{payment.description}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Vence {dueDateLabel}
                    {isLate && <span className="text-red-400"> (atrasado)</span>}
                    {payment.paid && <span className="text-emerald-400"> (pago)</span>}
                  </p>
                </div>

                <p className="shrink-0 font-bold text-zinc-100">
                  {formatBRL(payment.amount)}
                </p>

                <button
                  type="button"
                  onClick={() => handleDelete(payment.id)}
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
