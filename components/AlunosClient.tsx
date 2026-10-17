"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Student } from "@/lib/types";
import { Users, Plus } from "@/components/Icons";

export default function AlunosClient({
  personalId,
  initialStudents,
}: {
  personalId: string;
  initialStudents: Student[];
}) {
  const [students, setStudents] = useState<Student[]>(initialStudents);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [goal, setGoal] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  function resetForm() {
    setFullName("");
    setGoal("");
    setEmail("");
    setPhone("");
    setError(null);
  }

  async function handleSave() {
    if (!fullName.trim()) {
      setError("Informe o nome do aluno.");
      return;
    }
    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("students")
      .insert({
        personal_id: personalId,
        full_name: fullName.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        goal: goal.trim() || null,
      })
      .select()
      .single();

    setSaving(false);

    if (insertError || !data) {
      setError(insertError?.message ?? "Não foi possível salvar o aluno.");
      return;
    }

    setStudents((prev) => [data as Student, ...prev]);
    setShowForm(false);
    resetForm();
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Alunos</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {students.length} {students.length === 1 ? "aluno" : "alunos"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary"
        >
          <Plus width={18} height={18} />
          Novo aluno
        </button>
      </div>

      {showForm && (
        <div className="card mt-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Nome*</label>
              <input
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nome completo"
              />
            </div>
            <div>
              <label className="label">Objetivo</label>
              <input
                className="input"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ex: Hipertrofia"
              />
            </div>
            <div>
              <label className="label">E-mail</label>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemplo.com"
              />
            </div>
            <div>
              <label className="label">Telefone</label>
              <input
                className="input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999"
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

      {students.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
          <Users width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhum aluno cadastrado</p>
          <p className="text-sm text-zinc-400">
            Adicione seu primeiro cliente para começar a montar fichas de
            treino.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="btn-primary mt-2"
          >
            <Plus width={18} height={18} />
            Novo aluno
          </button>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {students.map((student) => (
            <Link
              key={student.id}
              href={`/painel/alunos/${student.id}`}
              className="card flex items-center gap-3 p-4 hover:border-brand-300/60"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
                {student.full_name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-zinc-100">
                  {student.full_name}
                </p>
                <p className="truncate text-sm text-zinc-400">
                  {student.goal || student.email || "Sem objetivo definido"}
                </p>
              </div>
              <span className="chip shrink-0">{student.invite_code}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
