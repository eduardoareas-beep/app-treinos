// Telefone brasileiro: normaliza, valida e formata.

export type Phone = {
  valid: boolean;
  /** DDD + número, só dígitos (10 ou 11). Chave para detectar duplicados. */
  digits: string;
  display: string;
};

export function parsePhone(input: string): Phone {
  let d = input.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return { valid: false, digits: d, display: input.trim() };
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  const split = rest.length === 9 ? 5 : 4;
  return { valid: true, digits: d, display: `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}` };
}

/** Número para wa.me (com 55), ou null se o telefone não for válido. */
export function whatsappNumber(input: string | null | undefined): string | null {
  if (!input) return null;
  const p = parsePhone(input);
  return p.valid ? `55${p.digits}` : null;
}

/** Link de WhatsApp. Sem telefone válido, abre o WhatsApp para escolher o contato. */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  return `https://wa.me/${whatsappNumber(phone) ?? ""}?text=${encodeURIComponent(text)}`;
}
