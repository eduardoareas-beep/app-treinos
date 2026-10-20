"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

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
    window.addEventListener("chat:read", load);
    return () => {
      alive = false;
      supabase.removeChannel(channel);
      window.removeEventListener("chat:read", load);
    };
  }, [supabase, pathname]);

  if (count === 0) return null;
  return (
    <span
      className={`grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
