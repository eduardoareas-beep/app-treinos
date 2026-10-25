"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Swap } from "@/lib/swap";

// Treino sem internet (docs/specs-progressao-offline-saude.md, item 5):
// fila de treinos concluídos no IndexedDB e rascunho do treino em andamento.

export type FinishArgs = {
  p_student_id: string;
  p_day_id: string;
  p_scheduled_date: string | null;
  p_started_at: string;
  p_detail: unknown;
  p_sets: unknown;
  p_client_id: string;
  p_completed_at: string;
};

export type QueuedSession = {
  client_id: string;
  args: FinishArgs;
  queued_at: string;
  attempts: number;
  error: string | null; // preenchido depois de 5 falhas do servidor
  rpe?: number; // nota de esforço dada na tela final, enviada junto com o treino
};

// Endereço do service worker: sem cache em desenvolvimento (ver public/sw.js)
export const SW_URL = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?cache=0";

const DB = "treino-offline";
const STORE = "sessions";
const MAX_ATTEMPTS = 5;
export const QUEUE_EVENT = "treino-queue-changed";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "client_id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function notify() {
  window.dispatchEvent(new Event(QUEUE_EVENT));
}

export async function listQueue(): Promise<QueuedSession[]> {
  if (typeof indexedDB === "undefined") return [];
  return tx("readonly", (s) => s.getAll() as IDBRequest<QueuedSession[]>);
}

export async function enqueueSession(args: FinishArgs) {
  await tx("readwrite", (s) =>
    s.put({ client_id: args.p_client_id, args, queued_at: new Date().toISOString(), attempts: 0, error: null }),
  );
  notify();
  // Android: pede para o navegador acordar a página quando a rede voltar
  try {
    const reg = await navigator.serviceWorker?.ready;
    await (reg as ServiceWorkerRegistration & { sync?: { register: (t: string) => Promise<void> } })?.sync?.register(
      "send-sessions",
    );
  } catch {
    // Sem Background Sync (iPhone): o reenvio acontece ao abrir o app e a cada 30 s
  }
}

export async function clearQueue() {
  if (typeof indexedDB === "undefined") return;
  await tx("readwrite", (s) => s.clear());
  notify();
}

// Falha de rede (sem conexão, DNS, timeout) — diferente de erro do servidor.
export function isNetworkError(error: { message?: string } | null | undefined) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  return /failed to fetch|fetch failed|network|load failed|timeout|abort/i.test(error?.message ?? "");
}

let flushing: Promise<number> | null = null;

// Envia a fila; devolve quantos foram enviados. finish_session é idempotente
// pelo client_id, então reenviar algo que já chegou não duplica.
export function flushQueue(supabase: SupabaseClient): Promise<number> {
  flushing ??= (async () => {
    let sent = 0;
    try {
      for (const item of await listQueue()) {
        if (item.error) continue;
        const { error } = await supabase.rpc("finish_session", item.args);
        if (!error) {
          await tx("readwrite", (s) => s.delete(item.client_id));
          if (item.rpe != null) await sendRating(supabase, item.client_id, item.rpe);
          sent++;
          continue;
        }
        if (isNetworkError(error)) break; // ainda offline: tenta depois
        const attempts = item.attempts + 1;
        await tx("readwrite", (s) =>
          s.put({ ...item, attempts, error: attempts >= MAX_ATTEMPTS ? error.message : null }),
        );
      }
      await flushPendingRatings(supabase);
    } finally {
      flushing = null;
      notify();
    }
    return sent;
  })();
  return flushing;
}

export async function retryFailed(supabase: SupabaseClient) {
  for (const item of await listQueue()) {
    if (item.error) await tx("readwrite", (s) => s.put({ ...item, attempts: 0, error: null }));
  }
  return flushQueue(supabase);
}

// ---- Esforço percebido (RPE) da tela final ----
// O treino pode estar na fila (sem internet) ou já no servidor. A nota segue o
// mesmo caminho: vai junto na fila, grava direto, ou fica pendente no aparelho.

const RATINGS_KEY = "treino-pending-rpe";

function readPendingRatings(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(RATINGS_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function writePendingRatings(map: Record<string, number>) {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(RATINGS_KEY);
    else localStorage.setItem(RATINGS_KEY, JSON.stringify(map));
  } catch {
    // Sem armazenamento local: a nota se perde, o treino não.
  }
}

async function sendRating(supabase: SupabaseClient, clientId: string, rpe: number) {
  const { error } = await supabase.from("session_logs").update({ rpe }).eq("client_id", clientId);
  const pending = readPendingRatings();
  if (error && isNetworkError(error)) pending[clientId] = rpe;
  else delete pending[clientId]; // erro do servidor não se resolve reenviando
  writePendingRatings(pending);
  return !error;
}

async function flushPendingRatings(supabase: SupabaseClient) {
  for (const [clientId, rpe] of Object.entries(readPendingRatings())) {
    const ok = await sendRating(supabase, clientId, rpe);
    if (!ok && !navigator.onLine) break;
  }
}

// Devolve "queued" quando a nota foi junto com o treino na fila do aparelho.
export async function rateSession(
  supabase: SupabaseClient,
  clientId: string,
  rpe: number,
): Promise<"saved" | "queued" | "pending" | "error"> {
  if (typeof indexedDB !== "undefined") {
    const queued = await tx("readonly", (s) => s.get(clientId) as IDBRequest<QueuedSession | undefined>);
    if (queued) {
      await tx("readwrite", (s) => s.put({ ...queued, rpe }));
      return "queued";
    }
  }
  if (!navigator.onLine) {
    writePendingRatings({ ...readPendingRatings(), [clientId]: rpe });
    return "pending";
  }
  if (await sendRating(supabase, clientId, rpe)) return "saved";
  return clientId in readPendingRatings() ? "pending" : "error";
}

// ---- Rascunho do treino em andamento (por dia da ficha) ----

const DRAFT_TTL_MS = 12 * 60 * 60 * 1000;
const draftKey = (dayId: string) => `treino-draft:${dayId}`;

export type WorkoutDraft<Rows> = {
  startedAt: string;
  rows: Rows;
  blockResults: Record<string, string>;
  swaps?: Record<string, Swap>; // trocas de exercício feitas neste treino
  savedAt: number;
};

export function loadDraft<Rows>(dayId: string): WorkoutDraft<Rows> | null {
  try {
    const raw = localStorage.getItem(draftKey(dayId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as WorkoutDraft<Rows>;
    if (Date.now() - draft.savedAt > DRAFT_TTL_MS) {
      localStorage.removeItem(draftKey(dayId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function saveDraft<Rows>(dayId: string, draft: Omit<WorkoutDraft<Rows>, "savedAt">) {
  try {
    localStorage.setItem(draftKey(dayId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Armazenamento cheio ou bloqueado: o treino segue, só não sobrevive a recarregar
  }
}

export function clearDraft(dayId: string) {
  try {
    localStorage.removeItem(draftKey(dayId));
  } catch {
    // ignora
  }
}

export function clearAllDrafts() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("treino-draft:"))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignora
  }
}

// Pede ao service worker para guardar estas páginas para uso offline.
export async function precachePages(urls: string[]) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    reg?.active?.postMessage({ type: "precache", urls });
  } catch {
    // Sem service worker: só não fica offline
  }
}

// Logout: apaga páginas guardadas, fila e rascunhos deste aparelho.
export async function clearOfflineData() {
  await clearQueue();
  clearAllDrafts();
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/sw.js");
    reg?.active?.postMessage({ type: "clear-pages" });
  } catch {
    // ignora
  }
}
