import { notFound } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import BillingBlock from "@/components/BillingBlock";
import TreinoExec from "@/components/treino/TreinoExec";
import { addDays, todayISO } from "@/lib/dates";
import { exerciseKey, historyByKey, type Best, type PrevSets } from "@/lib/progress";
import { resolveScheduledDate, type LogLite } from "@/lib/schedule";
import type { LibraryExercise } from "@/lib/swap";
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
  const [{ data: dayData }, { data: itemsData }, { data: studentData }, billing] = await Promise.all([
    supabase.from("workout_days").select("*, workouts!inner(*)").eq("id", params.dayId).maybeSingle(),
    supabase
      .from("workout_items")
      .select("*")
      .eq("day_id", params.dayId)
      .order("order_index", { ascending: true }),
    supabase.from("students").select("*").eq("user_id", user.id).limit(1).maybeSingle(),
    // Política de atraso: "bloqueado" trava a execução do treino (o histórico continua visível)
    supabase.rpc("my_billing_status").then(
      (r) => r.data as string | null,
      () => null,
    ),
  ]);

  if (!dayData) notFound();
  const { workouts: workoutData, ...dayRow } = dayData as WorkoutDay & { workouts: Workout };
  const day = dayRow as WorkoutDay;
  const workout = workoutData;
  const student = studentData as Student | null;
  // A ficha precisa ser deste aluno (o RLS já filtra; isto evita abrir a de outro cadastro)
  if (!student || workout.student_id !== student.id) notFound();

  if (billing === "bloqueado") return <BillingBlock />;

  const items = (itemsData as WorkoutItem[] | null) ?? [];

  const today = todayISO();
  const [{ data: scheduleData }, { data: logsData }, { data: setsData }, { data: libraryData }] = await Promise.all([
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
    // Biblioteca do personal, para o aluno trocar exercício (funciona offline)
    supabase
      .from("exercises")
      .select("id, name, muscle_group, image_url, image2_url, media_url")
      .eq("personal_id", workout.personal_id)
      .order("name"),
  ]);

  const scheduledDate = resolveScheduledDate(
    workout,
    (scheduleData ?? []) as ScheduleEntry[],
    (logsData ?? []) as LogLite[],
    day.id,
    today,
  );

  // As 2 últimas sessões de cada exercício (a sugestão de carga precisa delas:
  // 2 treinos seguidos abaixo da meta reduzem a carga) e o melhor de sempre.
  const wanted = new Set(items.map((i) => exerciseKey({ exercise_id: i.exercise_id, exercise_name: i.name })));
  const history = historyByKey(((setsData ?? []) as SessionSet[]).filter((r) => wanted.has(exerciseKey(r))));
  const recentByKey: Record<string, PrevSets[]> = history.recent;
  const bestByKey: Record<string, Best> = history.best;

  return (
    <TreinoExec
      day={day}
      items={items}
      library={(libraryData ?? []) as LibraryExercise[]}
      studentId={student.id}
      scheduledDate={scheduledDate}
      recentByKey={recentByKey}
      bestByKey={bestByKey}
    />
  );
}
