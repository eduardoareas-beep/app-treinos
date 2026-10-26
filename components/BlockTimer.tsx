"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KIND_LABEL, buildPhases, describeBlock, formatClock, type Phase } from "@/lib/blocks";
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
  const phases = useMemo(() => buildPhases(item.kind, item.config ?? {}), [item.kind, item.config]);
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

  const audio = useRef<AudioContext | null>(null);
  const lastBeep = useRef<number | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);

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

  const beep = useCallback((freq: number, ms: number) => {
    const ctx = audio.current;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
  }, []);

  const signalPhaseChange = useCallback(() => {
    beep(880, 450);
    navigator.vibrate?.([200, 100, 200]);
  }, [beep]);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      wakeLock.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      // Sem suporte ou negado: o timer funciona igual, só a tela pode apagar
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }, []);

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
      const c = item.config ?? {};
      const workPhases = phases.filter((p) => p.type === "work").length;
      let text = "";
      switch (item.kind) {
        case "tabata":
          text = `${done}/${workPhases} rounds`;
          break;
        case "emom":
          text = `${done}/${workPhases} intervalos`;
          break;
        case "amrap":
          text = `${amrapRounds} rounds`;
          break;
        case "fortime": {
          const elapsed = (c.minutes ?? 20) * 60 * 1000 - (leftMs ?? 0);
          text = completedNaturally ? `limite de ${c.minutes ?? 20} min atingido` : formatClock(elapsed / 1000);
          break;
        }
        case "run":
          if (c.run_mode === "continuo") {
            const elapsed = (c.minutes ?? 30) * 60 * 1000 - (leftMs ?? 0);
            text = completedNaturally ? `${c.minutes ?? 30} min` : `${formatClock(elapsed / 1000)} de ${c.minutes ?? 30} min`;
          } else {
            text = `${done}/${workPhases} tiros`;
            if (tiros.length) text += ` (${tiros.map((s) => formatClock(s / 1000)).join(", ")})`;
          }
          break;
      }
      setResult(text);
      setStatus("finished");
      setEndAt(null);
      setOpenStartedAt(null);
      releaseWakeLock();
    },
    [item.kind, item.config, phases, workDone, splits, amrapRounds, leftMs, releaseWakeLock],
  );

  const advance = useCallback(
    (splitMs?: number) => {
      const current = phases[index];
      const doneNow = current?.type === "work" ? workDone + 1 : workDone;
      const splitsNow = splitMs != null ? [...splits, splitMs] : splits;
      setWorkDone(doneNow);
      setSplits(splitsNow);
      if (index + 1 < phases.length) {
        signalPhaseChange();
        startPhase(index + 1);
      } else {
        signalPhaseChange();
        finish(true, { workDone: doneNow, splits: splitsNow });
      }
    },
    [phases, index, workDone, splits, signalPhaseChange, startPhase, finish],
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
      beep(660, 120);
    }
  }, [now, endAt, status, advance, beep]);

  // Tela acesa: o navegador solta o bloqueio quando a aba some; pede de novo ao voltar
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && status === "running") requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, requestWakeLock]);

  useEffect(() => () => releaseWakeLock(), [releaseWakeLock]);

  function start() {
    audio.current ??= new AudioContext();
    audio.current.resume();
    requestWakeLock();
    setStatus("running");
    setNow(Date.now());
    signalPhaseChange();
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
    item.kind === "fortime"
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
            <p className="text-sm text-zinc-400">{describeBlock(item.kind, item.config ?? {})}</p>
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
