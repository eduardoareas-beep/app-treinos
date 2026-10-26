"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  Anamnese,
  Assessment,
  SessionLog,
  Student,
  Workout,
  WorkoutDay,
} from "@/lib/types";
import { Copy, Check, ChevronLeft, Chat } from "@/components/Icons";
import FrequenciaTab from "@/components/aluno/FrequenciaTab";
import ProgressoView from "@/components/ProgressoView";
import MuscleBalanceChart from "@/components/charts/MuscleBalanceChart";
import SuggestionStats from "@/components/aluno/SuggestionStats";
import type { GroupDayCount } from "@/lib/charts";
import type { ExerciseSeries } from "@/lib/progress";
import type { Adherence, DayState } from "@/lib/adherence";
import TreinosTab from "@/components/aluno/TreinosTab";
import AvaliacoesTab from "@/components/aluno/AvaliacoesTab";
import AnamneseTab from "@/components/aluno/AnamneseTab";
import InviteCard, { type InviteInfo } from "@/components/InviteCard";

type Tab = "treinos" | "frequencia" | "evolucao" | "avaliacoes" | "anamnese";

export default function AlunoDetail({
  personalId,
  series,
  groupCounts,
  student,
  personalName,
  invite,
  initialWorkouts,
  initialAssessments,
  initialAnamnese,
  adherence,
  heatmap,
  logs,
  days,
}: {
  adherence: Adherence;
  heatmap: { date: string; state: DayState; future: boolean }[];
  logs: SessionLog[];
  days: WorkoutDay[];
  personalId: string;
  series: ExerciseSeries[]; // evolução por exercício, calculada no servidor
  groupCounts: GroupDayCount[]; // séries por dia e grupo muscular
  student: Student;
  personalName: string | null;
  invite: InviteInfo | null;
  initialWorkouts: Workout[];
  initialAssessments: Assessment[];
  initialAnamnese: Anamnese | null;
}) {
  const [tab, setTab] = useState<Tab>("treinos");
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(student.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard pode não estar disponível — ignora silenciosamente
    }
  }

  return (
    <div>
      <Link
        href="/painel/alunos"
        className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
      >
        <ChevronLeft width={16} height={16} />
        Alunos
      </Link>

      <div className="card mt-4 p-5">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-300/15 text-xl font-bold text-brand-300">
            {student.full_name.charAt(0).toUpperCase()}
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              {student.full_name}
            </h1>
            <p className="text-sm text-zinc-400">
              {student.goal || "Sem objetivo definido"}
            </p>
          </div>
          {student.user_id && (
            <Link
              href={`/painel/mensagens?aluno=${student.id}`}
              className="btn-ghost ml-auto shrink-0"
            >
              <Chat width={16} height={16} />
              <span className="hidden sm:inline">Mensagem</span>
            </Link>
          )}
        </div>

        {(student.email || student.phone) && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-zinc-400">
            {student.email && <span>{student.email}</span>}
            {student.phone && <span>{student.phone}</span>}
          </div>
        )}
      </div>

      <InviteCard student={student} personalName={personalName} invite={invite} />

      {!student.user_id && (
      <div className="card mt-4 flex flex-col items-center gap-2 p-6 text-center">
        <p className="label">Código de convite</p>
        <p className="text-3xl font-extrabold tracking-widest text-brand-300">
          {student.invite_code}
        </p>
        <button type="button" onClick={copyCode} className="btn-ghost mt-2">
          {copied ? (
            <>
              <Check width={16} height={16} />
              Copiado
            </>
          ) : (
            <>
              <Copy width={16} height={16} />
              Copiar
            </>
          )}
        </button>
        <p className="mt-2 max-w-sm text-xs text-zinc-500">
          O cliente cria a conta em &ldquo;Sou aluno&rdquo; e informa este
          código para vincular o acesso.
        </p>
      </div>
      )}

      <div className="mt-6 flex gap-1 overflow-x-auto rounded-xl border border-ink-700 bg-ink-900 p-1">
        {(
          [
            { id: "treinos", label: "Treinos" },
            { id: "frequencia", label: "Frequência" },
            { id: "evolucao", label: "Evolução" },
            { id: "avaliacoes", label: "Avaliações" },
            { id: "anamnese", label: "Anamnese" },
          ] as { id: Tab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              tab === t.id
                ? "bg-brand-300 text-on-brand"
                : "text-zinc-400 hover:bg-ink-800 hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "treinos" && (
          <TreinosTab
            studentId={student.id}
            personalId={personalId}
            student={student}
            initialWorkouts={initialWorkouts}
          />
        )}
        {tab === "frequencia" && (
          <FrequenciaTab
            student={student}
            adherence={adherence}
            heatmap={heatmap}
            logs={logs}
            days={days}
          />
        )}
        {tab === "evolucao" && (
          <div className="space-y-4">
            <MuscleBalanceChart counts={groupCounts} forPersonal />
            <SuggestionStats logs={logs} />
            <ProgressoView series={series} />
          </div>
        )}
        {tab === "avaliacoes" && (
          <AvaliacoesTab
            studentId={student.id}
            personalId={personalId}
            student={student}
            initialAssessments={initialAssessments}
          />
        )}
        {tab === "anamnese" && (
          <AnamneseTab
            studentId={student.id}
            personalId={personalId}
            initialAnamnese={initialAnamnese}
          />
        )}
      </div>
    </div>
  );
}
