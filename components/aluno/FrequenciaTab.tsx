"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatShort, WEEKDAYS_SHORT, startOfDay } from "@/lib/dates";
import { buildSeries, formatSets } from "@/lib/progress";
import { STATUS_INFO, withWeeklyTarget, type Adherence, type DayState } from "@/lib/adherence";
import { addDays, todayISO } from "@/lib/dates";
import { SWAP_REASON_LABEL, summarizeSwaps } from "@/lib/swap";
import type { SwapReason } from "@/lib/types";
import type { SessionLog, SessionSet, Student, WorkoutDay } from "@/lib/types";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/errorMessage";
import { dayTitle } from "@/lib/schedule";
import { formatDateBR } from "@/lib/format";

const STATE_STYLE: Record<DayState, string> = {
  done: "bg-brand-300",
  extra: "bg-sky-400",
  missed: "bg-red-500/80",
  planned: "border border-brand-300/60 bg-transparent",
  rest: "bg-ink-800",
};

const STATE_LABEL: Record<DayState, string> = {
  done: "Feito",
  extra: "Extra",
  missed: "Perdido",
  planned: "Planejado",
  rest: "Descanso",
};

export default function FrequenciaTab({
  student,
  adherence: initialAdherence,
  heatmap,
  logs,
  days,
}: {
  student: Student;
  adherence: Adherence;
  heatmap: { date: string; state: DayState; future: boolean }[];
  logs: SessionLog[];
  days: WorkoutDay[];
}) {
  const [target, setTarget] = useState<number | null>(student.weekly_target);
  // Meta trocada: taxa e status recalculados aqui (mesma regra do servidor), sem recarregar a página do aluno
  const adherence = withWeeklyTarget(initialAdherence, student, target);
  const [open, setOpen] = useState<string | null>(null);
  // Séries de cada treino buscadas só quando o personal abre o treino
  const [sessionSets, setSessionSets] = useState<Record<string, SessionSet[]>>({});

  useEffect(() => {
    if (!open || sessionSets[open]) return;
    createClient()
      .from("session_sets")
      .select("*")
      .eq("session_id", open)
      .then(({ data, error }) => {
        // Falha não vira "sem séries" no cache: abrir de novo tenta outra vez
        if (error) return toast.error(friendlyError(error));
        setSessionSets((prev) => ({ ...prev, [open]: (data ?? []) as SessionSet[] }));
      });
  }, [open, sessionSets]);
  const dayById = new Map(days.map((d) => [d.id, d]));

  async function saveTarget(value: number | null) {
    const previous = target;
    setTarget(value);
    const { error } = await createClient()
      .from("students")
      .update({ weekly_target: value })
      .eq("id", student.id);
    if (error) {
      toast.error(friendlyError(error));
      setTarget(previous);
    }
  }

  // Colunas = semanas, linhas = dias da semana
  const weeks: (typeof heatmap)[] = [];
  for (let i = 0; i < heatmap.length; i += 7) weeks.push(heatmap.slice(i, i + 7));

  const recent = [...logs].sort((a, b) => b.completed_at.localeCompare(a.completed_at)).slice(0, 20);

  // Trocas de exercício feitas pelo aluno (docs/specs-troca-exercicio.md, item 5)
  const since30 = startOfDay(addDays(todayISO(), -30));
  const swaps30 = summarizeSwaps(logs.filter((l) => l.completed_at >= since30).flatMap((l) => l.detail ?? []));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs text-zinc-400">Status</p>
          <p className="mt-1 flex items-center gap-2 font-bold">
            <span className={`h-2.5 w-2.5 rounded-full ${STATUS_INFO[adherence.status].color}`} />
            {STATUS_INFO[adherence.status].label}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-zinc-400">Adesão 30d</p>
          <p className="mt-1 text-xl font-bold">
            {adherence.rate == null ? "—" : `${Math.round(adherence.rate * 100)}%`}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-zinc-400">Treinos 7d / 30d</p>
          <p className="mt-1 text-xl font-bold">
            {adherence.done7} / {adherence.done30}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-zinc-400">
            {adherence.usesCalendar ? "Perdidos 30d" : "Último treino"}
          </p>
          <p className="mt-1 text-xl font-bold">
            {adherence.usesCalendar
              ? adherence.missed30
              : adherence.daysSince == null
                ? "—"
                : `há ${adherence.daysSince}d`}
          </p>
        </div>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Últimas 12 semanas</p>
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            Meta semanal
            <select
              className="input w-auto py-1 text-xs"
              value={target ?? ""}
              onChange={(e) => saveTarget(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Padrão (3x)</option>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n}x
                </option>
              ))}
            </select>
          </label>
        </div>
        {adherence.usesCalendar ? (
          <p className="mt-1 text-xs text-zinc-500">Adesão calculada pelos dias fixos da ficha.</p>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">
            Ficha sem dias fixos: adesão = treinos feitos ÷ meta semanal.
          </p>
        )}

        <div className="mt-4 flex gap-3 overflow-x-auto">
          <div className="grid shrink-0 grid-rows-7 gap-1 text-[10px] text-zinc-500">
            {WEEKDAYS_SHORT.map((d) => (
              <span key={d} className="flex h-4 items-center">
                {d}
              </span>
            ))}
          </div>
          <div className="flex gap-1">
            {weeks.map((week, i) => (
              <div key={i} className="grid grid-rows-7 gap-1">
                {week.map((cell) => (
                  <span
                    key={cell.date}
                    title={`${formatShort(cell.date)} · ${STATE_LABEL[cell.state]}`}
                    className={`h-4 w-4 rounded ${STATE_STYLE[cell.state]} ${
                      cell.future && cell.state === "rest" ? "opacity-30" : ""
                    }`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-400">
          {(Object.keys(STATE_LABEL) as DayState[]).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded ${STATE_STYLE[st]}`} />
              {STATE_LABEL[st]}
            </span>
          ))}
        </div>
      </div>

      {swaps30.length > 0 && (
        <div className="card p-4">
          <p className="font-semibold">Trocas nos últimos 30 dias</p>
          <p className="text-xs text-zinc-500">Exercícios da ficha que o aluno trocou durante o treino</p>
          <ul className="mt-2 divide-y divide-ink-700">
            {swaps30.map((s) => (
              <li key={s.original} className="py-2 text-sm">
                <p>
                  <span className="font-semibold text-zinc-100">{s.original}</span>{" "}
                  <span className="text-zinc-400">trocado {s.count}×</span>
                </p>
                <p className="text-xs text-zinc-400">
                  {(Object.entries(s.reasons) as [SwapReason, number][])
                    .map(([r, n]) => (
                      <span key={r} className={r === "desconforto" ? "text-red-300" : ""}>
                        {SWAP_REASON_LABEL[r].toLowerCase()} {n}×
                      </span>
                    ))
                    .reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " · ", el] : [el]), [])}
                  {" → "}
                  {s.to.join(", ")}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card p-4">
        <p className="font-semibold">Últimos treinos</p>
        {recent.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-400">Nenhum treino concluído ainda.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ink-700">
            {recent.map((log) => {
              const day = log.day_id ? dayById.get(log.day_id) : undefined;
              const done = (log.detail ?? []).reduce((s, d) => s + d.sets_done, 0);
              const total = (log.detail ?? []).reduce((s, d) => s + d.sets_total, 0);
              const minutes = log.started_at
                ? Math.round(
                    (new Date(log.completed_at).getTime() - new Date(log.started_at).getTime()) / 60000,
                  )
                : null;
              const series = open === log.id ? buildSeries(sessionSets[log.id] ?? []) : [];
              // Resultados de blocos com timer (Tabata, AMRAP, corrida...)
              const blocks = (log.detail ?? []).filter((d) => d.kind && d.kind !== "strength" && d.result);
              const swapped = (log.detail ?? []).filter((d) => d.swapped_from);
              return (
                <li key={log.id} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => setOpen(open === log.id ? null : log.id)}
                    className="flex w-full items-center gap-3 text-left"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-300/15 text-sm font-bold text-brand-300">
                      {day?.label ?? "?"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {day ? dayTitle(day) : "Treino"}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {formatDateBR(log.completed_at)} · {done}/{total} {(log.detail ?? []).some((d) => d.kind && d.kind !== "strength") ? "etapas" : "séries"}
                        {minutes != null && minutes > 0 ? ` · ${minutes} min` : ""}
                        {log.scheduled_date == null && adherence.usesCalendar ? " · extra" : ""}
                        {log.rpe != null && (
                          <span className={log.rpe >= 9 ? "text-red-400" : log.rpe >= 7 ? "text-orange-300" : ""}>
                            {` · esforço ${log.rpe}/10`}
                          </span>
                        )}
                        {swapped.length > 0 && (
                          <span className={swapped.some((d) => d.swap_reason === "desconforto") ? "text-red-300" : ""}>
                            {` · ${swapped.length} troca${swapped.length === 1 ? "" : "s"}`}
                          </span>
                        )}
                      </p>
                    </div>
                  </button>
                  {open === log.id && (
                    <div className="mt-2 space-y-1 pl-12 text-xs text-zinc-400">
                      {!sessionSets[log.id] && <p>Carregando…</p>}
                      {sessionSets[log.id] && series.length === 0 && blocks.length === 0 && <p>Sem séries registradas.</p>}
                      {swapped.map((d) => (
                        <p key={`swap-${d.item_id}`} className={d.swap_reason === "desconforto" ? "text-red-300" : ""}>
                          ⇄ {d.swapped_from} → <span className="text-zinc-200">{d.name}</span>
                          {d.swap_reason ? ` (${SWAP_REASON_LABEL[d.swap_reason].toLowerCase()})` : ""}
                        </p>
                      ))}
                      {blocks.map((b) => (
                        <p key={b.item_id}>
                          <span className="text-zinc-200">{b.name}:</span> {b.result}
                        </p>
                      ))}
                      {series.map((s) => (
                        <p key={s.key}>
                          <span className="text-zinc-200">{s.name}:</span> {formatSets(s.points[0].sets)}
                        </p>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
