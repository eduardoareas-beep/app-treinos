import { test, expect, E2E_PREFIX } from "./fixtures";
import { deleteE2EStudents } from "./cleanup";

test.describe("painel › alunos", () => {
  test.afterEach(async () => {
    await deleteE2EStudents();
  });

  test("lista carrega e cria um aluno novo", async ({ personalPage: page }) => {
    await page.goto("/painel/alunos");
    await expect(page.getByRole("heading", { name: "Alunos" })).toBeVisible();

    const name = `${E2E_PREFIX} Aluno ${Date.now()}`;
    await page.getByRole("button", { name: "Novo aluno" }).click();
    await page.getByPlaceholder("Nome completo").fill(name);
    await page.getByPlaceholder("Ex: Hipertrofia").fill("Teste automatizado");
    await page.getByRole("button", { name: "Salvar e configurar aluno" }).click();

    await expect(page).toHaveURL(/\/painel\/alunos\/[^/]+$/);
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText("Próximos passos")).toBeVisible();
  });

  test("abrir um aluno criado mostra a aba Fichas de treino e o código de convite", async ({
    personalPage: page,
  }) => {
    const name = `${E2E_PREFIX} Aluno ${Date.now()}`;
    await page.goto("/painel/alunos");
    await page.getByRole("button", { name: "Novo aluno" }).click();
    await page.getByPlaceholder("Nome completo").fill(name);
    await page.getByRole("button", { name: "Salvar e configurar aluno" }).click();

    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText("Criar a ficha de treino")).toBeVisible();
    await expect(page.getByText("Convidar o aluno")).toBeVisible();
    await expect(page.getByText("Fichas de treino")).toBeVisible();
    await expect(page.getByText("Código de convite")).toBeVisible();
  });

  test("busca filtra a lista", async ({ personalPage: page }) => {
    const name = `${E2E_PREFIX} Buscável ${Date.now()}`;
    await page.goto("/painel/alunos");
    await page.getByRole("button", { name: "Novo aluno" }).click();
    await page.getByPlaceholder("Nome completo").fill(name);
    await page.getByRole("button", { name: "Salvar e configurar aluno" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await page.goto("/painel/alunos");

    await page.getByPlaceholder("Buscar por nome, e-mail ou telefone").fill("zzz-nao-deveria-existir-zzz");
    await expect(page.getByText(name)).not.toBeVisible();

    await page.getByPlaceholder("Buscar por nome, e-mail ou telefone").fill(name);
    await expect(page.getByText(name)).toBeVisible();
  });
});
