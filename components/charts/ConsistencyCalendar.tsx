"use client";

import { useEffect, useRef, useState } from "react";
import { formatShort } from "@/lib/dates";
import type { DayState } from "@/lib/adherence";
import type { Streak } from "@/lib/charts";

// Mesmas cores do heatmap da aba Frequência do personal.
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

const ROWS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// Sequência de semanas na meta + calendário de 26 semanas (segunda → domingo).
export default function ConsistencyCalendar({
  cells,
  trained,
  streak,
  targetIsDefault,
}: {
  cells: { date: string; state: DayState; future: boolean }[];
  trained: Record<string, string>; // data → "Treino B"
  streak: Streak;
  targetIsDefault: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);

  // Começa mostrando a semana atual (fim da rolagem)
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, []);

  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const anyTraining = cells.some((c) => c.state === "done" || c.state === "extra");
  const sel = cells.find((c) => c.date === selected);
  const { thisWeek } = streak;
  const weekPct = Math.min(100, Math.round((thisWeek.done / Math.max(1, thisWeek.goal)) * 100));

  return (
    <div className="card space-y-4 p-4">
      <div>
        {streak.current > 0 ? (
          <p className="text-lg font-bold">
            🔥 {streak.current} semana{streak.current === 1 ? "" : "s"} seguida{streak.current === 1 ? "" : "s"} na meta
          </p>
        ) : anyTraining ? (
          // Sequência zerada depois de já ter treinado: reforçar que dá pra
          // recomeçar hoje em vez de só marcar a falha (ver critique de usabilidade).
          <p className="text-lg font-bold">💪 Toda sequência começa de novo — bora hoje?</p>
        ) : (
          <p className="text-lg font-bold">🔥 0 semanas seguidas na meta</p>
        )}
        {streak.best > 0 && <p className="text-xs text-zinc-400">Melhor sequência: {streak.best}</p>}
        <div className="mt-3 flex items-center justify-between text-xs text-zinc-400">
          <span>
            {thisWeek.done} de {thisWeek.goal} treinos esta semana
          </span>
          {thisWeek.done >= thisWeek.goal && <span className="font-semibold text-brand-300">Meta batida ✓</span>}
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full rounded-full bg-brand-300" style={{ width: `${weekPct}%` }} />
        </div>
        {thisWeek.fromPlan ? (
          <p className="mt-2 text-xs text-zinc-500">Meta da semana: os treinos marcados na sua ficha.</p>
        ) : (
          targetIsDefault && (
            <p className="mt-2 text-xs text-zinc-500">Meta: 3 treinos por semana (seu personal pode ajustar).</p>
          )
        )}
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">Últimos 6 meses</p>
        {!anyTraining && <p className="mb-2 text-xs text-zinc-400">Seu primeiro treino aparece aqui.</p>}
        <div className="flex gap-2">
          <div className="grid shrink-0 grid-rows-7 gap-1 text-[10px] text-zinc-500">
            {ROWS.map((d) => (
              <span key={d} className="flex h-3.5 items-center">
                {d}
              </span>
            ))}
          </div>
          <div ref={scroller} className="flex gap-1 overflow-x-auto pb-1">
            {weeks.map((week, i) => (
              <div key={i} className="grid shrink-0 grid-rows-7 gap-1">
                {week.map((c) => (
                  <button
                    key={c.date}
                    type="button"
                    onClick={() => setSelected(c.date === selected ? null : c.date)}
                    aria-label={`${formatShort(c.date)} · ${STATE_LABEL[c.state]}`}
                    className={`h-3.5 w-3.5 rounded-sm ${STATE_STYLE[c.state]} ${
                      c.future && c.state === "rest" ? "opacity-30" : ""
                    } ${c.date === selected ? "ring-2 ring-zinc-100" : ""}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        {sel && (
          <p className="mt-2 text-xs text-zinc-300">
            {WEEKDAY[new Date(`${sel.date}T12:00:00Z`).getUTCDay()]}, {formatShort(sel.date)} ·{" "}
            {trained[sel.date] ?? STATE_LABEL[sel.state]}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-400">
          {(Object.keys(STATE_LABEL) as DayState[]).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded-sm ${STATE_STYLE[st]}`} />
              {STATE_LABEL[st]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
