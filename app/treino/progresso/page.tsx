import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import ProgressoView from "@/components/ProgressoView";
import MuscleBalanceChart from "@/components/charts/MuscleBalanceChart";
import ConsistencyCalendar from "@/components/charts/ConsistencyCalendar";
import { ChevronLeft } from "@/components/Icons";
import { buildHeatmap, DEFAULT_WEEKLY_TARGET } from "@/lib/adherence";
import { groupCountsByDay, makeGroupResolver, weeklyStreak } from "@/lib/charts";
import { buildSeries, compactSeries } from "@/lib/progress";
import { addDays, toISODate, todayISO } from "@/lib/dates";
import type { LogLite } from "@/lib/schedule";
import { dayTitle } from "@/lib/schedule";
import type { ScheduleEntry, SessionSet, Workout, WorkoutDay } from "@/lib/types";
import { withoutJoin } from "@/lib/withoutJoin";

const CALENDAR_WEEKS = 26;

export default async function ProgressoPage() {
  const { supabase, user } = await requireAluno();
  const today = todayISO();
  const since = `${addDays(today, -(CALENDAR_WEEKS * 7))}T00:00:00Z`;

  // Uma rodada: tudo filtra pelo aluno logado via join (ou pelo RLS)
  const [
    { data: students },
    { data: sets },
    { data: workouts },
    { data: schedule },
    { data: logs },
    { data: library },
    { data: items },
  ] = await Promise.all([
    supabase.from("students").select("id, weekly_target").eq("user_id", user.id).limit(1),
    supabase
      .from("session_sets")
      .select("session_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at, students!inner(user_id)")
      .eq("students.user_id", user.id)
      // desc: o limit precisa manter os registros mais recentes, não os mais antigos
      // (buildSeries reordena cronologicamente por conta própria, então a ordem aqui não importa pro resultado).
      .order("performed_at", { ascending: false })
      .limit(5000),
    supabase.from("workouts").select("*, students!inner(user_id)").eq("students.user_id", user.id),
    supabase
      .from("workout_schedule")
      .select("*, workouts!inner(students!inner(user_id))")
      .eq("workouts.students.user_id", user.id),
    // O nome do dia vem junto (antes era uma consulta separada)
    supabase
      .from("session_logs")
      .select("day_id, completed_at, scheduled_date, students!inner(user_id), workout_days(label, title)")
      .eq("students.user_id", user.id)
      .gte("completed_at", since),
    // O RLS limita à biblioteca do personal do aluno e aos itens das fichas dele
    supabase.from("exercises").select("id, name, muscle_group"),
    supabase.from("workout_items").select("name, muscle_group"),
  ]);
  const student = students?.[0];
  if (!student) redirect("/treino");

  const setList = withoutJoin(sets, "students") as unknown as SessionSet[];
  const workoutList = withoutJoin(workouts, "students") as Workout[];
  const scheduleList = withoutJoin(schedule, "workouts") as ScheduleEntry[];
  const logRows = (logs ?? []) as unknown as (LogLite & { workout_days: Pick<WorkoutDay, "label" | "title"> | null })[];
  const logList = logRows.map(({ day_id, completed_at, scheduled_date }) => ({ day_id, completed_at, scheduled_date }));
  const target = student.weekly_target ?? DEFAULT_WEEKLY_TARGET;

  const cells = buildHeatmap(workoutList, scheduleList, logList, CALENDAR_WEEKS, today, 1);
  const streak = weeklyStreak(logList, workoutList, scheduleList, target, today, CALENDAR_WEEKS);
  // Data → "Treino B" para o toque no calendário
  const trained: Record<string, string> = {};
  for (const l of logRows) {
    const day = l.workout_days;
    trained[toISODate(new Date(l.completed_at))] = day ? dayTitle(day) : "Treino feito";
  }

  // Gráficos calculados aqui: o navegador recebe pontos e contagens, não as séries
  const series = compactSeries(buildSeries(setList));
  const groupCounts = groupCountsByDay(setList, makeGroupResolver({ library: library ?? [], items: items ?? [] }));

  return (
    <div className="space-y-4">
      <Link href="/treino" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200">
        <ChevronLeft width={16} height={16} />
        Início
      </Link>
      <h1 className="text-xl font-bold">Minha evolução</h1>
      <ConsistencyCalendar
        cells={cells}
        trained={trained}
        streak={streak}
        targetIsDefault={student.weekly_target == null}
      />
      <MuscleBalanceChart counts={groupCounts} />
      <ProgressoView series={series} />
    </div>
  );
}
