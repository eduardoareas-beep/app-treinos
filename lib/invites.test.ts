import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteListText, inviteMessage, inviteState, inviteUrl, isTokenShape } from "@/lib/invites";
import { reengageMessage } from "@/lib/churn";
import { whatsappUrl } from "@/lib/phone";

test("token: 16+ caracteres base64url", () => {
  assert.ok(isTokenShape("Ab3_-Zq9Xk2LmN0pQr4StUvW"));
  assert.equal(isTokenShape("A1B2C3"), false); // o código curto não serve de token
  assert.equal(isTokenShape("tem espaço e / barra......"), false);
  assert.equal(isTokenShape(""), false);
});

test("monta o link sem barra duplicada", () => {
  assert.equal(inviteUrl("https://app.com/", "abc"), "https://app.com/convite/abc");
  assert.equal(inviteUrl("https://app.com", "abc"), "https://app.com/convite/abc");
});

test("WhatsApp: com telefone válido vai direto ao contato; sem, abre a escolha", () => {
  const text = "Oi! Acesse: https://app.com/convite/abc?x=1&y=2";
  const withPhone = whatsappUrl("(11) 99999-0001", text);
  assert.ok(withPhone.startsWith("https://wa.me/5511999990001?text="));
  assert.equal(decodeURIComponent(withPhone.split("text=")[1]), text);
  assert.ok(whatsappUrl(null, text).startsWith("https://wa.me/?text="));
  assert.ok(whatsappUrl("12", text).startsWith("https://wa.me/?text="));
});

test("mensagem usa o primeiro nome e o nome do personal", () => {
  const m = inviteMessage("Carla", "João da Silva", "https://app.com/convite/abc");
  assert.match(m, /Oi, João!/);
  assert.match(m, /Carla convidou/);
  assert.match(m, /https:\/\/app.com\/convite\/abc$/);
  assert.match(inviteMessage(null, "Ana", "u"), /Seu personal convidou/);
});

test("mensagem de reengajamento usa o primeiro nome e o nome do personal, sem falar de convite", () => {
  const m = reengageMessage("Carla", "João da Silva");
  assert.match(m, /Oi, João!/);
  assert.match(m, /Carla/);
  assert.doesNotMatch(m, /convidou/);
  assert.match(reengageMessage(null, "Ana"), /seu personal/);
});

test("estado do convite: ativo, usado, revogado e vencido", () => {
  const now = new Date("2026-10-25T12:00:00Z");
  const base = { used_at: null, revoked_at: null, expires_at: "2026-11-01T00:00:00Z" };
  assert.equal(inviteState(base, now), "ativo");
  assert.equal(inviteState({ ...base, used_at: "2026-10-24T00:00:00Z" }, now), "usado");
  assert.equal(inviteState({ ...base, revoked_at: "2026-10-24T00:00:00Z" }, now), "revogado");
  assert.equal(inviteState({ ...base, expires_at: "2026-10-25T11:00:00Z" }, now), "expirado");
});

test("lista para copiar", () => {
  assert.equal(inviteListText([{ name: "Ana", url: "u1" }, { name: "Bia", url: "u2" }]), "Ana: u1\nBia: u2");
});
