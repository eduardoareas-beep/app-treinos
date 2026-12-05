"use client";

import { useState } from "react";
import { useCopy } from "@/lib/useCopy";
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
import { whatsappUrl } from "@/lib/phone";
import { CHURN_INFO, type ChurnRisk, reengageMessage } from "@/lib/churn";
import { firstName } from "@/lib/text";

type Tab = "treinos" | "frequencia" | "evolucao" | "avaliacoes" | "anamnese";

// Ação sugerida por categoria de motivo de risco — não é 1 ação por motivo (ficaria repetitivo
// quando há vários motivos da mesma categoria), é 1 ação por categoria presente nos motivos.
function riskCategories(reasons: string[]) {
  return {
    inactivity: reasons.some((r) => /sem treinar|nunca treinou|não abre o app|frequência caiu/.test(r)),
    billing: reasons.some((r) => /mensalidade/.test(r)),
  };
}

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
  risk,
  heatmap,
  logs,
  days,
}: {
  adherence: Adherence;
  risk: ChurnRisk | null;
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
  // Abas já abertas continuam montadas (escondidas): o que foi salvo nelas não
  // volta ao estado do carregamento da página ao trocar de aba.
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set<Tab>(["treinos"]));
  const openTab = (t: Tab) => {
    setTab(t);
    setVisited((prev) => (prev.has(t) ? prev : new Set(prev).add(t)));
  };
  const { copied, copy } = useCopy();

  // Contato: chat interno quando a conta está vinculada; WhatsApp como alternativa quando não —
  // hoje o aluno mais sumido (sem conta vinculada) era o único sem nenhuma ação de contato.
  const contact = student.user_id
    ? { kind: "mensagem" as const, href: `/painel/mensagens?aluno=${student.id}` }
    : student.phone
      ? { kind: "whatsapp" as const, href: whatsappUrl(student.phone, reengageMessage(personalName, student.full_name)) }
      : null;

  const categories = risk ? riskCategories(risk.reasons) : null;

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
          {contact && (
            <a
              href={contact.href}
              target={contact.kind === "whatsapp" ? "_blank" : undefined}
              rel={contact.kind === "whatsapp" ? "noopener noreferrer" : undefined}
              className="btn-ghost ml-auto shrink-0"
            >
              <Chat width={16} height={16} />
              <span className="hidden sm:inline">{contact.kind === "whatsapp" ? "WhatsApp" : "Mensagem"}</span>
            </a>
          )}
        </div>

        {(student.email || student.phone) && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-zinc-400">
            {student.email && <span>{student.email}</span>}
            {student.phone && <span>{student.phone}</span>}
          </div>
        )}
      </div>

      {(initialWorkouts.length === 0 || !student.user_id) && (
        <section aria-labelledby="student-setup-title" className="card mt-4 border-brand-300/20 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-300">Próximos passos</p>
              <h2 id="student-setup-title" className="mt-1 font-semibold text-zinc-100">
                Vamos preparar a experiência de {firstName(student.full_name)}?
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Complete estas etapas para deixar o aluno pronto para começar.
              </p>
            </div>
            <span className="chip">{Number(initialWorkouts.length > 0) + Number(!!student.user_id)} de 2 concluídas</span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <a
              href="#student-workouts"
              className="flex items-center gap-3 rounded-xl border border-ink-700 p-3 transition-colors hover:border-brand-300/50 hover:bg-ink-850"
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${initialWorkouts.length > 0 ? "bg-brand-300/15 text-brand-300" : "bg-ink-800 text-zinc-300"}`}>
                {initialWorkouts.length > 0 ? "✓" : "1"}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-zinc-100">Criar a ficha de treino</span>
                <span className="block text-xs text-zinc-400">Use um modelo ou monte do zero</span>
              </span>
            </a>
            <a
              href="#student-invite"
              className="flex items-center gap-3 rounded-xl border border-ink-700 p-3 transition-colors hover:border-brand-300/50 hover:bg-ink-850"
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${student.user_id ? "bg-brand-300/15 text-brand-300" : "bg-ink-800 text-zinc-300"}`}>
                {student.user_id ? "✓" : "2"}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-zinc-100">Convidar o aluno</span>
                <span className="block text-xs text-zinc-400">Compartilhe o link de acesso</span>
              </span>
            </a>
          </div>
        </section>
      )}

      {risk && risk.level !== "baixo" && (
        <div
          className={`card mt-4 p-4 ${
            risk.level === "alto" ? "border-red-900/50 bg-red-950/10" : "border-amber-900/40 bg-amber-950/10"
          }`}
        >
          <p className={`font-semibold ${risk.level === "alto" ? "text-red-300" : "text-amber-200"}`}>
            {CHURN_INFO[risk.level].label} · {risk.score}
          </p>
          <ul className="mt-2 space-y-1 text-sm text-zinc-300">
            {risk.reasons.map((reason) => (
              <li key={reason}>· {reason}</li>
            ))}
          </ul>
          {(categories?.inactivity || categories?.billing) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.inactivity && contact && (
                <a
                  href={contact.href}
                  target={contact.kind === "whatsapp" ? "_blank" : undefined}
                  rel={contact.kind === "whatsapp" ? "noopener noreferrer" : undefined}
                  className="btn-ghost"
                >
                  {contact.kind === "whatsapp" ? "Chamar no WhatsApp" : "Mandar mensagem"}
                </a>
              )}
              {categories.billing && (
                <Link href="/painel/financeiro" className="btn-ghost">
                  Ver financeiro
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      <div id="student-invite" className="scroll-mt-6">
        <InviteCard student={student} personalName={personalName} invite={invite} />
      </div>

      {!student.user_id && (
      <div className="card mt-4 flex flex-col items-center gap-2 p-6 text-center">
        <p className="label">Código de convite</p>
        <p className="text-3xl font-extrabold tracking-widest text-brand-300">
          {student.invite_code}
        </p>
        <button type="button" onClick={() => copy(student.invite_code)} className="btn-ghost mt-2">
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
            onClick={() => openTab(t.id)}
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

      <div id="student-workouts" className="mt-4 scroll-mt-6">
        {visited.has("treinos") && (
          <div hidden={tab !== "treinos"}>
            <TreinosTab
              studentId={student.id}
              student={student}
              initialWorkouts={initialWorkouts}
            />
          </div>
        )}
        {visited.has("frequencia") && (
          <div hidden={tab !== "frequencia"}>
            <FrequenciaTab
              student={student}
              adherence={adherence}
              heatmap={heatmap}
              logs={logs}
              days={days}
            />
          </div>
        )}
        {visited.has("evolucao") && (
          <div hidden={tab !== "evolucao"}>
            <div className="space-y-4">
              <MuscleBalanceChart counts={groupCounts} forPersonal />
              <SuggestionStats logs={logs} />
              <ProgressoView series={series} />
            </div>
          </div>
        )}
        {visited.has("avaliacoes") && (
          <div hidden={tab !== "avaliacoes"}>
            <AvaliacoesTab
              studentId={student.id}
              personalId={personalId}
              student={student}
              initialAssessments={initialAssessments}
            />
          </div>
        )}
        {visited.has("anamnese") && (
          <div hidden={tab !== "anamnese"}>
            <AnamneseTab
              studentId={student.id}
              personalId={personalId}
              initialAnamnese={initialAnamnese}
            />
          </div>
        )}
      </div>
    </div>
  );
}
