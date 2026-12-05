"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KIND_LABEL, blockResult, buildPhases, countsUp, describeBlock, formatClock, type Phase } from "@/lib/blocks";
import { useSignals } from "@/lib/useSignals";
import { useWakeLock } from "@/lib/useWakeLock";
import type { WorkoutItem } from "@/lib/types";

type Status = "ready" | "running" | "paused" | "finished";

const PHASE_STYLE: Record<Phase["type"], string> = {
  work: "bg-brand-300 text-on-brand",
  rest: "bg-sky-400 text-on-brand",
  warmup: "bg-amber-300 text-on-brand",
  cooldown: "bg-violet-300 text-on-brand",
};

// Timer em tela cheia para um bloco (Tabata, AMRAP, EMOM, For Time, corrida).
// O tempo vem de um horário de término, então não atrasa com a tela em segundo
// plano; apita nos 3 últimos segundos e na troca de fase.
export default function BlockTimer({
  item,
  onSave,
  onClose,
}: {
  item: WorkoutItem;
  onSave: (result: string) => void;
  onClose: () => void;
}) {
  const phases = useMemo(() => buildPhases(item.kind, item.config), [item.kind, item.config]);
  const [status, setStatus] = useState<Status>("ready");
  const [index, setIndex] = useState(0);
  const [endAt, setEndAt] = useState<number | null>(null); // fases com tempo
  const [openStartedAt, setOpenStartedAt] = useState<number | null>(null); // fases abertas
  const [pausedLeftMs, setPausedLeftMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [amrapRounds, setAmrapRounds] = useState(0);
  const [workDone, setWorkDone] = useState(0);
  const [splits, setSplits] = useState<number[]>([]); // tempos dos tiros por distância
  const [result, setResult] = useState("");

  const signals = useSignals();
  const lastBeep = useRef<number | null>(null);
  // Tela acesa enquanto o bloco está em andamento (inclusive pausado)
  useWakeLock(status === "running" || status === "paused");

  const phase = phases[index];
  const totalMs = phase?.seconds != null ? phase.seconds * 1000 : null;
  const leftMs =
    phase?.seconds == null
      ? null
      : status === "paused"
        ? pausedLeftMs ?? 0
        : endAt != null
          ? Math.max(0, endAt - now)
          : totalMs ?? 0;
  const openElapsedMs = openStartedAt != null ? now - openStartedAt : 0;

  const startPhase = useCallback(
    (i: number) => {
      const p = phases[i];
      setIndex(i);
      lastBeep.current = null;
      if (p.seconds == null) {
        setEndAt(null);
        setOpenStartedAt(Date.now());
      } else {
        setOpenStartedAt(null);
        setEndAt(Date.now() + p.seconds * 1000);
      }
    },
    [phases],
  );

  const finish = useCallback(
    (completedNaturally: boolean, extra?: { workDone?: number; splits?: number[] }) => {
      const done = extra?.workDone ?? workDone;
      const tiros = extra?.splits ?? splits;
      const text = blockResult(item.kind, item.config, {
        completedNaturally,
        workDone: done,
        workPhases: phases.filter((p) => p.type === "work").length,
        amrapRounds,
        leftMs: leftMs ?? 0,
        splitsMs: tiros,
      });
      setResult(text);
      setStatus("finished");
      setEndAt(null);
      setOpenStartedAt(null);
    },
    [item.kind, item.config, phases, workDone, splits, amrapRounds, leftMs],
  );

  const advance = useCallback(
    (splitMs?: number) => {
      const current = phases[index];
      const doneNow = current?.type === "work" ? workDone + 1 : workDone;
      const splitsNow = splitMs != null ? [...splits, splitMs] : splits;
      setWorkDone(doneNow);
      setSplits(splitsNow);
      if (index + 1 < phases.length) {
        signals.phaseChange();
        startPhase(index + 1);
      } else {
        signals.phaseChange();
        finish(true, { workDone: doneNow, splits: splitsNow });
      }
    },
    [phases, index, workDone, splits, signals, startPhase, finish],
  );

  // Relógio da tela
  useEffect(() => {
    if (status !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [status]);

  // Fim da fase com tempo + apitos de contagem regressiva
  useEffect(() => {
    if (status !== "running" || endAt == null) return;
    const left = endAt - now;
    if (left <= 0) {
      advance();
      return;
    }
    const sec = Math.ceil(left / 1000);
    if (sec <= 3 && lastBeep.current !== sec) {
      lastBeep.current = sec;
      signals.tick();
    }
  }, [now, endAt, status, advance, signals]);

  function start() {
    signals.unlock();
    setStatus("running");
    setNow(Date.now());
    signals.phaseChange();
    startPhase(0);
  }

  function pause() {
    if (endAt != null) setPausedLeftMs(Math.max(0, endAt - Date.now()));
    setStatus("paused");
  }

  function resume() {
    if (pausedLeftMs != null && phase?.seconds != null) setEndAt(Date.now() + pausedLeftMs);
    setPausedLeftMs(null);
    setNow(Date.now());
    setStatus("running");
  }

  const isOpen = phase?.seconds == null;
  const bigClock =
    countsUp(item.kind)
      ? formatClock(((totalMs ?? 0) - (leftMs ?? 0)) / 1000)
      : isOpen
        ? formatClock(openElapsedMs / 1000)
        : formatClock(Math.ceil((leftMs ?? 0) / 1000));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-950 px-6 py-8">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-300">{KIND_LABEL[item.kind]}</p>
            <p className="text-lg font-bold">{item.name}</p>
            <p className="text-sm text-zinc-400">{describeBlock(item.kind, item.config)}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost px-3 py-2 text-xs">
            Fechar
          </button>
        </div>
        {item.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-ink-850 p-3 text-sm text-zinc-300">{item.notes}</p>}

        {status === "finished" ? (
          <div className="mt-10 space-y-4 text-center">
            <p className="text-lg font-bold">Bloco concluído</p>
            <div className="text-left">
              <label className="label" htmlFor="block-result">
                Resultado
              </label>
              <input
                id="block-result"
                className="input"
                value={result}
                onChange={(e) => setResult(e.target.value)}
              />
              <p className="mt-1 text-xs text-zinc-500">Pode ajustar antes de salvar (ex.: “5 rounds + 3 reps”).</p>
            </div>
            <button type="button" onClick={() => onSave(result.trim() || "feito")} className="btn-primary w-full">
              Salvar resultado
            </button>
          </div>
        ) : (
          <>
            <div className="mt-8 flex flex-1 flex-col items-center justify-center text-center">
              {status !== "ready" && phase && (
                <span className={`rounded-full px-4 py-1.5 text-sm font-bold ${PHASE_STYLE[phase.type]}`}>
                  {phase.label}
                  {phase.round && phase.rounds ? ` · ${phase.round}/${phase.rounds}` : ""}
                </span>
              )}
              <p className="mt-6 text-7xl font-extrabold tabular-nums">{status === "ready" ? formatClock(phases[0]?.seconds ?? 0) : bigClock}</p>
              {item.kind === "amrap" && status !== "ready" && (
                <div className="mt-6 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setAmrapRounds((r) => Math.max(0, r - 1))}
                    className="btn-ghost h-12 w-12 text-xl"
                    aria-label="Tirar um round"
                  >
                    −
                  </button>
                  <div>
                    <p className="text-4xl font-bold tabular-nums">{amrapRounds}</p>
                    <p className="text-xs text-zinc-400">rounds</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAmrapRounds((r) => r + 1)}
                    className="btn-primary h-12 px-5 text-base"
                  >
                    +1 round
                  </button>
                </div>
              )}
              {status !== "ready" && phases[index + 1] && (
                <p className="mt-6 text-sm text-zinc-500">Depois: {phases[index + 1].label}</p>
              )}
            </div>

            <div className="space-y-2">
              {status === "ready" && (
                <button type="button" onClick={start} className="btn-primary w-full py-4 text-base">
                  Começar
                </button>
              )}
              {status !== "ready" && isOpen && (
                <button type="button" onClick={() => advance(openElapsedMs)} className="btn-primary w-full py-4 text-base">
                  Concluí o tiro
                </button>
              )}
              {status !== "ready" && item.kind === "fortime" && (
                <button type="button" onClick={() => finish(false)} className="btn-primary w-full py-4 text-base">
                  Terminei
                </button>
              )}
              {status === "running" && !isOpen && (
                <button type="button" onClick={pause} className="btn-ghost w-full">
                  Pausar
                </button>
              )}
              {status === "paused" && (
                <button type="button" onClick={resume} className="btn-ghost w-full">
                  Continuar
                </button>
              )}
              {status !== "ready" && item.kind !== "fortime" && (
                <button type="button" onClick={() => finish(false)} className="w-full py-2 text-sm text-zinc-400">
                  Encerrar agora
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
