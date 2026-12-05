"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";
import { offlinePageUrls, registerServiceWorker, SW_MESSAGE } from "@/lib/sw";
import { QUEUE_EVENT, flushQueue, listQueue, precachePages, retryFailed, type QueuedSession } from "@/lib/offline";

const RETRY_MS = 30_000;

// Área do aluno: registra o service worker, mostra a faixa "sem internet" e a
// fila de treinos, e envia a fila quando a conexão volta.
export default function OfflineManager() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<QueuedSession[]>([]);

  const refresh = useCallback(async () => setQueue(await listQueue().catch(() => [])), []);

  const flush = useCallback(async () => {
    if (!navigator.onLine) return;
    const sent = await flushQueue(createClient()).catch(() => 0);
    if (sent > 0) {
      dispatchPush();
      router.refresh();
    }
  }, [router]);

  useEffect(() => {
    setOnline(navigator.onLine);
    registerServiceWorker();
    refresh();
    flush();

    const goOnline = () => {
      setOnline(true);
      flush();
    };
    const goOffline = () => setOnline(false);
    const onVisible = () => document.visibilityState === "visible" && flush();
    const onSwMessage = (e: MessageEvent) => e.data?.type === SW_MESSAGE.flush && flush();

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener(QUEUE_EVENT, refresh);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener(QUEUE_EVENT, refresh);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [flush, refresh]);

  const pending = queue.filter((q) => !q.error);
  const failed = queue.filter((q) => q.error);

  // Enquanto houver fila, tenta de novo a cada 30 s
  useEffect(() => {
    if (pending.length === 0) return;
    const id = setInterval(flush, RETRY_MS);
    return () => clearInterval(id);
  }, [pending.length, flush]);

  if (online && queue.length === 0) return null;

  return (
    <div className="space-y-2 px-5 pt-3">
      {!online && (
        <p className="rounded-xl border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-center text-xs text-amber-200">
          Sem internet — seu treino continua salvo no aparelho.
        </p>
      )}
      {pending.length > 0 && (
        <p className="rounded-xl border border-ink-700 bg-ink-850 px-3 py-2 text-center text-xs text-zinc-300">
          {pending.length} treino{pending.length === 1 ? "" : "s"} aguardando envio
          {online ? "…" : ". Enviaremos quando a internet voltar."}
        </p>
      )}
      {failed.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-900/50 bg-red-950/20 px-3 py-2 text-xs text-red-200">
          <span>
            {failed.length} treino{failed.length === 1 ? " não foi enviado" : "s não foram enviados"}.
          </span>
          <button
            type="button"
            onClick={() => retryFailed(createClient()).then(refresh)}
            className="font-semibold underline"
          >
            Tentar de novo
          </button>
        </div>
      )}
    </div>
  );
}

// Na tela inicial: guarda as páginas dos dias da ficha atual para uso offline.
export function PrecacheDays({ dayIds }: { dayIds: string[] }) {
  const key = dayIds.join("|");
  useEffect(() => {
    if (dayIds.length && navigator.onLine) precachePages(offlinePageUrls(dayIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
