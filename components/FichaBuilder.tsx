"use client";

import { useRef, useState, type FormEvent } from "react";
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
import { deleteWithUndo } from "@/lib/deleteWithUndo";
import { friendlyError } from "@/lib/errorMessage";
import { duplicateDay } from "@/lib/workouts";
import { saveRow, inList, hasChanges } from "@/lib/saveRow";
import { useSaveStatus, saveStatusLabel, type SaveStatus } from "@/lib/useSaveStatus";
import { useClickOutside } from "@/lib/useClickOutside";
import { newItemRow, nextOrder } from "@/lib/workouts";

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
  const { status: saveStatus, track, markSaved } = useSaveStatus();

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
    const patch = { [field]: parsed };
    if (!hasChanges(workout, patch)) return;
    await track(saveRow(supabase, "workouts", workout, patch, setWorkout));
  }

  async function handleDayTitleBlur(dayId: string, value: string) {
    const day = days.find((d) => d.id === dayId);
    if (!day) return;
    const patch = { title: value.trim() === "" ? null : value };
    if (!hasChanges(day, patch)) return;
    await track(saveRow(supabase, "workout_days", day, patch, inList(setDays, dayId)));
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
    markSaved();
  }

  async function handleAddDay() {
    setAddingDay(true);
    const order = nextOrder(days);
    const label = ALPHABET[order] ?? String(order + 1);

    const { data, error } = await supabase
      .from("workout_days")
      .insert({ workout_id: workoutId, label, order_index: order })
      .select()
      .single();

    setAddingDay(false);

    if (error || !data) {
      toast.error(error ? friendlyError(error) : "Não foi possível adicionar o dia.");
      return;
    }

    setDays((prev) => [...prev, data as WorkoutDay]);
    markSaved();
  }

  async function handleDuplicateDay(dayId: string) {
    const sourceDay = days.find((day) => day.id === dayId);
    if (!sourceDay || duplicatingDayId) return;

    setDuplicatingDayId(dayId);
    try {
      const { day, items: copied } = await duplicateDay(supabase, dayId);
      setDays((prev) => [...prev, day]);
      setItems((prev) => [...prev, ...copied]);
      markSaved();
      toast.success(`Dia ${sourceDay.label} duplicado como ${day.label}.`);
    } catch (e) {
      toast.error(friendlyError(e, "Não foi possível duplicar o dia."));
    } finally {
      setDuplicatingDayId(null);
    }
  }

  function saveItem(itemId: string, patch: Partial<WorkoutItem>) {
    const item = items.find((i) => i.id === itemId);
    if (item && hasChanges(item, patch)) void track(saveRow(supabase, "workout_items", item, patch, inList(setItems, itemId)));
  }

  function handleItemFieldBlur(itemId: string, field: ItemTextField, value: string) {
    saveItem(itemId, { [field]: value.trim() === "" ? null : value });
  }

  function handleItemRestBlur(itemId: string, value: string) {
    saveItem(itemId, { rest_seconds: value.trim() === "" ? null : parseInt(value, 10) });
  }

  function handleItemProgressionChange(itemId: string, progression: Progression) {
    saveItem(itemId, { progression });
  }

  function handleItemConfigChange(itemId: string, config: BlockConfig) {
    saveItem(itemId, { config });
  }

  async function handleDeleteItem(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    await deleteWithUndo(supabase, "workout_items", item, {
      message: "Exercício removido da ficha.",
      onDeleted: () => {
        setItems((prev) => prev.filter((i) => i.id !== itemId));
        markSaved();
      },
      onRestored: (row) => setItems((prev) => [...prev, row]),
    });
  }

  function handleItemAdded(item: WorkoutItem) {
    setItems((prev) => [...prev, item]);
    markSaved();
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
    await applyReorder(item.day_id, list);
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
    await applyReorder(dayId, list);
  }

  // Grava a ordem nova numa chamada só (RPC transacional). Se a função ainda não
  // existir no banco (migração 20261209 não aplicada), cai no modo antigo: uma
  // atualização por linha.
  async function applyReorder(dayId: string, orderedList: WorkoutItem[]) {
    const changed = orderedList
      .map((i, idx) => ({ ...i, order_index: idx }))
      .filter((i) => items.find((o) => o.id === i.id)!.order_index !== i.order_index);
    if (changed.length === 0) return;
    const before = items;
    setItems((prev) => prev.map((i) => changed.find((c) => c.id === i.id) ?? i));
    await track(persistOrder(dayId, orderedList, changed, before));
  }

  async function persistOrder(
    dayId: string,
    orderedList: WorkoutItem[],
    changed: WorkoutItem[],
    before: WorkoutItem[],
  ): Promise<boolean> {
    const { error: rpcError } = await supabase.rpc("reorder_workout_items", {
      p_day_id: dayId,
      p_ids: orderedList.map((i) => i.id),
    });
    if (!rpcError) return true;

    if (!isMissingFunction(rpcError)) {
      // A RPC é uma transação: nada foi gravado, basta voltar a ordem anterior.
      toast.error(friendlyError(rpcError));
      setItems(before);
      return false;
    }

    const results = await Promise.all(
      changed.map((c) => supabase.from("workout_items").update({ order_index: c.order_index }).eq("id", c.id)),
    );
    const failed = results.find((r) => r.error);
    if (!failed?.error) return true;
    toast.error(friendlyError(failed.error));
    // Recarrega a ordem do banco: parte das linhas pode ter sido gravada
    const { data } = await supabase
      .from("workout_items")
      .select("id, order_index")
      .in("id", changed.map((c) => c.id));
    const saved = new Map((data ?? []).map((r) => [r.id as string, r.order_index as number]));
    setItems(before.map((i) => (saved.has(i.id) ? { ...i, order_index: saved.get(i.id)! } : i)));
    return false;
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

        <SaveIndicator status={saveStatus} />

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
      .insert(
        newItemRow(
          day.id,
          {
            exercise_id: chosen?.exercise_id ?? null,
            catalog_id: chosen?.catalog_id ?? null,
            name,
            muscle_group: chosen?.muscle_group ?? null,
            image_url: chosen?.image_url ?? null,
            image2_url: chosen?.image2_url ?? null,
            media_url: chosen?.media_url ?? null,
          },
          newKind,
          nextOrder(items),
        ),
      )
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
          className="btn-icon
                     text-zinc-400 hover:text-brand-300 disabled:opacity-50"
        >
          <Copy width={16} height={16} />
        </button>
        <button
          type="button"
          onClick={() => onDeleteDay(day.id)}
          aria-label="Excluir dia"
          className="btn-icon
                     text-zinc-400 hover:text-red-400"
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
  useClickOutside(ref, open, () => setOpen(false));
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
          className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-xl border border-ink-700 bg-ink-900"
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

// PostgREST devolve PGRST202 quando a função não existe no cache do schema;
// o Postgres, 42883.
function isMissingFunction(error: { code?: string }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

// Aviso discreto de gravação: o editor salva sozinho, então a pessoa precisa
// ver que a mudança foi para o banco (ou que não foi).
function SaveIndicator({ status }: { status: SaveStatus }) {
  const tone =
    status.state === "error"
      ? "text-red-400"
      : status.state === "saved"
        ? "text-emerald-400"
        : "text-zinc-500";
  const dot =
    status.state === "error"
      ? "bg-red-400"
      : status.state === "saved"
        ? "bg-emerald-400"
        : status.state === "saving"
          ? "animate-pulse bg-zinc-400"
          : "bg-zinc-600";
  return (
    <p role="status" aria-live="polite" className={`ml-auto mr-2 inline-flex items-center gap-1.5 text-xs ${tone}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {saveStatusLabel(status)}
    </p>
  );
}
