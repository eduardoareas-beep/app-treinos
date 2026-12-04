import Link from "next/link";
import { requireAluno } from "@/lib/auth";
import ClaimForm from "@/components/ClaimForm";
import { PrecacheDays } from "@/components/OfflineManager";
import { Chat, ChevronRight, Flame, TrendUp } from "@/components/Icons";
import { addDays, formatShort, todayISO, toISODate, WEEKDAYS_LONG, WEEKDAYS_SHORT, weekdayOf } from "@/lib/dates";
import { currentWorkout, getToday, plannedDays, weekNumber, type LogLite } from "@/lib/schedule";
import { DEFAULT_WEEKLY_TARGET } from "@/lib/adherence";
import { weeklyStreak } from "@/lib/charts";
import { weekStartOf } from "@/lib/checkin";
import type { ScheduleEntry, Student, Workout, WorkoutDay } from "@/lib/types";
import { firstName as firstNameOf } from "@/lib/text";

export default async function TreinoPage() {
  const { supabase, user } = await requireAluno();

  const today = todayISO();
  // Cadastro, fichas, agenda e treinos dos últimos 6 meses (sequência de
  // semanas na meta) juntos: tudo filtra pelo aluno logado via join.
  const [{ data: students }, { data: workouts }, { data: logsData }, { data: allSchedule }] = await Promise.all([
    supabase.from("students").select("*").eq("user_id", user.id).limit(1),
    supabase.from("workouts").select("*, students!inner(user_id)").eq("students.user_id", user.id).eq("active", true),
    supabase
      .from("session_logs")
      .select("day_id, completed_at, scheduled_date, students!inner(user_id)")
      .eq("students.user_id", user.id)
      .gte("completed_at", `${addDays(today, -182)}T00:00:00Z`),
    supabase
      .from("workout_schedule")
      .select("*, workouts!inner(students!inner(user_id))")
      .eq("workouts.students.user_id", user.id),
  ]);

  const student = (students?.[0] as Student | undefined) ?? null;

  if (!student) {
    return <ClaimForm />;
  }

  const logs = (logsData ?? []) as LogLite[];
  const streakCount = logs.filter((l) => toISODate(new Date(l.completed_at)) > addDays(today, -7)).length;
  const scheduleAll = (allSchedule ?? []) as ScheduleEntry[];
  const weeksOnTarget = weeklyStreak(
    logs,
    (workouts ?? []) as Workout[],
    scheduleAll,
    student.weekly_target ?? DEFAULT_WEEKLY_TARGET,
    today,
  ).current;

  // Fichas agendadas para o futuro só aparecem a partir da data de início.
  const workout = currentWorkout((workouts ?? []) as Workout[], today);

  // Check-in semanal pendente: tem atribuição ativa e ainda não respondeu esta semana.
  const weekStart = weekStartOf(today);
  const [{ data: checkinAssignment }, { data: checkinResponse }] = await Promise.all([
    supabase.from("checkin_assignments").select("id").eq("student_id", student.id).eq("active", true).limit(1).maybeSingle(),
    supabase
      .from("checkin_responses")
      .select("status")
      .eq("student_id", student.id)
      .eq("week_start", weekStart)
      .maybeSingle(),
  ]);
  const checkinPending = Boolean(checkinAssignment) && checkinResponse?.status !== "enviado" && checkinResponse?.status !== "respondido";

  const { data: latestReport } = await supabase
    .from("monthly_reports")
    .select("month")
    .eq("student_id", student.id)
    .eq("status", "liberado")
    .order("month", { ascending: false })
    .limit(1)
    .maybeSingle();

  const days: WorkoutDay[] = [];
  const itemCounts: Record<string, number> = {};
  const schedule = workout?.schedule_mode === "weekly" ? scheduleAll.filter((s) => s.workout_id === workout.id) : [];

  if (workout) {
    // Dias com a contagem de exercícios embutida
    const { data: daysData } = await supabase
      .from("workout_days")
      .select("*, workout_items(count)")
      .eq("workout_id", workout.id)
      .order("order_index", { ascending: true });

    for (const { workout_items, ...day } of (daysData ?? []) as (WorkoutDay & { workout_items: { count: number }[] })[]) {
      days.push(day);
      itemCounts[day.id] = workout_items?.[0]?.count ?? 0;
    }
  }

  const todayInfo = workout ? getToday(workout, schedule, days, logs, today) : null;
  const week = workout ? weekNumber(workout, today) : null;

  // Faixa da semana (segunda → domingo) no modo dias fixos
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const weekStrip =
    workout?.schedule_mode === "weekly"
      ? Array.from({ length: 7 }, (_, i) => {
          const date = addDays(monday, i);
          const planned = plannedDays(workout, schedule, date, date)[0];
          const done = logs.some(
            (l) => l.scheduled_date === date || toISODate(new Date(l.completed_at)) === date,
          );
          const state = done ? "done" : planned ? (date < today ? "missed" : "planned") : "rest";
          return { date, state, label: planned ? days.find((d) => d.id === planned.day_id)?.label : null };
        })
      : null;

  const firstName = firstNameOf(student.full_name);

  return (
    <div className="space-y-6">
      <PrecacheDays urls={days.map((d) => `/treino/${d.id}`)} />
      <div>
        <h1 className="text-xl font-bold">Bora treinar, {firstName}</h1>
        {workout ? (
          <p className="mt-1 text-sm text-zinc-400">
            {workout.name}
            {workout.goal ? ` · ${workout.goal}` : ""}
            {week?.of ? ` · semana ${week.n} de ${week.of}` : ""}
          </p>
        ) : (
          <p className="mt-1 text-sm text-zinc-400">
            Seu personal ainda não montou sua ficha.
          </p>
        )}
      </div>

      {todayInfo?.kind === "train" && (
        <Link
          href={`/treino/${todayInfo.day.id}`}
          className={`card block p-5 transition-colors ${
            todayInfo.done ? "" : "border-brand-300/60 bg-brand-300/[0.06] hover:bg-brand-300/10"
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-300">
            Hoje{todayInfo.done ? " · concluído ✓" : ""}
          </p>
          <div className="mt-2 flex items-center gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-300 text-lg font-bold text-on-brand">
              {todayInfo.day.label}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">
                {todayInfo.day.title || `Treino ${todayInfo.day.label}`}
              </p>
              <p className="text-sm text-zinc-400">
                {(itemCounts[todayInfo.day.id] ?? 0)} exercício
                {(itemCounts[todayInfo.day.id] ?? 0) === 1 ? "" : "s"}
              </p>
            </div>
            {!todayInfo.done && (
              <span className="btn-primary shrink-0 px-4">Começar</span>
            )}
          </div>
        </Link>
      )}

      {todayInfo?.kind === "rest" && (
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Hoje</p>
          <p className="mt-1 text-lg font-bold">Descanso 😌</p>
          {todayInfo.next && (
            <p className="mt-1 text-sm text-zinc-400">
              Próximo treino: {WEEKDAYS_LONG[weekdayOf(todayInfo.next.date)]} (
              {formatShort(todayInfo.next.date)}) — {todayInfo.next.day.title || `Treino ${todayInfo.next.day.label}`}
            </p>
          )}
        </div>
      )}

      {weekStrip && (
        <div className="card grid grid-cols-7 gap-1 p-3 text-center">
          {weekStrip.map((d) => (
            <div key={d.date} className="space-y-1">
              <p className={`text-[11px] ${d.date === today ? "font-bold text-zinc-100" : "text-zinc-500"}`}>
                {WEEKDAYS_SHORT[weekdayOf(d.date)]}
              </p>
              <span
                className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${
                  d.state === "done"
                    ? "bg-brand-300 text-on-brand"
                    : d.state === "missed"
                      ? "bg-red-500/20 text-red-300"
                      : d.state === "planned"
                        ? "border border-brand-300/60 text-brand-300"
                        : "bg-ink-800 text-zinc-600"
                }`}
              >
                {d.state === "done" ? "✓" : (d.label ?? "·")}
              </span>
            </div>
          ))}
        </div>
      )}

      {checkinPending && (
        <Link href="/treino/checkin" className="card flex items-center gap-3 p-4 hover:bg-ink-850">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-300/15 text-brand-300">
            <Chat width={20} height={20} />
          </span>
          <div>
            <p className="text-sm font-semibold">Hora do check-in 📋</p>
            <p className="text-xs text-zinc-400">1 minuto para contar como foi sua semana</p>
          </div>
          <ChevronRight width={18} height={18} className="ml-auto text-zinc-500" />
        </Link>
      )}

      <div className="card flex items-center gap-3 p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-300/15 text-brand-300">
          <Flame width={20} height={20} />
        </span>
        <div>
          <p className="text-sm font-semibold">
            {streakCount} treino{streakCount === 1 ? "" : "s"} concluído
            {streakCount === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-zinc-400">
            nos últimos 7 dias
            {weeksOnTarget > 0 && ` · ${weeksOnTarget} semana${weeksOnTarget === 1 ? "" : "s"} na meta`}
          </p>
        </div>
        <div className="ml-auto flex flex-col gap-1.5 sm:flex-row">
          <Link href="/treino/progresso" className="btn-ghost px-3 py-2 text-xs">
            <TrendUp width={14} height={14} />
            Evolução
          </Link>
          <Link href="/treino/avaliacoes" className="btn-ghost px-3 py-2 text-xs">
            Avaliações
          </Link>
          <Link href="/treino/pagamentos" className="btn-ghost px-3 py-2 text-xs">
            Pagamentos
          </Link>
          {latestReport && (
            <Link href={`/treino/meu-mes/${(latestReport.month as string).slice(0, 7)}`} className="btn-ghost px-3 py-2 text-xs">
              Meu mês
            </Link>
          )}
        </div>
      </div>

      {workout && (
        <div className="space-y-3">
          {todayInfo && todayInfo.kind !== "none" && days.length > 0 && (
            <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Todos os treinos da ficha
            </p>
          )}
          {days.length === 0 ? (
            <p className="card p-5 text-center text-sm text-zinc-400">
              Essa ficha ainda não tem dias de treino cadastrados.
            </p>
          ) : (
            days.map((day) => (
              <Link
                key={day.id}
                href={`/treino/${day.id}`}
                className="card flex items-center gap-3.5 p-4 transition-colors hover:bg-ink-850"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-300 text-sm font-bold text-on-brand">
                  {day.label}
                </span>
                <div className="flex-1">
                  <p className="text-sm font-semibold">{day.title || `Treino ${day.label}`}</p>
                  <p className="text-xs text-zinc-400">
                    {itemCounts[day.id] ?? 0} exercício
                    {(itemCounts[day.id] ?? 0) === 1 ? "" : "s"}
                  </p>
                </div>
                <ChevronRight width={18} height={18} className="shrink-0 text-zinc-500" />
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
