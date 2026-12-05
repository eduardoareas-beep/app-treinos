import type { SupabaseClient } from "@supabase/supabase-js";
import { EXERCISE_MEDIA } from "@/lib/exerciseMedia";
import { normalizeName } from "@/lib/text";
import { todayISO } from "@/lib/dates";
import type { Exercise } from "@/lib/types";
import type { DraftWorkout } from "@/lib/ai/workoutSchema";
import { createWorkout } from "@/lib/workouts";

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
    // Desativar a ficha que vale hoje (as agendadas para depois continuam).
    deactivateCurrent: boolean;
  },
): Promise<string> {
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

  // 2) Ficha, dias, exercícios e agenda numa transação
  const scheduled = draft.schedule_mode !== "none";
  // Agenda semanal: um dia da semana por dia da ficha (o último vence se repetir)
  const dayOfWeekday = new Map<number, number>();
  if (draft.schedule_mode === "weekly") {
    draft.weekdays?.forEach((wd, di) => {
      if (di < draft.days.length && wd >= 0 && wd <= 6) dayOfWeekday.set(wd, di);
    });
  }
  return createWorkout(
    supabase,
    studentId,
    {
      name: draft.name,
      goal: [draft.goal, draft.notes].filter(Boolean).join(" · ") || null,
      schedule_mode: draft.schedule_mode,
      start_date: scheduled ? todayISO() : null,
      days: draft.days.map((d, di) => ({
        label: d.label,
        title: d.title,
        weekdays: Array.from(dayOfWeekday).filter(([, i]) => i === di).map(([wd]) => wd),
        items: d.items.map((it) => {
          const ex = (it.exercise_id && byId.get(it.exercise_id)) || byName.get(normalizeName(it.name));
          return {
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
          };
        }),
      })),
    },
    deactivateCurrent,
  );
}
