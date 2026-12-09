"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dispatchPush } from "@/lib/dispatchPush";

/** Botão que vincula a conta logada ao aluno do link. */
export default function ConviteClaim({ token }: { token: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function claim() {
    setLoading(true);
    setError(null);
    const { data, error: rpcErr } = await createClient().rpc("claim_student_by_token", { p_token: token });
    if (rpcErr || !data?.id) {
      setError(
        rpcErr?.message.includes("tentativas")
          ? "Muitas tentativas. Aguarde 15 minutos e tente de novo."
          : "Não foi possível vincular. O link pode ter sido usado, ter vencido ou esta conta não pode ser de aluno.",
      );
      setLoading(false);
      return;
    }
    // Boas-vindas automática do personal (se ligada) sai na hora
    dispatchPush();
    router.replace("/treino");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={claim} disabled={loading} className="btn-primary w-full">
        {loading ? "Vinculando…" : "Vincular à minha conta"}
      </button>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
