"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ChevronLeft } from "@/components/Icons";
import DraftEditor from "@/components/ai/DraftEditor";
import { saveDraftAsWorkout } from "@/lib/saveDraft";
import { dispatchPush } from "@/lib/dispatchPush";
import type { DraftWorkout } from "@/lib/ai/workoutSchema";
import type { Student } from "@/lib/types";
import { friendlyError } from "@/lib/errorMessage";

// Ao salvar com uma ficha já ativa, pergunta o que fazer com ela em vez de
// simplesmente empilhar as duas sem avisar (mesmo padrão de TreinosTab.tsx —
// esse fluxo de IA é um caminho separado que também cria fichas).
type PendingSave = "ask" | null;

type Level = "iniciante" | "intermediario" | "avancado";

async function callGenerate(body: Record<string, unknown>): Promise<DraftWorkout> {
  const res = await fetch("/api/ai/generate-workout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.workout) throw new Error(json.error ?? "Não foi possível gerar a ficha.");
  return json.workout as DraftWorkout;
}

/** "Gerar com IA": pedido → rascunho editável → ficha salva. */
export default function WorkoutGenerator({
  personalId,
  student,
  hasAnamnese,
  knownRestrictions,
  activeWorkoutNames,
}: {
  personalId: string;
  student: Student;
  hasAnamnese: boolean;
  knownRestrictions: string[];
  activeWorkoutNames: string[];
}) {
  const router = useRouter();
  const [description, setDescription] = useState(
    student.goal ? `Objetivo: ${student.goal}.` : "",
  );
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [sessionMinutes, setSessionMinutes] = useState(60);
  const [level, setLevel] = useState<Level>("iniciante");
  const [draft, setDraft] = useState<DraftWorkout | null>(null);
  const [adjustment, setAdjustment] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addNew, setAddNew] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingSave>(null);

  const base = { studentId: student.id, description, daysPerWeek, sessionMinutes, level };

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      setDraft(await callGenerate(base));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function adjust() {
    if (!draft || !adjustment.trim()) return;
    setLoading(true);
    setError(null);
    try {
      setDraft(await callGenerate({ ...base, currentDraft: draft, adjustment }));
      setAdjustment("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function requestSave() {
    if (activeWorkoutNames.length > 0) {
      setPendingSave("ask");
      return;
    }
    save(false);
  }

  async function save(deactivateCurrent: boolean) {
    if (!draft) return;
    setPendingSave(null);
    setSaving(true);
    setError(null);
    try {
      const workoutId = await saveDraftAsWorkout(createClient(), {
        personalId,
        studentId: student.id,
        draft,
        addNewToLibrary: addNew,
        deactivateCurrent,
      });
      dispatchPush();
      router.push(`/painel/alunos/${student.id}/ficha/${workoutId}`);
    } catch (e) {
      setError(friendlyError(e, "Não foi possível salvar."));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Link
        href={`/painel/alunos/${student.id}`}
        className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
      >
        <ChevronLeft width={16} height={16} />
        {student.full_name}
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">✨ Gerar ficha com IA</h1>

      {knownRestrictions.length > 0 && (
        // Lesão/restrição conhecida precisa estar visível aqui, não só na anamnese —
        // é o momento em que o personal está prestes a confirmar um plano gerado por
        // IA para esse corpo específico (ver critique de usabilidade da área do personal).
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="font-semibold text-amber-200">⚠️ Restrição conhecida deste aluno</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-amber-100">
            {knownRestrictions.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-200/80">
            Revise a ficha gerada considerando isso antes de salvar.
          </p>
        </div>
      )}

      <div className="card space-y-4 p-5">
        <div>
          <label className="label" htmlFor="ai-desc">
            Descreva o aluno e o que você quer
          </label>
          <textarea
            id="ai-desc"
            rows={4}
            className="input resize-y"
            placeholder="Ex.: mulher, 35 anos, quer emagrecer e ganhar força. Dor no joelho direito. Treina em academia completa."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="label">
            Treinos por semana
            <select
              className="input mt-1.5 normal-case"
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}x
                </option>
              ))}
            </select>
          </label>
          <label className="label">
            Duração da sessão
            <select
              className="input mt-1.5 normal-case"
              value={sessionMinutes}
              onChange={(e) => setSessionMinutes(Number(e.target.value))}
            >
              {[30, 45, 60, 75, 90].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
          <label className="label">
            Nível
            <select
              className="input mt-1.5 normal-case"
              value={level}
              onChange={(e) => setLevel(e.target.value as Level)}
            >
              <option value="iniciante">Iniciante</option>
              <option value="intermediario">Intermediário</option>
              <option value="avancado">Avançado</option>
            </select>
          </label>
        </div>
        {hasAnamnese ? (
          <p className="text-xs text-zinc-500">
            A anamnese e a última avaliação do aluno são enviadas à IA para respeitar lesões e restrições (sem nome,
            e-mail ou telefone).
          </p>
        ) : (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            ⚠️ Este aluno não tem anamnese. Preencha antes para a IA considerar lesões e restrições.
          </p>
        )}
        <button
          type="button"
          onClick={generate}
          disabled={loading || description.trim().length < 3}
          className="btn-primary"
        >
          {loading && !draft ? "Gerando… (até 1 min)" : draft ? "Gerar de novo" : "Gerar ficha"}
        </button>
      </div>

      {error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      {draft && (
        <>
          <DraftEditor draft={draft} onChange={setDraft} />

          <div className="card space-y-3 p-4">
            <label className="label" htmlFor="ai-adjust">
              Pedir ajuste
            </label>
            <div className="flex gap-2">
              <input
                id="ai-adjust"
                className="input"
                placeholder="Ex.: troca agachamento livre por leg press; mais volume de costas"
                value={adjustment}
                onChange={(e) => setAdjustment(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && adjust()}
              />
              <button
                type="button"
                onClick={adjust}
                disabled={loading || !adjustment.trim()}
                className="btn-ghost shrink-0"
              >
                {loading ? "Ajustando…" : "Ajustar"}
              </button>
            </div>
          </div>

          <div className="card flex flex-wrap items-center gap-3 p-4">
            <label className="flex flex-1 items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={addNew} onChange={(e) => setAddNew(e.target.checked)} />
              Adicionar exercícios novos à minha biblioteca
            </label>
            <button type="button" onClick={requestSave} disabled={saving || loading} className="btn-primary">
              {saving ? "Criando…" : "Criar ficha"}
            </button>
          </div>

          {pendingSave && (
            <div className="card p-4">
              <p className="font-medium text-zinc-100">
                {activeWorkoutNames.length === 1
                  ? `"${activeWorkoutNames[0]}" está ativa.`
                  : `${activeWorkoutNames.length} fichas estão ativas.`}{" "}
                O que fazer com ela antes de criar a nova?
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => save(true)} className="btn-primary">
                  Desativar e criar
                </button>
                <button type="button" onClick={() => save(false)} className="btn-ghost">
                  Manter as duas e criar
                </button>
                <button type="button" onClick={() => setPendingSave(null)} className="btn-ghost">
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
