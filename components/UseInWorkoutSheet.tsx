"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_CONFIG } from "@/lib/blocks";
import { itemFromCatalog, itemFromExercise, type CatalogExercise } from "@/lib/exerciseCatalog";
import type { Exercise } from "@/lib/types";
import { friendlyError } from "@/lib/errorMessage";

type Day = { id: string; label: string; title: string | null; order_index: number };
type WorkoutOpt = {
  id: string;
  name: string;
  student_id: string;
  students: { full_name: string } | null;
  workout_days: Day[];
};

type Target = { kind: "catalog"; exercise: CatalogExercise } | { kind: "mine"; exercise: Exercise };

/**
 * "Usar na ficha": escolhe a ficha e o dia e adiciona o exercício. Item do
 * catálogo entra com a foto do catálogo, sem criar cópia em `exercises`.
 */
export default function UseInWorkoutSheet({
  supabase,
  personalId,
  target,
  onClose,
}: {
  supabase: SupabaseClient;
  personalId: string;
  target: Target;
  onClose: () => void;
}) {
  const [workouts, setWorkouts] = useState<WorkoutOpt[] | null>(null);
  const [workoutId, setWorkoutId] = useState("");
  const [dayId, setDayId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ studentId: string; workoutId: string } | null>(null);

  useEffect(() => {
    let alive = true;
    supabase
      .from("workouts")
      .select("id, name, student_id, students(full_name), workout_days(id, label, title, order_index)")
      .eq("personal_id", personalId)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) {
          setError(friendlyError(err));
          setWorkouts([]);
          return;
        }
        const list = ((data ?? []) as unknown as WorkoutOpt[]).map((w) => ({
          ...w,
          workout_days: [...(w.workout_days ?? [])].sort((a, b) => a.order_index - b.order_index),
        }));
        setWorkouts(list);
        if (list[0]) {
          setWorkoutId(list[0].id);
          setDayId(list[0].workout_days[0]?.id ?? "");
        }
      });
    return () => {
      alive = false;
    };
  }, [supabase, personalId]);

  const current = workouts?.find((w) => w.id === workoutId);

  async function handleAdd() {
    if (!current || !dayId) return;
    setSaving(true);
    setError(null);
    const { count } = await supabase
      .from("workout_items")
      .select("id", { count: "exact", head: true })
      .eq("day_id", dayId);
    const snap = target.kind === "catalog" ? itemFromCatalog(target.exercise) : itemFromExercise(target.exercise);
    const { error: insertError } = await supabase.from("workout_items").insert({
      day_id: dayId,
      exercise_id: snap.exercise_id,
      catalog_id: snap.catalog_id,
      name: snap.name,
      muscle_group: snap.muscle_group,
      image_url: snap.image_url,
      image2_url: snap.image2_url,
      media_url: snap.media_url,
      sets: "3",
      reps: "12",
      kind: "strength",
      config: DEFAULT_CONFIG.strength,
      order_index: count ?? 0,
    });
    setSaving(false);
    if (insertError) {
      setError(friendlyError(insertError));
      return;
    }
    setAdded({ studentId: current.student_id, workoutId: current.id });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/70 p-0 sm:items-center sm:justify-center sm:p-4" onClick={onClose}>
      <div className="card w-full max-w-md rounded-b-none p-5 sm:rounded-b-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-zinc-100">Usar na ficha</h3>
            <p className="mt-0.5 truncate text-sm text-zinc-400">{target.exercise.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-200" aria-label="Fechar">
            ✕
          </button>
        </div>

        {added ? (
          <div className="mt-4">
            <p className="text-sm text-zinc-200">Adicionado ao fim do dia escolhido (3 × 12). Ajuste séries e carga na ficha.</p>
            <div className="mt-4 flex gap-2">
              <Link href={`/painel/alunos/${added.studentId}/ficha/${added.workoutId}`} className="btn-primary flex-1">
                Abrir ficha
              </Link>
              <button type="button" onClick={onClose} className="btn-ghost">
                Fechar
              </button>
            </div>
          </div>
        ) : workouts === null ? (
          <p className="mt-4 text-sm text-zinc-500">Carregando fichas…</p>
        ) : workouts.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-400">
            {error ?? "Você ainda não tem fichas ativas. Crie uma ficha para um aluno e volte aqui."}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <label className="label">Ficha</label>
              <select
                className="input"
                value={workoutId}
                onChange={(e) => {
                  setWorkoutId(e.target.value);
                  setDayId(workouts.find((w) => w.id === e.target.value)?.workout_days[0]?.id ?? "");
                }}
              >
                {workouts.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.students?.full_name ?? "Aluno"} — {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Dia</label>
              {current && current.workout_days.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {current.workout_days.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDayId(d.id)}
                      className={`chip ${dayId === d.id ? "border-brand-300 text-brand-300" : ""}`}
                    >
                      {d.label}
                      {d.title ? ` · ${d.title}` : ""}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-zinc-500">Esta ficha ainda não tem dias.</p>
              )}
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <button type="button" onClick={handleAdd} disabled={saving || !dayId} className="btn-primary w-full">
              {saving ? "Adicionando…" : "Adicionar ao dia"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
