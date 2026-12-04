import { expect, test } from "@playwright/test"

import { catalogIds, command, ensureApp, ensureDevices, login } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 2)
})

test("print do caso abre num modal na própria página, na tabela e no detalhe", async ({ page, context }) => {
  // Arrange
  const ids = await catalogIds(page.request, (n) => n === "CT_PIX_01-Caso-FAIL")
  const appId = await ensureApp(page.request)
  const res = await command(page.request, { type: "create_queue", input: { name: "print modal", appId, env: "hml", timeoutSec: 120, retries: 0, testIds: ids } })
  await page.goto(`/filas/${res.data!.queueId}`)
  await expect(page.getByTestId("queue-progress")).toContainText("1 de 1", { timeout: 60_000 })
  await page.getByRole("tab", { name: "Lista" }).click()
  const url = page.url()

  // Act
  await page.getByTestId("screenshot-thumb").first().click()

  // Assert
  await expect(page.getByTestId("screenshot-modal")).toBeVisible()
  await expect(page.getByTestId("screenshot-full")).toHaveJSProperty("complete", true)
  expect([page.url(), context.pages().length]).toEqual([url, 1])
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("screenshot-modal")).toHaveCount(0)
  await page.getByTestId("item-row").first().click()
  await page.getByRole("dialog").getByTestId("screenshot-thumb").first().click()
  await expect(page.getByTestId("screenshot-modal")).toBeVisible()
  expect(context.pages().length).toBe(1)
})
