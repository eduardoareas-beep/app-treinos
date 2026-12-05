import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleMode, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";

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
