// Fixtures de login para os testes E2E. Usa as contas de teste reais de
// produção (.env.test.local) — nunca cria/edita essas duas contas, só loga.
import { test as base, expect, type Page } from "@playwright/test";
import { TEST_ALUNO, TEST_PERSONAL } from "./env";

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  // getByLabel("Senha") também resolve pro botão "Mostrar senha" (aria-controls
  // aponta pro campo) — usa o id direto pra não dar match ambíguo.
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

type Fixtures = {
  personalPage: Page;
  alunoPage: Page;
};

export const test = base.extend<Fixtures>({
  personalPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, TEST_PERSONAL.email, TEST_PERSONAL.password);
    await page.waitForURL(/\/painel/, { timeout: 15_000 });
    await use(page);
    await context.close();
  },
  alunoPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, TEST_ALUNO.email, TEST_ALUNO.password);
    await page.waitForURL(/\/treino/, { timeout: 15_000 });
    await use(page);
    await context.close();
  },
});

export { expect };

// Prefixo de tudo que um teste cria em produção — nunca usar pra dado real.
// Cada teste que cria algo precisa apagar no final (ver afterEach nos specs).
export const E2E_PREFIX = "[E2E]";
export const E2E_EMAIL_DOMAIN = "e2e.invalid";
