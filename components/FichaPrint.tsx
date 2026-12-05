"use client";

import Link from "next/link";
import type { Student, Workout, WorkoutDay, WorkoutItem } from "@/lib/types";
import { ChevronLeft, Print } from "@/components/Icons";
import { KIND_LABEL, describeBlock, isBlock } from "@/lib/blocks";
import { formatDateBR } from "@/lib/format";
import { todayISO } from "@/lib/dates";

/**
 * FichaPrint — versão "folha de papel" da ficha de treino, pensada para
 * impressão/exportação em PDF via window.print() (sem geração no servidor).
 */
export default function FichaPrint({
  workout,
  student,
  days,
  items,
  personalName,
}: {
  workout: Workout;
  student: Student;
  days: WorkoutDay[];
  items: WorkoutItem[];
  personalName: string;
}) {
  const today = formatDateBR(todayISO());
  const sortedDays = days.slice().sort((a, b) => a.order_index - b.order_index);

  return (
    <div>
      <div className="no-print flex items-center justify-between">
        <Link
          href={`/painel/alunos/${student.id}/ficha/${workout.id}`}
          className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
        >
          <ChevronLeft width={16} height={16} />
          Voltar à ficha
        </Link>

        <button type="button" onClick={() => window.print()} className="btn-primary">
          <Print width={18} height={18} />
          Imprimir / Salvar PDF
        </button>
      </div>

      <div data-tema="papel" className="mx-auto mt-4 max-w-3xl rounded-2xl bg-white p-8 text-zinc-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
          <div>
            <p className="text-lg font-bold tracking-tight">
              Treino<span className="text-lime-600">.</span>
            </p>
            <p className="text-sm text-zinc-500">Personal: {personalName}</p>
          </div>
          <p className="text-sm text-zinc-500">{today}</p>
        </div>

        <div className="mt-5">
          <h1 className="text-2xl font-bold tracking-tight">{workout.name}</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Aluno(a): <span className="font-semibold">{student.full_name}</span>
          </p>
          {workout.goal && <p className="mt-0.5 text-sm text-zinc-600">{workout.goal}</p>}
        </div>

        <div className="mt-6 space-y-6">
          {sortedDays.map((day) => {
            const dayItems = items
              .filter((i) => i.day_id === day.id)
              .sort((a, b) => a.order_index - b.order_index);

            return (
              <div key={day.id}>
                <div className="rounded-lg bg-lime-100 px-3 py-2 font-semibold text-lime-900">
                  Treino {day.label}
                  {day.title ? ` — ${day.title}` : ""}
                </div>

                <table className="mt-2 w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-300 text-left text-zinc-500">
                      <th className="py-1.5 pr-2 font-medium">Exercício</th>
                      <th className="py-1.5 pr-2 font-medium">Séries</th>
                      <th className="py-1.5 pr-2 font-medium">Reps</th>
                      <th className="py-1.5 pr-2 font-medium">Carga</th>
                      <th className="py-1.5 pr-2 font-medium">Descanso</th>
                      <th className="py-1.5 pr-2 font-medium">Obs.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dayItems.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-2 text-zinc-500">
                          Sem exercícios.
                        </td>
                      </tr>
                    )}
                    {dayItems.map((item) =>
                      isBlock(item) ? (
                        <tr key={item.id} className="border-b border-zinc-100">
                          <td className="py-1.5 pr-2">
                            {item.name} <span className="text-zinc-500">({KIND_LABEL[item.kind]})</span>
                          </td>
                          <td colSpan={4} className="py-1.5 pr-2">
                            {describeBlock(item.kind, item.config ?? {})}
                          </td>
                          <td className="py-1.5 pr-2">{item.notes ?? "—"}</td>
                        </tr>
                      ) : (
                      <tr key={item.id} className="border-b border-zinc-100">
                        <td className="py-1.5 pr-2">{item.name}</td>
                        <td className="py-1.5 pr-2">{item.sets ?? "—"}</td>
                        <td className="py-1.5 pr-2">{item.reps ?? "—"}</td>
                        <td className="py-1.5 pr-2">{item.load ?? "—"}</td>
                        <td className="py-1.5 pr-2">
                          {item.rest_seconds != null ? `${item.rest_seconds}s` : "—"}
                        </td>
                        <td className="py-1.5 pr-2">{item.notes ?? "—"}</td>
                      </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            );
          })}

          {sortedDays.length === 0 && (
            <p className="text-sm text-zinc-500">Nenhum dia de treino cadastrado.</p>
          )}
        </div>

        <div className="mt-8 border-t border-zinc-200 pt-3 text-center text-xs text-zinc-400">
          Gerado pelo app Treino.
        </div>
      </div>
    </div>
  );
}
