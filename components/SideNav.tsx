"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo, Users, List, Dumbbell, Calendar, Money, Chat, Settings, Check } from "@/components/Icons";
import ThemeToggle from "@/components/ThemeToggle";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import UnreadBadge from "@/components/UnreadBadge";

const ITEMS = [
  { href: "/painel", label: "Início", Icon: Dumbbell },
  { href: "/painel/alunos", label: "Alunos", Icon: Users },
  { href: "/painel/mensagens", label: "Mensagens", Icon: Chat },
  { href: "/painel/exercicios", label: "Exercícios", Icon: List },
  { href: "/painel/agenda", label: "Agenda", Icon: Calendar },
  { href: "/painel/financeiro", label: "Financeiro", Icon: Money },
];

// Só no menu lateral do desktop: a barra inferior do celular já está cheia
// com os 6 itens acima.
const DESKTOP_ONLY_ITEMS = [{ href: "/painel/checkins", label: "Check-ins", Icon: Check }];

function isActive(pathname: string, href: string) {
  if (href === "/painel") return pathname === "/painel";
  return pathname.startsWith(href);
}

export default function SideNav() {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile: header fixo no topo. min-h (em vez de h-14) + padding da área
          segura: no iPhone, o conteúdo desce abaixo do notch/ilha dinâmica. */}
      <header className="fixed inset-x-0 top-0 z-40 flex min-h-14 items-center justify-between border-b border-ink-700 bg-ink-950/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <Logo />
        <div className="flex items-center gap-2">
          <NotificationBell settingsHref="/painel/configuracoes" />
          <Link
            href="/painel/configuracoes"
            aria-label="Configurações"
            className={`grid h-9 w-9 place-items-center rounded-xl border border-ink-700 hover:bg-ink-800 ${
              pathname.startsWith("/painel/configuracoes") ? "bg-brand-300 text-on-brand" : "bg-ink-850 text-zinc-300"
            }`}
          >
            <Settings width={18} height={18} />
          </Link>
          <ThemeToggle className="grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800" />
          <LogoutButton
            withLabel={false}
            className="grid h-9 w-9 place-items-center rounded-xl border border-ink-700 bg-ink-850 text-zinc-300 hover:bg-ink-800"
          />
        </div>
      </header>

      {/* Mobile: bottom nav fixa. Padding extra embaixo: área da barra de
          gestos/home indicator do iPhone, por cima da qual nada deve ficar. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-ink-700 bg-ink-950/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = isActive(pathname, href);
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
              {href === "/painel/mensagens" && <UnreadBadge className="absolute right-1 top-0.5" />}
            </Link>
          );
        })}
      </nav>

      {/* Desktop: sidebar fixa à esquerda */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-ink-700 bg-ink-950 p-4 md:flex">
        <div className="flex items-center justify-between px-2 py-3">
          <Logo />
          <NotificationBell settingsHref="/painel/configuracoes" align="left" />
        </div>

        <nav className="mt-6 flex flex-1 flex-col gap-1">
          {[...ITEMS, ...DESKTOP_ONLY_ITEMS].map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-300 text-on-brand"
                    : "text-zinc-300 hover:bg-ink-850"
                }`}
              >
                <Icon width={18} height={18} />
                {label}
                {href === "/painel/mensagens" && <UnreadBadge className="ml-auto" />}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/painel/configuracoes"
          className={`mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
            pathname.startsWith("/painel/configuracoes") ? "bg-brand-300 text-on-brand" : "text-zinc-300 hover:bg-ink-850"
          }`}
        >
          <Settings width={18} height={18} />
          Configurações
        </Link>

        <ThemeToggle className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-300 hover:bg-ink-850" withLabel />

        <LogoutButton className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm font-medium text-zinc-100 hover:bg-ink-800" />
      </aside>
    </>
  );
}
