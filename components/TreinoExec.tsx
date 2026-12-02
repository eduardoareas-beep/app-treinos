"use client";

import { useMemo, useRef, useState } from "react";
import { useEffect } from "react";
import { useWakeLock } from "@/lib/useWakeLock";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { suggestLoad, type Suggestion } from "@/lib/progression";
import { clearDraft, enqueueSession, isNetworkError, loadDraft, rateSession, saveDraft, type FinishArgs } from "@/lib/offline";
import { Check, ChevronRight, Clock, Close, Swap as SwapIcon } from "@/components/Icons";
import ExerciseThumb from "@/components/ExerciseThumb";
import ExerciseDemo from "@/components/ExerciseDemo";
import EnablePush from "@/components/EnablePush";
import BlockTimer from "@/components/BlockTimer";
import { KIND_LABEL, describeBlock, isBlock } from "@/lib/blocks";
import { epley, exerciseKey, firstNumber, fmtKg, formatSets } from "@/lib/progress";
import type { SessionDetailItem, SessionMeta, WorkoutDay, WorkoutItem } from "@/lib/types";
import { applySwap, groupOf, SWAP_REASONS, swapCandidates, type LibraryExercise, type Swap, type SwapReason } from "@/lib/swap";

// edited: o aluno mexeu no valor (senão é o pré-preenchido, mostrado em cinza)
type SetRow = { reps: string; load: string; done: boolean; edited?: boolean };
export type PrevSets = { reps: number | null; load_kg: number | null }[];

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

function numOrEmpty(n: number | null | undefined) {
  return n == null ? "" : String(n).replace(".", ",");
}

function parseNum(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Linha compacta de um exercício fora de foco — feito ou ainda por vir.
// Um toque assume o foco e abre a tabela de séries completa.
function CollapsedRow({
  done,
  title,
  detail,
  onOpen,
}: {
  done: boolean;
  title: string;
  detail: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`card flex w-full items-center gap-3 p-3.5 text-left transition-colors ${
        done ? "border-brand-300/25 bg-brand-300/5" : "hover:bg-ink-850"
      }`}
    >
      <span
        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
          done ? "bg-brand-300 text-on-brand" : "border border-ink-700 text-transparent"
        }`}
      >
        <Check width={14} height={14} strokeWidth={3} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-semibold ${done ? "text-zinc-300" : "text-zinc-100"}`}>{title}</p>
        <p className="truncate text-xs text-zinc-400">{detail}</p>
      </div>
      <ChevronRight width={16} height={16} className="shrink-0 text-zinc-500" />
    </button>
  );
}

export default function TreinoExec({
  day,
  items: planItems,
  library,
  studentId,
  scheduledDate,
  recentByKey,
  bestByKey,
  bestEst1rmByKey,
}: {
  day: WorkoutDay;
  items: WorkoutItem[];
  library: LibraryExercise[]; // biblioteca do personal, para trocar exercício
  studentId: string;
  scheduledDate: string | null;
  recentByKey: Record<string, PrevSets[]>; // últimas sessões, mais recente primeiro
  bestByKey: Record<string, number>;
  bestEst1rmByKey: Record<string, number>;
}) {
  const keyOf = (item: WorkoutItem) => exerciseKey({ exercise_id: item.exercise_id, exercise_name: item.name });

  // Trocas feitas neste treino (docs/specs-troca-exercicio.md). "items" já vem com
  // a troca aplicada; "planItems" é a ficha como o personal montou.
  const [swaps, setSwaps] = useState<Record<string, Swap>>({});
  const items = useMemo(() => planItems.map((i) => applySwap(i, swaps[i.id])), [planItems, swaps]);
  // Mapa por id em vez de planItems.find(...) dentro do map de items — evita O(n²).
  const planItemById = useMemo(() => new Map(planItems.map((p) => [p.id, p])), [planItems]);
  const [swapFor, setSwapFor] = useState<WorkoutItem | null>(null);
  // Últimas sessões dos exercícios substitutos, buscadas quando o aluno troca
  const [extraRecent, setExtraRecent] = useState<Record<string, PrevSets[]>>({});
  const recentAll = useMemo(() => ({ ...recentByKey, ...extraRecent }), [recentByKey, extraRecent]);

  const lastByKey: Record<string, PrevSets> = Object.fromEntries(
    Object.entries(recentAll).map(([k, sessions]) => [k, sessions[0] ?? []]),
  );

  // Sugestão de carga por exercício de musculação (regra de progressão do item)
  const suggestions = useMemo(() => {
    const out: Record<string, Suggestion> = {};
    for (const item of items) {
      if (!isBlock(item)) out[item.id] = suggestLoad(item, recentAll[keyOf(item)] ?? []);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, recentAll]);
  const router = useRouter();
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());

  // Quantas séries cada item tem, e o total geral.
  const totals = useMemo(() => {
    const perItem: Record<string, number> = {};
    let totalSets = 0;
    items.forEach((item) => {
      // Bloco com timer (Tabata, AMRAP...) conta como 1 etapa
      const t = isBlock(item) ? 1 : parseSetsTotal(item.sets);
      perItem[item.id] = t;
      totalSets += t;
    });
    return { perItem, totalSets };
  }, [items]);

  // Uma linha por série, pré-preenchida com a sugestão de carga, ou com o que
  // o aluno fez da última vez, ou com o prescrito na ficha.
  function rowsFor(item: WorkoutItem, sessions: PrevSets[], sug: Suggestion | undefined): SetRow[] {
    const prev = sessions[0] ?? [];
    const changes = sug && (sug.kind === "up" || sug.kind === "down");
    const prescribedReps = firstNumber(item.reps);
    const prescribedLoad = firstNumber(item.load);
    return Array.from({ length: totals.perItem[item.id] ?? 1 }, (_, i) => {
      const p = prev[i] ?? prev[prev.length - 1];
      return {
        reps: numOrEmpty(changes ? sug.reps : p?.reps ?? prescribedReps),
        load: numOrEmpty(changes ? sug.load : p?.load_kg ?? prescribedLoad),
        done: false,
      };
    });
  }

  const [rows, setRows] = useState<Record<string, SetRow[]>>(() => {
    const initial: Record<string, SetRow[]> = {};
    items.forEach((item) => {
      initial[item.id] = rowsFor(item, recentAll[keyOf(item)] ?? [], suggestions[item.id]);
    });
    return initial;
  });

  // Aplica (ou desfaz, com swap = null) a troca de um item e refaz as séries dele.
  function setSwap(planItem: WorkoutItem, swap: Swap | null) {
    setSwapFor(null);
    setSwaps((prev) => {
      const next = { ...prev };
      if (swap) next[planItem.id] = swap;
      else delete next[planItem.id];
      return next;
    });
    const item = applySwap(planItem, swap ?? undefined);
    const known = recentAll[keyOf(item)] ?? [];
    setRows((prev) => ({ ...prev, [item.id]: rowsFor(item, known, suggestLoad(item, known)) }));
    if (!swap || known.length > 0 || !navigator.onLine) return;

    // Já fez o substituto antes? Busca as 2 últimas sessões para pré-preencher.
    const exerciseId = swap.exercise.id;
    createClient()
      .from("session_sets")
      .select("session_id, set_index, reps, load_kg, performed_at")
      .eq("student_id", studentId)
      .eq("exercise_id", exerciseId)
      .eq("done", true)
      .order("performed_at", { ascending: false })
      .limit(60)
      .then(({ data }) => {
        const bySession = new Map<string, { set_index: number; reps: number | null; load_kg: number | null }[]>();
        for (const r of data ?? []) {
          if (!bySession.has(r.session_id) && bySession.size >= 2) continue;
          const list = bySession.get(r.session_id) ?? [];
          list.push(r);
          bySession.set(r.session_id, list);
        }
        const sessions: PrevSets[] = Array.from(bySession.values()).map((list) =>
          list
            .sort((a, b) => a.set_index - b.set_index)
            .map((r) => ({ reps: r.reps, load_kg: r.load_kg == null ? null : Number(r.load_kg) })),
        );
        if (sessions.length === 0) return;
        setExtraRecent((prev) => ({ ...prev, [exerciseId]: sessions }));
        // Só pré-preenche se o aluno ainda não mexeu nas séries
        setRows((prev) => {
          const current = prev[item.id] ?? [];
          if (current.some((r) => r.done || r.edited)) return prev;
          return { ...prev, [item.id]: rowsFor(item, sessions, suggestLoad(item, sessions)) };
        });
      });
  }

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const hasBlocks = items.some(isBlock);
  const unit = hasBlocks ? "etapas" : "séries";

  // Resultado de cada bloco com timer (ex.: "5 rounds") e o bloco aberto no timer
  const [blockResults, setBlockResults] = useState<Record<string, string>>({});
  const [timerItem, setTimerItem] = useState<WorkoutItem | null>(null);

  // Timer de descanso, baseado num timestamp de término (robusto a aba em segundo plano).
  const [restItemId, setRestItemId] = useState<string | null>(null);
  const [restEndAt, setRestEndAt] = useState<number | null>(null);
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  // Criado no toque que marca a série (o navegador só libera som após um gesto)
  const restAudio = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!restEndAt) return;
    const tick = () => {
      const left = Math.round((restEndAt - Date.now()) / 1000);
      if (left <= 0) {
        signalRestEnd(restAudio.current);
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

  // Rascunho salvo no aparelho: oferece continuar depois de fechar/recarregar
  const [pendingDraft, setPendingDraft] = useState<ReturnType<typeof loadDraft<Record<string, SetRow[]>>>>(null);
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => {
    setPendingDraft(loadDraft<Record<string, SetRow[]>>(day.id));
    setDraftReady(true);
  }, [day.id]);

  const touched =
    Object.values(rows).some((list) => list.some((r) => r.done)) || Object.keys(blockResults).length > 0;
  // Treino em andamento: a tela não apaga entre uma série e outra
  useWakeLock(touched);
  useEffect(() => () => void restAudio.current?.close().catch(() => {}), []);
  useEffect(() => {
    if (!draftReady || pendingDraft || !touched) return;
    // Debounced: sem isso, cada tecla digitada em reps/carga grava no localStorage na hora.
    const id = setTimeout(() => saveDraft(day.id, { startedAt, rows, blockResults, swaps }), 400);
    return () => clearTimeout(id);
  }, [draftReady, pendingDraft, touched, day.id, startedAt, rows, blockResults, swaps]);

  function resumeDraft() {
    if (!pendingDraft) return;
    setRows((prev) => ({ ...prev, ...pendingDraft.rows }));
    setBlockResults(pendingDraft.blockResults ?? {});
    setSwaps(pendingDraft.swaps ?? {});
    setStartedAt(pendingDraft.startedAt);
    setPendingDraft(null);
  }

  function discardDraft() {
    clearDraft(day.id);
    setPendingDraft(null);
  }

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    sessionId: string | null; // null: ficou na fila do aparelho (sem internet)
    clientId: string; // identifica o treino mesmo antes de chegar ao servidor
    durationMin: number;
    records: { name: string; load: number; prev: number; kind: "load" | "1rm" }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalSets = totals.totalSets;
  const doneSets = items.reduce(
    (sum, item) =>
      sum + (isBlock(item) ? (blockResults[item.id] ? 1 : 0) : (rows[item.id] ?? []).filter((r) => r.done).length),
    0,
  );
  // Quanto de cada exercício já foi feito (0 a 1) — alimenta o progresso por segmento
  // e decide qual exercício fica em foco por padrão (o primeiro ainda incompleto).
  // Calculado uma vez por render (não a cada chamada) e reaproveitado pelos vários usos abaixo.
  const progressById = useMemo(() => {
    const out: Record<string, number> = {};
    for (const item of items) {
      if (isBlock(item)) {
        out[item.id] = blockResults[item.id] ? 1 : 0;
        continue;
      }
      const total = totals.perItem[item.id] ?? 1;
      const done = (rows[item.id] ?? []).filter((r) => r.done).length;
      out[item.id] = total > 0 ? done / total : 0;
    }
    return out;
  }, [items, blockResults, rows, totals]);
  function itemProgress(item: WorkoutItem) {
    return progressById[item.id] ?? 0;
  }
  const firstIncompleteId = items.find((item) => itemProgress(item) < 1)?.id ?? null;

  // Só o exercício em foco mostra a tabela de séries por completo; os outros
  // ficam recolhidos numa linha — imita como o aluno vive o treino: uma coisa
  // por vez, não a ficha inteira de uma vez. Sem escolha manual, o foco segue
  // o primeiro exercício ainda incompleto e avança sozinho conforme ele é
  // concluído; um toque numa linha recolhida assume o controle até terminar.
  const [manualFocusId, setManualFocusId] = useState<string | null>(null);
  const manualFocusItem = manualFocusId ? items.find((i) => i.id === manualFocusId) : undefined;
  useEffect(() => {
    if (manualFocusItem && itemProgress(manualFocusItem) >= 1) setManualFocusId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manualFocusItem && itemProgress(manualFocusItem)]);
  const openId = manualFocusId ?? firstIncompleteId ?? items[0]?.id ?? null;

  function startRest(seconds: number, itemId: string) {
    try {
      restAudio.current ??= new AudioContext();
      restAudio.current.resume().catch(() => {});
    } catch {
      // sem áudio: o aviso fica só na vibração e na tela
    }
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

  function updateRow(itemId: string, idx: number, patch: Partial<SetRow>) {
    setRows((prev) => {
      const list = [...(prev[itemId] ?? [])];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, [itemId]: list };
    });
  }

  function toggleSet(item: WorkoutItem, idx: number) {
    const wasDone = rows[item.id]?.[idx]?.done ?? false;
    updateRow(item.id, idx, { done: !wasDone });

    // Só dispara o descanso ao marcar (não ao desmarcar).
    if (!wasDone && item.rest_seconds) {
      startRest(item.rest_seconds, item.id);
    }
  }

  async function handleFinish() {
    setError(null);
    setSubmitting(true);

    const detail: SessionDetailItem[] = items.map((item) => {
      if (isBlock(item)) {
        const result = blockResults[item.id] ?? null;
        return {
          item_id: item.id,
          name: item.name,
          sets_done: result ? 1 : 0,
          sets_total: 1,
          load: null,
          kind: item.kind,
          result,
        };
      }
      const list = rows[item.id] ?? [];
      const loads = list.filter((r) => r.done).map((r) => parseNum(r.load)).filter((n): n is number => n != null);
      const sug = suggestions[item.id];
      return {
        item_id: item.id,
        name: item.name,
        sets_done: list.filter((r) => r.done).length,
        sets_total: totals.perItem[item.id] ?? 1,
        load: loads.length ? `${fmtKg(Math.max(...loads))} kg` : item.load,
        suggested_kg: sug && sug.kind !== "none" ? sug.load : null,
        done_kg: loads.length ? Math.max(...loads) : null,
        ...(swaps[item.id]
          ? {
              swapped_from: planItems.find((p) => p.id === item.id)?.name ?? null,
              swap_reason: swaps[item.id].reason,
              swap_source: swaps[item.id].source,
            }
          : {}),
      };
    });

    const sets = items.filter((item) => !isBlock(item)).flatMap((item) =>
      (rows[item.id] ?? [])
        .map((r, i) => ({ r, i }))
        .filter(({ r }) => r.done)
        .map(({ r, i }) => ({
          exercise_id: item.exercise_id,
          exercise_name: item.name,
          set_index: i + 1,
          reps: parseNum(r.reps) == null ? null : Math.round(parseNum(r.reps)!),
          load_kg: parseNum(r.load),
          done: true,
        })),
    );

    // client_id deixa o envio idempotente: a fila pode reenviar sem duplicar
    const args: FinishArgs = {
      p_student_id: studentId,
      p_day_id: day.id,
      p_scheduled_date: scheduledDate,
      p_started_at: startedAt,
      p_detail: detail,
      p_sets: sets,
      p_client_id: crypto.randomUUID(),
      p_completed_at: new Date().toISOString(),
    };

    let sessionId: string | null = null;
    if (navigator.onLine) {
      const { data, error: rpcError } = await createClient().rpc("finish_session", args);
      if (rpcError && !isNetworkError(rpcError)) {
        setSubmitting(false);
        setError("Não foi possível salvar o treino. Tente de novo.");
        return;
      }
      sessionId = (data as string | null) ?? null;
    }
    if (!sessionId) {
      try {
        await enqueueSession(args);
      } catch {
        setSubmitting(false);
        setError("Sem internet e não foi possível guardar o treino no aparelho. Tente de novo.");
        return;
      }
    }
    clearDraft(day.id);
    setSubmitting(false);

    // Recordes: maior carga OU maior 1RM estimado da sessão acima do maior valor anterior.
    type Record_ = { name: string; load: number; prev: number; kind: "load" | "1rm" };
    const records = items.flatMap((item): Record_[] => {
      const key = exerciseKey({ exercise_id: item.exercise_id, exercise_name: item.name });
      const itemSets = sets.filter((x) => x.exercise_name === item.name && x.load_kg != null);
      if (itemSets.length === 0) return [];

      const prevLoad = bestByKey[key];
      const loads = itemSets.map((x) => x.load_kg!);
      const max = Math.max(...loads);
      if (prevLoad != null && max > prevLoad) {
        return [{ name: item.name, load: max, prev: prevLoad, kind: "load" as const }];
      }

      const prevEst1rm = bestEst1rmByKey[key];
      const est1rms = itemSets
        .filter((x) => x.reps != null && x.reps > 0 && x.reps <= 12)
        .map((x) => epley(x.load_kg!, x.reps!));
      if (prevEst1rm != null && est1rms.length > 0) {
        const bestEst1rm = Math.max(...est1rms);
        if (bestEst1rm > prevEst1rm) {
          return [{ name: item.name, load: bestEst1rm, prev: prevEst1rm, kind: "1rm" as const }];
        }
      }
      return [];
    });

    if (sessionId) dispatchPush();

    setResult({
      sessionId,
      clientId: args.p_client_id,
      durationMin: Math.max(1, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000)),
      records,
    });
  }

  if (result) {
    return (
      <FinishScreen
        day={day}
        studentId={studentId}
        doneSets={doneSets}
        totalSets={totalSets}
        unit={unit}
        result={result}
        onClose={() => {
          router.push("/treino");
          router.refresh();
        }}
      />
    );
  }

  return (
    <div>
      {pendingDraft && (
        <div className="card mb-4 border-brand-300/40 p-4">
          <p className="text-sm font-semibold">Continuar o treino de hoje?</p>
          <p className="mt-0.5 text-xs text-zinc-400">
            Você começou às{" "}
            {new Date(pendingDraft.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} e o
            progresso ficou salvo no aparelho.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={resumeDraft} className="btn-primary flex-1">
              Continuar
            </button>
            <button type="button" onClick={discardDraft} className="btn-ghost flex-1">
              Começar de novo
            </button>
          </div>
        </div>
      )}
      <div className="mb-6 flex items-center gap-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-300 text-lg font-bold text-on-brand">
          {day.label}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold">{day.title || `Treino ${day.label}`}</h1>
          <p className="text-sm text-zinc-400">
            {doneSets}/{totalSets} {unit}
          </p>
        </div>
      </div>

      {/* Progresso contado, não borrado: um segmento por exercício, cada um
          preenchendo conforme as próprias séries vão sendo feitas — porque
          o treino é uma sequência de etapas discretas, não uma % qualquer. */}
      <div className="mb-6 flex gap-1.5">
        {items.map((item) => (
          <div key={item.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full w-full origin-left bg-brand-300 transition-transform duration-300"
              style={{ transform: `scaleX(${itemProgress(item)})` }}
            />
          </div>
        ))}
      </div>

      <div className="space-y-2 pb-56">
        {items.length === 0 && (
          <p className="card p-5 text-center text-sm text-zinc-400">
            Esse dia ainda não tem exercícios cadastrados.
          </p>
        )}

        {items.map((item) => {
          const isOpen = item.id === openId;
          const progress = itemProgress(item);
          const done = progress >= 1;

          if (isBlock(item)) {
            const result = blockResults[item.id];
            if (!isOpen) {
              return (
                <CollapsedRow
                  key={item.id}
                  done={done}
                  title={item.name}
                  detail={done ? result! : KIND_LABEL[item.kind]}
                  onOpen={() => setManualFocusId(item.id)}
                />
              );
            }
            return (
              <div key={item.id} className="card space-y-3 border-brand-300/50 p-4 ring-1 ring-brand-300/20">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{item.name}</p>
                    <span className="chip">{KIND_LABEL[item.kind]}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-300">{describeBlock(item.kind, item.config ?? {})}</p>
                  {item.notes && <p className="mt-1.5 whitespace-pre-line text-xs text-zinc-400">{item.notes}</p>}
                </div>
                {result ? (
                  <div className="flex items-center justify-between gap-3">
                    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-300">
                      <Check width={16} height={16} />
                      {result}
                    </p>
                    <button type="button" onClick={() => setTimerItem(item)} className="btn-ghost px-3 py-2 text-xs">
                      Refazer
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setTimerItem(item)} className="btn-primary w-full">
                    <Clock width={16} height={16} />
                    Abrir timer
                  </button>
                )}
              </div>
            );
          }
          const hasMedia = Boolean(item.media_url || item.image_url || item.image2_url);
          const total = totals.perItem[item.id] ?? 1;
          const planItem = planItemById.get(item.id) ?? item;
          const swap = swaps[item.id];
          // Troca só antes de marcar a primeira série do exercício
          const canSwap = !(rows[item.id] ?? []).some((r) => r.done);

          if (!isOpen) {
            const doneCount = (rows[item.id] ?? []).filter((r) => r.done).length;
            return (
              <CollapsedRow
                key={item.id}
                done={done}
                title={item.name}
                detail={
                  done
                    ? `${doneCount}/${total} séries`
                    : [item.muscle_group, item.load && `alvo ${item.load}`, `${doneCount}/${total} séries`]
                        .filter(Boolean)
                        .join(" · ")
                }
                onOpen={() => setManualFocusId(item.id)}
              />
            );
          }

          return (
            <div key={item.id} className="card space-y-3 border-brand-300/50 p-4 ring-1 ring-brand-300/20">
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
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{item.name}</p>
                    {canSwap && (
                      <button
                        type="button"
                        onClick={() => setSwapFor(planItem)}
                        className="-mr-1 -mt-1 inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-zinc-400 hover:bg-ink-800 hover:text-brand-300"
                        aria-label={`Trocar ${item.name} por outro exercício`}
                      >
                        <SwapIcon width={14} height={14} />
                        Trocar
                      </button>
                    )}
                  </div>
                  {swap && (
                    <p className="mt-1 text-xs text-zinc-400">
                      Substituindo <span className="font-semibold text-zinc-200">{planItem.name}</span>
                      {canSwap && (
                        <>
                          {" · "}
                          <button
                            type="button"
                            onClick={() => setSwap(planItem, null)}
                            className="text-brand-300 underline-offset-2 hover:underline"
                          >
                            Desfazer
                          </button>
                        </>
                      )}
                    </p>
                  )}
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

              {(() => {
                const prev = lastByKey[exerciseKey({ exercise_id: item.exercise_id, exercise_name: item.name })];
                return prev && prev.length > 0 ? (
                  <p className="text-xs text-zinc-400">
                    Última vez: <span className="font-semibold text-zinc-200">{formatSets(prev)}</span>
                  </p>
                ) : null;
              })()}
              <SuggestionChip suggestion={suggestions[item.id]} />

              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-[2rem_1fr_1fr_2.75rem] gap-2 px-1 text-xs font-medium text-zinc-400">
                  <span>Série</span>
                  <span>Reps{item.reps ? ` (${item.reps})` : ""}</span>
                  <span>Kg</span>
                  <span className="text-center">Feito</span>
                </div>
                {(rows[item.id] ?? []).slice(0, total).map((row, idx) => {
                  // Valor pré-preenchido (última vez/sugestão) fica cinza até o aluno confirmar
                  const valueTone = row.done || row.edited ? "text-zinc-100" : "text-zinc-400";
                  return (
                    <div
                      key={idx}
                      className={`grid grid-cols-[2rem_1fr_1fr_2.75rem] items-center gap-2 rounded-xl px-1 py-0.5 transition-colors ${
                        row.done ? "bg-brand-300/10" : ""
                      }`}
                    >
                      <span className={`text-center text-sm font-bold ${row.done ? "text-brand-300" : "text-zinc-400"}`}>
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={`Repetições da série ${idx + 1}`}
                        className={`input text-center ${valueTone} ${row.done ? "border-brand-300/40" : ""}`}
                        value={row.reps}
                        onChange={(e) => updateRow(item.id, idx, { reps: e.target.value, edited: true })}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={`Carga da série ${idx + 1}`}
                        placeholder="—"
                        className={`input text-center ${valueTone} ${row.done ? "border-brand-300/40" : ""}`}
                        value={row.load}
                        onChange={(e) => updateRow(item.id, idx, { load: e.target.value, edited: true })}
                      />
                      <button
                        type="button"
                        onClick={() => toggleSet(item, idx)}
                        aria-label={row.done ? `Desmarcar série ${idx + 1}` : `Marcar série ${idx + 1} como feita`}
                        aria-pressed={row.done}
                        className={`grid h-11 w-11 place-items-center rounded-full transition-colors ${
                          row.done
                            ? "bg-brand-300 text-on-brand"
                            : "border-2 border-brand-300/70 text-brand-300/70 hover:bg-brand-300/10"
                        }`}
                      >
                        <Check width={20} height={20} strokeWidth={3} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {swapFor && (
        <SwapSheet
          item={swapFor}
          library={library}
          dayItems={items.filter((i) => i.id !== swapFor.id)}
          current={swaps[swapFor.id]?.exercise.id ?? null}
          onPick={(sw) => setSwap(swapFor, sw)}
          onClose={() => setSwapFor(null)}
        />
      )}

      {timerItem && (
        <BlockTimer
          item={timerItem}
          onClose={() => setTimerItem(null)}
          onSave={(result) => {
            setBlockResults((prev) => ({ ...prev, [timerItem.id]: result }));
            setTimerItem(null);
          }}
        />
      )}

      {/* bottom-20: fica acima da navegação inferior (fixa, ~5rem), em vez de
          disputar o mesmo espaço com ela. */}
      <div className="fixed bottom-20 left-1/2 z-20 w-full max-w-2xl -translate-x-1/2 space-y-2 border-t border-ink-700 bg-ink-950/95 px-4 pb-4 pt-4 backdrop-blur">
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

      {/* O descanso é o único momento em que não há nada mais a fazer além de
          esperar — por isso toma a tela inteira, em vez de disputar espaço
          com o resto da ficha num cartão pequeno. */}
      {restItemId && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-10 bg-ink-950/98 px-6 backdrop-blur-sm">
          <div className="text-center">
            <p className="text-sm font-medium text-zinc-400">Descanso</p>
            <p className="mt-1 max-w-xs truncate text-base font-semibold text-zinc-200">
              {items.find((i) => i.id === restItemId)?.name}
            </p>
          </div>
          <div className="relative grid place-items-center">
            <span className="absolute h-44 w-44 rounded-full bg-brand-300/30 animate-breathe" />
            <span className="relative text-6xl font-bold tabular-nums">{formatMMSS(restSecondsLeft)}</span>
          </div>
          <div className="flex w-full max-w-xs gap-3">
            <button type="button" onClick={addRest15} className="btn-ghost flex-1 py-3.5">
              +15s
            </button>
            <button type="button" onClick={skipRest} className="btn-primary flex-1 py-3.5">
              Pular
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FinishScreen({
  day,
  studentId,
  doneSets,
  totalSets,
  unit,
  result,
  onClose,
}: {
  unit: string;
  day: WorkoutDay;
  studentId: string;
  doneSets: number;
  totalSets: number;
  result: {
    sessionId: string | null;
    clientId: string;
    durationMin: number;
    records: { name: string; load: number; prev: number; kind: "load" | "1rm" }[];
  };
  onClose: () => void;
}) {
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendComment() {
    const body = comment.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    const supabase = createClient();
    const { data: threadId, error: threadError } = await supabase.rpc("get_or_create_direct_thread", {
      p_student_id: studentId,
    });
    if (threadError || !threadId) {
      setSending(false);
      setError("Não foi possível enviar agora.");
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const meta: { session: SessionMeta } = {
      session: {
        label: day.label,
        title: day.title || `Treino ${day.label}`,
        sets_done: doneSets,
        sets_total: totalSets,
        duration_min: result.durationMin,
      },
    };
    const { error: msgError } = await supabase.from("messages").insert({
      thread_id: threadId,
      sender_id: user?.id,
      body,
      session_log_id: result.sessionId!,
      meta,
    });
    setSending(false);
    if (msgError) {
      setError("Não foi possível enviar agora.");
      return;
    }
    dispatchPush();
    setSent(true);
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-950 px-6 py-10">
      <div className="mx-auto max-w-sm text-center">
        <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-full bg-brand-300 text-on-brand">
          <Check width={40} height={40} strokeWidth={3} />
        </div>
        <p className="text-lg font-bold">Treino concluído!</p>
        <p className="mt-1 text-sm text-zinc-400">
          {doneSets} de {totalSets} {unit} · {result.durationMin} min
        </p>

        {result.records.length > 0 && (
          <div className="card mt-6 space-y-2 p-4 text-left">
            <p className="text-sm font-bold text-brand-300">Novo recorde!</p>
            {result.records.map((r) => (
              <p key={r.name} className="text-sm text-zinc-200">
                {r.name}
                {r.kind === "1rm" ? " (1RM est.)" : ""}:{" "}
                <span className="font-semibold">{fmtKg(r.load)} kg</span>{" "}
                <span className="text-zinc-500">(antes {fmtKg(r.prev)} kg)</span>
              </p>
            ))}
          </div>
        )}

        <RpePicker clientId={result.clientId} />

        {!result.sessionId ? (
          <div className="card mt-6 border-amber-900/50 p-4 text-left">
            <p className="text-sm font-semibold text-amber-200">Treino salvo no aparelho</p>
            <p className="mt-1 text-sm text-zinc-400">
              Vamos enviar ao seu personal quando a internet voltar. Não precisa fazer nada.
            </p>
          </div>
        ) : (
        <div className="card mt-6 p-4 text-left">
          {sent ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-zinc-300">
              <Check width={14} height={14} strokeWidth={3} className="text-brand-300" />
              Comentário enviado ao seu personal
            </p>
          ) : (
            <>
              <label className="label" htmlFor="finish-comment">
                Como foi o treino?
              </label>
              <textarea
                id="finish-comment"
                rows={3}
                className="input resize-none"
                placeholder="Ex.: senti o ombro no desenvolvimento"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
              <button
                type="button"
                onClick={sendComment}
                disabled={sending || !comment.trim()}
                className="btn-ghost mt-3 w-full"
              >
                {sending ? "Enviando..." : "Enviar ao personal"}
              </button>
            </>
          )}
        </div>
        )}

        <EnablePush
          className="mt-4"
          prompt="Quer um lembrete nos dias de treino?"
        />

        <button type="button" onClick={onClose} className="btn-primary mt-6 w-full">
          Voltar ao início
        </button>
      </div>
    </div>
  );
}

// Esforço percebido (Borg CR10). Opcional: um toque grava, dá para trocar.
// docs/specs-churn-rpe.md, item 1.
const RPE_LABELS: Record<number, string> = { 1: "Leve", 5: "Moderado", 9: "Máximo" };

function rpeHint(n: number) {
  if (n <= 2) return "Leve";
  if (n <= 4) return "Tranquilo";
  if (n <= 6) return "Moderado";
  if (n <= 8) return "Pesado";
  return "Máximo";
}

function RpePicker({ clientId }: { clientId: string }) {
  const [value, setValue] = useState<number | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "ok" | "error">("idle");

  async function choose(n: number) {
    setValue(n);
    setStatus("saving");
    const res = await rateSession(createClient(), clientId, n).catch(() => "error" as const);
    setStatus(res === "error" ? "error" : "ok");
  }

  return (
    <div className="card mt-6 p-4 text-left">
      <p className="label" id="rpe-label">
        Quanto esforço foi esse treino?
      </p>
      <div role="radiogroup" aria-labelledby="rpe-label" className="grid grid-cols-10 gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const active = value === n;
          const tone = n >= 9 ? "bg-red-500/80" : n >= 7 ? "bg-orange-400/80" : n >= 5 ? "bg-amber-300/80" : "bg-brand-300/80";
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${n} de 10, ${rpeHint(n)}`}
              onClick={() => choose(n)}
              className={`h-11 rounded-lg border text-sm font-bold ${
                active ? `${tone} border-transparent text-on-brand` : "border-ink-700 text-zinc-300 hover:bg-ink-800"
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 grid grid-cols-10 text-[10px] text-zinc-500">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <span key={n} className="whitespace-nowrap">
            {RPE_LABELS[n] ?? ""}
          </span>
        ))}
      </div>
      <p className="mt-2 min-h-[1rem] text-xs" aria-live="polite">
        {status === "ok" && value != null && <span className="text-zinc-400">{rpeHint(value)} · enviado ao seu personal</span>}
        {status === "saving" && <span className="text-zinc-500">Salvando…</span>}
        {status === "error" && <span className="text-red-400">Não foi possível salvar a nota. Toque de novo.</span>}
      </p>
    </div>
  );
}

// Folha de troca de exercício (docs/specs-troca-exercicio.md, item 1).
type AiState =
  | { status: "loading" }
  | { status: "ok"; list: { exercise_id: string; why: string }[] }
  | { status: "error"; message: string }
  | { status: "off" };

function SwapSheet({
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
          {(Object.keys(SWAP_REASONS) as SwapReason[]).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={`chip ${reason === r ? "border-brand-300 text-brand-300" : ""}`}
            >
              {SWAP_REASONS[r]}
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
function SuggestionChip({ suggestion: s }: { suggestion?: Suggestion }) {
  const [open, setOpen] = useState(false);
  if (!s || s.kind === "none" || s.load == null) return null;
  const icon = s.kind === "up" ? "↑" : s.kind === "down" ? "↓" : "=";
  const tone =
    s.kind === "up"
      ? "border-brand-300/50 text-brand-300"
      : s.kind === "down"
        ? "border-amber-400/50 text-amber-300"
        : "border-ink-700 text-zinc-300";
  return (
    <button
      type="button"
      onClick={() => setOpen((o) => !o)}
      className={`inline-flex flex-wrap items-center gap-1 rounded-lg border px-2 py-1 text-left text-xs ${tone}`}
    >
      <span className="font-semibold">
        {icon} {fmtKg(s.load)} kg{s.reps && s.kind !== "same" ? ` × ${s.reps}` : ""}
      </span>
      {s.reason && <span className="text-zinc-400">({s.reason})</span>}
      {open && (
        <span className="basis-full pt-1 text-zinc-400">
          Sugestão automática pela regra de progressão da sua ficha. Você pode usar outra carga.
        </span>
      )}
    </button>
  );
}

// Fim do descanso: dois bipes curtos e vibração (onde o aparelho permitir).
function signalRestEnd(ctx: AudioContext | null) {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!ctx) return;
    for (const at of [0, 0.25]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.18);
    }
  } catch {
    // aviso é um extra; nunca interrompe o treino
  }
}
