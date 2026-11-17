// Playwright não lê .env.* como o Next.js faz — carrega na mão aqui. Só as
// chaves TEST_* interessam pros testes; o servidor local já lê .env.local
// por conta própria (comportamento padrão do Next.js).
import fs from "node:fs";
import path from "node:path";

function loadEnvFile(file: string) {
  const full = path.join(process.cwd(), file);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env.test.local");

export const TEST_PERSONAL = {
  email: process.env.TEST_PERSONAL_EMAIL ?? "",
  password: process.env.TEST_PERSONAL_PASSWORD ?? "",
};

export const TEST_ALUNO = {
  email: process.env.TEST_ALUNO_EMAIL ?? "",
  password: process.env.TEST_ALUNO_PASSWORD ?? "",
};

if (!TEST_PERSONAL.email || !TEST_ALUNO.email) {
  throw new Error(
    "Credenciais de teste ausentes — confirme TEST_PERSONAL_EMAIL/PASSWORD e TEST_ALUNO_EMAIL/PASSWORD em .env.test.local.",
  );
}
