"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordFields from "@/components/PasswordFields";
import { passwordErrorMessage, passwordProblem } from "@/lib/password";
import PasswordInput from "@/components/PasswordInput";

/** Alterar senha estando logado: confirma a senha atual antes de trocar. */
export default function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setDone(false);
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setError(null);
    setSaving(true);

    const supabase = createClient();
    // Confirma a senha atual (evita troca por quem pegou o aparelho desbloqueado)
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password: current });
    if (authError) {
      setSaving(false);
      return setError("Senha atual incorreta.");
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) return setError(passwordErrorMessage(updateError));

    setCurrent("");
    setPassword("");
    setConfirm("");
    setDone(true);
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-4 p-5">
      <div>
        <p className="font-semibold">Alterar senha</p>
        <p className="text-xs text-zinc-400">Conta: {email}</p>
      </div>
      <div>
        <label className="label" htmlFor="current-password">
          Senha atual
        </label>
        <PasswordInput
          id="current-password"
          required
          autoComplete="current-password"
          className="input"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </div>
      <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
      {error && <p className="text-sm text-red-400">{error}</p>}
      {done && <p className="text-sm text-brand-300">Senha alterada ✓</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Salvando..." : "Salvar nova senha"}
        </button>
        <Link href="/esqueci-senha" className="text-xs text-zinc-400 hover:text-brand-300">
          Não lembra a senha atual?
        </Link>
      </div>
    </form>
  );
}
