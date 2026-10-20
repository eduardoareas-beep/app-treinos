import { notFound } from "next/navigation";
import { requirePersonal } from "@/lib/auth";
import type {
  Anamnese,
  Assessment,
  ScheduleEntry,
  SessionLog,
  SessionSet,
  Student,
  Workout,
  WorkoutDay,
} from "@/lib/types";
import AlunoDetail from "@/components/AlunoDetail";
import { buildHeatmap, computeAdherence } from "@/lib/adherence";
import { addDays, todayISO } from "@/lib/dates";

export default async function AlunoPage({
  params,
}: {
  params: { id: string };
}) {
  const { supabase, user } = await requirePersonal();

  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", params.id)
    .eq("personal_id", user.id)
    .single();

  if (!student) notFound();

  const { data: workouts } = await supabase
    .from("workouts")
    .select("*")
    .eq("student_id", params.id)
    .order("created_at", { ascending: false });

  const { data: assessments } = await supabase
    .from("assessments")
    .select("*")
    .eq("student_id", params.id)
    .order("date");

  const { data: anamnese } = await supabase
    .from("anamneses")
    .select("*")
    .eq("student_id", params.id)
    .maybeSingle();

  const workoutList = (workouts ?? []) as Workout[];
  const workoutIds = workoutList.map((w) => w.id);
  const since = `${addDays(todayISO(), -84)}T00:00:00Z`;

  const [{ data: schedule }, { data: days }, { data: logs }, { data: sets }] = await Promise.all([
    workoutIds.length
      ? supabase.from("workout_schedule").select("*").in("workout_id", workoutIds)
      : Promise.resolve({ data: [] }),
    workoutIds.length
      ? supabase.from("workout_days").select("*").in("workout_id", workoutIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from("session_logs")
      .select("*")
      .eq("student_id", params.id)
      .gte("completed_at", since)
      .order("completed_at", { ascending: false }),
    supabase
      .from("session_sets")
      .select("*")
      .eq("student_id", params.id)
      .order("performed_at", { ascending: true })
      .limit(5000),
  ]);

  const scheduleList = (schedule ?? []) as ScheduleEntry[];
  const logList = (logs ?? []) as SessionLog[];
  const adherence = computeAdherence(student as Student, workoutList, scheduleList, logList);
  const heatmap = buildHeatmap(workoutList, scheduleList, logList);

  return (
    <AlunoDetail
      adherence={adherence}
      heatmap={heatmap}
      logs={logList}
      sets={(sets ?? []) as SessionSet[]}
      days={(days ?? []) as WorkoutDay[]}
      personalId={user.id}
      student={student as Student}
      initialWorkouts={(workouts ?? []) as Workout[]}
      initialAssessments={(assessments ?? []) as Assessment[]}
      initialAnamnese={(anamnese ?? null) as Anamnese | null}
    />
  );
}
