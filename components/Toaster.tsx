"use client";

import { useEffect, useState } from "react";
import { subscribeToasts, toast, type ToastItem } from "@/lib/toast";
import { Check, Close } from "@/components/Icons";

// Montado uma vez em app/layout.tsx. toast.success()/toast.error() de qualquer
// componente aparecem aqui, sem precisar de provider por página.
export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setItems), []);

  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6">
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className={`card pointer-events-auto flex w-full max-w-sm items-start gap-2.5 p-3.5 shadow-lg ${
            item.kind === "error" ? "border-red-900/50 bg-red-950/40" : "border-ink-700 bg-ink-900"
          }`}
        >
          <span
            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
              item.kind === "error" ? "bg-red-500/20 text-red-300" : "bg-brand-300/20 text-brand-300"
            }`}
          >
            {item.kind === "error" ? <Close width={12} height={12} /> : <Check width={12} height={12} />}
          </span>
          <p className="flex-1 text-sm text-zinc-100">{item.message}</p>
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action!.onClick();
                toast.dismiss(item.id);
              }}
              className="shrink-0 text-sm font-semibold text-brand-300 hover:text-brand-200"
            >
              {item.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
