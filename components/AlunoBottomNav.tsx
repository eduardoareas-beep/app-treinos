"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, TrendUp, Check, Money } from "@/components/Icons";

const ITEMS = [
  { href: "/treino", label: "Treino", Icon: Dumbbell },
  { href: "/treino/progresso", label: "Progresso", Icon: TrendUp },
  { href: "/treino/avaliacoes", label: "Avaliações", Icon: Check },
  { href: "/treino/pagamentos", label: "Pagamentos", Icon: Money },
];

function isActive(pathname: string, href: string) {
  if (href === "/treino") return pathname === "/treino";
  return pathname.startsWith(href);
}

export default function AlunoBottomNav() {
  const pathname = usePathname();

  return (
    // Padding extra embaixo: área da barra de gestos/home indicator do iPhone,
    // por cima da qual nada deve ficar.
    <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-ink-700 bg-ink-950/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur">
      {ITEMS.map(({ href, label, Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium ${
              active ? "bg-brand-300 text-on-brand" : "text-zinc-400"
            }`}
          >
            <Icon width={18} height={18} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
