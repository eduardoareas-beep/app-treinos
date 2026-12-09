"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import InviteLinks from "@/components/InviteLinks";
import { inviteState, inviteUrl, type InviteState } from "@/lib/invites";
import { confirmDialog } from "@/lib/confirmDialog";
import type { Student } from "@/lib/types";
import { formatDateBR } from "@/lib/format";

export type InviteInfo = { used_at: string | null; revoked_at: string | null; expires_at: string };

const date = formatDateBR;
/** Validade do link (create_student_invites, supabase/schema.sql). */
const INVITE_DAYS = 14;

/** Cartão do aluno: gerar/revogar link de convite, WhatsApp, QR code e desvincular. */
export default function InviteCard({
  student,
  personalName,
  invite: initialInvite,
}: {
  student: Student;
  personalName: string | null;
  invite: InviteInfo | null;
}) {
  const router = useRouter();
  // Gerar e cancelar mudam só este cartão: atualiza aqui em vez de recarregar a página do aluno
  const [invite, setInvite] = useState<InviteInfo | null>(initialInvite);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state: InviteState | null = invite ? inviteState(invite) : null;
  const linked = !!student.user_id;

  async function generate() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data, error: rpcErr } = await supabase.rpc("create_student_invites", { p_student_ids: [student.id] });
    setBusy(false);
    const token = (data as { token: string }[] | null)?.[0]?.token;
    if (rpcErr || !token) return setError("Não foi possível gerar o link.");
    setUrl(inviteUrl(window.location.origin, token));
    setInvite({ used_at: null, revoked_at: null, expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString() });
  }

  async function revoke() {
    const ok = await confirmDialog({
      title: "Cancelar o link?",
      description: "Quem o receber não conseguirá mais usar.",
      confirmLabel: "Revogar",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc("revoke_student_invites", { p_student_id: student.id });
    setBusy(false);
    if (rpcErr) return setError("Não foi possível cancelar o link.");
    setUrl(null);
    setInvite((prev) => (prev && !prev.used_at ? { ...prev, revoked_at: prev.revoked_at ?? new Date().toISOString() } : prev));
  }

  async function unlink() {
    const ok = await confirmDialog({
      title: `Desvincular ${student.full_name}?`,
      description: "A pessoa perde o acesso a esta ficha e o aluno ganha um novo código de convite.",
      confirmLabel: "Desvincular",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc("unlink_student", { p_student_id: student.id });
    setBusy(false);
    if (rpcErr) return setError("Não foi possível desvincular.");
    router.refresh();
  }

  return (
    <div className="card mt-4 space-y-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">Convite por link</p>
        {linked ? (
          <span className="chip border-brand-300 text-brand-300">
            Vinculado{state === "usado" && invite?.used_at ? ` em ${date(invite.used_at)}` : ""}
          </span>
        ) : state === "ativo" ? (
          <span className="chip">Ativo até {date(invite!.expires_at)}</span>
        ) : state ? (
          <span className="chip text-amber-200">{state === "usado" ? "Usado" : state === "revogado" ? "Cancelado" : "Vencido"}</span>
        ) : null}
      </div>

      {linked ? (
        <>
          <p className="text-sm text-zinc-400">Este aluno já tem conta. Se o link foi usado por outra pessoa, desvincule.</p>
          <button type="button" onClick={unlink} disabled={busy} className="btn-ghost">
            Desvincular
          </button>
        </>
      ) : (
        <>
          {url ? (
            <InviteLinks url={url} studentName={student.full_name} phone={student.phone} personalName={personalName} />
          ) : (
            <p className="text-sm text-zinc-400">
              O aluno abre o link, cria a conta com os dados já preenchidos e fica vinculado. O link vale 14 dias e só pode ser usado uma vez.
              {state === "ativo" && " Por segurança, o link anterior não pode ser exibido de novo: gere um novo para reenviar."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={generate} disabled={busy} className={url ? "btn-ghost" : "btn-primary"}>
              {busy ? "Gerando…" : state === "ativo" || url ? "Gerar novo link" : "Gerar link de convite"}
            </button>
            {(state === "ativo" || url) && (
              <button type="button" onClick={revoke} disabled={busy} className="btn-ghost">
                Cancelar link
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
