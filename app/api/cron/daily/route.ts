import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/notify";
import type { NotificationRow } from "@/lib/notifications";
import { computeAdherence, loadTraining } from "@/lib/adherence";
import { addDays, todayISO, localDateOf, weekdayOf } from "@/lib/dates";
import { runBilling } from "@/lib/billingCron";
import { buildCheckinReminders, generateMonthlyReports } from "@/lib/checkinCron";
import { dayTitle, currentWorkout, plannedDays } from "@/lib/schedule";
import type { Student, WorkoutDay } from "@/lib/types";
import { WORKOUT_IMPORT } from "@/lib/importFiles";
import { BUCKETS } from "@/lib/supabase/storage";
import { fetchAll, must } from "@/lib/supabase/query";
import { pruneAutomationEvents, runAutomations, type RunResult } from "@/lib/automationsRun";

// Roda 1x por dia às 7h (Brasil) — ver vercel.json.
// Lembrete de treino, início de nova fase, (às segundas) resumo de adesão, cobrança
// e automações (aluno sumido + eventos que ficaram na fila).
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY ausente" }, { status: 500 });

  const today = todayISO();
  const { students: studentList, workouts: allWorkouts, schedule: scheduleList, logs: logList } =
    await loadTraining(admin, today);
  const workoutList = allWorkouts.filter((w) => w.active);
  const workoutIds = workoutList.map((w) => w.id);
  const dayList = workoutIds.length
    ? await fetchAll<WorkoutDay>((from, to) =>
        admin.from("workout_days").select("*").in("workout_id", workoutIds).order("order_index").order("id").range(from, to),
      )
    : [];

  // Preferências de cada usuário: aplicadas por notify() no fim
  const rows: NotificationRow[] = [];

  for (const s of studentList) {
    if (!s.user_id) continue;
    const mine = workoutList.filter((w) => w.student_id === s.id);
    const myLogs = logList.filter((l) => l.student_id === s.id);
    const w = currentWorkout(mine, today);

    // Nova fase começou hoje
    for (const started of mine.filter((x) => x.start_date === today)) {
      rows.push({
        user_id: s.user_id,
        type: "new_workout",
        title: "Ficha liberada hoje 🚀",
        body: started.name,
        url: "/treino",
        // mesma chave do gatilho de ficha nova no banco: um aviso só por ficha
        dedupe_key: `workout:${started.id}`,
      });
    }

    // Lembrete do treino de hoje
    if (!w) continue;
    const trainedRecently = (d: string) => myLogs.some((l) => localDateOf(l.completed_at) === d);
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
          ? dayTitle(day)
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
      const statuses = list.map(
        (s) =>
          computeAdherence(
            s,
            allWorkouts.filter((w) => w.student_id === s.id),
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

  // Check-in semanal: lembrete de hoje + devolutiva mensal (primeiros dias do mês).
  // Uma falha aqui não derruba o resto do cron.
  let monthlyReportsCreated = 0;
  try {
    rows.push(...(await buildCheckinReminders(admin, today)));
    monthlyReportsCreated = (await generateMonthlyReports(admin, today)).created;
  } catch (e) {
    console.error("cron de check-in falhou", e instanceof Error ? e.message : "erro");
  }

  // Arquivos de importação ficam no máximo WORKOUT_IMPORT.retentionDays
  const oldImports = await must(
    admin
      .from("import_jobs")
      .select("id, file_path")
      .lt("created_at", new Date(Date.now() - WORKOUT_IMPORT.retentionDays * 86_400_000).toISOString())
      .neq("file_path", "")
      .limit(500),
  );
  let importsRemoved = 0;
  if (oldImports?.length) {
    const { error: removeError } = await admin.storage.from(BUCKETS.imports).remove(oldImports.map((j) => j.file_path as string));
    // Sem apagar o arquivo, o caminho fica: a próxima rodada tenta de novo
    if (removeError) console.error("cron: arquivos de importação não apagados", removeError.message);
    else {
      await must(admin.from("import_jobs").update({ file_path: "" }).in("id", oldImports.map((j) => j.id)));
      importsRemoved = oldImports.length;
    }
  }

  // Automações: as mensagens vão para o chat e o gatilho de mensagem cria o
  // push, enviado pelo notify() logo abaixo. Uma falha aqui não derruba o resto.
  let automations: RunResult | { error: string } | null = null;
  try {
    automations = await runAutomations(admin, { timeBased: true });
    await pruneAutomationEvents(admin);
  } catch (e) {
    automations = { error: e instanceof Error ? e.message : "erro" };
    console.error("cron de automações falhou", automations.error);
  }

  const { created, push } = await notify(admin, rows, { flush: true });
  return NextResponse.json({
    created,
    automations,
    billingCreated,
    monthlyReportsCreated,
    importsRemoved,
    push,
  });
}
