import { expect, test } from "@playwright/test"

import { command, ensureDevices, login } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
})

test.afterEach(async ({ page }) => {
  // o estado do runner é compartilhado entre os testes: religa se ficou desligado
  await command(page.request, { type: "start_device", serial: "emulator-5556" })
})

test("Celulares: desligar um celular só e ligar de novo pelo cartão", async ({ page }) => {
  // Arrange
  await ensureDevices(page.request, 2)
  await page.goto("/celulares")
  const card = page.locator('[data-testid="device-card"][data-serial="emulator-5556"]')
  await expect(card).toHaveAttribute("data-state", "ready", { timeout: 20_000 })
  const badge = page.getByTestId("nav-badge-celulares")
  await expect(badge).toHaveText(/^\d+\/\d+$/, { timeout: 10_000 })
  const [active, all] = (await badge.innerText()).split("/").map(Number)

  // Act
  await card.getByRole("button", { name: /Ações de/ }).click()
  await page.getByTestId("device-stop-one").click()
  await expect(card.getByText("Desligado por você")).toBeVisible({ timeout: 20_000 })
  await expect(badge).toHaveText(`${active - 1}/${all}`, { timeout: 10_000 }) // desligado conta no total, não nos ativos
  const other = await page.locator('[data-testid="device-card"][data-serial="emulator-5554"]').getAttribute("data-state")
  await card.getByTestId("device-start-one-card").click()

  // Assert
  await expect(card).toHaveAttribute("data-state", "ready", { timeout: 30_000 })
  expect(other).toBe("ready")
})
