"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Student, Workout } from "@/lib/types";
import { TEMPLATES } from "@/lib/templates";
import { dispatchPush } from "@/lib/dispatchPush";
import { addDays } from "@/lib/dates";
import { currentWorkout, endDate, weekNumber, workoutState } from "@/lib/schedule";
import type { ScheduleEntry } from "@/lib/types";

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
  personalId,
  student,
  initialWorkouts,
}: {
  studentId: string;
  personalId: string;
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
    const supabase = createClient();
    const { error } = await supabase.rpc("apply_template", {
      p_template_id: templateId,
      p_student_ids: [studentId],
      p_start_date: null,
      p_deactivate_current: deactivateCurrent,
    });
    if (error) {
      setApplyingTemplateId(null);
      toast.error(friendlyError(error));
      return;
    }
    // A ficha nova é a mais recente do aluno
    const { data: created } = await supabase
      .from("workouts")
      .select("id")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setApplyingTemplateId(null);
    dispatchPush();
    router.push(created ? `/painel/alunos/${studentId}/ficha/${created.id}` : `/painel/alunos/${studentId}`);
  }

  async function handleNewWorkout(deactivateCurrent: boolean) {
    setCreating(true);
    const supabase = createClient();
    const name = `Ficha ${workouts.length + 1}`;

    if (deactivateCurrent) {
      const { error: deactivateError } = await supabase
        .from("workouts")
        .update({ active: false })
        .eq("student_id", studentId)
        .eq("active", true);
      if (deactivateError) {
        setCreating(false);
        toast.error(friendlyError(deactivateError));
        return;
      }
    }

    const { data, error } = await supabase
      .from("workouts")
      .insert({
        student_id: studentId,
        personal_id: personalId,
        name,
        goal: student.goal,
      })
      .select()
      .single();

    setCreating(false);

    if (error || !data) {
      toast.error(error ? friendlyError(error) : "Não foi possível criar a ficha.");
      return;
    }

    dispatchPush();
    router.push(`/painel/alunos/${studentId}/ficha/${data.id}`);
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
    const supabase = createClient();

    if (deactivateCurrent) {
      const { error: deactivateError } = await supabase
        .from("workouts")
        .update({ active: false })
        .eq("student_id", studentId)
        .eq("active", true);
      if (deactivateError) {
        setApplyingTemplateId(null);
        toast.error(friendlyError(deactivateError));
        return;
      }
    }

    const { data: workout, error: workoutError } = await supabase
      .from("workouts")
      .insert({
        student_id: studentId,
        personal_id: personalId,
        name: template.name,
        goal: template.goal,
      })
      .select()
      .single();

    if (workoutError || !workout) {
      setApplyingTemplateId(null);
      toast.error(workoutError ? friendlyError(workoutError) : "Não foi possível criar a ficha a partir do modelo.");
      return;
    }

    for (let dayIndex = 0; dayIndex < template.days.length; dayIndex++) {
      const day = template.days[dayIndex];

      const { data: dayRow, error: dayError } = await supabase
        .from("workout_days")
        .insert({
          workout_id: workout.id,
          label: day.label,
          title: day.title,
          order_index: dayIndex,
        })
        .select()
        .single();

      if (dayError || !dayRow) {
        setApplyingTemplateId(null);
        toast.error(dayError ? friendlyError(dayError) : "Não foi possível criar os dias do modelo.");
        return;
      }

      const itemsToInsert = day.items.map((item, itemIndex) => ({
        day_id: dayRow.id,
        name: item.name,
        muscle_group: item.muscle_group,
        sets: item.sets,
        reps: item.reps,
        rest_seconds: item.rest_seconds,
        order_index: itemIndex,
      }));

      if (itemsToInsert.length > 0) {
        const { error: itemsError } = await supabase
          .from("workout_items")
          .insert(itemsToInsert);

        if (itemsError) {
          setApplyingTemplateId(null);
          toast.error(friendlyError(itemsError));
          return;
        }
      }
    }

    setApplyingTemplateId(null);
    dispatchPush();
    router.push(`/painel/alunos/${studentId}/ficha/${workout.id}`);
  }

  async function handleDuplicateWorkout(workout: Workout) {
    setDuplicatingId(workout.id);
    const supabase = createClient();

    const { data: days, error: daysError } = await supabase
      .from("workout_days")
      .select("*")
      .eq("workout_id", workout.id)
      .order("order_index");

    if (daysError) {
      setDuplicatingId(null);
      toast.error(friendlyError(daysError));
      return;
    }

    const originalEnd = endDate(workout);
    const nextStart = originalEnd ? addDays(originalEnd, 1) : null;
    const { data: oldSchedule } = await supabase
      .from("workout_schedule")
      .select("*")
      .eq("workout_id", workout.id);

    const { data: newWorkout, error: newWorkoutError } = await supabase
      .from("workouts")
      .insert({
        student_id: studentId,
        personal_id: personalId,
        name: `${workout.name} (cópia)`,
        goal: workout.goal,
        // Com data de término, a cópia vira a próxima fase (começa no dia seguinte).
        // Sem término, nasce inativa para não substituir a ficha atual de surpresa.
        active: nextStart ? workout.active : false,
        start_date: nextStart,
        weeks: workout.weeks,
        schedule_mode: workout.schedule_mode,
      })
      .select()
      .single();

    if (newWorkoutError || !newWorkout) {
      setDuplicatingId(null);
      toast.error(newWorkoutError ? friendlyError(newWorkoutError) : "Não foi possível duplicar a ficha.");
      return;
    }

    for (const day of days ?? []) {
      const { data: newDay, error: newDayError } = await supabase
        .from("workout_days")
        .insert({
          workout_id: newWorkout.id,
          label: day.label,
          title: day.title,
          order_index: day.order_index,
        })
        .select()
        .single();

      if (newDayError || !newDay) {
        setDuplicatingId(null);
        toast.error(newDayError ? friendlyError(newDayError) : "Não foi possível duplicar os dias da ficha.");
        return;
      }

      const scheduleRows = ((oldSchedule ?? []) as ScheduleEntry[])
        .filter((s) => s.day_id === day.id)
        .map((s) => ({ workout_id: newWorkout.id, weekday: s.weekday, day_id: newDay.id }));
      if (scheduleRows.length) await supabase.from("workout_schedule").insert(scheduleRows);

      const { data: items, error: itemsError } = await supabase
        .from("workout_items")
        .select("*")
        .eq("day_id", day.id)
        .order("order_index");

      if (itemsError) {
        setDuplicatingId(null);
        toast.error(friendlyError(itemsError));
        return;
      }

      if (items && items.length > 0) {
        const itemsToInsert = items.map((item) => ({
          day_id: newDay.id,
          exercise_id: item.exercise_id,
          name: item.name,
          muscle_group: item.muscle_group,
          image_url: item.image_url,
          image2_url: item.image2_url,
          media_url: item.media_url,
          sets: item.sets,
          reps: item.reps,
          load: item.load,
          rest_seconds: item.rest_seconds,
          notes: item.notes,
          kind: item.kind,
          config: item.config,
          progression: item.progression,
          order_index: item.order_index,
        }));

        const { error: insertItemsError } = await supabase
          .from("workout_items")
          .insert(itemsToInsert);

        if (insertItemsError) {
          setDuplicatingId(null);
          toast.error(friendlyError(insertItemsError));
          return;
        }
      }
    }

    setDuplicatingId(null);
    setWorkouts((prev) => [newWorkout as Workout, ...prev]);
    dispatchPush();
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
