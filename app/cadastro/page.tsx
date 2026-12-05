"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/Icons";
import type { Role } from "@/lib/types";
import PasswordInput from "@/components/PasswordInput";
import { INVITE_ERRORS, isTokenShape } from "@/lib/invites";
import { HOME } from "@/lib/routes";

type InvitePreview = { status: string; personal_name?: string; student_name?: string; student_email?: string | null };

const BLOCKED = "Muitas tentativas. Aguarde 15 minutos e tente de novo.";

export default function CadastroPage() {
  return (
    <Suspense>
      <Cadastro />
    </Suspense>
  );
}

function Cadastro() {
  const router = useRouter();
  const inviteToken = useSearchParams().get("convite");
  const [invite, setInvite] = useState<InvitePreview | null>(null);

  const [tab, setTab] = useState<Role>("personal");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Link de convite: busca o nome do personal e pré-preenche nome e e-mail.
  useEffect(() => {
    if (!inviteToken) return;
    if (!isTokenShape(inviteToken)) {
      setInvite({ status: "invalid" });
      return;
    }
    createClient()
      .rpc("get_invite_preview", { p_token: inviteToken })
      .then(({ data }) => {
        const p = (data ?? { status: "invalid" }) as InvitePreview;
        setInvite(p);
        if (p.status === "ok") {
          setTab("aluno");
          setFullName(p.student_name ?? "");
          setEmail(p.student_email ?? "");
        }
      });
  }, [inviteToken]);

  const viaLink = invite?.status === "ok";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (password.length < 6) {
      setError("A senha precisa ter no mínimo 6 caracteres.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: tab,
        },
      },
    });

    if (signUpError) {
      setError(
        signUpError.message.toLowerCase().includes("already registered")
          ? "Esse e-mail já está cadastrado."
          : "Não foi possível criar a conta. Tente novamente.",
      );
      setLoading(false);
      return;
    }

    if (!data.session) {
      setInfo(
        viaLink
          ? "Conta criada! Confirme seu e-mail, entre e abra o link do convite de novo para vincular."
          : "Conta criada! Confirme seu e-mail antes de entrar.",
      );
      setLoading(false);
      return;
    }

    if (tab === "aluno") {
      const { data: claimed, error: claimError } = viaLink
        ? await supabase.rpc("claim_student_by_token", { p_token: inviteToken })
        : await supabase.rpc("claim_student", { code: code.trim() });

      if (claimError || !claimed?.id) {
        setInfo(
          claimError?.message.includes("tentativas")
            ? `Conta criada, mas ${BLOCKED.toLowerCase()}`
            : viaLink
              ? "Conta criada, mas não foi possível usar o link. Peça um novo ao seu personal."
              : "Conta criada, mas o código é inválido ou já foi usado. Você pode vincular depois.",
        );
      }

      router.replace(HOME.aluno);
      router.refresh();
      return;
    }

    router.replace(HOME.personal);
    router.refresh();
  }

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>

        <div className="card p-6">
          <h1 className="mb-1 text-lg font-bold">Criar conta</h1>
          <p className="mb-5 text-sm text-zinc-400">
            {viaLink
              ? `${invite?.personal_name} convidou você para o Treino.`
              : "Comece a usar o Treino. em poucos segundos."}
          </p>

          {invite && !viaLink && (
            <p className="mb-5 text-sm text-red-400">{INVITE_ERRORS[invite.status] ?? INVITE_ERRORS.invalid}</p>
          )}

          <div className={`mb-5 ${viaLink ? "hidden" : ""} grid grid-cols-2 gap-1 rounded-xl border border-ink-700 bg-ink-850 p-1`}>
            <button
              type="button"
              onClick={() => setTab("personal")}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                tab === "personal"
                  ? "bg-brand-300 text-on-brand"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Sou personal
            </button>
            <button
              type="button"
              onClick={() => setTab("aluno")}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                tab === "aluno"
                  ? "bg-brand-300 text-on-brand"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Sou aluno
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="fullName">
                Nome completo
              </label>
              <input
                id="fullName"
                type="text"
                required
                autoComplete="name"
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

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

            <div>
              <label className="label" htmlFor="password">
                Senha
              </label>
              <PasswordInput
                id="password"
                required
                minLength={6}
                autoComplete="new-password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {tab === "aluno" && !viaLink && (
              <div>
                <label className="label" htmlFor="code">
                  Código do convite
                </label>
                <input
                  id="code"
                  type="text"
                  required
                  maxLength={6}
                  placeholder="A1B2C3"
                  className="input uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                />
              </div>
            )}

            {error && <p className="text-sm text-red-400">{error}</p>}
            {info && <p className="text-sm text-brand-300">{info}</p>}

            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? "Criando conta..." : "Criar conta"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-zinc-400">
            Já tem conta?{" "}
            <Link href="/login" className="font-medium text-brand-300 hover:underline">
              Entrar
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
