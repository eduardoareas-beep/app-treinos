"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

// Apitos e vibração dos timers (descanso entre séries e blocos com timer).
// O navegador só libera som depois de um gesto: chame unlock() no toque que
// inicia o timer. Sem áudio ou sem vibração, os avisos ficam só na tela.

const PHASE_VIBRATION = [200, 100, 200];

export function useSignals() {
  const ctx = useRef<AudioContext | null>(null);

  useEffect(() => () => void ctx.current?.close().catch(() => {}), []);

  const unlock = useCallback(() => {
    try {
      ctx.current ??= new AudioContext();
      ctx.current.resume().catch(() => {});
    } catch {
      // sem áudio
    }
  }, []);

  const beep = useCallback((freq: number, ms: number, at = 0) => {
    const c = ctx.current;
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(c.destination);
      osc.start(c.currentTime + at);
      osc.stop(c.currentTime + at + ms / 1000);
    } catch {
      // aviso é um extra; nunca interrompe o treino
    }
  }, []);

  /** Contagem regressiva: um bip curto por segundo final. */
  const tick = useCallback(() => beep(660, 120), [beep]);

  /** Troca de fase de um bloco: bip longo + vibração. */
  const phaseChange = useCallback(() => {
    beep(880, 450);
    navigator.vibrate?.(PHASE_VIBRATION);
  }, [beep]);

  /** Fim do descanso: dois bipes + vibração. */
  const restEnd = useCallback(() => {
    navigator.vibrate?.(PHASE_VIBRATION);
    beep(880, 180);
    beep(880, 180, 0.25);
  }, [beep]);

  return useMemo(() => ({ unlock, tick, phaseChange, restEnd }), [unlock, tick, phaseChange, restEnd]);
}
