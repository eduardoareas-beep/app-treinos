import { test, expect } from "./fixtures";

test.describe("treino › aluno", () => {
  test("home do aluno carrega com navegação inferior", async ({ alunoPage: page }) => {
    await expect(page).toHaveURL(/\/treino/);
    // Não assume fichas/estado específico (dado real da conta de teste pode mudar) —
    // só confirma que a casca da área do aluno renderizou sem erro.
    await expect(page.getByRole("link", { name: /treino/i }).first()).toBeVisible();
  });

  test("evolução e configurações são acessíveis", async ({ alunoPage: page }) => {
    await page.goto("/treino/progresso");
    await expect(page).toHaveURL(/\/treino\/progresso/);
    await expect(page.locator("body")).not.toContainText("Application error");

    await page.goto("/treino/configuracoes");
    await expect(page).toHaveURL(/\/treino\/configuracoes/);
    await expect(page.getByText("Sair")).toBeVisible();
  });
});
