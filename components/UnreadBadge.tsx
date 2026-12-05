"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CountBadge from "@/components/CountBadge";

/** Disparado na janela quando uma conversa é marcada como lida. */
export const CHAT_READ_EVENT = "chat:read";

/** Contador de mensagens não lidas (atualiza em tempo real). */
export default function UnreadBadge({ className = "" }: { className?: string }) {
  const [supabase] = useState(() => createClient());
  const [count, setCount] = useState(0);
  const pathname = usePathname();

  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.rpc("unread_total").then(({ data }) => alive && setCount((data as number) ?? 0));
    load();
    const channel = supabase
      .channel(`unread-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, load)
      .subscribe();
    window.addEventListener(CHAT_READ_EVENT, load);
    return () => {
      alive = false;
      supabase.removeChannel(channel);
      window.removeEventListener(CHAT_READ_EVENT, load);
    };
  }, [supabase, pathname]);

  return <CountBadge count={count} className={className} />;
}
