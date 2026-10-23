"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/Icons";

function ForgotForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    searchParams.get("erro") === "link"
      ? "O link expirou ou já foi usado. Peça um novo abaixo."
      : null,
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/redefinir-senha`,
    });
    setLoading(false);
    // Limite de envios é o único erro mostrado; "e-mail não cadastrado" nunca é
    // revelado, para não expor quem tem conta.
    if (resetError && resetError.status === 429) {
      setError("Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.");
      return;
    }
    setSent(true);
  }

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>

        <div className="card p-6">
          <h1 className="mb-1 text-lg font-bold">Esqueci minha senha</h1>
          {sent ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-300">
                Se existir uma conta com <span className="font-semibold">{email}</span>, você vai receber um
                e-mail com o link para criar uma nova senha.
              </p>
              <p className="text-xs text-zinc-500">
                Não chegou? Confira o spam ou peça de novo em alguns minutos.
              </p>
              <button type="button" onClick={() => setSent(false)} className="btn-ghost w-full">
                Enviar de novo
              </button>
            </div>
          ) : (
            <>
              <p className="mb-5 text-sm text-zinc-400">
                Informe o e-mail da sua conta. Vamos enviar um link para você criar uma nova senha.
              </p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="label" htmlFor="email">
                    E-mail
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                {error && <p className="text-sm text-red-400">{error}</p>}
                <button type="submit" className="btn-primary w-full" disabled={loading}>
                  {loading ? "Enviando..." : "Enviar link"}
                </button>
              </form>
            </>
          )}

          <p className="mt-5 text-center text-sm text-zinc-400">
            Lembrou?{" "}
            <Link href="/login" className="font-medium text-brand-300 hover:underline">
              Voltar para o login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function EsqueciSenhaPage() {
  return (
    <Suspense fallback={null}>
      <ForgotForm />
    </Suspense>
  );
}
