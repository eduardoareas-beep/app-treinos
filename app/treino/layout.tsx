import { requireAluno } from "@/lib/auth";
import Link from "next/link";
import { Chat, Logo, Settings } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";
import NotificationBell from "@/components/NotificationBell";
import UnreadBadge from "@/components/UnreadBadge";
import BillingBanner from "@/components/BillingBanner";
import OfflineManager from "@/components/OfflineManager";
import AlunoBottomNav from "@/components/AlunoBottomNav";

export default async function TreinoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Garante papel "aluno" (middleware já protege a rota, isso reforça o papel certo).
  const { supabase } = await requireAluno();
  // Último acesso, usado no risco de churn. A função grava no máximo 1x por hora;
  // falha aqui nunca bloqueia a tela.
  const [, billing] = await Promise.all([
    supabase.rpc("touch_last_seen").then(
      () => undefined,
      () => undefined,
    ),
    // Faixa de mensalidade em atraso; sem a função ou com erro, não mostra nada.
    supabase.rpc("my_billing_status").then(
      (r) => r.data as string | null,
      () => null,
    ),
  ]);

  return (
    <div className="min-h-screen">
      {/* sticky: no app instalado como PWA, o conteúdo chega até o notch; o
          padding da área segura mantém logo e ícones abaixo dele. */}
      <header className="sticky top-0 z-10 border-b border-ink-700 bg-ink-950/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3.5">
          <Link href="/treino">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/treino/mensagens"
              aria-label="Mensagens"
              className="relative grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800"
            >
              <Chat width={18} height={18} />
              <UnreadBadge className="absolute -right-1 -top-1" />
            </Link>
            <NotificationBell settingsHref="/treino/configuracoes" />
            <Link
              href="/treino/configuracoes"
              aria-label="Configurações"
              className="grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800"
            >
              <Settings width={18} height={18} />
            </Link>
            <ThemeToggle className="grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800" />
          </div>
        </div>
      </header>
      {(billing === "atrasado" || billing === "bloqueado") && <BillingBanner status={billing} />}
      <div className="mx-auto max-w-2xl">
        <OfflineManager />
      </div>
      {/* pb-20: espaço da bottom-nav fixa, para o conteúdo não ficar embaixo dela */}
      <main className="mx-auto max-w-2xl px-5 pb-20 py-6">{children}</main>
      <AlunoBottomNav />
    </div>
  );
}
