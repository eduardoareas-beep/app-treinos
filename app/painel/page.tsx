import Link from "next/link";
import { requirePersonal } from "@/lib/auth";
import { Users, List, Dumbbell, Plus, Chat } from "@/components/Icons";
import { sortByAttention, STATUS_INFO, type AdherenceStatus } from "@/lib/adherence";
import { loadChurn } from "@/lib/churn";
import { weeklyPortfolio } from "@/lib/charts";
import WeeklyAdherenceChart from "@/components/charts/WeeklyAdherenceChart";
import OnboardingChecklist from "@/components/OnboardingChecklist";
import { computeChecklist } from "@/lib/onboarding";
import { firstName as firstNameOf } from "@/lib/text";

export default async function PainelPage() {
  const { supabase, profile, user } = await requirePersonal();

  const [{ count: studentsCount }, { count: exercisesCount }, { count: workoutsCount }, { students, adherence, workouts, schedule, logs, risk }, { count: invitesCount }, { count: finishedCount }, { count: pushCount }] =
    await Promise.all([
      supabase
        .from("students")
        .select("*", { count: "exact", head: true })
        .eq("personal_id", user.id),
      supabase
        .from("exercises")
        .select("*", { count: "exact", head: true })
        .eq("personal_id", user.id),
      supabase
        .from("workouts")
        .select("*", { count: "exact", head: true })
        .eq("personal_id", user.id),
      loadChurn(supabase, user.id),
      supabase.from("student_invites").select("*", { count: "exact", head: true }).eq("personal_id", user.id),
      supabase
        .from("session_logs")
        .select("id, students!inner(personal_id)", { count: "exact", head: true })
        .eq("students.personal_id", user.id),
      supabase.from("push_subscriptions").select("*", { count: "exact", head: true }).eq("user_id", user.id),
    ]);

  const checklist = computeChecklist({
    students: studentsCount ?? 0,
    workouts: workoutsCount ?? 0,
    invited: (invitesCount ?? 0) > 0 || students.some((s) => !!s.user_id),
    finishedSessions: finishedCount ?? 0,
    pushSubscribed: (pushCount ?? 0) > 0,
    dismissedAt: profile?.onboarding_dismissed_at ?? null,
    firstStudentId: [...students].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.id ?? null,
  });

  const counts: Record<AdherenceStatus, number> = {
    em_dia: 0,
    atencao: 0,
    em_risco: 0,
    sumido: 0,
    sem_ficha: 0,
    nao_vinculado: 0,
  };
  adherence.forEach((a) => counts[a.status]++);
  const attention = Array.from(adherence.values())
    .filter((a) => a.status === "sumido" || a.status === "em_risco" || a.status === "atencao")
    .sort(sortByAttention)
    .slice(0, 8);
  const nameOf = new Map(students.map((s) => [s.id, s.full_name]));
  const atRisk = Array.from(risk.values())
    .filter((r) => r.level === "alto")
    .sort((a, b) => b.score - a.score);
  const portfolio = weeklyPortfolio(students, workouts, schedule, logs);
  const eligibleNow = portfolio[portfolio.length - 1]?.total ?? 0;

  const firstName = firstNameOf(profile?.full_name) || "Personal";

  const stats = [
    { label: "Alunos", value: studentsCount ?? 0, Icon: Users },
    { label: "Exercícios", value: exercisesCount ?? 0, Icon: List },
    { label: "Fichas", value: workoutsCount ?? 0, Icon: Dumbbell },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">
        Olá, {firstName} <span className="text-brand-300">👋</span>
      </h1>
      <p className="mt-1 text-sm text-zinc-400">
        Aqui está um resumo da sua operação.
      </p>

      {!checklist.hidden && (
        <OnboardingChecklist personalId={user.id} checklist={checklist} canCreateSample={(studentsCount ?? 0) === 0} />
      )}

      <div className={`card mt-6 p-5 ${atRisk.length > 0 ? "border-red-900/60" : ""}`}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold">
            {atRisk.length === 0
              ? "Nenhum aluno em risco alto"
              : `${atRisk.length} aluno${atRisk.length === 1 ? "" : "s"} em risco esta semana`}
          </p>
          {atRisk.length > 0 && (
            <Link href="/painel/alunos?risco=alto" className="shrink-0 text-xs text-brand-300 hover:underline">
              Ver todos
            </Link>
          )}
        </div>
        <p className="text-xs text-zinc-500">
          Frequência, esforço, mensalidade e uso do app · score de 0 a 100
        </p>
        {atRisk.length > 0 && (
          <ul className="mt-3 divide-y divide-ink-700">
            {atRisk.slice(0, 5).map((r) => (
              <li key={r.student_id} className="flex items-center gap-3 py-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-500/15 text-xs font-bold text-red-300">
                  {r.score}
                </span>
                <Link href={`/painel/alunos/${r.student_id}`} className="min-w-0 flex-1 hover:text-brand-300">
                  <p className="truncate text-sm font-semibold">{nameOf.get(r.student_id)}</p>
                  <p className="truncate text-xs text-zinc-400">{r.reasons.slice(0, 2).join(" · ")}</p>
                </Link>
                <Link
                  href={`/painel/mensagens?aluno=${r.student_id}`}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-brand-300"
                  aria-label="Mandar mensagem"
                >
                  <Chat width={16} height={16} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {stats.map(({ label, value, Icon }) => (
          <div key={label} className="card p-4">
            <Icon width={20} height={20} className="text-brand-300" />
            <p className="mt-3 text-2xl font-bold">{value}</p>
            <p className="text-xs text-zinc-400">{label}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-400">
        Adesão (últimos 30 dias)
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["em_dia", "atencao", "em_risco", "sumido"] as AdherenceStatus[]).map((st) => (
          <Link
            key={st}
            href={`/painel/alunos?status=${st}`}
            className="card p-4 hover:border-brand-300/60"
          >
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS_INFO[st].color}`} />
            <p className="mt-2 text-2xl font-bold">{counts[st]}</p>
            <p className="text-xs text-zinc-400">{STATUS_INFO[st].label}</p>
          </Link>
        ))}
      </div>

      <div className="card mt-4 p-5">
        <p className="font-semibold">Adesão por semana</p>
        <p className="text-xs text-zinc-500">Últimas 12 semanas · alunos vinculados com ficha ativa</p>
        {eligibleNow < 2 ? (
          <p className="mt-3 text-sm text-zinc-400">
            O gráfico aparece quando você tiver alunos com ficha ativa.
          </p>
        ) : (
          <div className="mt-3">
            <WeeklyAdherenceChart weeks={portfolio} />
          </div>
        )}
      </div>

      <div className="card mt-4 p-5">
        <p className="font-semibold">Precisa de atenção</p>
        {attention.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-400">
            Ninguém sumido ou em risco. 💪
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-700">
            {attention.map((a) => (
              <li key={a.student_id} className="flex items-center gap-3 py-2.5">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_INFO[a.status].color}`} />
                <Link
                  href={`/painel/alunos/${a.student_id}`}
                  className="min-w-0 flex-1 hover:text-brand-300"
                >
                  <p className="truncate text-sm font-semibold">{nameOf.get(a.student_id)}</p>
                  <p className="text-xs text-zinc-400">
                    {STATUS_INFO[a.status].label} ·{" "}
                    {a.daysSince == null ? "nunca treinou" : `último treino há ${a.daysSince} dia${a.daysSince === 1 ? "" : "s"}`}
                    {a.rate != null ? ` · ${Math.round(a.rate * 100)}%` : ""}
                  </p>
                </Link>
                <Link
                  href={`/painel/mensagens?aluno=${a.student_id}`}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-brand-300"
                  aria-label="Mandar mensagem"
                >
                  <Chat width={16} height={16} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/painel/alunos"
          className="card group flex items-center gap-4 p-5 hover:border-brand-300/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-300/10 text-brand-300">
            <Plus width={20} height={20} />
          </span>
          <div>
            <p className="font-semibold">Adicionar cliente</p>
            <p className="text-sm text-zinc-400">
              Cadastre um novo aluno e gere o código de convite.
            </p>
          </div>
        </Link>

        <Link
          href="/painel/exercicios"
          className="card group flex items-center gap-4 p-5 hover:border-brand-300/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-300/10 text-brand-300">
            <List width={20} height={20} />
          </span>
          <div>
            <p className="font-semibold">Biblioteca de exercícios</p>
            <p className="text-sm text-zinc-400">
              Monte seu catálogo para usar nas fichas.
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}
