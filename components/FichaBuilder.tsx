"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { BlockConfig, Exercise, ItemKind, ScheduleEntry, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import { BLOCK_KINDS, DEFAULT_CONFIG, KIND_LABEL, ZONES, describeBlock, isBlock } from "@/lib/blocks";
import { PROGRESSION_LABEL, defaultStep, type Progression, type ProgressionType } from "@/lib/progression";
import ScheduleEditor from "@/components/ScheduleEditor";
import CyclePlanner from "@/components/CyclePlanner";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";
import ExercisePicker from "@/components/ExercisePicker";
import { itemFromCatalog, itemFromExercise, type PickerOption } from "@/lib/exerciseCatalog";
import { ChevronLeft, ChevronRight, Copy, GripVertical, More, Plus, Print, Trash } from "@/components/Icons";
import { confirmDialog } from "@/lib/confirmDialog";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { omitId } from "@/lib/omit";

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
  const [duplicatingDayId, setDuplicatingDayId] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);

  async function handleSaveTemplate() {
    const name = prompt("Nome do modelo", workout.name);
    if (name == null) return;
    setSavingTemplate(true);
    const { error } = await supabase.rpc("save_workout_template", { p_workout_id: workoutId, p_name: name });
    setSavingTemplate(false);
    if (error) toast.error(friendlyError(error));
    else toast.success("Modelo salvo. Ele aparece em “Usar modelo” e em “Aplicar modelo” na lista de alunos.");
  }

  async function handleWorkoutBlur(field: "name" | "goal", value: string) {
    const parsed = field === "goal" && value.trim() === "" ? null : value;
    setWorkout((prev) => ({ ...prev, [field]: parsed }));

    const { error } = await supabase
      .from("workouts")
      .update({ [field]: parsed })
      .eq("id", workoutId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleDayTitleBlur(dayId: string, value: string) {
    const parsed = value.trim() === "" ? null : value;
    setDays((prev) => prev.map((d) => (d.id === dayId ? { ...d, title: parsed } : d)));

    const { error } = await supabase
      .from("workout_days")
      .update({ title: parsed })
      .eq("id", dayId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleDeleteDay(dayId: string) {
    const ok = await confirmDialog({
      title: "Excluir este dia de treino?",
      description: "Essa ação não pode ser desfeita.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;

    const { error } = await supabase.from("workout_days").delete().eq("id", dayId);
    if (error) {
      toast.error(friendlyError(error));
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
      toast.error(error ? friendlyError(error) : "Não foi possível adicionar o dia.");
      return;
    }

    setDays((prev) => [...prev, data as WorkoutDay]);
  }

  async function handleDuplicateDay(dayId: string) {
    const sourceDay = days.find((day) => day.id === dayId);
    if (!sourceDay || duplicatingDayId) return;

    setDuplicatingDayId(dayId);
    const nextOrder = days.reduce((max, day) => Math.max(max, day.order_index), -1) + 1;
    const label = ALPHABET[nextOrder] ?? String(nextOrder + 1);
    const copiedTitle = sourceDay.title ? `${sourceDay.title} (cópia)` : null;

    const { data: newDay, error: dayError } = await supabase
      .from("workout_days")
      .insert({ workout_id: workoutId, label, title: copiedTitle, order_index: nextOrder })
      .select()
      .single();

    if (dayError || !newDay) {
      setDuplicatingDayId(null);
      toast.error(dayError ? friendlyError(dayError) : "Não foi possível duplicar o dia.");
      return;
    }

    const sourceItems = items
      .filter((item) => item.day_id === dayId)
      .sort((a, b) => a.order_index - b.order_index);

    if (sourceItems.length > 0) {
      const copies = sourceItems.map((item, index) => ({
        day_id: newDay.id,
        exercise_id: item.exercise_id,
        catalog_id: item.catalog_id ?? null,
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
        order_index: index,
        kind: item.kind,
        config: item.config,
        progression: item.progression,
      }));

      const { data: copiedItems, error: itemsError } = await supabase
        .from("workout_items")
        .insert(copies)
        .select();

      if (itemsError || !copiedItems) {
        // Remove o dia recém-criado para não deixar uma cópia incompleta.
        await supabase.from("workout_days").delete().eq("id", newDay.id);
        setDuplicatingDayId(null);
        toast.error(itemsError ? friendlyError(itemsError) : "Não foi possível copiar os exercícios.");
        return;
      }

      setItems((prev) => [...prev, ...(copiedItems as WorkoutItem[])]);
    }

    setDays((prev) => [...prev, newDay as WorkoutDay]);
    setDuplicatingDayId(null);
    toast.success(`Dia ${sourceDay.label} duplicado como ${label}.`);
  }

  async function handleItemFieldBlur(itemId: string, field: ItemTextField, value: string) {
    const parsed = value.trim() === "" ? null : value;
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, [field]: parsed } : i)));

    const { error } = await supabase
      .from("workout_items")
      .update({ [field]: parsed })
      .eq("id", itemId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleItemRestBlur(itemId: string, value: string) {
    const parsed = value.trim() === "" ? null : parseInt(value, 10);
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, rest_seconds: parsed } : i)));

    const { error } = await supabase
      .from("workout_items")
      .update({ rest_seconds: parsed })
      .eq("id", itemId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleItemProgressionChange(itemId: string, progression: Progression) {
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, progression } : i)));

    const { error } = await supabase.from("workout_items").update({ progression }).eq("id", itemId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleItemConfigChange(itemId: string, config: BlockConfig) {
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, config } : i)));

    const { error } = await supabase.from("workout_items").update({ config }).eq("id", itemId);
    if (error) toast.error(friendlyError(error));
  }

  async function handleDeleteItem(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    const { error } = await supabase.from("workout_items").delete().eq("id", itemId);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }

    setItems((prev) => prev.filter((i) => i.id !== itemId));
    if (item) {
      toast.undo("Exercício removido da ficha.", async () => {
        const rest = omitId(item);
        const { data } = await supabase.from("workout_items").insert(rest).select().single();
        if (data) setItems((prev) => [...prev, data as WorkoutItem]);
      });
    }
  }

  function handleItemAdded(item: WorkoutItem) {
    setItems((prev) => [...prev, item]);
  }

  // Sobe/desce um exercício dentro do dia e regrava a ordem (0, 1, 2…)
  async function handleMoveItem(itemId: string, direction: -1 | 1) {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const list = items.filter((i) => i.day_id === item.day_id).sort((a, b) => a.order_index - b.order_index);
    const from = list.findIndex((i) => i.id === itemId);
    const to = from + direction;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    await applyReorder(list);
  }

  // Arrasta um exercício para a posição de outro dentro do mesmo dia (mouse/trackpad;
  // as setas continuam disponíveis para teclado/leitor de tela — ver critique de usabilidade).
  async function handleReorderItem(dayId: string, draggedId: string, targetId: string) {
    if (draggedId === targetId) return;
    const list = items.filter((i) => i.day_id === dayId).sort((a, b) => a.order_index - b.order_index);
    const from = list.findIndex((i) => i.id === draggedId);
    const to = list.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    await applyReorder(list);
  }

  async function applyReorder(orderedList: WorkoutItem[]) {
    const changed = orderedList
      .map((i, idx) => ({ ...i, order_index: idx }))
      .filter((i) => items.find((o) => o.id === i.id)!.order_index !== i.order_index);
    if (changed.length === 0) return;
    setItems((prev) => prev.map((i) => changed.find((c) => c.id === i.id) ?? i));
    const results = await Promise.all(
      changed.map((c) => supabase.from("workout_items").update({ order_index: c.order_index }).eq("id", c.id)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) toast.error(friendlyError(failed.error));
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

        <ActionsMenu
          onPlan={() => setPlanning(true)}
          onSaveTemplate={handleSaveTemplate}
          savingTemplate={savingTemplate}
          pdfHref={`/painel/alunos/${studentId}/ficha/${workoutId}/imprimir`}
        />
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
              onDuplicateDay={handleDuplicateDay}
              duplicating={duplicatingDayId === day.id}
              onItemFieldBlur={handleItemFieldBlur}
              onItemRestBlur={handleItemRestBlur}
              onItemConfigChange={handleItemConfigChange}
              onItemProgressionChange={handleItemProgressionChange}
              onDeleteItem={handleDeleteItem}
              onItemAdded={handleItemAdded}
              onMoveItem={handleMoveItem}
              onReorderItem={(draggedId, targetId) => handleReorderItem(day.id, draggedId, targetId)}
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
  onDuplicateDay,
  duplicating,
  onItemFieldBlur,
  onItemRestBlur,
  onItemConfigChange,
  onItemProgressionChange,
  onDeleteItem,
  onItemAdded,
  onMoveItem,
  onReorderItem,
}: {
  onMoveItem: (itemId: string, direction: -1 | 1) => void;
  onReorderItem: (draggedId: string, targetId: string) => void;
  onItemConfigChange: (itemId: string, config: BlockConfig) => void;
  onItemProgressionChange: (itemId: string, progression: Progression) => void;
  day: WorkoutDay;
  items: WorkoutItem[];
  library: Exercise[];
  supabase: ReturnType<typeof createClient>;
  onTitleBlur: (dayId: string, value: string) => void;
  onDeleteDay: (dayId: string) => void;
  onDuplicateDay: (dayId: string) => void;
  duplicating: boolean;
  onItemFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onItemRestBlur: (itemId: string, value: string) => void;
  onDeleteItem: (itemId: string) => void;
  onItemAdded: (item: WorkoutItem) => void;
}) {
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [newExerciseName, setNewExerciseName] = useState("");
  // Exercício escolhido no seletor (meu ou do catálogo). Sem escolha, vale o nome digitado.
  const [picked, setPicked] = useState<PickerOption | null>(null);
  const [newKind, setNewKind] = useState<ItemKind>("strength");
  const [addingItem, setAddingItem] = useState(false);
  // Exercícios abertos para edição (fechados mostram só o resumo)
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function handleAddExercise(e: FormEvent) {
    e.preventDefault();
    const block = newKind !== "strength";
    // Bloco com timer pode ficar sem nome: usa o do tipo (ex.: "Tabata")
    const name = newExerciseName.trim() || (block ? KIND_LABEL[newKind] : "");
    if (!name) return;

    const match = block ? undefined : library.find((ex) => ex.name.trim() === name);
    // Catálogo usa a foto do próprio catálogo, sem criar cópia; "meu" e nome digitado seguem como antes.
    const chosen = block
      ? null
      : picked && picked.exercise.name === name
        ? picked.kind === "catalog"
          ? itemFromCatalog(picked.exercise)
          : itemFromExercise(picked.exercise)
        : match
          ? itemFromExercise(match)
          : null;

    setAddingItem(true);
    const { data, error } = await supabase
      .from("workout_items")
      .insert({
        day_id: day.id,
        exercise_id: chosen?.exercise_id ?? null,
        catalog_id: chosen?.catalog_id ?? null,
        name,
        muscle_group: chosen?.muscle_group ?? null,
        image_url: chosen?.image_url ?? null,
        image2_url: chosen?.image2_url ?? null,
        media_url: chosen?.media_url ?? null,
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
      toast.error(error ? friendlyError(error) : "Não foi possível adicionar o exercício.");
      return;
    }

    onItemAdded(data as WorkoutItem);
    // O novo já abre para ajustar séries/reps
    setExpanded((prev) => new Set(prev).add((data as WorkoutItem).id));
    setNewExerciseName("");
    setPicked(null);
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
          onClick={() => onDuplicateDay(day.id)}
          disabled={duplicating}
          aria-label={`Duplicar dia ${day.label}`}
          title="Duplicar dia de treino"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700
                     text-zinc-400 hover:bg-ink-800 hover:text-brand-300 disabled:opacity-50"
        >
          <Copy width={16} height={16} />
        </button>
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

      <div className="mt-4 space-y-2">
        {items.map((item, idx) => (
          <ItemRow
            key={item.id}
            item={item}
            expanded={expanded.has(item.id)}
            onToggle={() => toggle(item.id)}
            onMove={(dir) => onMoveItem(item.id, dir)}
            isFirst={idx === 0}
            isLast={idx === items.length - 1}
            onFieldBlur={onItemFieldBlur}
            onRestBlur={onItemRestBlur}
            onConfigChange={onItemConfigChange}
            onProgressionChange={onItemProgressionChange}
            onDelete={onDeleteItem}
            isDragOver={dragOverId === item.id}
            onDragStart={(e) => {
              // O id viaja no próprio dataTransfer nativo, não em state do React: entre o
              // dragstart e o drop os eventos do navegador podem disparar antes do re-render
              // do componente, e ler um state "draggedId" nesse momento pode pegar um valor
              // desatualizado. dataTransfer é síncrono com a sessão de arrastar em si.
              e.dataTransfer.setData("text/plain", item.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => setDragOverId(null)}
            onDragOverRow={() => setDragOverId((prev) => (prev === item.id ? prev : item.id))}
            onDropRow={(e) => {
              const draggedItemId = e.dataTransfer.getData("text/plain");
              if (draggedItemId) onReorderItem(draggedItemId, item.id);
              setDragOverId(null);
            }}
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
        {newKind === "strength" ? (
          <ExercisePicker
            supabase={supabase}
            library={library}
            value={newExerciseName}
            onValueChange={setNewExerciseName}
            onPick={setPicked}
            placeholder="Buscar exercício (nome ou apelido)"
            className="order-first basis-full sm:order-none sm:basis-0"
          />
        ) : (
          <input
            value={newExerciseName}
            onChange={(e) => setNewExerciseName(e.target.value)}
            placeholder={`Nome do bloco (opcional, ex.: ${KIND_LABEL[newKind]} de pernas)`}
            className="input min-w-0 flex-1"
          />
        )}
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
  expanded,
  onToggle,
  onMove,
  isFirst,
  isLast,
  onFieldBlur,
  onRestBlur,
  onConfigChange,
  onProgressionChange,
  onDelete,
  isDragOver,
  onDragStart,
  onDragEnd,
  onDragOverRow,
  onDropRow,
}: {
  item: WorkoutItem;
  expanded: boolean;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
  isFirst: boolean;
  isLast: boolean;
  onFieldBlur: (itemId: string, field: ItemTextField, value: string) => void;
  onRestBlur: (itemId: string, value: string) => void;
  onConfigChange: (itemId: string, config: BlockConfig) => void;
  onProgressionChange: (itemId: string, progression: Progression) => void;
  onDelete: (itemId: string) => void;
  isDragOver: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOverRow: () => void;
  onDropRow: (e: React.DragEvent) => void;
}) {
  const progression: Progression = item.progression ?? { type: "double" };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      onDragOverRow();
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      onDropRow(e);
    },
  };
  if (isBlock(item)) {
    return (
      <div
        className={`rounded-xl border bg-ink-850 p-3 ${isDragOver ? "border-brand-300" : "border-ink-700"}`}
        {...dropProps}
      >
        <ItemSummary
          title={item.name}
          chip={KIND_LABEL[item.kind]}
          summary={describeBlock(item.kind, item.config ?? {})}
          expanded={expanded}
          onToggle={onToggle}
          onMove={onMove}
          isFirst={isFirst}
          isLast={isLast}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        />
        {expanded && (
          <BlockRow item={item} onFieldBlur={onFieldBlur} onConfigChange={onConfigChange} onDelete={onDelete} />
        )}
      </div>
    );
  }
  return (
    <div
      className={`rounded-xl border bg-ink-850 p-3 ${isDragOver ? "border-brand-300" : "border-ink-700"}`}
      {...dropProps}
    >
      <ItemSummary
        title={item.name}
        chip={item.muscle_group}
        summary={[
            item.sets && item.reps ? `${item.sets} × ${item.reps}` : item.sets || item.reps,
            item.load,
            item.rest_seconds ? `${item.rest_seconds}s` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        thumb={
          <ExerciseThumb
            imageUrl={item.image_url}
            muscleGroup={item.muscle_group}
            name={item.name}
            className="h-10 w-10"
          />
        }
        expanded={expanded}
        onToggle={onToggle}
        onMove={onMove}
        isFirst={isFirst}
        isLast={isLast}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />
      {expanded && (
        <>
      <div className="mt-3 flex items-start justify-between gap-3">
        <ExerciseDemo
          name={item.name}
          image={item.image_url}
          image2={item.image2_url}
          video={item.media_url}
        />
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-400 hover:bg-ink-800 hover:text-red-400"
        >
          <Trash width={14} height={14} />
          Excluir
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
            inputMode="numeric"
            onWheel={(e) => e.currentTarget.blur()}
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
              inputMode="decimal"
              onWheel={(e) => e.currentTarget.blur()}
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
        <p className="mt-1 text-xs text-zinc-400">
          Use uma faixa em Reps (ex.: 8-12): ao bater o topo em todas as séries, a carga sobe e as reps voltam ao início.
        </p>
      )}
        </>
      )}
    </div>
  );
}

// Linha compacta de um item: nome, resumo, subir/descer e abrir para editar.
function ItemSummary({
  title,
  chip,
  summary,
  thumb,
  expanded,
  onToggle,
  onMove,
  isFirst,
  isLast,
  onDragStart,
  onDragEnd,
}: {
  title: string;
  chip: string | null;
  summary: string;
  thumb?: React.ReactNode;
  expanded: boolean;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
  isFirst: boolean;
  isLast: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  const moveBtn =
    "grid h-10 w-9 place-items-center rounded-lg text-zinc-400 hover:bg-ink-800 hover:text-zinc-100 disabled:opacity-25";
  return (
    <div className="flex items-center gap-2">
      <span
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        aria-hidden="true"
        className="hidden shrink-0 cursor-grab touch-none text-zinc-500 hover:text-zinc-300 active:cursor-grabbing sm:grid sm:h-10 sm:w-5 sm:place-items-center"
      >
        <GripVertical width={16} height={16} />
      </span>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        {thumb}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="break-words font-medium text-zinc-100">{title}</span>
            {chip && <span className="chip">{chip}</span>}
          </span>
          {summary && <span className="mt-0.5 block text-xs text-zinc-400">{summary}</span>}
        </span>
        <ChevronRight
          width={16}
          height={16}
          className={`shrink-0 text-zinc-400 transition-transform ${expanded ? "rotate-90" : ""}`}
        />
      </button>
      <div className="flex shrink-0 flex-col">
        <button type="button" onClick={() => onMove(-1)} disabled={isFirst} aria-label="Subir" className={moveBtn}>
          <ChevronRight width={16} height={16} className="-rotate-90" />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={isLast} aria-label="Descer" className={moveBtn}>
          <ChevronRight width={16} height={16} className="rotate-90" />
        </button>
      </div>
    </div>
  );
}

// Ações da ficha num menu "⋯" (no celular, três botões ocupavam três linhas)
function ActionsMenu({
  onPlan,
  onSaveTemplate,
  savingTemplate,
  pdfHref,
}: {
  onPlan: () => void;
  onSaveTemplate: () => void;
  savingTemplate: boolean;
  pdfHref: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const itemClass = "flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-zinc-200 hover:bg-ink-800";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Mais ações da ficha"
        className="btn-ghost h-11 px-3"
      >
        <More width={18} height={18} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-xl border border-ink-700 bg-ink-900 shadow-xl"
        >
          <button
            role="menuitem"
            type="button"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onPlan();
            }}
          >
            Planejar ciclo
          </button>
          <button
            role="menuitem"
            type="button"
            disabled={savingTemplate}
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onSaveTemplate();
            }}
          >
            {savingTemplate ? "Salvando..." : "Salvar como modelo"}
          </button>
          <a role="menuitem" href={pdfHref} target="_blank" rel="noreferrer" className={itemClass} onClick={() => setOpen(false)}>
            <Print width={16} height={16} />
            PDF / imprimir
          </a>
        </div>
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

  // O nome, o tipo e o resumo ficam na linha compacta (ItemSummary) acima
  return (
    <div className="mt-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-400 hover:bg-ink-800 hover:text-red-400"
        >
          <Trash width={14} height={14} />
          Excluir bloco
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
              inputMode="numeric"
              onWheel={(e) => e.currentTarget.blur()}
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
