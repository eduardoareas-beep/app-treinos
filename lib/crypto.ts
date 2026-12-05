import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

// AES-256-GCM para a chave de API do personal. A chave vem de PAYMENT_KEY_SECRET
// (só no servidor): gere com `openssl rand -base64 32`.
// Formato guardado: v1.<iv>.<tag>.<texto> em base64url.

/** O segredo serve para cifrar (existe e tem tamanho mínimo). */
export function secretUsable(secret = process.env.PAYMENT_KEY_SECRET): secret is string {
  return !!secret && secret.length >= 16;
}

function keyFrom(secret: string | undefined): Buffer {
  if (!secretUsable(secret)) throw new Error("PAYMENT_KEY_SECRET ausente ou curto demais");
  return createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string, secret = process.env.PAYMENT_KEY_SECRET): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, enc].map((p, i) => (i === 0 ? p : (p as Buffer).toString("base64url"))).join(".");
}

export function decryptSecret(payload: string, secret = process.env.PAYMENT_KEY_SECRET): string {
  const [version, iv, tag, enc] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !enc) throw new Error("formato inválido");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64url")), decipher.final()]).toString("utf8");
}

/** Token aleatório (64 hex) para o webhook; nunca é a chave de API. */
export function newWebhookToken(): string {
  return randomBytes(32).toString("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
