"use client";

import { useEffect, useState } from "react";
import CopyText from "@/components/CopyText";
import { confirmDialog } from "@/lib/confirmDialog";

type Info = {
  connected: boolean;
  configured?: boolean;
  environment?: "sandbox" | "production";
  last4?: string;
  webhookUrl?: string;
  webhookToken?: string;
};

// Conexão com a conta do Asaas do próprio personal. A chave só trafega no envio e nunca volta.
export default function AsaasConnectCard() {
  const [info, setInfo] = useState<Info | null>(null);
  const [env, setEnv] = useState<"sandbox" | "production">("sandbox");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/payments/connect", { cache: "no-store" })
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setInfo({ connected: false }));
  }, []);

  async function connect() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/payments/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: key.trim(), environment: env }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(json.error ?? "Não foi possível conectar.");
    setKey("");
    setInfo({ ...json, configured: true });
  }

  async function disconnect() {
    const ok = await confirmDialog({
      title: "Desconectar o Asaas?",
      description: "As assinaturas já criadas continuam no Asaas, mas o app deixa de criar e cancelar cobranças.",
      confirmLabel: "Desconectar",
    });
    if (!ok) return;
    setBusy(true);
    await fetch("/api/payments/connect", { method: "DELETE" });
    setBusy(false);
    setInfo({ connected: false, configured: true });
  }

  if (!info) return <div className="card p-5 text-sm text-zinc-400">Carregando...</div>;

  return (
    <div className="card space-y-4 p-5">
      <div>
        <p className="font-semibold">Asaas (Pix e cartão)</p>
        <p className="mt-1 text-xs text-zinc-500">
          O dinheiro cai direto na sua conta do Asaas; o app só cria a cobrança e dá baixa sozinho quando o aluno paga.
        </p>
      </div>

      {info.configured === false && (
        <p className="text-sm text-amber-300">
          O servidor ainda não tem a chave de criptografia (PAYMENT_KEY_SECRET). Peça para quem administra o app configurar.
        </p>
      )}

      {info.connected ? (
        <div className="space-y-4">
          <p className="text-sm">
            Conectado ({info.environment === "sandbox" ? "sandbox" : "produção"}) · chave terminada em{" "}
            <span className="font-mono">{info.last4}</span>
          </p>
          <div className="space-y-2 rounded-xl border border-ink-700 p-3 text-sm">
            <p className="font-medium">Falta um passo: cadastrar o webhook no Asaas</p>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-zinc-400">
              <li>No Asaas: Menu do usuário → Integrações → Webhooks → criar.</li>
              <li>Cole a URL abaixo e o token no campo “Token de autenticação”.</li>
              <li>Marque os eventos de cobrança (criada, confirmada, recebida, vencida, estornada, removida).</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <span className="break-all text-xs text-zinc-300">{info.webhookUrl}</span>
              {info.webhookUrl && <CopyText text={info.webhookUrl} label="Copiar URL" />}
            </div>
            {info.webhookToken && <CopyText text={info.webhookToken} label="Copiar token" />}
          </div>
          <button type="button" className="btn-ghost" onClick={disconnect} disabled={busy}>
            Desconectar
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-xs text-zinc-400">
            <li>Crie sua conta no Asaas (comece pelo sandbox para testar).</li>
            <li>Em Integrações, gere uma chave de API.</li>
            <li>Cole a chave aqui.</li>
          </ol>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["sandbox", "Sandbox (teste)"],
                ["production", "Produção"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={env === value}
                onClick={() => setEnv(value)}
                className={`btn-ghost ${env === value ? "border-brand-300 text-brand-300" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="asaas-key">Chave de API</label>
            <input
              id="asaas-key"
              type="password"
              autoComplete="off"
              className="input"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Cole a chave do Asaas"
            />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="button" className="btn-primary" onClick={connect} disabled={busy || key.trim().length < 20 || info.configured === false}>
            {busy ? "Validando..." : "Conectar"}
          </button>
        </div>
      )}
    </div>
  );
}
