import { createClient } from "@/lib/supabase/server";
import ResetPasswordForm from "@/components/ResetPasswordForm";

export const dynamic = "force-dynamic";

const RECOVERY_WINDOW_SECONDS = 30 * 60;

// A sessão aberta pelo link do e-mail vem marcada no token (amr) como "otp"
// ou "recovery". Login com senha vem como "password" e não libera esta tela.
async function cameFromRecoveryLink() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser(); // valida o token com o servidor de auth
  if (!user) return false;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return false;
  try {
    const payload = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString());
    const latest = [...((payload.amr ?? []) as { method: string; timestamp: number }[])].sort(
      (a, b) => b.timestamp - a.timestamp,
    )[0];
    return (
      Boolean(latest) &&
      ["otp", "recovery"].includes(latest.method) &&
      Date.now() / 1000 - latest.timestamp < RECOVERY_WINDOW_SECONDS
    );
  } catch {
    return false;
  }
}

export default async function RedefinirSenhaPage() {
  return <ResetPasswordForm allowed={await cameFromRecoveryLink()} />;
}
