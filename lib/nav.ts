// Menu do personal: o lateral (desktop) mostra tudo; a barra do celular mostra
// PERSONAL_TABS e guarda PERSONAL_MORE atrás do "Mais" (no máximo 5 destinos).
import { Users, List, Dumbbell, Calendar, Money, Chat, Check, Send } from "@/components/Icons";

export const PERSONAL_ITEMS = [
  { href: "/painel", label: "Início", Icon: Dumbbell },
  { href: "/painel/alunos", label: "Alunos", Icon: Users },
  { href: "/painel/mensagens", label: "Mensagens", Icon: Chat },
  { href: "/painel/exercicios", label: "Exercícios", Icon: List },
  { href: "/painel/agenda", label: "Agenda", Icon: Calendar },
  { href: "/painel/financeiro", label: "Financeiro", Icon: Money },
  { href: "/painel/checkins", label: "Check-ins", Icon: Check },
  { href: "/painel/automacoes", label: "Automações", Icon: Send },
];

const TAB_HREFS = ["/painel", "/painel/alunos", "/painel/mensagens", "/painel/agenda"];

export const PERSONAL_TABS = PERSONAL_ITEMS.filter((i) => TAB_HREFS.includes(i.href));
export const PERSONAL_MORE = PERSONAL_ITEMS.filter((i) => !TAB_HREFS.includes(i.href));
