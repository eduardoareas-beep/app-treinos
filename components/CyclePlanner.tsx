"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { PRESETS, PRESET_IDS, phaseFromPreset, planCycle, type PhaseInput, type PresetId } from "@/lib/cycles";
import { addDays, formatShort, todayISO, weekdayOf } from "@/lib/dates";
import { endDate } from "@/lib/schedule";
import { Plus, Trash } from "@/components/Icons";
import type { Workout } from "@/lib/types";
import { friendlyError } from "@/lib/errorMessage";

const DEFAULT_PHASES: PresetId[] = ["adaptacao", "hipertrofia", "deload"];

// Próxima segunda-feira (ou o dia seguinte ao fim da ficha, se ela tiver término).
function defaultStart(workout: Workout) {
  const end = endDate(workout);
  if (end && end >= todayISO()) return addDays(end, 1);
  const today = todayISO();
  return addDays(today, ((8 - weekdayOf(today)) % 7) || 7);
}

// Planejador de ciclo (2b): gera uma ficha por fase a partir desta, com datas
// encadeadas e séries/reps/descanso de cada preset.
export default function CyclePlanner({
  workout,
  studentId,
  onClose,
}: {
  workout: Workout;
  studentId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [start, setStart] = useState(() => defaultStart(workout));
  const [phases, setPhases] = useState<PhaseInput[]>(() => DEFAULT_PHASES.map(phaseFromPreset));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planned = useMemo(() => planCycle(workout.name, start, phases), [workout.name, start, phases]);

  function update(i: number, patch: Partial<PhaseInput>) {
    setPhases((prev) => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  }

  async function confirm() {
    setSaving(true);
    setError(null);
    const { error: rpcError } = await createClient().rpc("plan_cycle", {
      p_workout_id: workout.id,
      p_phases: planned.map((p) => ({
        name: p.name,
        start_date: p.start_date,
        weeks: p.weeks,
        sets: p.sets,
        reps: p.reps,
        rest_seconds: p.rest_seconds,
        ...(p.sets_factor ? { sets_factor: p.sets_factor, base_sets: p.base_sets, note: p.note } : {}),
      })),
    });
    setSaving(false);
    if (rpcError) {
      setError(friendlyError(rpcError));
      return;
    }
    dispatchPush();
    router.push(`/painel/alunos/${studentId}`);
    router.refresh();
  }

  const isDeload = (p: PhaseInput) => Boolean(PRESETS[p.preset].sets_factor);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-950/90 p-4 backdrop-blur">
      <div className="card mx-auto max-w-2xl space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-bold">Planejar ciclo</p>
            <p className="text-sm text-zinc-400">
              Cria uma ficha por fase a partir de “{workout.name}”, com os mesmos dias e exercícios.
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost px-3 py-2 text-xs">
            Fechar
          </button>
        </div>

        <div className="max-w-xs">
          <label className="label" htmlFor="cycle-start">
            Início da primeira fase
          </label>
          <input id="cycle-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>

        <ol className="space-y-3">
          {phases.map((p, i) => (
            <li key={i} className="rounded-xl border border-ink-700 bg-ink-850 p-3">
              <div className="grid grid-cols-[2rem_1fr_4.5rem_2.5rem] items-end gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <label className="label">Fase</label>
                  <select
                    className="input"
                    value={p.preset}
                    onChange={(e) => update(i, phaseFromPreset(e.target.value as PresetId))}
                  >
                    {PRESET_IDS.map((id) => (
                      <option key={id} value={id}>
                        {PRESETS[id].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Semanas</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    onWheel={(e) => e.currentTarget.blur()}
                    min={1}
                    max={16}
                    className="input"
                    value={p.weeks}
                    onChange={(e) => update(i, { weeks: Number(e.target.value) || 1 })}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPhases((prev) => prev.filter((_, j) => j !== i))}
                  disabled={phases.length === 1}
                  aria-label="Remover fase"
                  className="grid h-10 w-10 place-items-center rounded-lg text-zinc-400 hover:bg-ink-800 hover:text-red-400 disabled:opacity-30"
                >
                  <Trash width={16} height={16} />
                </button>
              </div>
              {isDeload(p) ? (
                <p className="mt-2 text-xs text-zinc-400">{PRESETS[p.preset].hint}. Reps e descanso iguais à fase anterior.</p>
              ) : (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="label">Séries</label>
                    <input className="input" value={p.sets ?? ""} onChange={(e) => update(i, { sets: e.target.value || null })} />
                  </div>
                  <div>
                    <label className="label">Reps</label>
                    <input className="input" value={p.reps ?? ""} onChange={(e) => update(i, { reps: e.target.value || null })} />
                  </div>
                  <div>
                    <label className="label">Descanso (s)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      onWheel={(e) => e.currentTarget.blur()}
                      className="input"
                      value={p.rest_seconds ?? ""}
                      onChange={(e) => update(i, { rest_seconds: e.target.value ? Number(e.target.value) : null })}
                    />
                  </div>
                </div>
              )}
              <p className="mt-2 text-xs text-zinc-500">
                {formatShort(planned[i].start_date)} → {formatShort(planned[i].end_date)} · {PRESETS[p.preset].hint}
              </p>
            </li>
          ))}
        </ol>

        {phases.length < 12 && (
          <button
            type="button"
            onClick={() => setPhases((prev) => [...prev, phaseFromPreset("hipertrofia")])}
            className="btn-ghost"
          >
            <Plus width={16} height={16} />
            Adicionar fase
          </button>
        )}

        <p className="text-xs text-zinc-500">
          Blocos com timer (Tabata, corrida…) não mudam. A ficha atual continua valendo até a primeira fase começar; o
          aluno recebe um aviso no dia em que cada fase começa.
        </p>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancelar
          </button>
          <button type="button" onClick={confirm} disabled={saving} className="btn-primary">
            {saving ? "Criando..." : `Criar ${phases.length} fase${phases.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
