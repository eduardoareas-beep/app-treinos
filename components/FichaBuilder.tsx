"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { BlockConfig, Exercise, ItemKind, ScheduleEntry, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import { BLOCK_KINDS, DEFAULT_CONFIG, KIND_LABEL, ZONES, describeBlock, isBlock } from "@/lib/blocks";
import { PROGRESSION_LABEL, defaultStep, type Progression, type ProgressionType } from "@/lib/progression";
import ScheduleEditor from "@/components/ScheduleEditor";
import CyclePlanner from "@/components/CyclePlanner";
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
  const [planning, setPlanning] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);

  async function handleSaveTemplate() {
    const name = prompt("Nome do modelo", workout.name);
    if (name == null) return;
    setSavingTemplate(true);
    const { error } = await supabase.rpc("save_workout_template", { p_workout_id: workoutId, p_name: name });
    setSavingTemplate(false);
    alert(error ? error.message : "Modelo salvo. Ele aparece em “Usar modelo” e em “Aplicar modelo” na lista de alunos.");
  }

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

  async function handleItemProgressionChange(itemId: string, progression: Progression) {
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, progression } : i)));

    const { error } = await supabase.from("workout_items").update({ progression }).eq("id", itemId);
    if (error) alert(error.message);
  }

  async function handleItemConfigChange(itemId: string, config: BlockConfig) {
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, config } : i)));

    const { error } = await supabase.from("workout_items").update({ config }).eq("id", itemId);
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

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setPlanning(true)} className="btn-ghost">
            Planejar ciclo
          </button>
          <button type="button" onClick={handleSaveTemplate} disabled={savingTemplate} className="btn-ghost">
            {savingTemplate ? "Salvando..." : "Salvar como modelo"}
          </button>
          <Link
            href={`/painel/alunos/${studentId}/ficha/${workoutId}/imprimir`}
            target="_blank"
            className="btn-ghost"
          >
            <Print width={16} height={16} />
            PDF
          </Link>
        </div>
      </div>
      {planning && <CyclePlanner workout={workout} studentId={studentId} onClose={() => setPlanning(false)} />}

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
              onItemConfigChange={handleItemConfigChange}
              onItemProgressionChange={handleItemProgressionChange}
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
  onItemConfigChange,
  onItemProgressionChange,
  onDeleteItem,
  onItemAdded,
}: {
  onItemConfigChange: (itemId: string, config: BlockConfig) => void;
  onItemProgressionChange: (itemId: string, progression: Progression) => void;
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
  const [newKind, setNewKind] = useState<ItemKind>("strength");
  const [addingItem, setAddingItem] = useState(false);
  const datalistId = `exercise-library-${day.id}`;

  async function handleAddExercise(e: FormEvent) {
    e.preventDefault();
    const block = newKind !== "strength";
    // Bloco com timer pode ficar sem nome: usa o do tipo (ex.: "Tabata")
    const name = newExerciseName.trim() || (block ? KIND_LABEL[newKind] : "");
    if (!name) return;

    const match = block ? undefined : library.find((ex) => ex.name.trim() === name);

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
        sets: block ? null : "3",
        reps: block ? null : "12",
        kind: newKind,
        config: DEFAULT_CONFIG[newKind],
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
            onConfigChange={onItemConfigChange}
            onProgressionChange={onItemProgressionChange}
            onDelete={onDeleteItem}
          />
        ))}
        {items.length === 0 && (
          <p className="text-sm text-zinc-500">Nenhum exercício neste dia ainda.</p>
        )}
      </div>

      <form
        onSubmit={handleAddExercise}
        className="mt-4 flex flex-wrap gap-2 border-t border-ink-700 pt-4"
      >
        <select
          aria-label="Tipo"
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as ItemKind)}
          className="input w-auto"
        >
          <option value="strength">{KIND_LABEL.strength}</option>
          {BLOCK_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input
          list={newKind === "strength" ? datalistId : undefined}
          value={newExerciseName}
          onChange={(e) => setNewExerciseName(e.target.value)}
          placeholder={newKind === "strength" ? "Nome do exercício" : `Nome do bloco (opcional, ex.: ${KIND_LABEL[newKind]} de pernas)`}
          className="input min-w-0 flex-1"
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
  onConfigChange,
  onProgressionChange,
  onDelete,
}: {
  item: WorkoutItem;
  onFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onRestBlur: (itemId: string, value: string) => void;
  onConfigChange: (itemId: string, config: BlockConfig) => void;
  onProgressionChange: (itemId: string, progression: Progression) => void;
  onDelete: (itemId: string) => void;
}) {
  const progression: Progression = item.progression ?? { type: "double" };
  if (isBlock(item)) {
    return <BlockRow item={item} onFieldBlur={onFieldBlur} onConfigChange={onConfigChange} onDelete={onDelete} />;
  }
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

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <label className="label">Progressão de carga</label>
          <select
            className="input"
            value={progression.type}
            onChange={(e) => onProgressionChange(item.id, { ...progression, type: e.target.value as ProgressionType })}
          >
            {(Object.keys(PROGRESSION_LABEL) as ProgressionType[]).map((t) => (
              <option key={t} value={t}>
                {PROGRESSION_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        {progression.type !== "none" && (
          <div>
            <label className="label">Incremento (kg)</label>
            <input
              key={`${item.id}-${progression.step_kg ?? ""}`}
              type="number"
              step="0.5"
              min={0}
              defaultValue={progression.step_kg ?? ""}
              placeholder={String(defaultStep(item.muscle_group)).replace(".", ",")}
              onBlur={(e) => {
                const n = Number(e.target.value.replace(",", "."));
                const next = { ...progression };
                if (e.target.value.trim() && n > 0) next.step_kg = n;
                else delete next.step_kg;
                onProgressionChange(item.id, next);
              }}
              className="input"
            />
          </div>
        )}
      </div>
      {progression.type === "double" && (
        <p className="mt-1 text-xs text-zinc-500">
          Use uma faixa em Reps (ex.: 8-12): ao bater o topo em todas as séries, a carga sobe e as reps voltam ao início.
        </p>
      )}
    </div>
  );
}

// Campos numéricos de cada tipo de bloco
const BLOCK_FIELDS: Partial<Record<ItemKind, { key: keyof BlockConfig; label: string }[]>> = {
  tabata: [
    { key: "rounds", label: "Rounds" },
    { key: "work_s", label: "Trabalho (s)" },
    { key: "rest_s", label: "Descanso (s)" },
  ],
  amrap: [{ key: "minutes", label: "Duração (min)" }],
  emom: [
    { key: "minutes", label: "Duração (min)" },
    { key: "interval_s", label: "A cada (s)" },
  ],
  fortime: [{ key: "minutes", label: "Limite (min)" }],
};

const RUN_FIELDS: Record<"continuo" | "intervalado", { key: keyof BlockConfig; label: string }[]> = {
  continuo: [{ key: "minutes", label: "Duração (min)" }],
  intervalado: [
    { key: "warmup_min", label: "Aquecimento (min)" },
    { key: "reps", label: "Tiros" },
    { key: "distance_m", label: "Distância (m)" },
    { key: "work_s", label: "ou tempo (s)" },
    { key: "rest_s", label: "Descanso (s)" },
    { key: "cooldown_min", label: "Desaquecimento (min)" },
  ],
};

function BlockRow({
  item,
  onFieldBlur,
  onConfigChange,
  onDelete,
}: {
  item: WorkoutItem;
  onFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onConfigChange: (itemId: string, config: BlockConfig) => void;
  onDelete: (itemId: string) => void;
}) {
  const config = item.config ?? {};
  const runMode = config.run_mode ?? "intervalado";
  const fields = item.kind === "run" ? RUN_FIELDS[runMode] : BLOCK_FIELDS[item.kind] ?? [];

  function setNumber(key: keyof BlockConfig, value: string) {
    const n = value.trim() === "" ? undefined : Math.max(0, Math.round(Number(value)));
    const next = { ...config, [key]: Number.isFinite(n) ? n : undefined };
    // Tiro é por distância OU por tempo
    if (key === "distance_m" && n) delete next.work_s;
    if (key === "work_s" && n && item.kind === "run") delete next.distance_m;
    onConfigChange(item.id, next);
  }

  return (
    <div className="rounded-xl border border-ink-700 bg-ink-850 p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium text-zinc-100">{item.name}</p>
            <span className="chip">{KIND_LABEL[item.kind]}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">{describeBlock(item.kind, config)}</p>
        </div>
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          aria-label="Excluir bloco"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400
                     hover:bg-ink-800 hover:text-red-400"
        >
          <Trash width={16} height={16} />
        </button>
      </div>

      {item.kind === "run" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {(["intervalado", "continuo"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() =>
                onConfigChange(item.id, m === "continuo" ? { run_mode: "continuo", minutes: 30, zone: 2 } : { ...DEFAULT_CONFIG.run })
              }
              className={runMode === m ? "btn-primary px-3 py-1.5 text-xs" : "btn-ghost px-3 py-1.5 text-xs"}
            >
              {m === "intervalado" ? "Intervalado (tiros)" : "Contínuo"}
            </button>
          ))}
          <select
            aria-label="Zona"
            className="input w-auto py-1.5 text-xs"
            value={config.zone ?? ""}
            onChange={(e) =>
              onConfigChange(item.id, { ...config, zone: e.target.value ? (Number(e.target.value) as 1) : undefined })
            }
          >
            <option value="">Sem zona</option>
            {([1, 2, 3, 4, 5] as const).map((z) => (
              <option key={z} value={z}>
                {ZONES[z].label} — {ZONES[z].desc}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {fields.map((f) => (
          <div key={`${item.id}-${runMode}-${f.key}-${config[f.key] ?? ""}`}>
            <label className="label">{f.label}</label>
            <input
              type="number"
              min={0}
              defaultValue={(config[f.key] as number | undefined) ?? ""}
              onBlur={(e) => setNumber(f.key, e.target.value)}
              className="input"
            />
          </div>
        ))}
      </div>

      <div className="mt-2">
        <label className="label">Movimentos / observação</label>
        <textarea
          defaultValue={item.notes ?? ""}
          onBlur={(e) => onFieldBlur(item.id, "notes", e.target.value)}
          placeholder="Ex.: 10 burpees, 15 kettlebell swings, 20 abdominais"
          rows={2}
          className="input resize-none"
        />
      </div>
    </div>
  );
}
