import { expect, test } from "@playwright/test"

import { ensureApp, ensureDevices, login } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 3)
  await ensureApp(page.request)
})

test("Rodar em…: escolhe um caso e um celular, a fila roda só nele", async ({ page }) => {
  // Arrange
  await page.goto("/testes?projeto=robot")
  await page.getByTestId("catalog-search").fill("CT_LOGIN_01-Caso-PASS")
  const row = page.getByTestId("catalog-row").filter({ hasText: "CT_LOGIN_01-Caso-PASS" }).first()
  await expect(row).toBeVisible()

  // Act
  await row.hover()
  await row.getByTestId("catalog-row-run-on").click()
  const dialog = page.getByTestId("run-on-dialog")
  await dialog.getByTestId("run-on-filter").fill("5556")
  await dialog.locator('[data-testid="run-on-device"][data-serial="emulator-5556"]').click()
  await expect(dialog.getByTestId("run-on-shots")).toContainText("Todos os passos")
  await dialog.getByTestId("run-on-submit").click()

  // Assert
  await expect(page).toHaveURL(/\/filas\/queue_/, { timeout: 30_000 })
  await expect(page.getByText("Preso ao celular emulator-5556")).toBeVisible()
  await expect(page.getByTestId("queue-progress")).toContainText("1 de 1", { timeout: 60_000 })
  await expect(page.getByTestId("item-row").first()).toContainText("emulator-5556")
})

test("criar fila: repetir em físico/BrowserStack vem ligado e prints podem ser de todos os passos", async ({
  page,
}) => {
  // Arrange
  await page.goto("/testes?projeto=robot")
  await page.getByTestId("catalog-search").fill("CT_LOGIN_01-Caso-PASS")
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()

  // Act
  await expect(page.getByTestId("queue-retry-physical")).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("queue-retry-cloud")).toHaveAttribute("aria-checked", "true")
  await page.getByTestId("queue-shots").click()
  await page.getByRole("option", { name: "Todos os passos" }).click()
  await page.getByTestId("create-queue-submit").click()

  // Assert
  await expect(page).toHaveURL(/\/filas\/queue_/, { timeout: 30_000 })
  await expect(
    page.getByText(/falhas repetidas em físico\/BrowserStack · prints de todos os passos/),
  ).toBeVisible()
})

test("GI-App-Test com prints de todos os passos: aba Passo a passo mostra cada ação com o print e vai para a falha", async ({
  page,
}) => {
  // Arrange
  await page.goto("/testes?projeto=giat")
  await expect(page.getByTestId("tree-folder")).toHaveCount(3, { timeout: 20_000 })
  await page.getByTestId("catalog-search").fill("ct_login_02_FAIL")
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()
  await page.getByTestId("queue-shots").click()
  await page.getByRole("option", { name: "Todos os passos" }).click()
  await page.getByTestId("queue-retry-physical").click() // sem repetição: 1 tentativa só
  await page.getByTestId("queue-retry-cloud").click()
  await page.getByRole("dialog").getByText("Tentativas extras").locator("..").getByRole("combobox").click()
  await page.getByRole("option", { name: "0", exact: true }).click()
  await page.getByTestId("create-queue-submit").click()
  await expect(page).toHaveURL(/\/filas\/queue_/, { timeout: 30_000 })
  await expect(page.getByTestId("queue-progress")).toContainText("1 de 1", { timeout: 60_000 })

  // Act
  await page.getByTestId("item-row").first().click()
  await page.getByTestId("tab-passos").click()

  // Assert
  await expect(page.getByTestId("tab-passos")).toHaveText("Passo a passo (3)")
  await expect(page.getByTestId("step-row")).toHaveCount(2) // só ações com print (a leitura getText fica escondida)
  await page.getByTestId("steps-only-shots").click()
  await expect(page.getByTestId("step-row")).toHaveCount(3)
  await expect(page.locator('[data-testid="step-row"][data-ok="false"]')).toContainText("expectVisible")
  await page.getByTestId("step-thumb").last().click()
  await expect(page.getByTestId("step-shot-dialog")).toContainText("Passo 3")
  const src = await page.getByTestId("step-shot-dialog").locator("img").getAttribute("src")
  expect((await page.request.get(src!)).headers()["content-type"]).toBe("image/png")
})

test("criar fila: modal sem rolagem lateral, mesmo com resumo longo no Avançado", async ({ page }) => {
  // Arrange
  await page.goto("/testes?projeto=giat")
  await expect(page.getByTestId("tree-folder")).toHaveCount(3, { timeout: 20_000 })
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()
  const summary = page.getByTestId("queue-advanced-summary")
  await expect(summary).toBeVisible()

  // Act: um nome de fila de referência bem comprido no resumo
  await summary.evaluate((el) => {
    el.textContent += " · compara com " + "7.27.0-2470-cartoes-regressao-completa-".repeat(4)
  })

  // Assert
  const scroll = page.getByRole("dialog").locator(".overflow-y-auto").first()
  const [sw, cw] = await scroll.evaluate((el) => [el.scrollWidth, el.clientWidth])
  expect(sw).toBeLessThanOrEqual(cw)
})
