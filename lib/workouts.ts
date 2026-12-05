import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItemKind, ScheduleMode, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import type { ItemSnapshot } from "@/lib/exerciseCatalog";
import { DEFAULT_CONFIG } from "@/lib/blocks";
import { withoutJoin } from "@/lib/withoutJoin";

// Fichas são criadas e copiadas só pelas funções do banco (seção "FICHAS" do
// schema.sql): uma transação, uma lista de colunas, uma regra de "desativar a atual".

export type NewItem = Partial<Omit<WorkoutItem, "id" | "day_id" | "created_at">> & { name: string };
export type NewDay = { label: string; title?: string | null; weekdays?: number[]; items: NewItem[] };
export type NewWorkout = {
  name: string;
  goal?: string | null;
  active?: boolean;
  start_date?: string | null;
  weeks?: number | null;
  schedule_mode?: ScheduleMode;
  days: NewDay[];
};

/** Posição depois do último: excluir deixa buracos, então contar repetiria uma posição. */
export function nextOrder(siblings: { order_index: number }[]): number {
  return siblings.reduce((max, s) => Math.max(max, s.order_index), -1) + 1;
}

/** Linha de um exercício novo num dia, com o padrão de séries/reps do tipo. */
export function newItemRow(
  dayId: string,
  snapshot: Partial<ItemSnapshot> & { name: string },
  kind: ItemKind,
  orderIndex: number,
) {
  const block = kind !== "strength";
  return {
    ...snapshot,
    day_id: dayId,
    sets: block ? null : "3",
    reps: block ? null : "12",
    kind,
    config: DEFAULT_CONFIG[kind],
    order_index: orderIndex,
  };
}

/** Ficha de um aluno deste personal, com dias e exercícios em ordem; null se não for dele. */
export async function loadWorkoutTree(
  supabase: SupabaseClient,
  ids: { workoutId: string; studentId: string; personalId: string },
): Promise<{ workout: Workout; days: WorkoutDay[]; items: WorkoutItem[] } | null> {
  const [{ data: workout }, { data: days }, { data: items }] = await Promise.all([
    supabase
      .from("workouts")
      .select("*")
      .eq("id", ids.workoutId)
      .eq("student_id", ids.studentId)
      .eq("personal_id", ids.personalId)
      .maybeSingle(),
    supabase.from("workout_days").select("*").eq("workout_id", ids.workoutId).order("order_index", { ascending: true }),
    supabase
      .from("workout_items")
      .select("*, workout_days!inner(workout_id)")
      .eq("workout_days.workout_id", ids.workoutId)
      .order("order_index", { ascending: true }),
  ]);
  if (!workout) return null;
  return {
    workout: workout as Workout,
    days: (days ?? []) as WorkoutDay[],
    items: withoutJoin(items, "workout_days") as WorkoutItem[],
  };
}

export async function createWorkout(
  supabase: SupabaseClient,
  studentId: string,
  workout: NewWorkout,
  deactivateCurrent: boolean,
): Promise<string> {
  const { data, error } = await supabase.rpc("create_workout", {
    p_student_id: studentId,
    p_workout: workout,
    p_deactivate_current: deactivateCurrent,
  });
  if (error) throw error;
  return data as string;
}

export async function duplicateWorkout(supabase: SupabaseClient, workoutId: string): Promise<Workout> {
  const { data, error } = await supabase.rpc("duplicate_workout", { p_workout_id: workoutId });
  if (error) throw error;
  return data as Workout;
}

export async function duplicateDay(
  supabase: SupabaseClient,
  dayId: string,
): Promise<{ day: WorkoutDay; items: WorkoutItem[] }> {
  const { data, error } = await supabase.rpc("duplicate_day", { p_day_id: dayId });
  if (error) throw error;
  const day = data as WorkoutDay;
  const { data: items, error: itemsError } = await supabase
    .from("workout_items")
    .select("*")
    .eq("day_id", day.id)
    .order("order_index");
  if (itemsError) throw itemsError;
  return { day, items: (items ?? []) as WorkoutItem[] };
}
