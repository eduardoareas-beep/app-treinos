import { test, expect } from "./fixtures";
import { TEST_PERSONAL } from "./env";

test.describe("login", () => {
  test("personal entra e cai no painel", async ({ personalPage }) => {
    await expect(personalPage).toHaveURL(/\/painel/);
    await expect(personalPage.getByText("Sair")).toBeVisible();
  });

  test("aluno entra e cai no treino", async ({ alunoPage }) => {
    await expect(alunoPage).toHaveURL(/\/treino/);
  });

  test("senha errada mostra erro, sem navegar", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(TEST_PERSONAL.email);
    await page.locator("#password").fill("senha-errada-de-propósito");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("personal não acessa /treino, aluno não acessa /painel", async ({ personalPage, alunoPage }) => {
    await personalPage.goto("/treino");
    await expect(personalPage).toHaveURL(/\/painel/);

    await alunoPage.goto("/painel");
    await expect(alunoPage).toHaveURL(/\/treino/);
  });

  test("sair volta pro login e protege as rotas de novo", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(TEST_PERSONAL.email);
    await page.locator("#password").fill(TEST_PERSONAL.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/painel/);

    await page.getByText("Sair").click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/painel/alunos");
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });
});

test.describe("recuperação de senha", () => {
  test("link de esqueci a senha está na tela de login", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Esqueci minha senha")).toBeVisible();
  });
});

