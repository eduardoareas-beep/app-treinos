import type { SupabaseClient } from "@supabase/supabase-js";
import { EXERCISE_MEDIA } from "@/lib/exerciseMedia";
import { normalizeName } from "@/lib/progress";
import { todayISO } from "@/lib/dates";
import type { Exercise } from "@/lib/types";
import type { DraftWorkout } from "@/lib/ai/workoutSchema";

// Grava um rascunho (da IA ou da importação) como ficha do aluno.
// Exercícios "novos" podem ser adicionados à biblioteca do personal antes,
// para a ficha já nascer ligada a eles.
export async function saveDraftAsWorkout(
  supabase: SupabaseClient,
  {
    personalId,
    studentId,
    draft,
    addNewToLibrary,
    deactivateCurrent,
  }: {
    personalId: string;
    studentId: string;
    draft: DraftWorkout;
    addNewToLibrary: boolean;
    // Se o aluno já tem uma ficha ativa, desativá-la junto (evita acumular
    // duas fichas "ativas" ao mesmo tempo — ver docs/specs-ux-retencao-ficha.md).
    deactivateCurrent: boolean;
  },
): Promise<string> {
  if (deactivateCurrent) {
    const { error: deactivateError } = await supabase
      .from("workouts")
      .update({ active: false })
      .eq("student_id", studentId)
      .eq("active", true);
    if (deactivateError) throw deactivateError;
  }

  const { data: libData, error: libError } = await supabase
    .from("exercises")
    .select("*")
    .eq("personal_id", personalId);
  if (libError) throw libError;
  const library = (libData ?? []) as Exercise[];
  const byId = new Map(library.map((e) => [e.id, e]));
  const byName = new Map(library.map((e) => [normalizeName(e.name), e]));

  // 1) Exercícios novos → biblioteca (sem duplicar pelo nome)
  if (addNewToLibrary) {
    const toCreate = new Map<string, { name: string; muscle_group: string }>();
    for (const d of draft.days) {
      for (const it of d.items) {
        const key = normalizeName(it.name);
        if (!it.exercise_id && !byName.has(key) && !toCreate.has(key)) {
          toCreate.set(key, { name: it.name.trim(), muscle_group: it.muscle_group });
        }
      }
    }
    if (toCreate.size) {
      const rows = Array.from(toCreate.values()).map((e) => {
        const media = EXERCISE_MEDIA[e.name];
        return {
          personal_id: personalId,
          name: e.name,
          muscle_group: e.muscle_group,
          image_url: media?.image ?? null,
          image2_url: media?.image2 ?? null,
        };
      });
      const { data: created, error } = await supabase.from("exercises").insert(rows).select();
      if (error) throw error;
      for (const ex of (created ?? []) as Exercise[]) {
        byId.set(ex.id, ex);
        byName.set(normalizeName(ex.name), ex);
      }
    }
  }

  // 2) Ficha
  const scheduled = draft.schedule_mode !== "none";
  const { data: workout, error: wError } = await supabase
    .from("workouts")
    .insert({
      student_id: studentId,
      personal_id: personalId,
      name: draft.name,
      goal: [draft.goal, draft.notes].filter(Boolean).join(" · ") || null,
      active: true,
      schedule_mode: draft.schedule_mode,
      start_date: scheduled ? todayISO() : null,
    })
    .select()
    .single();
  if (wError || !workout) throw wError ?? new Error("Não foi possível criar a ficha.");

  // 3) Dias, exercícios e agenda — uma chamada para cada tabela
  const { data: days, error: dError } = await supabase
    .from("workout_days")
    .insert(
      draft.days.map((d, di) => ({ workout_id: workout.id, label: d.label, title: d.title, order_index: di })),
    )
    .select("id, order_index");
  if (dError || !days) throw dError ?? new Error("Não foi possível criar os dias.");
  const dayIdAt = new Map(days.map((d) => [d.order_index as number, d.id as string]));

  const items = draft.days.flatMap((d, di) =>
    d.items.map((it, ii) => {
      const ex = (it.exercise_id && byId.get(it.exercise_id)) || byName.get(normalizeName(it.name));
      return {
        day_id: dayIdAt.get(di),
        exercise_id: ex?.id ?? null,
        name: ex?.name ?? it.name,
        muscle_group: ex?.muscle_group ?? it.muscle_group,
        image_url: ex?.image_url ?? null,
        image2_url: ex?.image2_url ?? null,
        media_url: ex?.media_url ?? null,
        sets: it.sets,
        reps: it.reps,
        load: it.load,
        rest_seconds: it.rest_seconds,
        notes: it.notes,
        order_index: ii,
      };
    }),
  );
  if (items.length) {
    const { error } = await supabase.from("workout_items").insert(items);
    if (error) throw error;
  }

  if (draft.schedule_mode === "weekly" && draft.weekdays?.length) {
    const byWeekday = new Map<number, string>();
    draft.weekdays.forEach((wd, di) => {
      const dayId = dayIdAt.get(di);
      if (dayId && wd >= 0 && wd <= 6) byWeekday.set(wd, dayId);
    });
    if (byWeekday.size) {
      const { error } = await supabase.from("workout_schedule").insert(
        Array.from(byWeekday, ([weekday, day_id]) => ({ workout_id: workout.id, weekday, day_id })),
      );
      if (error) throw error;
    }
  }

  return workout.id as string;
}
