import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAluno } from "@/lib/auth";
import ProgressoView from "@/components/ProgressoView";
import MuscleBalanceChart from "@/components/charts/MuscleBalanceChart";
import ConsistencyCalendar from "@/components/charts/ConsistencyCalendar";
import { ChevronLeft } from "@/components/Icons";
import { buildHeatmap, DEFAULT_WEEKLY_TARGET } from "@/lib/adherence";
import { weeklyStreak } from "@/lib/charts";
import { addDays, toISODate, todayISO } from "@/lib/dates";
import type { LogLite } from "@/lib/schedule";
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
    { data: days },
    { data: library },
    { data: items },
  ] = await Promise.all([
    supabase.from("students").select("id, weekly_target").eq("user_id", user.id).limit(1),
    supabase
      .from("session_sets")
      .select("*, students!inner(user_id)")
      .eq("students.user_id", user.id)
      .order("performed_at", { ascending: true })
      .limit(5000),
    supabase.from("workouts").select("*, students!inner(user_id)").eq("students.user_id", user.id),
    supabase
      .from("workout_schedule")
      .select("*, workouts!inner(students!inner(user_id))")
      .eq("workouts.students.user_id", user.id),
    supabase
      .from("session_logs")
      .select("day_id, completed_at, scheduled_date, students!inner(user_id)")
      .eq("students.user_id", user.id)
      .gte("completed_at", since),
    supabase
      .from("workout_days")
      .select("id, label, title, workouts!inner(students!inner(user_id))")
      .eq("workouts.students.user_id", user.id),
    // O RLS limita à biblioteca do personal do aluno e aos itens das fichas dele
    supabase.from("exercises").select("id, name, muscle_group"),
    supabase.from("workout_items").select("name, muscle_group"),
  ]);
  const student = students?.[0];
  if (!student) redirect("/treino");

  const setList = withoutJoin(sets, "students") as SessionSet[];
  const workoutList = withoutJoin(workouts, "students") as Workout[];
  const scheduleList = withoutJoin(schedule, "workouts") as ScheduleEntry[];
  const logList = withoutJoin(logs, "students") as LogLite[];
  const target = student.weekly_target ?? DEFAULT_WEEKLY_TARGET;

  const cells = buildHeatmap(workoutList, scheduleList, logList, CALENDAR_WEEKS, today, 1);
  const streak = weeklyStreak(logList, workoutList, scheduleList, target, today, CALENDAR_WEEKS);
  // Data → "Treino B" para o toque no calendário
  const dayById = new Map(((days ?? []) as Pick<WorkoutDay, "id" | "label" | "title">[]).map((d) => [d.id, d]));
  const trained: Record<string, string> = {};
  for (const l of logList) {
    const day = l.day_id ? dayById.get(l.day_id) : undefined;
    trained[toISODate(new Date(l.completed_at))] = day ? day.title || `Treino ${day.label}` : "Treino feito";
  }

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
      <MuscleBalanceChart sets={setList} groups={{ library: library ?? [], items: items ?? [] }} />
      <ProgressoView sets={setList} />
    </div>
  );
}
