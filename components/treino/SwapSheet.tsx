"use client";

import { useEffect, useMemo, useState } from "react";
import { groupOf, SWAP_REASON_LABEL, swapCandidates, type LibraryExercise, type Swap } from "@/lib/swap";
import { SWAP_REASONS, type SwapReason, type WorkoutItem } from "@/lib/types";
import { Close } from "@/components/Icons";
import ExerciseThumb from "@/components/ExerciseThumb";
// Troca de exercício durante o treino (docs/specs-troca-exercicio.md).
type AiState =
  | { status: "loading" }
  | { status: "ok"; list: { exercise_id: string; why: string }[] }
  | { status: "error"; message: string }
  | { status: "off" };

export default function SwapSheet({
  item,
  library,
  dayItems,
  current,
  onPick,
  onClose,
}: {
  item: WorkoutItem; // como está na ficha
  library: LibraryExercise[];
  dayItems: WorkoutItem[]; // os outros exercícios do dia, já com trocas
  current: string | null; // substituto em uso, se houver
  onPick: (swap: Swap) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<SwapReason>("ocupado");
  const [ai, setAi] = useState<Record<string, AiState>>({});
  const candidates = useMemo(() => swapCandidates(item, library, dayItems), [item, library, dayItems]);
  const byId = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates]);
  const group = groupOf(item, library);

  useEffect(() => {
    if (ai[reason] || candidates.length < 2) return;
    if (!navigator.onLine) {
      setAi((prev) => ({ ...prev, [reason]: { status: "off" } }));
      return;
    }
    setAi((prev) => ({ ...prev, [reason]: { status: "loading" } }));
    const ctrl = new AbortController();
    fetch("/api/ai/substitute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: item.id, reason }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as {
          suggestions?: { exercise_id: string; why: string }[];
          error?: string;
        };
        setAi((prev) => ({
          ...prev,
          [reason]: res.ok
            ? { status: "ok", list: json.suggestions ?? [] }
            : { status: "error", message: json.error ?? "Sugestão indisponível agora." },
        }));
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setAi((prev) => ({ ...prev, [reason]: { status: "off" } }));
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reason, item.id, candidates.length]);

  const state = ai[reason];
  const aiList = state?.status === "ok" ? state.list.filter((s) => byId.has(s.exercise_id)) : [];
  const aiIds = new Set(aiList.map((s) => s.exercise_id));
  const rest = candidates.filter((c) => !aiIds.has(c.id));

  const option = (e: LibraryExercise, source: "ia" | "lista", why?: string) => (
    <li key={`${source}-${e.id}`}>
      <button
        type="button"
        onClick={() => onPick({ exercise: e, reason, source })}
        disabled={e.id === current}
        className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-ink-800 disabled:opacity-50"
      >
        <ExerciseThumb
          imageUrl={e.image_url}
          muscleGroup={e.muscle_group}
          name={e.name}
          className="h-12 w-12 shrink-0 rounded-lg object-cover"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-zinc-100">{e.name}</span>
          <span className="block text-xs text-zinc-400">
            {why ?? e.muscle_group ?? ""}
            {e.id === current ? " · em uso" : ""}
          </span>
        </span>
      </button>
    </li>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="swap-title"
        onClick={(e) => e.stopPropagation()}
        className="mx-auto max-h-[85vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-ink-700 bg-ink-900 p-5 pb-8 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p id="swap-title" className="font-semibold">
              Trocar exercício
            </p>
            <p className="truncate text-xs text-zinc-400">
              No lugar de {item.name} · só neste treino
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-400 hover:bg-ink-800"
          >
            <Close width={18} height={18} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo da troca">
          {SWAP_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={`chip ${reason === r ? "border-brand-300 text-brand-300" : ""}`}
            >
              {SWAP_REASON_LABEL[r]}
            </button>
          ))}
        </div>

        {candidates.length === 0 ? (
          <p className="mt-5 text-sm text-zinc-400">
            {group
              ? `A biblioteca do seu personal não tem outro exercício de ${group.toLowerCase()} para trocar. Fale com ele pelo chat.`
              : "Este exercício não tem grupo muscular definido, então não há sugestão de troca. Fale com seu personal pelo chat."}
          </p>
        ) : (
          <>
            {state?.status === "loading" && (
              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-300">Sugestões da IA</p>
                <p className="mt-2 text-sm text-zinc-500" aria-live="polite">
                  Procurando o melhor substituto…
                </p>
              </div>
            )}
            {aiList.length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-300">Sugestões da IA</p>
                <ul className="mt-1">{aiList.map((s) => option(byId.get(s.exercise_id)!, "ia", s.why))}</ul>
              </div>
            )}
            {state?.status === "error" && <p className="mt-4 text-xs text-zinc-500">{state.message}</p>}

            {rest.length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  {aiList.length > 0 ? "Outras opções" : `Do mesmo grupo${group ? ` · ${group}` : ""}`}
                </p>
                <ul className="mt-1">{rest.map((e) => option(e, "lista"))}</ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Chip da sugestão de carga; tocar mostra o motivo.
