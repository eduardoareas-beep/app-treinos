"use client";

import { useEffect, useState } from "react";
import { answerConfirm, subscribeConfirm, type ConfirmRequest } from "@/lib/confirmDialog";

// Montado uma vez em app/layout.tsx. confirmDialog(...) de qualquer componente
// abre este modal, sem precisar de provider por página (mesmo padrão do Toaster).
export default function ConfirmDialogHost() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  useEffect(() => subscribeConfirm(setRequest), []);

  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/60 sm:items-center"
      onClick={() => answerConfirm(request.id, false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="mx-auto w-full max-w-sm rounded-t-2xl border border-ink-700 bg-ink-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl sm:pb-5"
      >
        <p id="confirm-title" className="font-semibold text-zinc-100">
          {request.title}
        </p>
        {request.description && <p className="mt-1.5 text-sm text-zinc-400">{request.description}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => answerConfirm(request.id, true)}
            className={request.danger ? "btn bg-red-500 text-white hover:bg-red-400" : "btn-primary"}
          >
            {request.confirmLabel}
          </button>
          <button type="button" onClick={() => answerConfirm(request.id, false)} className="btn-ghost">
            {request.cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
