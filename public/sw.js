// Service worker: notificações push e treino sem internet.
//
// Cache (docs/specs-progressao-offline-saude.md, item 5):
// - /_next/static e ícones: cache-first (arquivos com hash, não mudam)
// - páginas do aluno (/treino e /treino/<dia>): rede primeiro, cache se cair
//   ou demorar; só HTML. Navegação interna do Next (RSC) não é guardada: se a
//   rede falhar, o Next faz navegação completa, que cai no HTML em cache.
// - imagens e vídeos dos exercícios: cache-first, no máximo 60 arquivos
const VERSION = "v1";
const STATIC = `static-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const MEDIA = `media-${VERSION}`;
const MEDIA_LIMIT = 60;
const NETWORK_TIMEOUT_MS = 4000;
// Em desenvolvimento o app registra "/sw.js?cache=0": os arquivos do Next não
// têm hash no nome e o cache serviria código velho. Só o push funciona.
const CACHE_ENABLED = new URL(self.location.href).searchParams.get("cache") !== "0";

const STUDENT_PAGE = /^\/treino(\/[0-9a-f-]{36})?\/?$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keep = CACHE_ENABLED ? [STATIC, PAGES, MEDIA] : [];
      for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);

function isMedia(url) {
  return (
    url.pathname.startsWith("/exercises/") ||
    (url.hostname.endsWith(".supabase.co") && url.pathname.includes("/storage/v1/object/"))
  );
}

async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") {
    await cache.put(request, res.clone());
    if (cacheName === MEDIA) trim(MEDIA, MEDIA_LIMIT);
  }
  return res;
}

const OFFLINE_HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sem internet</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0b0d;color:#e4e4e7;
font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:24px}p{color:#a1a1aa}
a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:12px;background:#c3f53c;color:#0a0b0d;
font-weight:600;text-decoration:none}</style></head><body><div><h1>Sem internet</h1>
<p>Esta tela ainda não foi salva no aparelho. Os treinos da sua ficha ficam disponíveis offline
depois que você abre o app com internet.</p><a href="/treino">Ir para meus treinos</a></div></body></html>`;

// Rede com tempo limite; se falhar, cache; se não houver, página de aviso.
async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS)),
    ]);
    // Manutenção: o treino salvo vale mais que a tela de aviso
    if (res.status === 503) return (await cache.match(request.url)) || res;
    // Redirecionamento (ex.: sessão expirada → /login) não substitui a cópia boa
    if (res.ok && !res.redirected) await cache.put(request.url, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request.url);
    return hit || new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!CACHE_ENABLED || request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/_next/static/") || /^\/(icon-|apple-touch-icon)/.test(url.pathname)) {
      event.respondWith(cacheFirst(request, STATIC));
      return;
    }
    if (request.mode === "navigate" && STUDENT_PAGE.test(url.pathname)) {
      event.respondWith(networkFirstPage(request));
      return;
    }
    if (url.pathname.startsWith("/exercises/")) {
      event.respondWith(cacheFirst(request, MEDIA));
    }
    return;
  }

  if (isMedia(url)) event.respondWith(cacheFirst(request, MEDIA));
});

// Pré-carga: a tela /treino manda as páginas dos dias da ficha atual. Baixa o
// HTML de cada uma e os arquivos /_next/static que ele usa.
async function precache(urls) {
  const pages = await caches.open(PAGES);
  const statics = await caches.open(STATIC);
  for (const path of urls) {
    try {
      const res = await fetch(path, { credentials: "same-origin" });
      if (!res.ok || res.redirected) continue;
      const html = await res.clone().text();
      await pages.put(new URL(path, self.location.origin).href, res);
      const assets = new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || []);
      for (const asset of assets) {
        if (!(await statics.match(asset))) {
          const a = await fetch(asset).catch(() => null);
          if (a && a.ok) await statics.put(asset, a);
        }
      }
    } catch {
      // Sem rede agora: tenta de novo na próxima abertura
    }
  }
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "precache" && Array.isArray(data.urls) && CACHE_ENABLED) {
    event.waitUntil(precache(data.urls));
  }
  if (data.type === "clear-pages") {
    event.waitUntil(caches.delete(PAGES));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Treino", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Treino", {
      body: data.body || "",
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

// Android: acorda a página para enviar a fila (o envio usa a sessão dela)
self.addEventListener("sync", (event) => {
  if (event.tag === "send-sessions") {
    event.waitUntil(
      self.clients.matchAll({ type: "window" }).then((list) => list.forEach((c) => c.postMessage({ type: "flush" }))),
    );
  }
});
