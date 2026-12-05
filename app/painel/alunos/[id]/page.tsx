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
import { buildHeatmap, computeAdherence, LOG_WINDOW_DAYS } from "@/lib/adherence";
import { addDays, todayISO, startOfDay } from "@/lib/dates";
import { withoutJoin } from "@/lib/withoutJoin";
import { groupCountsByDay, makeGroupResolver } from "@/lib/charts";
import { buildSeries, compactSeries } from "@/lib/progress";
import { computeChurn } from "@/lib/churn";
import { OPEN_STATUSES } from "@/lib/billing";
import { fetchAll } from "@/lib/supabase/query";

export default async function AlunoPage({
  params,
}: {
  params: { id: string };
}) {
  const { supabase, user, profile } = await requirePersonal();

  const today = todayISO();
  const since = startOfDay(addDays(today, -LOG_WINDOW_DAYS));

  // Uma rodada só: agenda e dias filtram pelo aluno via join com workouts, sem
  // esperar a lista de fichas. O RLS garante que só voltam dados deste personal.
  const [
    { data: student },
    { data: workouts },
    { data: assessments },
    { data: anamnese },
    { data: logs },
    { data: sets },
    { data: schedule },
    { data: days },
    { data: library },
    { data: itemGroups },
    { data: invite },
    { data: overduePayments },
  ] = await Promise.all([
    supabase.from("students").select("*").eq("id", params.id).eq("personal_id", user.id).maybeSingle(),
    supabase
      .from("workouts")
      .select("*")
      .eq("student_id", params.id)
      .order("created_at", { ascending: false }),
    supabase.from("assessments").select("*").eq("student_id", params.id).order("date"),
    supabase.from("anamneses").select("*").eq("student_id", params.id).maybeSingle(),
    supabase
      .from("session_logs")
      .select("*")
      .eq("student_id", params.id)
      .gte("completed_at", since)
      .order("completed_at", { ascending: false }),
    fetchAll(
      (from, to) =>
        supabase
          .from("session_sets")
          .select("session_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at")
          .eq("student_id", params.id)
          // desc: o limit precisa manter os registros mais recentes (ver fix equivalente em
          // app/treino/progresso/page.tsx — buildSeries reordena cronologicamente por conta própria).
          .order("performed_at", { ascending: false })
          .order("id")
          .range(from, to),
      5000,
    ).then((data) => ({ data })),
    supabase.from("workout_schedule").select("*, workouts!inner(student_id)").eq("workouts.student_id", params.id),
    supabase.from("workout_days").select("*, workouts!inner(student_id)").eq("workouts.student_id", params.id),
    // Grupo muscular das séries (gráfico de equilíbrio): biblioteca + itens das fichas do aluno
    supabase.from("exercises").select("id, name, muscle_group").eq("personal_id", user.id),
    supabase
      .from("workout_items")
      .select("name, muscle_group, workout_days!inner(workouts!inner(student_id))")
      .eq("workout_days.workouts.student_id", params.id),
    supabase
      .from("student_invites")
      .select("used_at, revoked_at, expires_at")
      .eq("student_id", params.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("payments")
      .select("due_date")
      .eq("student_id", params.id)
      .in("status", OPEN_STATUSES)
      .lt("due_date", today),
  ]);

  if (!student) notFound();

  const workoutList = (workouts ?? []) as Workout[];
  const scheduleList = withoutJoin(schedule, "workouts") as ScheduleEntry[];
  // As séries ficam no servidor; o navegador recebe só os pontos dos gráficos
  const setList = (sets ?? []) as SessionSet[];
  const logList = (logs ?? []) as SessionLog[];
  const adherence = computeAdherence(student as Student, workoutList, scheduleList, logList);
  const heatmap = buildHeatmap(workoutList, scheduleList, logList);
  const risk = computeChurn({
    student: student as Student,
    adherence,
    logs: logList,
    ratings: logList.filter((l): l is SessionLog & { rpe: number } => l.rpe != null),
    overdueDueDates: (overduePayments ?? []).map((p) => p.due_date as string),
    today,
  });

  return (
    <AlunoDetail
      adherence={adherence}
      risk={risk}
      heatmap={heatmap}
      logs={logList}
      days={withoutJoin(days, "workouts") as WorkoutDay[]}
      personalId={user.id}
      series={compactSeries(buildSeries(setList))}
      groupCounts={groupCountsByDay(
        setList,
        makeGroupResolver({
          library: library ?? [],
          items: (itemGroups ?? []).map((i) => ({ name: i.name, muscle_group: i.muscle_group })),
        }),
      )}
      student={student as Student}
      personalName={profile?.full_name ?? null}
      invite={invite ?? null}
      initialWorkouts={(workouts ?? []) as Workout[]}
      initialAssessments={(assessments ?? []) as Assessment[]}
      initialAnamnese={(anamnese ?? null) as Anamnese | null}
    />
  );
}
