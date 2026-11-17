import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushConfigured, sendPending } from "@/lib/push";
import { computeAdherence } from "@/lib/adherence";
import { addDays, todayISO, toISODate, weekdayOf } from "@/lib/dates";
import { runBilling } from "@/lib/billingCron";
import { buildCheckinReminders, generateMonthlyReports } from "@/lib/checkinCron";
import { currentWorkout, plannedDays, type LogLite } from "@/lib/schedule";
import type { ScheduleEntry, Student, Workout, WorkoutDay } from "@/lib/types";

// Roda 1x por dia às 7h (Brasil) — ver vercel.json.
// Lembrete de treino, início de nova fase, (às segundas) resumo de adesão e cobrança.
export const dynamic = "force-dynamic";

type Prefs = { user_id: string; workout_reminder: boolean; new_workout: boolean; weekly_digest: boolean };

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY ausente" }, { status: 500 });

  const today = todayISO();
  const [{ data: students }, { data: workouts }, { data: prefsData }] = await Promise.all([
    admin.from("students").select("*"),
    admin.from("workouts").select("*").eq("active", true),
    admin.from("notification_prefs").select("user_id, workout_reminder, new_workout, weekly_digest"),
  ]);
  const studentList = (students ?? []) as Student[];
  const workoutList = (workouts ?? []) as Workout[];
  const prefs = new Map(((prefsData ?? []) as Prefs[]).map((p) => [p.user_id, p]));
  const pref = (user: string, key: keyof Omit<Prefs, "user_id">) => prefs.get(user)?.[key] ?? true;

  const workoutIds = workoutList.map((w) => w.id);
  const [{ data: schedule }, { data: days }, { data: logs }] = await Promise.all([
    workoutIds.length
      ? admin.from("workout_schedule").select("*").in("workout_id", workoutIds)
      : Promise.resolve({ data: [] }),
    workoutIds.length
      ? admin.from("workout_days").select("*").in("workout_id", workoutIds)
      : Promise.resolve({ data: [] }),
    admin
      .from("session_logs")
      .select("student_id, day_id, completed_at, scheduled_date")
      .gte("completed_at", `${addDays(today, -35)}T00:00:00Z`)
      .limit(50000),
  ]);
  const scheduleList = (schedule ?? []) as ScheduleEntry[];
  const dayList = (days ?? []) as WorkoutDay[];
  const logList = (logs ?? []) as (LogLite & { student_id: string })[];

  const rows: Record<string, unknown>[] = [];

  for (const s of studentList) {
    if (!s.user_id) continue;
    const mine = workoutList.filter((w) => w.student_id === s.id);
    const myLogs = logList.filter((l) => l.student_id === s.id);
    const w = currentWorkout(mine, today);

    // Nova fase começou hoje
    for (const started of mine.filter((x) => x.start_date === today)) {
      if (pref(s.user_id, "new_workout")) {
        rows.push({
          user_id: s.user_id,
          type: "new_workout",
          title: "Ficha liberada hoje 🚀",
          body: started.name,
          url: "/treino",
          dedupe_key: `workout:${started.id}`,
        });
      }
    }

    // Lembrete do treino de hoje
    if (!w || !pref(s.user_id, "workout_reminder")) continue;
    const trainedRecently = (d: string) => myLogs.some((l) => toISODate(new Date(l.completed_at)) === d);
    let dayId: string | null = null;
    if (w.schedule_mode === "weekly") {
      dayId = plannedDays(w, scheduleList, today, today)[0]?.day_id ?? null;
    } else if (w.schedule_mode === "rotation" && !trainedRecently(addDays(today, -1))) {
      dayId = dayList.find((d) => d.workout_id === w.id)?.id ?? null;
    }
    if (!dayId || trainedRecently(today)) continue;
    const day = dayList.find((d) => d.id === dayId);
    rows.push({
      user_id: s.user_id,
      type: "workout_reminder",
      title: "Hoje tem treino 💪",
      body:
        w.schedule_mode === "weekly" && day
          ? day.title || `Treino ${day.label}`
          : "Seu próximo treino está esperando.",
      url: "/treino",
      dedupe_key: `reminder:${s.id}:${today}`,
    });
  }

  // Segunda-feira: resumo para cada personal
  if (weekdayOf(today) === 1) {
    const byPersonal = new Map<string, Student[]>();
    studentList.forEach((s) => byPersonal.set(s.personal_id, [...(byPersonal.get(s.personal_id) ?? []), s]));
    byPersonal.forEach((list, personalId) => {
      if (!pref(personalId, "weekly_digest")) return;
      const statuses = list.map(
        (s) =>
          computeAdherence(
            s,
            workoutList.filter((w) => w.student_id === s.id),
            scheduleList,
            logList.filter((l) => l.student_id === s.id),
            today,
          ).status,
      );
      const risk = statuses.filter((x) => x === "em_risco").length;
      const gone = statuses.filter((x) => x === "sumido").length;
      if (risk + gone === 0) return;
      rows.push({
        user_id: personalId,
        type: "weekly_digest",
        title: "Resumo da semana",
        body: [risk && `${risk} em risco`, gone && `${gone} sumido${gone === 1 ? "" : "s"}`]
          .filter(Boolean)
          .join(" · "),
        url: "/painel/alunos?status=" + (gone ? "sumido" : "em_risco"),
        dedupe_key: `digest:${personalId}:${today}`,
      });
    });
  }

  // Cobrança: gera as mensalidades manuais do ciclo e monta a régua de lembretes.
  // Uma falha aqui não derruba o resto do cron.
  let billingCreated = 0;
  try {
    const billing = await runBilling(admin, today);
    billingCreated = billing.created;
    rows.push(...billing.reminders);
  } catch (e) {
    console.error("cron billing falhou", e instanceof Error ? e.message : "erro");
  }

  // Check-in semanal: lembrete de hoje + devolutiva mensal (só no dia 1).
  // Uma falha aqui não derruba o resto do cron.
  let monthlyReportsCreated = 0;
  try {
    rows.push(...(await buildCheckinReminders(admin, today)));
    monthlyReportsCreated = (await generateMonthlyReports(admin, today)).created;
  } catch (e) {
    console.error("cron de check-in falhou", e instanceof Error ? e.message : "erro");
  }

  if (rows.length) {
    await admin.from("notifications").upsert(rows, { onConflict: "dedupe_key", ignoreDuplicates: true });
  }
  // "Hoje tem treino" tem um dedupe_key por dia (de propósito, pra cada dia gerar
  // um lembrete), mas isso empilha uma não-lida por dia até o aluno abrir o sino —
  // o lembrete de ontem não faz mais sentido hoje. Marca como lidos os antigos
  // sempre que o cron roda (idempotente: já lidos não mudam).
  try {
    await admin
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("type", "workout_reminder")
      .is("read_at", null)
      .lt("created_at", `${today}T00:00:00Z`);
  } catch (e) {
    console.error("expirar lembretes antigos falhou", e instanceof Error ? e.message : "erro");
  }
  // Arquivos de importação ficam no máximo 7 dias
  const { data: oldImports } = await admin
    .from("import_jobs")
    .select("id, file_path")
    .lt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .neq("file_path", "")
    .limit(500);
  if (oldImports?.length) {
    await admin.storage.from("imports").remove(oldImports.map((j) => j.file_path as string));
    await admin.from("import_jobs").update({ file_path: "" }).in("id", oldImports.map((j) => j.id));
  }

  const push = pushConfigured() ? await sendPending(admin) : { skipped: "push não configurado" };
  return NextResponse.json({
    created: rows.length,
    billingCreated,
    monthlyReportsCreated,
    importsRemoved: oldImports?.length ?? 0,
    push,
  });
}
