"use client";

import { useState } from "react";
import { Check, Copy } from "@/components/Icons";
import QrCode from "@/components/QrCode";
import { inviteMessage } from "@/lib/invites";
import { whatsappUrl } from "@/lib/phone";

/** Link recém-gerado: copiar, WhatsApp (texto editável) e QR code. */
export default function InviteLinks({
  url,
  studentName,
  phone,
  personalName,
}: {
  url: string;
  studentName: string;
  phone: string | null;
  personalName: string | null;
}) {
  const [text, setText] = useState(() => inviteMessage(personalName, studentName, url));
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // sem acesso à área de transferência: o link está visível para copiar à mão
    }
  }

  return (
    <div className="space-y-3 text-left">
      <div className="flex items-center gap-2">
        <input readOnly aria-label="Link do convite" className="input min-w-0 flex-1 text-xs" value={url} onFocus={(e) => e.target.select()} />
        <button type="button" onClick={copy} className="btn-ghost shrink-0">
          {copied ? <Check width={16} height={16} /> : <Copy width={16} height={16} />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>

      <div>
        <label className="label" htmlFor="invite-text">
          Mensagem
        </label>
        <textarea
          id="invite-text"
          rows={3}
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <a href={whatsappUrl(phone, text)} target="_blank" rel="noopener noreferrer" className="btn-primary">
          Enviar no WhatsApp
        </a>
        <button type="button" onClick={() => setShowQr((v) => !v)} className="btn-ghost">
          {showQr ? "Esconder QR code" : "Mostrar QR code"}
        </button>
      </div>
      {!phone && <p className="text-xs text-zinc-500">Sem telefone cadastrado: o WhatsApp abre para você escolher o contato.</p>}
      {showQr && (
        <div className="flex justify-center">
          <QrCode value={url} />
        </div>
      )}
    </div>
  );
}
