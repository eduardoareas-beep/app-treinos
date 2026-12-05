import type { Role } from "@/lib/types";

// Para onde cada papel vai depois de entrar. Sem papel (conta sem perfil) a
// raiz explica o problema em vez de mandar de uma área protegida para outra.
export const HOME: Record<Role, string> = { personal: "/painel", aluno: "/treino" };

export function homeFor(role: Role | null | undefined): string {
  return role ? HOME[role] : "/";
}

/** Caminho interno vindo de ?next=; qualquer outra coisa (outro site, //host) vira o fallback. */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
