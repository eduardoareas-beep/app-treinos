"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo, Settings, More } from "@/components/Icons";
import { PERSONAL_ITEMS, PERSONAL_MORE, PERSONAL_TABS } from "@/lib/nav";
import ThemeToggle from "@/components/ThemeToggle";
import LogoutButton from "@/components/LogoutButton";
import NotificationBell from "@/components/NotificationBell";
import UnreadBadge from "@/components/UnreadBadge";
import { isActiveRoute } from "@/lib/routes";

export default function SideNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = PERSONAL_MORE.some((i) => isActiveRoute(pathname, i.href));
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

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
            className={`btn-icon ${
              pathname.startsWith("/painel/configuracoes") ? "bg-brand-300 text-on-brand" : "bg-ink-850 text-zinc-300"
            }`}
          >
            <Settings width={18} height={18} />
          </Link>
          <ThemeToggle className="btn-icon bg-ink-850 text-zinc-300" />
          <LogoutButton
            withLabel={false}
            className="btn-icon bg-ink-850 text-zinc-300"
          />
        </div>
      </header>

      {/* Mobile: bottom nav fixa. Padding extra embaixo: área da barra de
          gestos/home indicator do iPhone, por cima da qual nada deve ficar. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-ink-700 bg-ink-950/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {PERSONAL_TABS.map(({ href, label, Icon }) => {
          const active = isActiveRoute(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={`relative flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium ${
                active ? "bg-brand-300 text-on-brand" : "text-zinc-400"
              }`}
            >
              <Icon width={18} height={18} />
              {label}
              {href === "/painel/mensagens" && <UnreadBadge className="absolute right-1 top-0.5" />}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-controls="menu-mais"
          className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium ${
            moreActive ? "bg-brand-300 text-on-brand" : "text-zinc-400"
          }`}
        >
          <More width={18} height={18} />
          Mais
        </button>
      </nav>

      {/* Mobile: folha do "Mais", acima da barra (z menor: a barra segue tocável) */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/60 md:hidden" onClick={() => setMoreOpen(false)}>
          <nav
            id="menu-mais"
            aria-label="Mais opções"
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t border-ink-700 bg-ink-900 p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))]"
          >
            {PERSONAL_MORE.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMoreOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-3.5 text-sm font-medium ${
                  isActiveRoute(pathname, href) ? "bg-brand-300 text-on-brand" : "text-zinc-200"
                }`}
              >
                <Icon width={18} height={18} />
                {label}
              </Link>
            ))}
          </nav>
        </div>
      )}

      {/* Desktop: sidebar fixa à esquerda */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-ink-700 bg-ink-950 p-4 md:flex">
        <div className="flex items-center justify-between px-2 py-3">
          <Logo />
          <NotificationBell settingsHref="/painel/configuracoes" align="left" />
        </div>

        <nav className="mt-6 flex flex-1 flex-col gap-1">
          {PERSONAL_ITEMS.map(({ href, label, Icon }) => {
            const active = isActiveRoute(pathname, href);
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
