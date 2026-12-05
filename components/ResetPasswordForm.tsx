"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import PasswordFields from "@/components/PasswordFields";
import { passwordErrorMessage, passwordProblem } from "@/lib/password";
import { homeFor } from "@/lib/routes";
import AuthCard from "@/components/AuthCard";

// Formulário de nova senha. Só é liberado (allowed) para sessões que vieram
// do link de recuperação; quem só está logado troca em Configurações.
export default function ResetPasswordForm({ allowed }: { allowed: boolean }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setError(null);
    setLoading(true);
    const { data, error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError || !data.user) {
      setLoading(false);
      return setError(passwordErrorMessage(updateError));
    }
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    setDone(true);
    setTimeout(() => {
      router.replace(homeFor(profile?.role));
      router.refresh();
    }, 1500);
  }

  return (
    <AuthCard title="Criar nova senha">

      {!allowed && (
        <div className="space-y-4">
          <p className="text-sm text-zinc-300">
            O link expirou ou já foi usado. Peça um novo link para redefinir a senha.
          </p>
          <p className="text-xs text-zinc-500">
            Já está logado e lembra a senha? Troque em Configurações → Conta.
          </p>
          <Link href="/esqueci-senha" className="btn-primary w-full">
            Pedir novo link
          </Link>
        </div>
      )}

      {allowed && done && (
        <p className="text-sm text-brand-300">Senha alterada ✓ Entrando…</p>
      )}

      {allowed && !done && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <PasswordFields
            password={password}
            confirm={confirm}
            onPassword={setPassword}
            onConfirm={setConfirm}
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="submit" className="btn-primary w-full" disabled={loading}>
            {loading ? "Salvando..." : "Salvar nova senha"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
