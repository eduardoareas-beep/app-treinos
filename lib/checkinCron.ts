import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, startOfDay, weekdayOf } from "@/lib/dates";
import { weekStartOf } from "@/lib/checkin";
import { computeMonthlyMetrics } from "@/lib/monthlyReport";
import { plannedDays } from "@/lib/schedule";
import type { Assessment, CheckinAssignment, CheckinResponse, SessionSet, Student, Workout, ScheduleEntry } from "@/lib/types";
import type { NotificationRow } from "@/lib/notifications";
import { isCheckinAnswered } from "@/lib/checkin";
import { fetchAll } from "@/lib/supabase/query";

// Lembretes de check-in: um por aluno com atribuição ativa para o dia da
// semana de hoje, que ainda não respondeu esta semana.
export async function buildCheckinReminders(admin: SupabaseClient, today: string): Promise<NotificationRow[]> {
  const weekday = weekdayOf(today);
  const weekStart = weekStartOf(today);

  const [assignments, responses, students] = await Promise.all([
    fetchAll<CheckinAssignment>((from, to) =>
      admin.from("checkin_assignments").select("*").eq("active", true).eq("weekday", weekday).order("id").range(from, to),
    ),
    fetchAll<Pick<CheckinResponse, "student_id" | "status">>((from, to) =>
      admin.from("checkin_responses").select("student_id, status").eq("week_start", weekStart).order("id").range(from, to),
    ),
    fetchAll<Pick<Student, "id" | "user_id">>((from, to) =>
      admin.from("students").select("id, user_id").order("id").range(from, to),
    ),
  ]);
  const answeredIds = new Set(
    responses
      .filter((r) => isCheckinAnswered(r.status))
      .map((r) => r.student_id),
  );
  const userByStudent = new Map(students.map((s) => [s.id, s.user_id]));

  const rows: NotificationRow[] = [];
  for (const a of assignments) {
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

/** Até que dia do mês o cron ainda gera a devolutiva do mês anterior (cobre uma rodada que falhou). */
const REPORT_CATCHUP_DAYS = 7;

// Devolutiva mensal: gerada como rascunho no começo do mês, com os números do mês
// anterior. Idempotente (unique student_id+month) — rodar de novo não duplica.
export async function generateMonthlyReports(admin: SupabaseClient, today: string): Promise<{ created: number }> {
  if (Number(today.slice(8, 10)) > REPORT_CATCHUP_DAYS) return { created: 0 };

  const monthEnd = today.slice(0, 8) + "01"; // primeiro dia do mês corrente
  const monthStart = addDays(monthEnd, -1).slice(0, 8) + "01"; // primeiro dia do mês anterior
  const lookback = addDays(monthStart, -180); // 6 meses antes, para comparar carga "antes x depois"

  const [studentList, workoutList] = await Promise.all([
    fetchAll<Student>((from, to) => admin.from("students").select("*").order("id").range(from, to)),
    fetchAll<Workout>((from, to) => admin.from("workouts").select("*").eq("active", true).order("id").range(from, to)),
  ]);
  if (!studentList.length) return { created: 0 };

  const studentIds = studentList.map((s) => s.id);
  const workoutIds = workoutList.map((w) => w.id);

  const [scheduleList, logList, setList, assessmentList, checkinList] = await Promise.all([
    workoutIds.length
      ? fetchAll<ScheduleEntry>((from, to) =>
          admin.from("workout_schedule").select("*").in("workout_id", workoutIds).order("workout_id").order("weekday").range(from, to),
        )
      : Promise.resolve([]),
    fetchAll<{ student_id: string; completed_at: string }>((from, to) =>
      admin
        .from("session_logs")
        .select("student_id, completed_at")
        .in("student_id", studentIds)
        .gte("completed_at", startOfDay(monthStart))
        .lt("completed_at", startOfDay(monthEnd))
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      admin
        .from("session_sets")
        .select("session_id, student_id, exercise_id, exercise_name, set_index, reps, load_kg, done, performed_at")
        .in("student_id", studentIds)
        .gte("performed_at", startOfDay(lookback))
        .lt("performed_at", startOfDay(monthEnd))
        .order("id")
        .range(from, to),
    ),
    fetchAll<Pick<Assessment, "student_id" | "date" | "weight"> & { photos: string[] }>((from, to) =>
      admin
        .from("assessments")
        .select("student_id, date, weight, photos")
        .in("student_id", studentIds)
        .gte("date", lookback)
        .lt("date", monthEnd)
        .order("date", { ascending: true })
        .order("id")
        .range(from, to),
    ),
    fetchAll<Pick<CheckinResponse, "student_id" | "week_start" | "status">>((from, to) =>
      admin
        .from("checkin_responses")
        .select("student_id, week_start, status")
        .in("student_id", studentIds)
        .gte("week_start", monthStart)
        .lt("week_start", monthEnd)
        .order("id")
        .range(from, to),
    ),
  ]);

  const rows: Record<string, unknown>[] = [];
  for (const s of studentList) {
    const mine = workoutList.filter((w) => w.student_id === s.id);
    const weeklyPlanned = mine
      .filter((w) => w.schedule_mode === "weekly")
      .reduce((sum, w) => sum + plannedDays(w, scheduleList, monthStart, addDays(monthEnd, -1)).length, 0);
    const workoutsDoneAll = logList.filter((l) => l.student_id === s.id).length;

    const metrics = computeMonthlyMetrics({
      monthStart,
      monthEnd,
      logs: logList.filter((l) => l.student_id === s.id),
      setsBeforeAndDuring: setList.filter((x) => x.student_id === s.id) as unknown as SessionSet[],
      assessments: assessmentList.filter((a) => a.student_id === s.id).map((a) => ({ date: a.date, weight: a.weight })),
      checkinWeeks: checkinList.filter((c) => c.student_id === s.id),
      photos: assessmentList.filter((a) => a.student_id === s.id).map((a) => ({ date: a.date, path: a.photos?.[0] ?? null })),
      workoutsPlanned: weeklyPlanned || workoutsDoneAll,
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
  // ignoreDuplicates pula os que já existem: conta só as linhas devolvidas
  const { data, error } = await admin
    .from("monthly_reports")
    .upsert(rows, { onConflict: "student_id,month", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return { created: data?.length ?? 0 };
}
