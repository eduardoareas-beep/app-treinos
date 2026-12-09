"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveState = "idle" | "saving" | "saved" | "error";
export type SaveStatus = { state: SaveState; at: Date | null };

/**
 * Estado de gravação de um editor que salva sozinho (sem botão "Salvar"):
 * conta gravações em andamento, lembra se alguma da leva falhou e avisa o
 * navegador para não fechar a aba com gravação pendente.
 */
export function useSaveStatus() {
  const pending = useRef(0);
  const batchFailed = useRef(false);
  const [status, setStatus] = useState<SaveStatus>({ state: "idle", at: null });

  const track = useCallback(async (work: Promise<boolean>): Promise<boolean> => {
    if (pending.current === 0) batchFailed.current = false;
    pending.current += 1;
    setStatus((s) => ({ ...s, state: "saving" }));
    let ok = false;
    try {
      ok = await work;
    } finally {
      pending.current -= 1;
      if (!ok) batchFailed.current = true;
      if (pending.current === 0) {
        setStatus({ state: batchFailed.current ? "error" : "saved", at: new Date() });
      }
    }
    return ok;
  }, []);

  /** Para gravações feitas fora do track (ex.: inserção feita por um filho). */
  const markSaved = useCallback(() => {
    if (pending.current === 0) setStatus({ state: "saved", at: new Date() });
  }, []);

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (pending.current === 0) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return { status, track, markSaved };
}

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function saveStatusLabel({ state, at }: SaveStatus): string {
  switch (state) {
    case "saving":
      return "Salvando…";
    case "saved":
      return at ? `Salvo às ${TIME.format(at)}` : "Salvo";
    case "error":
      return "Alteração não salva";
    default:
      return "Salva automaticamente";
  }
}
