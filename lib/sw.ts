// Contrato com o service worker (public/sw.js, JS puro servido como está).
// Os nomes daqui são os mesmos de lá; sw.test.ts confere os dois lados.

/** Sem cache em desenvolvimento: os arquivos do Next não têm hash e o cache serviria código velho. */
export const SW_URL = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?cache=0";

/** Mensagens trocadas entre a página e o service worker. */
export const SW_MESSAGE = {
  precache: "precache", // página → sw: guardar estas páginas para uso offline
  clearPages: "clear-pages", // página → sw: apagar as páginas guardadas (logout)
  flush: "flush", // sw → página: a rede voltou, envie a fila
} as const;

/** Tag do Background Sync que acorda a página para enviar a fila. */
export const SYNC_SEND_SESSIONS = "send-sessions";

/** Páginas do aluno que o service worker guarda: /treino e /treino/<dia>. */
export function offlinePageUrls(dayIds: string[]): string[] {
  return ["/treino", ...dayIds.map((id) => `/treino/${id}`)];
}

let registering: Promise<ServiceWorkerRegistration | undefined> | null = null;

/** Registra o service worker uma vez por página; devolve o registro (ou nada, sem suporte). */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === "undefined" || !navigator.serviceWorker) return Promise.resolve(undefined);
  registering ??= navigator.serviceWorker.register(SW_URL).catch(() => undefined);
  return registering;
}

/** Registro já existente, sem registrar nem esperar instalação. */
export async function currentRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  try {
    return await navigator.serviceWorker?.getRegistration();
  } catch {
    return undefined;
  }
}
