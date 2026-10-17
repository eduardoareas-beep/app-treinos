"use client";

import { useMemo, useState } from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check, Clock } from "@/components/Icons";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";
import type { SessionDetailItem, WorkoutDay, WorkoutItem } from "@/lib/types";

// Extrai o número de séries de um texto como "4" ou "3-4".
// Usa o maior número encontrado; se não der pra parsear, assume 1.
function parseSetsTotal(sets: string | null): number {
  if (!sets) return 1;
  const matches = sets.match(/\d+/g);
  if (!matches || matches.length === 0) return 1;
  return Math.max(...matches.map(Number));
}

function formatMMSS(totalSeconds: number) {
  const safe = Math.max(0, totalSeconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function TreinoExec({
  day,
  items,
  studentId,
}: {
  day: WorkoutDay;
  items: WorkoutItem[];
  studentId: string;
}) {
  const router = useRouter();

  // Quantas séries cada item tem, e o total geral.
  const totals = useMemo(() => {
    const perItem: Record<string, number> = {};
    let totalSets = 0;
    items.forEach((item) => {
      const t = parseSetsTotal(item.sets);
      perItem[item.id] = t;
      totalSets += t;
    });
    return { perItem, totalSets };
  }, [items]);

  const [setsDone, setSetsDone] = useState<Record<string, boolean[]>>(() => {
    const initial: Record<string, boolean[]> = {};
    items.forEach((item) => {
      initial[item.id] = Array.from({ length: totals.perItem[item.id] ?? 1 }, () => false);
    });
    return initial;
  });

  const [loadUsed, setLoadUsed] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Timer de descanso, baseado num timestamp de término (robusto a aba em segundo plano).
  const [restItemId, setRestItemId] = useState<string | null>(null);
  const [restEndAt, setRestEndAt] = useState<number | null>(null);
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);

  useEffect(() => {
    if (!restEndAt) return;
    const tick = () => {
      const left = Math.round((restEndAt - Date.now()) / 1000);
      if (left <= 0) {
        setRestSecondsLeft(0);
        setRestEndAt(null);
        setRestItemId(null);
        return;
      }
      setRestSecondsLeft(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [restEndAt]);

  const [submitting, setSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalSets = totals.totalSets;
  const doneSets = items.reduce(
    (sum, item) => sum + (setsDone[item.id] ?? []).filter(Boolean).length,
    0,
  );
  const progressPct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;

  function startRest(seconds: number, itemId: string) {
    setRestItemId(itemId);
    setRestEndAt(Date.now() + seconds * 1000);
    setRestSecondsLeft(seconds);
  }

  function addRest15() {
    setRestEndAt((prev) => (prev ? prev + 15000 : prev));
  }

  function skipRest() {
    setRestEndAt(null);
    setRestItemId(null);
    setRestSecondsLeft(0);
  }

  function toggleSet(item: WorkoutItem, idx: number) {
    const current = setsDone[item.id] ?? [];
    const wasDone = current[idx] ?? false;
    const nextArr = [...current];
    nextArr[idx] = !wasDone;
    setSetsDone((prev) => ({ ...prev, [item.id]: nextArr }));

    // Só dispara o descanso ao marcar (não ao desmarcar).
    if (!wasDone && item.rest_seconds) {
      startRest(item.rest_seconds, item.id);
    }
  }

  async function handleFinish() {
    setError(null);
    setSubmitting(true);

    const detail: SessionDetailItem[] = items.map((item) => {
      const typedLoad = loadUsed[item.id]?.trim();
      return {
        item_id: item.id,
        name: item.name,
        sets_done: (setsDone[item.id] ?? []).filter(Boolean).length,
        sets_total: totals.perItem[item.id] ?? 1,
        load: typedLoad ? typedLoad : item.load,
      };
    });

    const supabase = createClient();
    const { error: insertError } = await supabase.from("session_logs").insert({
      student_id: studentId,
      day_id: day.id,
      detail,
    });

    setSubmitting(false);

    if (insertError) {
      setError("Não foi possível salvar o treino. Tente novamente.");
      return;
    }

    setShowSuccess(true);
    setTimeout(() => {
      router.push("/treino");
    }, 1400);
  }

  if (showSuccess) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-ink-950 px-6">
        <div className="text-center">
          <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-full bg-brand-300 text-ink-950">
            <Check width={40} height={40} strokeWidth={3} />
          </div>
          <p className="text-lg font-bold">Treino concluído!</p>
          <p className="mt-1 text-sm text-zinc-400">
            {doneSets} de {totalSets} séries
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center gap-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-300 text-lg font-bold text-ink-950">
          {day.label}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold">{day.title || `Treino ${day.label}`}</h1>
          <p className="text-sm text-zinc-400">
            {doneSets}/{totalSets} séries
          </p>
        </div>
      </div>

      <div className="mb-6 h-2 w-full overflow-hidden rounded-full bg-ink-800">
        <div
          className="h-full bg-brand-300 transition-all"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="space-y-4 pb-36">
        {items.length === 0 && (
          <p className="card p-5 text-center text-sm text-zinc-400">
            Esse dia ainda não tem exercícios cadastrados.
          </p>
        )}

        {items.map((item) => {
          const hasMedia = Boolean(item.media_url || item.image_url || item.image2_url);
          const total = totals.perItem[item.id] ?? 1;

          return (
            <div key={item.id} className="card space-y-3 p-4">
              <div className="flex items-start gap-3">
                {hasMedia && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                    className="shrink-0 overflow-hidden rounded-xl"
                  >
                    <ExerciseThumb
                      imageUrl={item.image_url}
                      muscleGroup={item.muscle_group}
                      name={item.name}
                      className="h-14 w-14 object-cover"
                    />
                  </button>
                )}

                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{item.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {item.muscle_group && <span className="chip">{item.muscle_group}</span>}
                    {item.load && <span className="chip">alvo: {item.load}</span>}
                    {item.rest_seconds ? (
                      <span className="chip inline-flex items-center gap-1">
                        <Clock width={12} height={12} />
                        {item.rest_seconds}s
                      </span>
                    ) : null}
                  </div>
                  {item.notes && (
                    <p className="mt-1.5 text-xs text-zinc-400">{item.notes}</p>
                  )}
                </div>
              </div>

              {hasMedia && expanded[item.id] && (
                <ExerciseDemo
                  name={item.name}
                  image={item.image_url}
                  image2={item.image2_url}
                  video={item.media_url}
                  label={day.label}
                  className="rounded-xl"
                />
              )}

              <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: total }).map((_, idx) => {
                    const done = setsDone[item.id]?.[idx] ?? false;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleSet(item, idx)}
                        className={`grid h-11 w-11 place-items-center rounded-xl text-sm font-bold transition-colors ${
                          done
                            ? "bg-brand-300 text-ink-950"
                            : "border border-ink-700 bg-ink-850 text-zinc-300"
                        }`}
                      >
                        {done ? <Check width={18} height={18} /> : idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="w-28">
                  <label className="label" htmlFor={`load-${item.id}`}>
                    Carga usada
                  </label>
                  <input
                    id={`load-${item.id}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={item.load ?? "kg"}
                    className="input text-sm"
                    value={loadUsed[item.id] ?? ""}
                    onChange={(e) =>
                      setLoadUsed((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="fixed bottom-0 left-1/2 z-20 w-full max-w-2xl -translate-x-1/2 space-y-2 border-t border-ink-700 bg-ink-950/95 p-4 backdrop-blur">
        {restItemId && (
          <div className="card flex items-center justify-between gap-3 p-3">
            <div>
              <p className="text-xs text-zinc-400">Descanso</p>
              <p className="text-xl font-bold tabular-nums">{formatMMSS(restSecondsLeft)}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={addRest15} className="btn-ghost px-3 py-2 text-xs">
                +15s
              </button>
              <button type="button" onClick={skipRest} className="btn-ghost px-3 py-2 text-xs">
                Pular
              </button>
            </div>
          </div>
        )}

        {error && <p className="text-center text-sm text-red-400">{error}</p>}

        <button
          type="button"
          onClick={handleFinish}
          disabled={submitting}
          className="btn-primary w-full"
        >
          {submitting ? "Salvando..." : "Concluir treino"}
        </button>
      </div>
    </div>
  );
}
