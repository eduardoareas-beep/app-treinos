"use client";

import { useEffect } from "react";

type Sentinel = { release: () => Promise<void> };
type WakeNav = Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };

/**
 * Mantém a tela acesa enquanto `active` for verdadeiro. O sistema solta a trava
 * quando o app vai para segundo plano; ao voltar, ela é pedida de novo.
 * Sem suporte ou com permissão negada, não faz nada.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let sentinel: Sentinel | null = null;
    let alive = true;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const s = (await (navigator as WakeNav).wakeLock?.request("screen")) ?? null;
        if (alive) sentinel = s;
        else s?.release().catch(() => {});
      } catch {
        // tela pode apagar; o treino segue normal
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", request);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
