"use client";

import { useCopy } from "@/lib/useCopy";

export default function CopyText({ text, label }: { text: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      className="btn-ghost px-3 py-2 text-xs"
      onClick={async () => {
        if (!(await copy(text))) window.prompt(label, text);
      }}
    >
      {copied ? "Copiado" : label}
    </button>
  );
}
