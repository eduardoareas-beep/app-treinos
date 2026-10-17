import Link from "next/link";
import { requireAluno } from "@/lib/auth";
import ClaimForm from "@/components/ClaimForm";
import { ChevronRight, Flame } from "@/components/Icons";
import type { Student, Workout, WorkoutDay } from "@/lib/types";

export default async function TreinoPage() {
  const { supabase, user } = await requireAluno();

  const { data: students } = await supabase
    .from("students")
    .select("*")
    .eq("user_id", user.id)
    .limit(1);

  const student = (students?.[0] as Student | undefined) ?? null;

  if (!student) {
    return <ClaimForm />;
  }

  const { data: workouts } = await supabase
    .from("workouts")
    .select("*")
    .eq("student_id", student.id)
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1);

  const workout = (workouts?.[0] as Workout | undefined) ?? null;

  let days: WorkoutDay[] = [];
  let itemCounts: Record<string, number> = {};

  if (workout) {
    const { data: daysData } = await supabase
      .from("workout_days")
      .select("*")
      .eq("workout_id", workout.id)
      .order("order_index", { ascending: true });

    days = (daysData as WorkoutDay[] | null) ?? [];

    if (days.length > 0) {
      const { data: itemsData } = await supabase
        .from("workout_items")
        .select("day_id")
        .in(
          "day_id",
          days.map((d) => d.id),
        );

      itemCounts = (itemsData ?? []).reduce<Record<string, number>>((acc, item) => {
        acc[item.day_id] = (acc[item.day_id] ?? 0) + 1;
        return acc;
      }, {});
    }
  }

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const { count: streakCount } = await supabase
    .from("session_logs")
    .select("id", { count: "exact", head: true })
    .eq("student_id", student.id)
    .gte("completed_at", sevenDaysAgo.toISOString());

  const firstName = student.full_name.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Bora treinar, {firstName}</h1>
        {workout ? (
          <p className="mt-1 text-sm text-zinc-400">
            {workout.name}
            {workout.goal ? ` · ${workout.goal}` : ""}
          </p>
        ) : (
          <p className="mt-1 text-sm text-zinc-400">
            Seu personal ainda não montou sua ficha.
          </p>
        )}
      </div>

      <div className="card flex items-center gap-3 p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-300/15 text-brand-300">
          <Flame width={20} height={20} />
        </span>
        <div>
          <p className="text-sm font-semibold">
            {streakCount ?? 0} treino{(streakCount ?? 0) === 1 ? "" : "s"} concluído
            {(streakCount ?? 0) === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-zinc-400">nos últimos 7 dias</p>
        </div>
      </div>

      {workout && (
        <div className="space-y-3">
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
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-300 text-sm font-bold text-ink-950">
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
