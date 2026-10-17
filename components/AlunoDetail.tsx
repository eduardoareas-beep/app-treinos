"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Student, Workout } from "@/lib/types";
import { Copy, Check, Dumbbell, Plus, Trash, ChevronLeft } from "@/components/Icons";

export default function AlunoDetail({
  personalId,
  student,
  initialWorkouts,
}: {
  personalId: string;
  student: Student;
  initialWorkouts: Workout[];
}) {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(student.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard pode não estar disponível — ignora silenciosamente
    }
  }

  async function handleNewWorkout() {
    setCreating(true);
    const supabase = createClient();
    const name = `Ficha ${workouts.length + 1}`;

    const { data, error } = await supabase
      .from("workouts")
      .insert({
        student_id: student.id,
        personal_id: personalId,
        name,
        goal: student.goal,
      })
      .select()
      .single();

    setCreating(false);

    if (error || !data) {
      alert(error?.message ?? "Não foi possível criar a ficha.");
      return;
    }

    router.push(`/painel/alunos/${student.id}/ficha/${data.id}`);
  }

  async function handleDeleteWorkout(workoutId: string) {
    if (!confirm("Excluir esta ficha? Essa ação não pode ser desfeita.")) return;

    const supabase = createClient();
    const { error } = await supabase.from("workouts").delete().eq("id", workoutId);

    if (error) {
      alert(error.message);
      return;
    }

    setWorkouts((prev) => prev.filter((w) => w.id !== workoutId));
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
        </div>

        {(student.email || student.phone) && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-zinc-400">
            {student.email && <span>{student.email}</span>}
            {student.phone && <span>{student.phone}</span>}
          </div>
        )}
      </div>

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

      <div className="mt-6 flex items-center justify-between">
        <h2 className="text-lg font-bold tracking-tight">Fichas de treino</h2>
        <button
          type="button"
          onClick={handleNewWorkout}
          disabled={creating}
          className="btn-primary"
        >
          <Plus width={18} height={18} />
          {creating ? "Criando..." : "Nova ficha"}
        </button>
      </div>

      {workouts.length === 0 ? (
        <div className="card mt-4 flex flex-col items-center gap-2 p-10 text-center">
          <Dumbbell width={28} height={28} className="text-zinc-500" />
          <p className="font-medium text-zinc-200">Nenhuma ficha ainda</p>
          <p className="text-sm text-zinc-400">
            Crie a primeira ficha de treino para {student.full_name}.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {workouts.map((workout) => (
            <div
              key={workout.id}
              className="card flex items-center gap-3 p-4"
            >
              <Link
                href={`/painel/alunos/${student.id}/ficha/${workout.id}`}
                className="min-w-0 flex-1"
              >
                <p className="truncate font-semibold text-zinc-100">
                  {workout.name}
                </p>
                <p className="truncate text-sm text-zinc-400">
                  {workout.goal || "Sem objetivo"} ·{" "}
                  {workout.active ? "Ativa" : "Inativa"}
                </p>
              </Link>
              <button
                type="button"
                onClick={() => handleDeleteWorkout(workout.id)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-ink-700 text-zinc-400 hover:bg-ink-800 hover:text-red-400"
                aria-label="Excluir ficha"
              >
                <Trash width={16} height={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
