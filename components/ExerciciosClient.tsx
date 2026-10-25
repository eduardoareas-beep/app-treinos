"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Exercise } from "@/lib/types";
import { MUSCLE_GROUPS } from "@/lib/types";
import { EXERCISES_SEED } from "@/lib/exercisesSeed";
import { EXERCISE_MEDIA } from "@/lib/exerciseMedia";
import { Plus, Trash, List } from "@/components/Icons";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";

export default function ExerciciosClient({
  personalId,
  initialExercises,
}: {
  personalId: string;
  initialExercises: Exercise[];
}) {
  const [exercises, setExercises] = useState<Exercise[]>(initialExercises);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [muscleGroup, setMuscleGroup] = useState<string>(MUSCLE_GROUPS[0]);
  const [imageUrl, setImageUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [instructions, setInstructions] = useState("");

  function resetForm() {
    setName("");
    setMuscleGroup(MUSCLE_GROUPS[0]);
    setImageUrl("");
    setVideoUrl("");
    setInstructions("");
    setError(null);
  }

  const groupsInUse = useMemo(() => {
    const set = new Set(exercises.map((e) => e.muscle_group).filter(Boolean) as string[]);
    return MUSCLE_GROUPS.filter((g) => set.has(g));
  }, [exercises]);

  const filtered = useMemo(() => {
    if (!activeGroup) return exercises;
    return exercises.filter((e) => e.muscle_group === activeGroup);
  }, [exercises, activeGroup]);

  async function handleSave() {
    if (!name.trim()) {
      setError("Informe o nome do exercício.");
      return;
    }
    setSaving(true);
    setError(null);

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("exercises")
      .insert({
        personal_id: personalId,
        name: name.trim(),
        muscle_group: muscleGroup,
        image_url: imageUrl.trim() || null,
        media_url: videoUrl.trim() || null,
        instructions: instructions.trim() || null,
      })
      .select()
      .single();

    setSaving(false);

    if (insertError || !data) {
      setError(insertError?.message ?? "Não foi possível salvar o exercício.");
      return;
    }

    setExercises((prev) => [data as Exercise, ...prev]);
    setShowForm(false);
    resetForm();
  }

  async function handleDelete(id: string) {
    if (!confirm("Excluir este exercício?")) return;

    const supabase = createClient();
    const { error: deleteError } = await supabase
      .from("exercises")
      .delete()
      .eq("id", id);

    if (deleteError) {
      alert(deleteError.message);
      return;
    }

    setExercises((prev) => prev.filter((e) => e.id !== id));
  }

  async function handleLoadLibrary() {
    setLoadingLibrary(true);
    setError(null);

    const existingNames = new Set(
      exercises.map((e) => e.name.trim().toLowerCase()),
    );

    const toInsert = EXERCISES_SEED.filter(
      (seed) => !existingNames.has(seed.name.trim().toLowerCase()),
    ).map((seed) => {
      const media = EXERCISE_MEDIA[seed.name];
      return {
        personal_id: personalId,
        name: seed.name,
        muscle_group: seed.muscle_group,
        image_url: media?.image ?? null,
        image2_url: media?.image2 ?? null,
        media_url: null,
        instructions: null,
      };
    });

    if (toInsert.length === 0) {
      setLoadingLibrary(false);
      return;
    }

    const supabase = createClient();
    const { data, error: insertError } = await supabase
      .from("exercises")
      .insert(toInsert)
      .select();

    setLoadingLibrary(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setExercises((prev) => [...((data ?? []) as Exercise[]), ...prev]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exercícios</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {exercises.length} {exercises.length === 1 ? "exercício" : "exercícios"}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleLoadLibrary}
            disabled={loadingLibrary}
            className="btn-ghost"
          >
            {loadingLibrary ? "Carregando..." : "Carregar biblioteca"}
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="btn-primary"
          >
            <Plus width={18} height={18} />
            Novo
          </button>
        </div>
      </div>

      {showForm && (
        <div className="card mt-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Nome*</label>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Supino reto com barra"
              />
            </div>
            <div>
              <label className="label">Grupo muscular</label>
              <select
                className="input"
                value={muscleGroup}
                onChange={(e) => setMuscleGroup(e.target.value)}
              >
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Imagem / GIF (opcional)</label>
              <input
                className="input"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div>
              <label className="label">Vídeo (opcional)</label>
              <input
                className="input"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://youtube.com/..."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Instruções (opcional)</label>
              <textarea
                className="input min-h-20"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Como executar o movimento"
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

      {error && !showForm && (
        <p className="mt-3 text-sm text-red-400">{error}</p>
      )}

      {groupsInUse.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveGroup(null)}
            className={`chip ${!activeGroup ? "border-brand-300 text-brand-300" : ""}`}
          >
            Todos
          </button>
          {groupsInUse.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setActiveGroup(g)}
              className={`chip ${activeGroup === g ? "border-brand-300 text-brand-300" : ""}`}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
          <List width={32} height={32} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">
            {exercises.length === 0
              ? "Nenhum exercício cadastrado"
              : "Nenhum exercício neste grupo"}
          </p>
          {exercises.length === 0 && (
            <p className="text-sm text-zinc-400">
              Cadastre o primeiro exercício ou carregue a biblioteca padrão.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((exercise) => (
            <div key={exercise.id} className="card flex items-center gap-3 p-3">
              <ExerciseThumb
                imageUrl={exercise.image_url}
                muscleGroup={exercise.muscle_group}
                name={exercise.name}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-zinc-100">
                  {exercise.name}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  {exercise.muscle_group && (
                    <span className="chip">{exercise.muscle_group}</span>
                  )}
                  <ExerciseDemo
                    name={exercise.name}
                    image={exercise.image_url}
                    image2={exercise.image2_url}
                    video={exercise.media_url}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(exercise.id)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                aria-label="Excluir exercício"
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
