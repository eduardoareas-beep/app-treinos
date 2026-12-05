import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ConviteClaim from "@/components/ConviteClaim";
import { INVITE_ERRORS, isTokenShape } from "@/lib/invites";
import { firstName as firstNameOf } from "@/lib/text";
import AuthCard from "@/components/AuthCard";

export const dynamic = "force-dynamic";

type Preview = { status: string; personal_name?: string; student_name?: string };

export default async function ConvitePage({ params }: { params: { token: string } }) {
  const token = params.token;
  const supabase = await createClient();

  const [{ data }, { data: auth }] = await Promise.all([
    isTokenShape(token)
      ? supabase.rpc("get_invite_preview", { p_token: token })
      : Promise.resolve({ data: { status: "invalid" } }),
    supabase.auth.getClaims(),
  ]);
  const preview = (data ?? { status: "invalid" }) as Preview;
  const loggedIn = !!auth?.claims?.sub;
  const ok = preview.status === "ok";
  const firstName = firstNameOf(preview.student_name);

  return (
    <AuthCard className="space-y-4 p-6 text-center">
      {ok ? (
        <>
          <h1 className="text-lg font-bold">
            {preview.personal_name} convidou você para o Treino
          </h1>
          <p className="text-sm text-zinc-400">
            {firstName ? `${firstName}, veja` : "Veja"} sua ficha, registre as cargas e fale com seu personal pelo app.
          </p>
          {loggedIn ? (
            <ConviteClaim token={token} />
          ) : (
            <div className="space-y-2">
              <Link href={`/cadastro?convite=${token}`} className="btn-primary w-full">
                Criar minha conta
              </Link>
              <Link href={`/login?next=${encodeURIComponent(`/convite/${token}`)}`} className="btn-ghost w-full">
                Já tenho conta
              </Link>
            </div>
          )}
        </>
      ) : (
        <>
          <h1 className="text-lg font-bold">Convite indisponível</h1>
          <p className="text-sm text-zinc-400">{INVITE_ERRORS[preview.status] ?? INVITE_ERRORS.invalid}</p>
          <Link href="/login" className="btn-ghost w-full">
            Ir para o login
          </Link>
        </>
      )}
    </AuthCard>
  );
}
