import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const configured =
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (configured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();
      redirect(profile?.role === "aluno" ? "/treino" : "/painel");
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-ink-950 px-5 text-center">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Treino<span className="text-brand-300">.</span>
        </h1>
        <p className="mt-2 text-zinc-400">
          Monte e acompanhe fichas de treino dos seus clientes.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="btn-ghost">
            Entrar
          </Link>
          <Link href="/cadastro" className="btn-primary">
            Criar conta
          </Link>
        </div>
      </div>
    </div>
  );
}
