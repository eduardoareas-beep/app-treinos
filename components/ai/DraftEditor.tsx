"use client";

import { Trash } from "@/components/Icons";
import { WEEKDAYS_SHORT } from "@/lib/dates";
import type { DraftItem, DraftWorkout } from "@/lib/ai/workoutSchema";

type TextField = "name" | "sets" | "reps" | "load" | "notes";

/** Rascunho de ficha (gerado ou importado) editável antes de salvar. */
export default function DraftEditor<T extends DraftWorkout>({
  draft,
  onChange,
}: {
  draft: T;
  onChange: (next: T) => void;
}) {
  function updateItem(di: number, ii: number, patch: Partial<DraftItem>) {
    onChange({
      ...draft,
      days: draft.days.map((d, i) =>
        i !== di ? d : { ...d, items: d.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) },
      ),
    });
  }

  function removeItem(di: number, ii: number) {
    onChange({
      ...draft,
      days: draft.days.map((d, i) => (i !== di ? d : { ...d, items: d.items.filter((_, j) => j !== ii) })),
    });
  }

  const newCount = draft.days.reduce((s, d) => s + d.items.filter((it) => !it.exercise_id).length, 0);
  const lowCount = draft.days.reduce((s, d) => s + d.items.filter((it) => it.confidence === "low").length, 0);

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <input
          aria-label="Nome da ficha"
          className="w-full bg-transparent text-lg font-bold outline-none"
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
        <input
          aria-label="Objetivo"
          className="mt-1 w-full bg-transparent text-sm text-zinc-400 outline-none"
          value={draft.goal}
          onChange={(e) => onChange({ ...draft, goal: e.target.value })}
        />
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="chip">
            {draft.schedule_mode === "weekly" && draft.weekdays?.length
              ? `Dias fixos: ${draft.weekdays.map((w) => WEEKDAYS_SHORT[w] ?? "?").join(", ")}`
              : draft.schedule_mode === "rotation"
                ? "Rotação A → B → C"
                : "Sem agenda"}
          </span>
          {newCount > 0 && <span className="chip border-sky-400/50 text-sky-300">{newCount} fora da biblioteca</span>}
          {lowCount > 0 && <span className="chip border-amber-300/50 text-amber-200">{lowCount} para conferir</span>}
        </div>
        {draft.notes && (
          <p className="mt-3 rounded-xl border border-amber-300/40 bg-amber-300/10 p-3 text-xs text-amber-100">
            {draft.notes}
          </p>
        )}
      </div>

      {draft.days.map((day, di) => (
        <div key={di} className="card p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-300 text-sm font-bold text-on-brand">
              {day.label}
            </span>
            <input
              aria-label={`Título do treino ${day.label}`}
              className="flex-1 bg-transparent font-semibold outline-none"
              value={day.title}
              onChange={(e) =>
                onChange({
                  ...draft,
                  days: draft.days.map((d, i) => (i === di ? { ...d, title: e.target.value } : d)),
                })
              }
            />
          </div>

          <div className="mt-3 space-y-2">
            {day.items.map((it, ii) => (
              <div
                key={ii}
                className={`rounded-xl border p-3 ${
                  it.confidence === "low" ? "border-amber-300/50 bg-amber-300/5" : "border-ink-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Exercício"
                    className="input flex-1 py-1.5 font-semibold"
                    value={it.name}
                    onChange={(e) => updateItem(di, ii, { name: e.target.value, exercise_id: null })}
                  />
                  {!it.exercise_id && <span className="chip shrink-0 border-sky-400/50 text-sky-300">novo</span>}
                  {it.confidence === "low" && (
                    <span className="chip shrink-0 border-amber-300/50 text-amber-200">conferir</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(di, ii)}
                    aria-label="Remover exercício"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-ink-800 hover:text-red-400"
                  >
                    <Trash width={14} height={14} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {(
                    [
                      ["sets", "Séries"],
                      ["reps", "Reps"],
                      ["load", "Carga"],
                    ] as [TextField, string][]
                  ).map(([field, label]) => (
                    <label key={field} className="text-[11px] text-zinc-500">
                      {label}
                      <input
                        className="input mt-0.5 py-1.5 text-base"
                        value={(it[field] as string | null) ?? ""}
                        onChange={(e) => updateItem(di, ii, { [field]: e.target.value || null })}
                      />
                    </label>
                  ))}
                  <label className="text-[11px] text-zinc-500">
                    Desc. (s)
                    <input
                      className="input mt-0.5 py-1.5 text-base"
                      inputMode="numeric"
                      value={it.rest_seconds}
                      onChange={(e) => updateItem(di, ii, { rest_seconds: Number(e.target.value) || 0 })}
                    />
                  </label>
                </div>
                {it.notes != null && (
                  <input
                    aria-label="Observação"
                    className="input mt-2 py-1.5 text-base text-zinc-300"
                    value={it.notes}
                    onChange={(e) => updateItem(di, ii, { notes: e.target.value || null })}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
