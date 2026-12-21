"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo, Dumbbell, TrendUp, Check, Money, Chat, Settings } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import UnreadBadge from "@/components/UnreadBadge";
import { isActiveRoute } from "@/lib/routes";

const ITEMS = [
  { href: "/treino", label: "Treino", Icon: Dumbbell },
  { href: "/treino/progresso", label: "Progresso", Icon: TrendUp },
  { href: "/treino/avaliacoes", label: "Avaliações", Icon: Check },
  { href: "/treino/pagamentos", label: "Pagamentos", Icon: Money },
  { href: "/treino/mensagens", label: "Mensagens", Icon: Chat },
];

export default function AlunoSideNav() {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile: cabeçalho fixo no topo. sticky: no app instalado como PWA, o
          conteúdo chega até o notch; o padding da área segura mantém logo e
          ícones abaixo dele. */}
      <header className="sticky top-0 z-40 border-b border-ink-700 bg-ink-950/90 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3.5">
          <Link href="/treino">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <NotificationBell settingsHref="/treino/configuracoes" />
            <Link
              href="/treino/configuracoes"
              aria-label="Configurações"
              className={`btn-icon ${
                pathname.startsWith("/treino/configuracoes") ? "bg-brand-300 text-on-brand" : "bg-ink-850 text-zinc-300"
              }`}
            >
              <Settings width={18} height={18} />
            </Link>
            <ThemeToggle className="btn-icon bg-ink-850 text-zinc-300" />
            <LogoutButton withLabel={false} className="btn-icon bg-ink-850 text-zinc-300" />
          </div>
        </div>
      </header>

      {/* Mobile: bottom nav fixa. Padding extra embaixo: área da barra de
          gestos/home indicator do iPhone, por cima da qual nada deve ficar. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-ink-700 bg-ink-950/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = isActiveRoute(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={`relative flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium ${
                active ? "bg-brand-300 text-on-brand" : "text-zinc-400"
              }`}
            >
              <Icon width={18} height={18} />
              {label}
              {href === "/treino/mensagens" && <UnreadBadge className="absolute right-1 top-0.5" />}
            </Link>
          );
        })}
      </nav>

      {/* Desktop: sidebar fixa à esquerda */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-ink-700 bg-ink-950 p-4 md:flex">
        <div className="flex items-center justify-between px-2 py-3">
          <Logo />
          <NotificationBell settingsHref="/treino/configuracoes" align="left" />
        </div>

        <nav className="mt-6 flex flex-1 flex-col gap-1">
          {ITEMS.map(({ href, label, Icon }) => {
            const active = isActiveRoute(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active ? "bg-brand-300 text-on-brand" : "text-zinc-300 hover:bg-ink-850"
                }`}
              >
                <Icon width={18} height={18} />
                {label}
                {href === "/treino/mensagens" && <UnreadBadge className="ml-auto" />}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/treino/configuracoes"
          className={`mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
            pathname.startsWith("/treino/configuracoes") ? "bg-brand-300 text-on-brand" : "text-zinc-300 hover:bg-ink-850"
          }`}
        >
          <Settings width={18} height={18} />
          Configurações
        </Link>

        <ThemeToggle
          className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-300 hover:bg-ink-850"
          withLabel
        />

        <LogoutButton className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm font-medium text-zinc-100 hover:bg-ink-800" />
      </aside>
    </>
  );
}
