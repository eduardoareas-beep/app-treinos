import { whatsappNumber } from "@/lib/phone";

// Convite por link: o token (24 caracteres base64url, gerado no banco) só
// existe no link; o banco guarda o hash. Aqui ficam as partes puras.

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function isTokenShape(token: string): boolean {
  return TOKEN_RE.test(token);
}

export function inviteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/convite/${token}`;
}

export function inviteMessage(personalName: string | null, studentName: string, url: string): string {
  const first = studentName.trim().split(/\s+/)[0] || "";
  const who = personalName?.trim() || "Seu personal";
  return `Oi${first ? `, ${first}` : ""}! ${who} convidou você para o Treino. Acesse seus treinos por aqui: ${url}`;
}

// Reengajamento (aluno sumido/em risco): não é sobre vincular a conta, é só puxar assunto.
export function reengageMessage(personalName: string | null, studentName: string): string {
  const first = studentName.trim().split(/\s+/)[0] || "";
  const who = personalName?.trim() || "seu personal";
  return `Oi${first ? `, ${first}` : ""}! Aqui é ${who}. Tudo bem? Faz um tempo que não vejo você treinar, aconteceu alguma coisa?`;
}

/** Link de WhatsApp. Sem telefone válido, abre o WhatsApp para escolher o contato. */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  const n = whatsappNumber(phone);
  return `https://wa.me/${n ?? ""}?text=${encodeURIComponent(text)}`;
}

export type InviteState = "ativo" | "usado" | "revogado" | "expirado";

export function inviteState(
  invite: { used_at: string | null; revoked_at: string | null; expires_at: string },
  now: Date = new Date(),
): InviteState {
  if (invite.used_at) return "usado";
  if (invite.revoked_at) return "revogado";
  if (new Date(invite.expires_at) <= now) return "expirado";
  return "ativo";
}

/** Lista "Nome: link", uma por linha, para copiar e colar. */
export function inviteListText(items: { name: string; url: string }[]): string {
  return items.map((i) => `${i.name}: ${i.url}`).join("\n");
}

export const INVITE_ERRORS: Record<string, string> = {
  invalid: "Este link não existe. Peça um novo ao seu personal.",
  used: "Este link já foi usado. Se foi você, é só entrar na sua conta.",
  expired: "Este link venceu. Peça um novo ao seu personal.",
  revoked: "Este link foi cancelado. Peça um novo ao seu personal.",
};
