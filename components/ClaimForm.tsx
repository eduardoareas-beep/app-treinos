"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";

export default function ClaimForm() {
  const router = useRouter();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { data, error: claimError } = await supabase.rpc("claim_student", {
      code: code.trim(),
    });

    if (claimError || !data?.id) {
      setError(
        claimError?.message.includes("tentativas")
          ? "Muitas tentativas. Aguarde 15 minutos e tente de novo."
          : "Código inválido ou já utilizado.",
      );
      setLoading(false);
      return;
    }

    // Boas-vindas automática do personal (se ligada) sai na hora
    dispatchPush();
    router.refresh();
  }

  return (
    <div className="grid min-h-[60vh] place-items-center px-5">
      <div className="card w-full max-w-sm p-6 text-center">
        <h1 className="mb-1 text-lg font-bold">Vincule sua conta</h1>
        <p className="mb-5 text-sm text-zinc-400">
          Peça o código de convite para o seu personal e cole abaixo para ver sua
          ficha de treino.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="text"
            required
            maxLength={6}
            placeholder="A1B2C3"
            autoComplete="off"
            className="input text-center text-lg font-bold uppercase tracking-[0.3em]"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button type="submit" className="btn-primary w-full" disabled={loading}>
            {loading ? "Vinculando..." : "Vincular"}
          </button>
        </form>
      </div>
    </div>
  );
}
