import { test, expect, E2E_PREFIX } from "./fixtures";
import { deleteE2EStudents } from "./cleanup";

test.describe("painel › construtor de ficha", () => {
  test.afterEach(async () => {
    await deleteE2EStudents();
  });

  test("criar aluno → nova ficha → adicionar dia de treino", async ({ personalPage: page }) => {
    const name = `${E2E_PREFIX} Ficha ${Date.now()}`;

    await page.goto("/painel/alunos");
    await page.getByRole("button", { name: "Novo aluno" }).click();
    await page.getByPlaceholder("Nome completo").fill(name);
    await page.getByRole("button", { name: "Salvar" }).click();
    await page.getByText(name).click();

    await page.getByRole("button", { name: "Nova ficha" }).click();
    await expect(page).toHaveURL(/\/ficha\//);

    await expect(page.locator("input").first()).toHaveValue(/^Ficha \d+$/);

    await page.getByRole("button", { name: "Adicionar dia de treino" }).click();
    await expect(page.getByText("A", { exact: true })).toBeVisible({ timeout: 10_000 });
  });

  test("duas fichas ativas no mesmo aluno mostram o aviso", async ({ personalPage: page }) => {
    const name = `${E2E_PREFIX} DuasAtivas ${Date.now()}`;

    await page.goto("/painel/alunos");
    await page.getByRole("button", { name: "Novo aluno" }).click();
    await page.getByPlaceholder("Nome completo").fill(name);
    await page.getByRole("button", { name: "Salvar" }).click();
    await page.getByText(name).click();
    await page.waitForURL(/\/painel\/alunos\/[^/]+$/);
    const studentUrl = page.url();

    // Primeira ficha: aluno ainda não tem nenhuma ativa, cria direto.
    await page.getByRole("button", { name: "Nova ficha" }).click();
    await expect(page).toHaveURL(/\/ficha\//);
    await page.goto(studentUrl);
    await expect(page.getByRole("button", { name: "Nova ficha" })).toBeVisible();

    // Segunda ficha: já existe uma ativa → pergunta antes de criar.
    await page.getByRole("button", { name: "Nova ficha" }).click();
    await expect(page.getByText("O que fazer com ela antes de criar a nova?")).toBeVisible();
    await page.getByRole("button", { name: "Manter as duas e criar" }).click();
    await expect(page).toHaveURL(/\/ficha\//);

    await page.goto(studentUrl);
    await expect(page.getByText(/fichas ativas ao mesmo tempo/)).toBeVisible();
  });
});
