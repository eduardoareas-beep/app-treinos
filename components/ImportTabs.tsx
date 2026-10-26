"use client";

import { useState } from "react";
import ImportAlunos, { type RecentBatch } from "@/components/ImportAlunos";
import ImportClient from "@/components/ai/ImportClient";
import type { ExistingStudent } from "@/lib/importAlunos";

type Tab = "alunos" | "fichas";

/** /painel/importar: abas Alunos (planilha) e Fichas (IA, já existente). */
export default function ImportTabs({
  personalId,
  personalName,
  students,
  recent,
  initialTab,
}: {
  personalId: string;
  personalName: string | null;
  students: ExistingStudent[];
  recent: RecentBatch[];
  initialTab: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-ink-700 bg-ink-900 p-1">
        {(
          [
            ["alunos", "Alunos"],
            ["fichas", "Fichas"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
              tab === id ? "bg-brand-300 text-on-brand" : "text-zinc-400 hover:bg-ink-800 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "alunos" ? (
        <ImportAlunos personalId={personalId} personalName={personalName} existing={students} recent={recent} />
      ) : (
        <ImportClient
          personalId={personalId}
          students={students.map((s) => ({ id: s.id, full_name: s.full_name }))}
        />
      )}
    </div>
  );
}
