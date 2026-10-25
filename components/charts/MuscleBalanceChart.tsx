"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BALANCE_MIN_SETS, makeGroupResolver, muscleBalance, type GroupSource } from "@/lib/charts";
import type { SessionSet } from "@/lib/types";

const PERIODS = [
  { weeks: 4, label: "4 semanas" },
  { weeks: 12, label: "12 semanas" },
];

// Séries feitas por grupo muscular, com a marca do período anterior e os pares
// antagonistas. Alertas e a nota de "Outros" só aparecem para o personal.
export default function MuscleBalanceChart({
  sets,
  groups,
  forPersonal = false,
}: {
  sets: SessionSet[];
  groups: GroupSource;
  forPersonal?: boolean;
}) {
  const [weeks, setWeeks] = useState(4);
  const groupOf = useMemo(() => makeGroupResolver(groups), [groups]);
  const data = useMemo(() => muscleBalance(sets, groupOf, undefined, weeks * 7), [sets, groupOf, weeks]);
  const max = Math.max(1, ...data.groups.map((g) => Math.max(g.sets, g.prev)));

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Grupos musculares</p>
          <p className="text-xs text-zinc-500">Séries feitas · marca = {weeks} semanas anteriores</p>
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p.weeks}
              type="button"
              onClick={() => setWeeks(p.weeks)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                weeks === p.weeks ? "bg-brand-300 text-ink-950" : "text-zinc-400 hover:bg-ink-800"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {data.total < BALANCE_MIN_SETS ? (
        <p className="mt-4 text-sm text-zinc-400">Registre mais treinos para ver o equilíbrio muscular.</p>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {data.groups.map((g) => (
              <li key={g.group} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
                <span className="truncate text-zinc-300">{g.group}</span>
                <span className="relative h-3 rounded bg-ink-800">
                  <span
                    className={`absolute inset-y-0 left-0 rounded ${g.group === "Outros" ? "bg-zinc-500" : "bg-brand-300"}`}
                    style={{ width: `${(g.sets / max) * 100}%` }}
                  />
                  {g.prev > 0 && (
                    <span
                      className="absolute -inset-y-0.5 w-0.5 rounded bg-zinc-100"
                      style={{ left: `calc(${(g.prev / max) * 100}% - 1px)` }}
                      title={`Período anterior: ${g.prev}`}
                    />
                  )}
                </span>
                <span className="text-right font-semibold tabular-nums">{g.sets}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 space-y-3">
            {data.pairs.map((p) => {
              const sum = p.leftSets + p.rightSets;
              const leftPct = sum ? (p.leftSets / sum) * 100 : 50;
              return (
                <div key={p.left}>
                  <div className="flex justify-between text-xs text-zinc-400">
                    <span>
                      {p.left} <span className="font-semibold text-zinc-200">{p.leftSets}</span>
                    </span>
                    <span>
                      <span className="font-semibold text-zinc-200">{p.rightSets}</span> {p.right}
                    </span>
                  </div>
                  <div className="mt-1 flex h-2 overflow-hidden rounded bg-ink-800">
                    {sum > 0 && (
                      <>
                        <span className="h-full bg-brand-300" style={{ width: `${leftPct}%` }} />
                        <span className="h-full flex-1 bg-sky-400" />
                      </>
                    )}
                  </div>
                  {forPersonal && p.alert && <p className="mt-1 text-xs text-amber-300">⚠ {p.alert}</p>}
                </div>
              );
            })}
          </div>

          {forPersonal && data.othersPct > 20 && (
            <p className="mt-4 text-xs text-zinc-400">
              {data.othersPct}% das séries estão sem grupo muscular.{" "}
              <Link href="/painel/exercicios" className="text-brand-300 hover:underline">
                Ajuste na biblioteca de exercícios
              </Link>
              .
            </p>
          )}
        </>
      )}
    </div>
  );
}
