"use client";

import { useEffect, useState } from "react";
import { currentRegistration, registerServiceWorker } from "@/lib/sw";
import { createClient } from "@/lib/supabase/client";
import { Bell } from "@/components/Icons";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Liga/desliga o push neste aparelho.
 * - mode "prompt": convite discreto (some se já estiver ligado ou sem suporte).
 * - mode "settings": mostra o estado e permite desligar.
 */
export default function EnablePush({
  mode = "prompt",
  prompt = "Ativar notificações neste aparelho?",
  className = "",
}: {
  mode?: "prompt" | "settings";
  prompt?: string;
  className?: string;
}) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    (async () => {
      if (!vapid) return setState("unsupported");
      if (isIOS() && !isStandalone()) return setState("ios-install");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState("unsupported");
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await currentRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [vapid]);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      if (!(await registerServiceWorker())) throw new Error("Este navegador não aceitou o service worker.");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid!),
        }));
      const json = sub.toJSON();
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error: dbError } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user?.id,
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth,
          user_agent: navigator.userAgent.slice(0, 200),
        },
        { onConflict: "endpoint" },
      );
      if (dbError) throw dbError;
      setState("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível ativar.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await currentRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      // Cancela no navegador mesmo se apagar a linha falhar: o envio que
      // falhar depois com 410 remove a inscrição antiga.
      const { error } = await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      if (error) console.error("push: inscrição não apagada", error.message);
      await sub.unsubscribe();
    }
    setBusy(false);
    setState("off");
  }

  if (mode === "prompt" && state !== "off") return null;
  if (state === "loading") return null;

  return (
    <div className={`card p-4 text-left ${className}`}>
      {state === "off" && (
        <div className="flex items-center gap-3">
          <Bell width={18} height={18} className="shrink-0 text-brand-300" />
          <p className="flex-1 text-sm">{mode === "prompt" ? prompt : "Push desligado neste aparelho."}</p>
          <button type="button" onClick={enable} disabled={busy} className="btn-primary px-3 py-2 text-xs">
            {busy ? "Ativando..." : "Ativar"}
          </button>
        </div>
      )}
      {state === "on" && (
        <div className="flex items-center gap-3">
          <Bell width={18} height={18} className="shrink-0 text-brand-300" />
          <p className="flex-1 text-sm">Push ativado neste aparelho ✓</p>
          <button type="button" onClick={disable} disabled={busy} className="btn-ghost px-3 py-2 text-xs">
            Desativar
          </button>
        </div>
      )}
      {state === "denied" && (
        <p className="text-sm text-zinc-400">
          As notificações estão bloqueadas no navegador. Libere nas configurações do site para receber push.
        </p>
      )}
      {state === "ios-install" && (
        <div className="text-sm text-zinc-300">
          <p className="font-semibold">Push no iPhone</p>
          <p className="mt-1 text-zinc-400">
            Toque em <span className="font-semibold text-zinc-200">Compartilhar</span> →{" "}
            <span className="font-semibold text-zinc-200">Adicionar à Tela de Início</span> e abra o app
            pelo ícone. Depois volte aqui para ativar. Enquanto isso, os avisos aparecem no sino 🔔.
          </p>
        </div>
      )}
      {state === "unsupported" && (
        <p className="text-sm text-zinc-400">
          Este navegador não suporta push. Os avisos continuam aparecendo no sino 🔔.
        </p>
      )}
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
