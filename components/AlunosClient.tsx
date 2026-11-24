"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Student } from "@/lib/types";
import { Users, Plus } from "@/components/Icons";
import { sortByAttention, STATUS_INFO, type Adherence, type AdherenceStatus } from "@/lib/adherence";
import ApplyTemplateDialog from "@/components/ApplyTemplateDialog";
import { CHURN_INFO, sortByRisk, type ChurnLevel, type ChurnRisk } from "@/lib/churn";

type SortKey = "recentes" | "status" | "adesao" | "ultimo" | "risco";

export default function AlunosClient({
  personalId,
  initialStudents,
  adherence,
  initialStatus,
  risk,
  initialRisk,
  initialNew = false,
}: {
  personalId: string;
  initialStudents: Student[];
  adherence: Record<string, Adherence>;
  initialStatus: AdherenceStatus | null;
  risk: Record<string, ChurnRisk>;
  initialRisk: ChurnLevel | null;
  initialNew?: boolean;
}) {
  const router = useRouter();
  const [students] = useState<Student[]>(initialStudents);
  const [statusFilter, setStatusFilter] = useState<AdherenceStatus | null>(initialStatus);
  const [riskFilter, setRiskFilter] = useState<ChurnLevel | null>(initialRisk);
  const [sortKey, setSortKey] = useState<SortKey>(initialRisk ? "risco" : initialStatus ? "status" : "recentes");

  const [query, setQuery] = useState("");
  const needle = normalize(query.trim());

  const visible = students
    .filter((s) => !needle || normalize(`${s.full_name} ${s.email ?? ""} ${s.phone ?? ""}`).includes(needle))
    .filter((s) => !statusFilter || adherence[s.id]?.status === statusFilter)
    .filter((s) => !riskFilter || risk[s.id]?.level === riskFilter)
    .sort((a, b) => {
      if (sortKey === "risco") return sortByRisk(risk[a.id], risk[b.id]) || b.created_at.localeCompare(a.created_at);
      const A = adherence[a.id];
      const B = adherence[b.id];
      if (sortKey === "recentes" || !A || !B) return b.created_at.localeCompare(a.created_at);
      if (sortKey === "status") return sortByAttention(A, B);
      if (sortKey === "adesao") return (A.rate ?? 2) - (B.rate ?? 2);
      return (B.daysSince ?? 999) - (A.daysSince ?? 999);
    });
  const [showForm, setShowForm] = useState(initialNew);
  const [applying, setApplying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seleção múltipla: aplicar um modelo a vários alunos de uma vez sem repetir
  // o fluxo um a um (ver critique de usabilidade da área do personal).
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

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

    resetForm();
    router.push(`/painel/alunos/${data.id}`);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Alunos</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {students.length} {students.length === 1 ? "aluno" : "alunos"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/painel/importar?aba=alunos" className="btn-ghost">
            Importar planilha
          </Link>
          <Link href="/painel/importar?aba=fichas" className="btn-ghost">
            Importar fichas
          </Link>
          <button type="button" onClick={() => setApplying(true)} className="btn-ghost">
            Aplicar modelo
          </button>
          {students.length > 0 && (
            <button
              type="button"
              onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
              className="btn-ghost"
            >
              {selectMode ? "Cancelar seleção" : "Selecionar"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="btn-primary"
          >
            <Plus width={18} height={18} />
            Novo aluno
          </button>
        </div>
      </div>

      {selectMode && (
        <div className="card mt-3 flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="text-sm text-zinc-300">
            {selectedIds.size} aluno{selectedIds.size === 1 ? "" : "s"} selecionado{selectedIds.size === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => setApplying(true)}
              className="btn-primary disabled:opacity-40"
            >
              Aplicar modelo aos selecionados
            </button>
            <button type="button" onClick={exitSelectMode} className="btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <div className="card mt-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-student-name">Nome*</label>
              <input
                id="new-student-name"
                className="input"
                required
                autoFocus
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nome completo"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-student-goal">Objetivo</label>
              <input
                id="new-student-goal"
                className="input"
                maxLength={160}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ex: Hipertrofia"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-student-email">E-mail</label>
              <input
                id="new-student-email"
                className="input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemplo.com"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-student-phone">Telefone</label>
              <input
                id="new-student-phone"
                className="input"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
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
              {saving ? "Salvando..." : "Salvar e configurar aluno"}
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
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="btn-primary"
            >
              <Plus width={18} height={18} />
              Novo aluno
            </button>
            <Link href="/painel/importar?aba=alunos" className="btn-ghost">
              Importar planilha
            </Link>
          </div>
        </div>
      ) : (
        <>
        <input
          type="search"
          className="input mt-4"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nome, e-mail ou telefone"
          aria-label="Buscar aluno"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setStatusFilter(null);
              setRiskFilter(null);
            }}
            className={`chip ${statusFilter == null && riskFilter == null ? "border-brand-300 text-brand-300" : ""}`}
          >
            Todos
          </button>
          {(Object.keys(STATUS_INFO) as AdherenceStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(statusFilter === st ? null : st)}
              className={`chip gap-1.5 ${statusFilter === st ? "border-brand-300 text-brand-300" : ""}`}
            >
              <span className={`h-2 w-2 rounded-full ${STATUS_INFO[st].color}`} />
              {STATUS_INFO[st].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setRiskFilter(riskFilter === "alto" ? null : "alto");
              if (riskFilter !== "alto") setSortKey("risco");
            }}
            className={`chip gap-1.5 ${riskFilter === "alto" ? "border-brand-300 text-brand-300" : ""}`}
          >
            <span className={`h-2 w-2 rounded-full ${CHURN_INFO.alto.color}`} />
            {CHURN_INFO.alto.label}
          </button>
          <select
            aria-label="Ordenar"
            className="input ml-auto w-auto py-1.5 text-xs"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
          >
            <option value="recentes">Mais recentes</option>
            <option value="status">Precisa de atenção</option>
            <option value="adesao">Menor adesão</option>
            <option value="ultimo">Mais tempo sem treinar</option>
            <option value="risco">Maior risco de churn</option>
          </select>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {visible.length === 0 && (
            <p className="text-sm text-zinc-400">
              {needle ? `Nenhum aluno encontrado para “${query.trim()}”.` : "Nenhum aluno com esse filtro."}
            </p>
          )}
          {visible.map((student) => {
            const a = adherence[student.id];
            const r = risk[student.id];
            const showRisk = r && r.level !== "baixo";
            const cardClassName = `card flex items-center gap-3 p-4 text-left hover:border-brand-300/60 ${
              selectMode && selectedIds.has(student.id) ? "border-brand-300" : ""
            }`;
            const cardContent = (
              <>
              {selectMode && (
                <input
                  type="checkbox"
                  checked={selectedIds.has(student.id)}
                  onChange={() => toggleSelected(student.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="h-5 w-5 shrink-0"
                  aria-label={`Selecionar ${student.full_name}`}
                />
              )}
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
                {student.full_name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-zinc-100">
                  {student.full_name}
                </p>
                <p
                  className="truncate text-sm text-zinc-400"
                  title={showRisk ? r.reasons.join(" · ") : undefined}
                >
                  {showRisk ? (
                    // Motivo de maior peso, visível como texto — um title não aparece em touch,
                    // e esse é o dado mais importante do card (por que esse aluno está em risco).
                    <span className={r.level === "alto" ? "text-red-300" : "text-amber-200"}>
                      {`Risco ${r.score} · ${r.reasons[0]}`}
                    </span>
                  ) : a ? (
                    `${a.rate != null ? `${Math.round(a.rate * 100)}% · ` : ""}${
                      a.daysSince == null ? "nunca treinou" : `último há ${a.daysSince}d`
                    }`
                  ) : (
                    student.goal || student.email || "Sem objetivo definido"
                  )}
                </p>
              </div>
              {a ? (
                <span className="chip shrink-0 gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${STATUS_INFO[a.status].color}`} />
                  {STATUS_INFO[a.status].label}
                </span>
              ) : (
                <span className="chip shrink-0">{student.invite_code}</span>
              )}
              </>
            );
            return selectMode ? (
              <button
                key={student.id}
                type="button"
                onClick={() => toggleSelected(student.id)}
                className={cardClassName}
              >
                {cardContent}
              </button>
            ) : (
              <Link key={student.id} href={`/painel/alunos/${student.id}`} className={cardClassName}>
                {cardContent}
              </Link>
            );
          })}
        </div>
        </>
      )}
      {applying && (
        <ApplyTemplateDialog
          students={students}
          adherence={adherence}
          initialSelected={selectMode ? Array.from(selectedIds) : undefined}
          onClose={() => {
            setApplying(false);
            if (selectMode) exitSelectMode();
          }}
        />
      )}
    </div>
  );
}

// Busca sem diferenciar maiúsculas nem acentos ("jose" encontra "José")
function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
