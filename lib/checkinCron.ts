import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, toISODate, weekdayOf } from "@/lib/dates";
import { weekStartOf } from "@/lib/checkin";
import { computeMonthlyMetrics } from "@/lib/monthlyReport";
import { plannedDays } from "@/lib/schedule";
import type { Assessment, CheckinAssignment, CheckinResponse, SessionSet, Student, Workout, ScheduleEntry } from "@/lib/types";
import type { NotificationRow } from "@/lib/notifications";


// Lembretes de check-in: um por aluno com atribuição ativa para o dia da
// semana de hoje, que ainda não respondeu esta semana.
export async function buildCheckinReminders(admin: SupabaseClient, today: string): Promise<NotificationRow[]> {
  const weekday = weekdayOf(today);
  const weekStart = weekStartOf(today);

  const [{ data: assignments }, { data: responses }, { data: students }] = await Promise.all([
    admin.from("checkin_assignments").select("*").eq("active", true).eq("weekday", weekday),
    admin.from("checkin_responses").select("student_id, status").eq("week_start", weekStart),
    admin.from("students").select("id, user_id"),
  ]);
  const answeredIds = new Set(
    ((responses ?? []) as Pick<CheckinResponse, "student_id" | "status">[])
      .filter((r) => r.status === "enviado" || r.status === "respondido")
      .map((r) => r.student_id),
  );
  const userByStudent = new Map(((students ?? []) as Pick<Student, "id" | "user_id">[]).map((s) => [s.id, s.user_id]));

  const rows: NotificationRow[] = [];
  for (const a of (assignments ?? []) as CheckinAssignment[]) {
    if (answeredIds.has(a.student_id)) continue;
    const userId = userByStudent.get(a.student_id);
    if (!userId) continue;
    rows.push({
      user_id: userId,
      type: "checkin_reminder",
      title: "Hora do check-in 📋",
      body: "Leva só 1 minuto — conta pro seu personal como foi sua semana.",
      url: "/treino/checkin",
      dedupe_key: `checkin:${a.student_id}:${weekStart}`,
    });
  }
  return rows;
}

// Devolutiva mensal: gerada como rascunho no dia 1, com os números do mês
// anterior. Idempotente (unique student_id+month) — rodar de novo não duplica.
export async function generateMonthlyReports(admin: SupabaseClient, today: string): Promise<{ created: number }> {
  if (Number(today.slice(8, 10)) !== 1) return { created: 0 };

  const monthEnd = today.slice(0, 8) + "01"; // primeiro dia do mês corrente
  const monthStart = addDays(monthEnd, -1).slice(0, 8) + "01"; // primeiro dia do mês anterior
  const lookback = addDays(monthStart, -180); // 6 meses antes, para comparar carga "antes x depois"

  const [{ data: students }, { data: workouts }] = await Promise.all([
    admin.from("students").select("*"),
    admin.from("workouts").select("*").eq("active", true),
  ]);
  const studentList = (students ?? []) as Student[];
  if (!studentList.length) return { created: 0 };

  const studentIds = studentList.map((s) => s.id);
  const workoutList = (workouts ?? []) as Workout[];
  const workoutIds = workoutList.map((w) => w.id);

  const [{ data: schedule }, { data: logs }, { data: sets }, { data: assessments }, { data: checkins }] = await Promise.all([
    workoutIds.length ? admin.from("workout_schedule").select("*").in("workout_id", workoutIds) : Promise.resolve({ data: [] }),
    admin
      .from("session_logs")
      .select("student_id, completed_at")
      .in("student_id", studentIds)
      .gte("completed_at", `${monthStart}T00:00:00Z`)
      .lt("completed_at", `${monthEnd}T00:00:00Z`)
      .limit(50000),
    admin
      .from("session_sets")
      .select("session_id, student_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at")
      .in("student_id", studentIds)
      .gte("performed_at", `${lookback}T00:00:00Z`)
      .lt("performed_at", `${monthEnd}T00:00:00Z`)
      .limit(100000),
    admin
      .from("assessments")
      .select("student_id, date, weight, photos")
      .in("student_id", studentIds)
      .gte("date", lookback)
      .lt("date", monthEnd)
      .order("date", { ascending: true }),
    admin.from("checkin_responses").select("student_id, week_start, status").in("student_id", studentIds).gte("week_start", monthStart).lt("week_start", monthEnd),
  ]);
  const scheduleList = (schedule ?? []) as ScheduleEntry[];
  const logList = (logs ?? []) as { student_id: string; completed_at: string }[];
  const setList = (sets ?? []) as SessionSet[];
  const assessmentList = (assessments ?? []) as (Pick<Assessment, "student_id" | "date" | "weight"> & { photos: string[] })[];
  const checkinList = (checkins ?? []) as Pick<CheckinResponse, "student_id" | "week_start" | "status">[];

  const rows: Record<string, unknown>[] = [];
  for (const s of studentList) {
    const mine = workoutList.filter((w) => w.student_id === s.id);
    const weeklyPlanned = mine
      .filter((w) => w.schedule_mode === "weekly")
      .reduce((sum, w) => sum + plannedDays(w, scheduleList, monthStart, addDays(monthEnd, -1)).length, 0);
    const workoutsDoneAll = logList.filter((l) => l.student_id === s.id).length;

    const streakWeeks = new Set(
      logList.filter((l) => l.student_id === s.id).map((l) => weekStartOf(toISODate(new Date(l.completed_at)))),
    ).size;

    const metrics = computeMonthlyMetrics({
      monthStart,
      monthEnd,
      logs: logList.filter((l) => l.student_id === s.id),
      setsBeforeAndDuring: setList.filter((x) => x.student_id === s.id),
      assessments: assessmentList.filter((a) => a.student_id === s.id).map((a) => ({ date: a.date, weight: a.weight })),
      checkinWeeks: checkinList.filter((c) => c.student_id === s.id),
      photos: assessmentList.filter((a) => a.student_id === s.id).map((a) => ({ date: a.date, path: a.photos?.[0] ?? null })),
      workoutsPlanned: weeklyPlanned || workoutsDoneAll,
      bestStreakWeeks: streakWeeks,
    });

    if (metrics.workouts_done === 0 && metrics.checkins_total === 0) continue; // nada pra contar, não gera relatório vazio

    rows.push({
      student_id: s.id,
      personal_id: s.personal_id,
      month: monthStart,
      metrics,
      status: "rascunho",
    });
  }

  if (!rows.length) return { created: 0 };
  const { error } = await admin.from("monthly_reports").upsert(rows, { onConflict: "student_id,month", ignoreDuplicates: true });
  if (error) throw error;
  return { created: rows.length };
}
