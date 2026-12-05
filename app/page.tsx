import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { homeFor } from "@/lib/routes";
import type { Role } from "@/lib/types";
import LogoutButton from "@/components/LogoutButton";

export default async function Home() {
  const configured =
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Logado: vai para a área do seu papel. Sem perfil (cadastro incompleto), fica
  // aqui com o aviso; mandar para uma área protegida faria um vai e volta sem fim.
  let orphan = false;
  if (configured) {
    const supabase = await createClient();
    // getClaims valida o JWT localmente, sem ida ao servidor de Auth
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (userId) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
      if (profile?.role) redirect(homeFor(profile.role as Role));
      orphan = true;
    }
  }

  if (orphan) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950 px-5 text-center">
        <div className="max-w-sm">
          <p className="font-semibold text-zinc-100">Sua conta não terminou de ser criada.</p>
          <p className="mt-2 text-sm text-zinc-400">Saia e entre de novo; se continuar assim, fale com o suporte.</p>
          <LogoutButton className="btn-ghost mx-auto mt-6 inline-flex items-center gap-2" />
        </div>
      </div>
    );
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
