import Link from "next/link";
import { requirePersonal } from "@/lib/auth";
import { Users, List, Dumbbell, Plus } from "@/components/Icons";

export default async function PainelPage() {
  const { supabase, profile, user } = await requirePersonal();

  const [{ count: studentsCount }, { count: exercisesCount }, { count: workoutsCount }] =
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
    ]);

  const firstName = (profile?.full_name ?? "").trim().split(" ")[0] || "Personal";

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

      <div className="mt-6 grid grid-cols-3 gap-3">
        {stats.map(({ label, value, Icon }) => (
          <div key={label} className="card p-4">
            <Icon width={20} height={20} className="text-brand-300" />
            <p className="mt-3 text-2xl font-bold">{value}</p>
            <p className="text-xs text-zinc-400">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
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
