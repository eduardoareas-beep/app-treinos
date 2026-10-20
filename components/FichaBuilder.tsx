"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Exercise, ScheduleEntry, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import ScheduleEditor from "@/components/ScheduleEditor";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";
import { ChevronLeft, Plus, Print, Trash } from "@/components/Icons";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

type ItemTextField = "sets" | "reps" | "load" | "notes";

/**
 * FichaBuilder — editor principal da ficha de treino (dias A/B/C + exercícios).
 * Salva cada mudança no Supabase ao perder o foco do campo / ao clicar numa
 * ação; não há um botão "salvar" geral.
 */
export default function FichaBuilder({
  studentId,
  workoutId,
  initialWorkout,
  initialDays,
  initialItems,
  library,
  initialSchedule,
  siblings,
}: {
  studentId: string;
  workoutId: string;
  initialWorkout: Workout;
  initialDays: WorkoutDay[];
  initialItems: WorkoutItem[];
  library: Exercise[];
  initialSchedule: ScheduleEntry[];
  siblings: Workout[];
}) {
  const [supabase] = useState(() => createClient());
  const [workout, setWorkout] = useState<Workout>(initialWorkout);
  const [days, setDays] = useState<WorkoutDay[]>(initialDays);
  const [items, setItems] = useState<WorkoutItem[]>(initialItems);
  const [addingDay, setAddingDay] = useState(false);

  async function handleWorkoutBlur(field: "name" | "goal", value: string) {
    const parsed = field === "goal" && value.trim() === "" ? null : value;
    setWorkout((prev) => ({ ...prev, [field]: parsed }));

    const { error } = await supabase
      .from("workouts")
      .update({ [field]: parsed })
      .eq("id", workoutId);
    if (error) alert(error.message);
  }

  async function handleDayTitleBlur(dayId: string, value: string) {
    const parsed = value.trim() === "" ? null : value;
    setDays((prev) => prev.map((d) => (d.id === dayId ? { ...d, title: parsed } : d)));

    const { error } = await supabase
      .from("workout_days")
      .update({ title: parsed })
      .eq("id", dayId);
    if (error) alert(error.message);
  }

  async function handleDeleteDay(dayId: string) {
    if (!confirm("Excluir este dia de treino? Essa ação não pode ser desfeita.")) return;

    const { error } = await supabase.from("workout_days").delete().eq("id", dayId);
    if (error) {
      alert(error.message);
      return;
    }

    setDays((prev) => prev.filter((d) => d.id !== dayId));
    setItems((prev) => prev.filter((i) => i.day_id !== dayId));
  }

  async function handleAddDay() {
    setAddingDay(true);
    const label = ALPHABET[days.length] ?? String(days.length + 1);

    const { data, error } = await supabase
      .from("workout_days")
      .insert({ workout_id: workoutId, label, order_index: days.length })
      .select()
      .single();

    setAddingDay(false);

    if (error || !data) {
      alert(error?.message ?? "Não foi possível adicionar o dia.");
      return;
    }

    setDays((prev) => [...prev, data as WorkoutDay]);
  }

  async function handleItemFieldBlur(itemId: string, field: ItemTextField, value: string) {
    const parsed = value.trim() === "" ? null : value;
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, [field]: parsed } : i)));

    const { error } = await supabase
      .from("workout_items")
      .update({ [field]: parsed })
      .eq("id", itemId);
    if (error) alert(error.message);
  }

  async function handleItemRestBlur(itemId: string, value: string) {
    const parsed = value.trim() === "" ? null : parseInt(value, 10);
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, rest_seconds: parsed } : i)));

    const { error } = await supabase
      .from("workout_items")
      .update({ rest_seconds: parsed })
      .eq("id", itemId);
    if (error) alert(error.message);
  }

  async function handleDeleteItem(itemId: string) {
    const { error } = await supabase.from("workout_items").delete().eq("id", itemId);
    if (error) {
      alert(error.message);
      return;
    }

    setItems((prev) => prev.filter((i) => i.id !== itemId));
  }

  function handleItemAdded(item: WorkoutItem) {
    setItems((prev) => [...prev, item]);
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <Link
          href={`/painel/alunos/${studentId}`}
          className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
        >
          <ChevronLeft width={16} height={16} />
          Voltar ao aluno
        </Link>

        <Link
          href={`/painel/alunos/${studentId}/ficha/${workoutId}/imprimir`}
          target="_blank"
          className="btn-ghost"
        >
          <Print width={16} height={16} />
          PDF
        </Link>
      </div>

      <div className="card mt-4 p-5">
        <input
          defaultValue={workout.name}
          onBlur={(e) => handleWorkoutBlur("name", e.target.value)}
          placeholder="Nome da ficha"
          className="w-full bg-transparent text-xl font-bold tracking-tight text-zinc-100
                     outline-none placeholder:text-zinc-500"
        />
        <input
          defaultValue={workout.goal ?? ""}
          onBlur={(e) => handleWorkoutBlur("goal", e.target.value)}
          placeholder="Objetivo / observações"
          className="mt-2 w-full bg-transparent text-sm text-zinc-400 outline-none
                     placeholder:text-zinc-500"
        />
      </div>

      <ScheduleEditor
        workout={workout}
        days={days}
        initialSchedule={initialSchedule}
        siblings={siblings}
        onWorkoutChange={(patch) => setWorkout((prev) => ({ ...prev, ...patch }))}
      />

      <div className="mt-6 space-y-4">
        {days
          .slice()
          .sort((a, b) => a.order_index - b.order_index)
          .map((day) => (
            <DayCard
              key={day.id}
              day={day}
              items={items
                .filter((i) => i.day_id === day.id)
                .sort((a, b) => a.order_index - b.order_index)}
              library={library}
              supabase={supabase}
              onTitleBlur={handleDayTitleBlur}
              onDeleteDay={handleDeleteDay}
              onItemFieldBlur={handleItemFieldBlur}
              onItemRestBlur={handleItemRestBlur}
              onDeleteItem={handleDeleteItem}
              onItemAdded={handleItemAdded}
            />
          ))}
      </div>

      {days.length === 0 && (
        <div className="card mt-4 flex flex-col items-center gap-1 p-10 text-center">
          <p className="font-medium text-zinc-200">Nenhum dia de treino ainda</p>
          <p className="text-sm text-zinc-400">
            Adicione o primeiro dia (A, B, C...) para começar a montar a ficha.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={handleAddDay}
        disabled={addingDay}
        className="btn-primary mt-4"
      >
        <Plus width={18} height={18} />
        {addingDay ? "Adicionando..." : "Adicionar dia de treino"}
      </button>
    </div>
  );
}

function DayCard({
  day,
  items,
  library,
  supabase,
  onTitleBlur,
  onDeleteDay,
  onItemFieldBlur,
  onItemRestBlur,
  onDeleteItem,
  onItemAdded,
}: {
  day: WorkoutDay;
  items: WorkoutItem[];
  library: Exercise[];
  supabase: ReturnType<typeof createClient>;
  onTitleBlur: (dayId: string, value: string) => void;
  onDeleteDay: (dayId: string) => void;
  onItemFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onItemRestBlur: (itemId: string, value: string) => void;
  onDeleteItem: (itemId: string) => void;
  onItemAdded: (item: WorkoutItem) => void;
}) {
  const [newExerciseName, setNewExerciseName] = useState("");
  const [addingItem, setAddingItem] = useState(false);
  const datalistId = `exercise-library-${day.id}`;

  async function handleAddExercise(e: FormEvent) {
    e.preventDefault();
    const name = newExerciseName.trim();
    if (!name) return;

    const match = library.find((ex) => ex.name.trim() === name);

    setAddingItem(true);
    const { data, error } = await supabase
      .from("workout_items")
      .insert({
        day_id: day.id,
        exercise_id: match?.id ?? null,
        name,
        muscle_group: match?.muscle_group ?? null,
        image_url: match?.image_url ?? null,
        image2_url: match?.image2_url ?? null,
        media_url: match?.media_url ?? null,
        sets: "3",
        reps: "12",
        order_index: items.length,
      })
      .select()
      .single();
    setAddingItem(false);

    if (error || !data) {
      alert(error?.message ?? "Não foi possível adicionar o exercício.");
      return;
    }

    onItemAdded(data as WorkoutItem);
    setNewExerciseName("");
  }

  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
          {day.label}
        </span>
        <input
          defaultValue={day.title ?? ""}
          onBlur={(e) => onTitleBlur(day.id, e.target.value)}
          placeholder="Título do dia (ex: Peito e Tríceps)"
          className="flex-1 bg-transparent text-base font-semibold text-zinc-100
                     outline-none placeholder:text-zinc-500"
        />
        <button
          type="button"
          onClick={() => onDeleteDay(day.id)}
          aria-label="Excluir dia"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700
                     text-zinc-400 hover:bg-ink-800 hover:text-red-400"
        >
          <Trash width={16} height={16} />
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            onFieldBlur={onItemFieldBlur}
            onRestBlur={onItemRestBlur}
            onDelete={onDeleteItem}
          />
        ))}
        {items.length === 0 && (
          <p className="text-sm text-zinc-500">Nenhum exercício neste dia ainda.</p>
        )}
      </div>

      <form
        onSubmit={handleAddExercise}
        className="mt-4 flex gap-2 border-t border-ink-700 pt-4"
      >
        <input
          list={datalistId}
          value={newExerciseName}
          onChange={(e) => setNewExerciseName(e.target.value)}
          placeholder="Nome do exercício"
          className="input flex-1"
        />
        <datalist id={datalistId}>
          {library.map((ex) => (
            <option key={ex.id} value={ex.name} />
          ))}
        </datalist>
        <button type="submit" disabled={addingItem} className="btn-ghost shrink-0">
          <Plus width={16} height={16} />
          Adicionar
        </button>
      </form>
    </div>
  );
}

function ItemRow({
  item,
  onFieldBlur,
  onRestBlur,
  onDelete,
}: {
  item: WorkoutItem;
  onFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onRestBlur: (itemId: string, value: string) => void;
  onDelete: (itemId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-850 p-3">
      <div className="flex items-start gap-3">
        <ExerciseThumb
          imageUrl={item.image_url}
          muscleGroup={item.muscle_group}
          name={item.name}
          className="h-12 w-12"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium text-zinc-100">{item.name}</p>
            {item.muscle_group && <span className="chip">{item.muscle_group}</span>}
          </div>
          <ExerciseDemo
            name={item.name}
            image={item.image_url}
            image2={item.image2_url}
            video={item.media_url}
          />
        </div>
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          aria-label="Excluir exercício"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400
                     hover:bg-ink-800 hover:text-red-400"
        >
          <Trash width={16} height={16} />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <label className="label">Séries</label>
          <input
            defaultValue={item.sets ?? ""}
            onBlur={(e) => onFieldBlur(item.id, "sets", e.target.value)}
            className="input"
          />
        </div>
        <div>
          <label className="label">Reps</label>
          <input
            defaultValue={item.reps ?? ""}
            onBlur={(e) => onFieldBlur(item.id, "reps", e.target.value)}
            className="input"
          />
        </div>
        <div>
          <label className="label">Carga</label>
          <input
            defaultValue={item.load ?? ""}
            onBlur={(e) => onFieldBlur(item.id, "load", e.target.value)}
            className="input"
          />
        </div>
        <div>
          <label className="label">Descanso (s)</label>
          <input
            type="number"
            defaultValue={item.rest_seconds ?? ""}
            onBlur={(e) => onRestBlur(item.id, e.target.value)}
            className="input"
          />
        </div>
      </div>

      <div className="mt-2">
        <label className="label">Observação</label>
        <input
          defaultValue={item.notes ?? ""}
          onBlur={(e) => onFieldBlur(item.id, "notes", e.target.value)}
          placeholder="Opcional"
          className="input"
        />
      </div>
    </div>
  );
}
