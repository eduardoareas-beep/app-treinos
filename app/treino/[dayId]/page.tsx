import { notFound } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import TreinoExec, { type PrevSets } from "@/components/TreinoExec";
import { addDays, todayISO } from "@/lib/dates";
import { exerciseKey } from "@/lib/progress";
import { resolveScheduledDate, type LogLite } from "@/lib/schedule";
import type {
  ScheduleEntry,
  SessionSet,
  Student,
  Workout,
  WorkoutDay,
  WorkoutItem,
} from "@/lib/types";

export default async function TreinoDayPage({
  params,
}: {
  params: { dayId: string };
}) {
  const { supabase, user } = await requireAluno();

  // Rodada 1: dia (com a ficha embutida), exercícios e o cadastro do aluno
  const [{ data: dayData }, { data: itemsData }, { data: studentData }] = await Promise.all([
    supabase.from("workout_days").select("*, workouts!inner(*)").eq("id", params.dayId).maybeSingle(),
    supabase
      .from("workout_items")
      .select("*")
      .eq("day_id", params.dayId)
      .order("order_index", { ascending: true }),
    supabase.from("students").select("*").eq("user_id", user.id).limit(1).maybeSingle(),
  ]);

  if (!dayData) notFound();
  const { workouts: workoutData, ...dayRow } = dayData as WorkoutDay & { workouts: Workout };
  const day = dayRow as WorkoutDay;
  const workout = workoutData;
  const student = studentData as Student | null;
  // A ficha precisa ser deste aluno (o RLS já filtra; isto evita abrir a de outro cadastro)
  if (!student || workout.student_id !== student.id) notFound();

  const items = (itemsData as WorkoutItem[] | null) ?? [];

  const today = todayISO();
  const [{ data: scheduleData }, { data: logsData }, { data: setsData }] = await Promise.all([
    supabase.from("workout_schedule").select("*").eq("workout_id", workout.id),
    supabase
      .from("session_logs")
      .select("day_id, completed_at, scheduled_date")
      .eq("student_id", student.id)
      .gte("completed_at", `${addDays(today, -10)}T00:00:00Z`),
    supabase
      .from("session_sets")
      .select("*")
      .eq("student_id", student.id)
      .eq("done", true)
      .order("performed_at", { ascending: false })
      .limit(2000),
  ]);

  const scheduledDate = resolveScheduledDate(
    workout,
    (scheduleData ?? []) as ScheduleEntry[],
    (logsData ?? []) as LogLite[],
    day.id,
    today,
  );

  // Última sessão de cada exercício (para pré-preencher) e maior carga já feita.
  const wanted = new Set(
    items.map((i) => exerciseKey({ exercise_id: i.exercise_id, exercise_name: i.name })),
  );
  const lastSession: Record<string, string> = {};
  const lastRows: Record<string, SessionSet[]> = {};
  const bestByKey: Record<string, number> = {};
  for (const row of (setsData ?? []) as SessionSet[]) {
    const key = exerciseKey(row);
    if (!wanted.has(key)) continue;
    if (row.load_kg != null) {
      bestByKey[key] = Math.max(bestByKey[key] ?? 0, Number(row.load_kg));
    }
    lastSession[key] ??= row.session_id;
    if (lastSession[key] === row.session_id) (lastRows[key] ??= []).push(row);
  }
  const lastByKey: Record<string, PrevSets> = {};
  for (const [key, list] of Object.entries(lastRows)) {
    lastByKey[key] = list
      .sort((a, b) => a.set_index - b.set_index)
      .map((r) => ({ reps: r.reps, load_kg: r.load_kg == null ? null : Number(r.load_kg) }));
  }

  return (
    <TreinoExec
      day={day}
      items={items}
      studentId={student.id}
      scheduledDate={scheduledDate}
      lastByKey={lastByKey}
      bestByKey={bestByKey}
    />
  );
}
