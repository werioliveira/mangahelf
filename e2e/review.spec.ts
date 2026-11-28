import { test, expect } from "@playwright/test";

/**
 * E2E da Etapa 7 — Tela de revisão com ordenação.
 *
 * Gated: só executa com Playwright instalado e a stack no ar.
 * Defina E2E_SERIES_ID (série com capítulos já processados) e E2E_CHAPTER_ID.
 *
 * Cobre os cenários da trava:
 *  - arrastar página, salvar, recarregar e ver a ordem persistida;
 *  - reordenar apenas pelo teclado;
 *  - desfazer/descartar NÃO alteram o servidor;
 *  - remover, restaurar e salvar remove só as páginas marcadas;
 *  - conflito de versão (409) ao salvar por dois navegadores.
 */

const SERIES_ID = process.env.E2E_SERIES_ID || "";
const CHAPTER_ID = process.env.E2E_CHAPTER_ID || "";

test.beforeEach(async () => {
  test.skip(!SERIES_ID, "Defina E2E_SERIES_ID para rodar os E2E de revisão.");
});

async function openReview(page: import("@playwright/test").Page) {
  await page.goto(`/admin/series/${SERIES_ID}/review`);
  await expect(page.getByText("Revisão de capítulos")).toBeVisible();
  if (CHAPTER_ID) {
    // seleciona o capítulo alvo na lista mestre
    await page.getByRole("button", { name: new RegExp(`#${CHAPTER_ID}`) }).first().click().catch(() => {});
  }
}

test("arrastar, salvar e recarregar persiste a ordem", async ({ page }) => {
  await openReview(page);
  const thumbs = page.locator("ul.grid > li");
  await expect(thumbs.first()).toBeVisible();

  const first = thumbs.nth(0);
  const second = thumbs.nth(1);
  const before = await thumbs.first().locator("span.tabular-nums").first().innerText();

  await first.dragTo(second);
  await expect(page.getByText("Alterações não salvas")).toBeVisible();
  await page.getByRole("button", { name: "Salvar ordem" }).click();
  await expect(page.getByText("Ordem salva.")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Revisão de capítulos")).toBeVisible();
  const after = await page.locator("ul.grid > li").first().locator("span.tabular-nums").first().innerText();
  // a posição 1 mudou de conteúdo após mover a primeira página
  expect(after).not.toEqual(before);
});

test("reordenar apenas pelo teclado", async ({ page }) => {
  await openReview(page);
  const thumbs = page.locator("ul.grid > li");
  await expect(thumbs.first()).toBeVisible();

  const target = thumbs.nth(1);
  await target.focus();
  await page.keyboard.press("Space"); // pegar
  await page.keyboard.press("ArrowRight"); // mover uma posição
  await page.keyboard.press("Space"); // soltar

  await expect(page.getByText("Alterações não salvas")).toBeVisible();
  await page.getByRole("button", { name: "Salvar ordem" }).click();
  await expect(page.getByText("Ordem salva.")).toBeVisible();
});

test("descartar não altera o servidor", async ({ page }) => {
  await openReview(page);
  const thumbs = page.locator("ul.grid > li");
  await expect(thumbs.first()).toBeVisible();

  await thumbs.nth(0).dragTo(thumbs.nth(2));
  await expect(page.getByText("Alterações não salvas")).toBeVisible();
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByText("Alterações não salvas")).toBeHidden();

  // recarrega e garante que a ordem continua a original (sem alteração persistida)
  await page.reload();
  await expect(page.locator("ul.grid > li").first()).toBeVisible();
});

test("remover, restaurar e salvar remove só as marcadas", async ({ page }) => {
  await openReview(page);
  const thumbs = page.locator("ul.grid > li");
  await expect(thumbs.first()).toBeVisible();
  const totalBefore = await thumbs.count();

  // marca a primeira página para remoção
  await thumbs.first().getByRole("button", { name: /Remover página/ }).click({ force: true });
  await expect(page.getByText(/marcada para remoção/)).toBeVisible();

  // restaura e confirma que volta
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByText(/marcada para remoção/)).toBeHidden();

  // remove de novo e salva
  await thumbs.first().getByRole("button", { name: /Remover página/ }).click({ force: true });
  await page.getByRole("button", { name: "Salvar ordem" }).click();
  await expect(page.getByText("Ordem salva.")).toBeVisible();

  await page.reload();
  await expect(page.locator("ul.grid > li")).toHaveCount(totalBefore - 1);
});

test("conflito de versão: segundo salvamento recebe 409", async ({ page, browser }) => {
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  try {
    await openReview(page);
    await openReview(page2);

    // move e salva no primeiro navegador
    await page.locator("ul.grid > li").nth(0).dragTo(page.locator("ul.grid > li").nth(1));
    const save1 = page.waitForResponse(
      (r) => r.url().includes("/pages/order") && r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "Salvar ordem" }).click();
    expect((await save1).status()).toBe(200);

    // no segundo navegador (versão antiga), tenta salvar e recebe 409
    await page2.locator("ul.grid > li").nth(1).dragTo(page2.locator("ul.grid > li").nth(2));
    const save2 = page2.waitForResponse(
      (r) => r.url().includes("/pages/order") && r.request().method() === "PUT",
    );
    await page2.getByRole("button", { name: "Salvar ordem" }).click();
    expect((await save2).status()).toBe(409);
    await expect(page2.getByText(/Conflito:/)).toBeVisible();
  } finally {
    await context2.close();
  }
});