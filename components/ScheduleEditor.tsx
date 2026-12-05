"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Calendar, ChevronRight } from "@/components/Icons";
import { addDays, formatShort, todayISO, WEEKDAYS_SHORT } from "@/lib/dates";
import { endDate, workoutState } from "@/lib/schedule";
import { LIMITS, type ScheduleEntry, type ScheduleMode, type Workout, type WorkoutDay } from "@/lib/types";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";

const STATE_LABEL = {
  inativa: "Inativa",
  agendada: "Agendada",
  ativa: "Ativa",
  encerrada: "Encerrada",
} as const;

// Ordem de exibição: segunda → domingo
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * Agenda da ficha: data de início, duração e modo (dias fixos ou rotação).
 * Salva a cada alteração, como o resto do FichaBuilder.
 */
export default function ScheduleEditor({
  workout,
  days,
  initialSchedule,
  siblings,
  onWorkoutChange,
}: {
  workout: Workout;
  days: WorkoutDay[];
  initialSchedule: ScheduleEntry[];
  siblings: Workout[];
  onWorkoutChange: (patch: Partial<Workout>) => void;
}) {
  const [supabase] = useState(() => createClient());
  const [schedule, setSchedule] = useState<ScheduleEntry[]>(initialSchedule);
  const [saving, setSaving] = useState(false);
  // Agenda já configurada começa recolhida: os exercícios ficam mais perto do topo
  const [open, setOpen] = useState(workout.schedule_mode === "none" && !workout.start_date);

  const dayIds = new Set(days.map((d) => d.id));
  const orderedDays = [...days].sort((a, b) => a.order_index - b.order_index);

  async function updateWorkout(patch: Partial<Workout>) {
    onWorkoutChange(patch);
    setSaving(true);
    const { error } = await supabase.from("workouts").update(patch).eq("id", workout.id);
    setSaving(false);
    if (error) toast.error(friendlyError(error));
  }

  async function setWeekday(weekday: number, dayId: string) {
    setSaving(true);
    const next = schedule.filter((s) => s.weekday !== weekday);
    let error;
    if (dayId) {
      next.push({ workout_id: workout.id, weekday, day_id: dayId });
      ({ error } = await supabase
        .from("workout_schedule")
        .upsert({ workout_id: workout.id, weekday, day_id: dayId }));
    } else {
      ({ error } = await supabase
        .from("workout_schedule")
        .delete()
        .eq("workout_id", workout.id)
        .eq("weekday", weekday));
    }
    setSaving(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    setSchedule(next);
  }

  function changeMode(mode: ScheduleMode) {
    const patch: Partial<Workout> = { schedule_mode: mode };
    if (mode !== "none" && !workout.start_date) patch.start_date = todayISO();
    updateWorkout(patch);
  }

  const state = workoutState(workout);
  const end = endDate(workout);

  // Outras fichas ativas do aluno no mesmo período
  const overlaps = siblings.filter((w) => {
    if (w.id === workout.id || !w.active || !workout.active) return false;
    const aStart = workout.start_date ?? "0000-01-01";
    const aEnd = end ?? "9999-12-31";
    const bStart = w.start_date ?? "0000-01-01";
    const bEnd = endDate(w) ?? "9999-12-31";
    return aStart <= bEnd && bStart <= aEnd;
  });

  return (
    <div className="card mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-2 text-left font-semibold"
        >
          <Calendar width={18} height={18} className="shrink-0 text-zinc-400" />
          Agenda
          <ChevronRight
            width={16}
            height={16}
            className={`shrink-0 text-zinc-400 transition-transform ${open ? "rotate-90" : ""}`}
          />
        </button>
        <div className="flex items-center gap-2">
          {saving && <span className="text-xs text-zinc-500">Salvando…</span>}
          <span className="chip">{STATE_LABEL[state]}</span>
          <label className="flex items-center gap-1.5 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={workout.active}
              onChange={(e) => updateWorkout({ active: e.target.checked })}
            />
            Liberada
          </label>
        </div>
      </div>

      {!open && (
        <p className="mt-1 text-xs text-zinc-400">
          {{ none: "Sem agenda", weekly: "Dias fixos", rotation: "Rotação" }[workout.schedule_mode]}
          {workout.start_date ? ` · início ${formatShort(workout.start_date)}` : ""}
          {end ? ` · até ${formatShort(end)}` : workout.start_date ? " · sem término" : ""}
        </p>
      )}

      {open && (
        <>
      <div className="mt-4 flex gap-1 rounded-xl border border-ink-700 bg-ink-850 p-1">
        {(
          [
            { id: "none", label: "Sem agenda" },
            { id: "weekly", label: "Dias fixos" },
            { id: "rotation", label: "Rotação" },
          ] as { id: ScheduleMode; label: string }[]
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => changeMode(m.id)}
            className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold ${
              workout.schedule_mode === m.id ? "bg-brand-300 text-on-brand" : "text-zinc-400"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <p className="mt-2 text-xs text-zinc-500">
        {workout.schedule_mode === "none" &&
          "O aluno escolhe o treino (A, B, C…) quando quiser. Sem treino do dia."}
        {workout.schedule_mode === "weekly" &&
          "Cada dia da semana tem um treino. O app mostra o treino de hoje e conta os perdidos."}
        {workout.schedule_mode === "rotation" &&
          "A → B → C → A… O treino de hoje é o próximo depois do último concluído."}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="start-date">
            Início
          </label>
          <input
            id="start-date"
            type="date"
            className="input"
            value={workout.start_date ?? ""}
            onChange={(e) => updateWorkout({ start_date: e.target.value || null })}
          />
        </div>
        <div>
          <label className="label" htmlFor="weeks">
            Duração (semanas)
          </label>
          <input
            id="weeks"
            type="number"
            inputMode="numeric"
            onWheel={(e) => e.currentTarget.blur()}
            min={LIMITS.workoutWeeks.min}
            max={LIMITS.workoutWeeks.max}
            placeholder="Sem término"
            className="input"
            defaultValue={workout.weeks ?? ""}
            onBlur={(e) => {
              const n = e.target.value ? Math.min(52, Math.max(1, Number(e.target.value))) : null;
              if (n !== workout.weeks) updateWorkout({ weeks: n });
            }}
          />
        </div>
      </div>
      {workout.start_date && (
        <p className="mt-2 text-xs text-zinc-400">
          {formatShort(workout.start_date)}
          {end ? ` até ${formatShort(end)}` : " · sem data de término"}
          {state === "agendada" && " · o aluno passa a ver a ficha no dia do início"}
        </p>
      )}

      {workout.schedule_mode === "weekly" && (
        <div className="mt-4 grid grid-cols-7 gap-1.5">
          {WEEK_ORDER.map((wd) => {
            const entry = schedule.find((s) => s.weekday === wd && dayIds.has(s.day_id));
            return (
              <div key={wd} className="text-center">
                <p className="mb-1 text-[11px] font-medium text-zinc-400">{WEEKDAYS_SHORT[wd]}</p>
                <select
                  aria-label={`Treino de ${WEEKDAYS_SHORT[wd]}`}
                  className={`w-full appearance-none rounded-lg border px-0 py-2 text-center text-sm font-bold outline-none ${
                    entry
                      ? "border-brand-300 bg-brand-300 text-on-brand"
                      : "border-ink-700 bg-ink-850 text-zinc-500"
                  }`}
                  value={entry?.day_id ?? ""}
                  onChange={(e) => setWeekday(wd, e.target.value)}
                >
                  <option value="">—</option>
                  {orderedDays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      )}
      {workout.schedule_mode === "weekly" && orderedDays.length === 0 && (
        <p className="mt-2 text-xs text-amber-300">Adicione os dias de treino abaixo para montar a agenda.</p>
      )}

        </>
      )}

      {overlaps.length > 0 && (
        <p className="mt-3 rounded-xl border border-amber-300/40 bg-amber-300/10 p-3 text-xs text-amber-200">
          Atenção: {overlaps.map((w) => `“${w.name}”`).join(", ")} também está ativa nesse período. O
          aluno vê só a de início mais recente.
          {workout.start_date && !end && " Dica: defina a duração ou comece esta ficha depois."}
          {end && ` Uma próxima fase poderia começar em ${formatShort(addDays(end, 1))}.`}
        </p>
      )}
    </div>
  );
}
