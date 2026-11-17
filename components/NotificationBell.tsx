"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Bell } from "@/components/Icons";
import type { AppNotification } from "@/lib/types";

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

/** Central de notificações (funciona mesmo sem push). */
export default function NotificationBell({
  settingsHref,
  align = "right",
  className = "",
}: {
  settingsHref: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [supabase] = useState(() => createClient());
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set()); // não lidas ao abrir
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const load = () =>
      supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50)
        .then(({ data }) => alive && setItems((data ?? []) as AppNotification[]));
    load();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || !alive) return;
      channel = supabase
        .channel(`notif-${user.id}-${Math.random().toString(36).slice(2)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
          load,
        )
        .subscribe();
    });
    return () => {
      alive = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const unread = items.filter((n) => !n.read_at).length;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      const now = new Date().toISOString();
      const ids = items.filter((n) => !n.read_at).map((n) => n.id);
      setFresh(new Set(ids));
      await supabase.from("notifications").update({ read_at: now }).in("id", ids);
      setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    }
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-label="Notificações"
        className="relative grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800"
      >
        <Bell width={18} height={18} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          // Abaixo de sm: centrado na viewport (cabe inteiro, não importa onde o
          // sininho está no header); a partir de sm, ancorado no botão como antes
          // (telas largas sobram espaço nos dois lados). Sem isso, o painel pode
          // nascer parcialmente fora da tela e cortar o próprio título (ver
          // critique de usabilidade).
          className={`card absolute left-1/2 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden shadow-2xl sm:left-auto sm:w-80 sm:translate-x-0 ${
            align === "right" ? "sm:right-0" : "sm:left-0"
          }`}
        >
          <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
            <p className="text-sm font-semibold">Notificações</p>
            <Link href={settingsHref} onClick={() => setOpen(false)} className="text-xs text-brand-300 hover:underline">
              Configurar
            </Link>
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {items.length === 0 && <li className="p-4 text-sm text-zinc-400">Nada por aqui ainda.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (n.url) router.push(n.url);
                  }}
                  className="flex w-full gap-3 px-4 py-3 text-left hover:bg-ink-850"
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      fresh.has(n.id) ? "bg-brand-300" : "bg-transparent"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{n.title}</p>
                    {n.body && <p className="truncate text-xs text-zinc-400">{n.body}</p>}
                  </div>
                  <span className="shrink-0 text-[11px] text-zinc-500">{ago(n.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
