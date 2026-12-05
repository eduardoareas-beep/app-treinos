"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Student, Workout } from "@/lib/types";
import { TEMPLATES } from "@/lib/templates";
import { createWorkout, duplicateWorkout } from "@/lib/workouts";
import { dispatchPush } from "@/lib/dispatchPush";
import { currentWorkout, weekNumber, workoutState } from "@/lib/schedule";

const STATE_LABEL = {
  inativa: "Inativa",
  agendada: "Agendada",
  ativa: "Ativa",
  encerrada: "Encerrada",
} as const;
import { Dumbbell, Plus, Trash, Copy, List, EyeOff } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";

// Ao criar/aplicar uma ficha com outra já ativa, pergunta o que fazer com a atual
// em vez de simplesmente empilhar as duas sem avisar.
type PendingCreate = { kind: "new" } | { kind: "template"; templateId: string } | { kind: "myTemplate"; templateId: string };

export default function TreinosTab({
  studentId,
  student,
  initialWorkouts,
}: {
  studentId: string;
  student: Student;
  initialWorkouts: Workout[];
}) {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [creating, setCreating] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null);
  const [pendingCreate, setPendingCreate] = useState<PendingCreate | null>(null);

  const activeWorkouts = workouts.filter((w) => workoutState(w) === "ativa");
  const winner = activeWorkouts.length > 1 ? currentWorkout(workouts) : null;
  // Modelos salvos pelo personal (aparecem antes dos modelos prontos)
  const [myTemplates, setMyTemplates] = useState<{ id: string; name: string; goal: string | null; days: unknown[] }[] | null>(
    null,
  );

  useEffect(() => {
    if (!showTemplates || myTemplates) return;
    createClient()
      .from("workout_templates")
      .select("id, name, goal, days")
      .order("created_at", { ascending: false })
      .then(({ data }) => setMyTemplates(data ?? []));
  }, [showTemplates, myTemplates]);

  async function handleUseMyTemplate(templateId: string, deactivateCurrent: boolean) {
    setApplyingTemplateId(templateId);
    const { data, error } = await createClient().rpc("apply_template", {
      p_template_id: templateId,
      p_student_ids: [studentId],
      p_start_date: null,
      p_deactivate_current: deactivateCurrent,
    });
    setApplyingTemplateId(null);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    const [createdId] = (data ?? []) as string[];
    dispatchPush();
    router.push(createdId ? `/painel/alunos/${studentId}/ficha/${createdId}` : `/painel/alunos/${studentId}`);
  }

  async function handleNewWorkout(deactivateCurrent: boolean) {
    setCreating(true);
    try {
      const id = await createWorkout(
        createClient(),
        studentId,
        { name: `Ficha ${workouts.length + 1}`, goal: student.goal, days: [] },
        deactivateCurrent,
      );
      dispatchPush();
      router.push(`/painel/alunos/${studentId}/ficha/${id}`);
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteWorkout(workoutId: string) {
    const ok = await confirmDialog({
      title: "Excluir esta ficha?",
      description: "Essa ação não pode ser desfeita.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;

    const supabase = createClient();
    const { error } = await supabase.from("workouts").delete().eq("id", workoutId);

    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setWorkouts((prev) => prev.filter((w) => w.id !== workoutId));
  }

  // Só marca active=false — nada é apagado, a ficha vira histórico (estado "Inativa").
  async function handleDeactivateWorkout(workoutId: string) {
    setDeactivatingId(workoutId);
    const supabase = createClient();
    const { error } = await supabase.from("workouts").update({ active: false }).eq("id", workoutId);
    setDeactivatingId(null);

    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setWorkouts((prev) => prev.map((w) => (w.id === workoutId ? { ...w, active: false } : w)));
  }

  // Dispara a pergunta "desativar a atual?" só quando já existe uma ficha ativa;
  // sem isso, cria direto (comportamento de sempre).
  function startCreate(action: PendingCreate) {
    if (activeWorkouts.length > 0) {
      setPendingCreate(action);
      return;
    }
    runCreate(action, false);
  }

  function runCreate(action: PendingCreate, deactivateCurrent: boolean) {
    setPendingCreate(null);
    if (action.kind === "new") return handleNewWorkout(deactivateCurrent);
    if (action.kind === "template") return handleUseTemplate(action.templateId, deactivateCurrent);
    return handleUseMyTemplate(action.templateId, deactivateCurrent);
  }

  async function handleUseTemplate(templateId: string, deactivateCurrent: boolean) {
    const template = TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;

    setApplyingTemplateId(templateId);
    try {
      const id = await createWorkout(createClient(), studentId, template, deactivateCurrent);
      dispatchPush();
      router.push(`/painel/alunos/${studentId}/ficha/${id}`);
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setApplyingTemplateId(null);
    }
  }

  // Com data de término, a cópia vira a próxima fase; sem término, nasce inativa.
  async function handleDuplicateWorkout(workout: Workout) {
    setDuplicatingId(workout.id);
    try {
      const copy = await duplicateWorkout(createClient(), workout.id);
      setWorkouts((prev) => [copy, ...prev]);
      dispatchPush();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setDuplicatingId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">Fichas de treino</h2>
        <div className="flex flex-wrap gap-2">
          <Link href={`/painel/alunos/${studentId}/gerar`} className="btn-ghost">
            ✨ Gerar com IA
          </Link>
          <button
            type="button"
            onClick={() => setShowTemplates((s) => !s)}
            className="btn-ghost"
          >
            <List width={18} height={18} />
            Usar modelo
          </button>
          <button
            type="button"
            onClick={() => startCreate({ kind: "new" })}
            disabled={creating}
            className="btn-primary"
          >
            <Plus width={18} height={18} />
            {creating ? "Criando..." : "Nova ficha"}
          </button>
        </div>
      </div>

      {activeWorkouts.length > 1 && (
        <div className="mt-4 rounded-xl border border-amber-900/40 bg-amber-950/10 p-3 text-sm text-amber-200">
          Este aluno tem {activeWorkouts.length} fichas ativas ao mesmo tempo (
          {activeWorkouts.map((w) => w.name).join(", ")}).
          {winner && <> Ele vê: <strong>{winner.name}</strong>.</>}
        </div>
      )}

      {pendingCreate && (
        <div className="card mt-4 p-4">
          <p className="font-medium text-zinc-100">
            {activeWorkouts.length === 1
              ? `"${activeWorkouts[0].name}" está ativa.`
              : `${activeWorkouts.length} fichas estão ativas.`}{" "}
            O que fazer com ela antes de criar a nova?
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => runCreate(pendingCreate, true)} className="btn-primary">
              Desativar e criar
            </button>
            <button type="button" onClick={() => runCreate(pendingCreate, false)} className="btn-ghost">
              Manter as duas e criar
            </button>
            <button type="button" onClick={() => setPendingCreate(null)} className="btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {showTemplates && (
        <div className="card mt-4 grid gap-3 p-4 sm:grid-cols-2">
          {(myTemplates ?? []).map((template) => (
            <div key={template.id} className="rounded-xl border border-brand-300/30 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-zinc-100">{template.name}</p>
                <span className="chip">Meu modelo</span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">
                {template.goal ?? "Sem objetivo"} · {template.days.length} dia{template.days.length === 1 ? "" : "s"}
              </p>
              <button
                type="button"
                onClick={() => startCreate({ kind: "myTemplate", templateId: template.id })}
                disabled={applyingTemplateId !== null}
                className="btn-primary mt-3 w-full"
              >
                {applyingTemplateId === template.id ? "Aplicando..." : "Usar este modelo"}
              </button>
            </div>
          ))}
          {TEMPLATES.map((template) => (
            <div key={template.id} className="rounded-xl border border-ink-700 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-zinc-100">{template.name}</p>
                <span className="chip">{template.goal}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">{template.description}</p>
              <button
                type="button"
                onClick={() => startCreate({ kind: "template", templateId: template.id })}
                disabled={applyingTemplateId !== null}
                className="btn-primary mt-3 w-full"
              >
                {applyingTemplateId === template.id ? "Aplicando..." : "Usar este modelo"}
              </button>
            </div>
          ))}
        </div>
      )}

      {workouts.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-2 p-10 text-center">
          <Dumbbell width={28} height={28} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhuma ficha ainda</p>
          <p className="text-sm text-zinc-400">
            Crie a primeira ficha de treino para {student.full_name}.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {workouts.map((workout) => (
            <div key={workout.id} className="card flex items-center gap-3 p-4">
              <Link
                href={`/painel/alunos/${studentId}/ficha/${workout.id}`}
                className="min-w-0 flex-1"
              >
                <p className="truncate font-semibold text-zinc-100">
                  {workout.name}
                </p>
                <p className="truncate text-sm text-zinc-400">
                  {workout.goal || "Sem objetivo"} ·{" "}
                  {STATE_LABEL[workoutState(workout)]}
                  {(() => {
                    const wk = workoutState(workout) === "ativa" ? weekNumber(workout) : null;
                    return wk?.of ? ` · semana ${wk.n} de ${wk.of}` : "";
                  })()}
                </p>
              </Link>
              <button
                type="button"
                onClick={() => handleDuplicateWorkout(workout)}
                disabled={duplicatingId === workout.id}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-brand-300"
                aria-label="Duplicar ficha"
              >
                <Copy width={16} height={16} />
              </button>
              {workoutState(workout) !== "inativa" && (
                <button
                  type="button"
                  onClick={() => handleDeactivateWorkout(workout.id)}
                  disabled={deactivatingId === workout.id}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-amber-300"
                  aria-label="Desativar ficha (vira histórico, sem apagar)"
                  title="Desativar — vira histórico, sem apagar"
                >
                  <EyeOff width={16} height={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteWorkout(workout.id)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                aria-label="Excluir ficha"
              >
                <Trash width={16} height={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
