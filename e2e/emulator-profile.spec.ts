import { expect, test } from "@playwright/test"

import { command, login } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
})

test.afterEach(async ({ page }) => {
  // volta ao perfil padrão (o estado do runner é compartilhado entre os testes)
  await command(page.request, { type: "set_emulator_profile", profile: { ramMb: 2048, lcdWidth: 720, lcdHeight: 1600, lcdDensity: 320 } })
})

test("Celulares: escolher memória e tela dos emuladores do servidor e ver o perfil novo", async ({ page }) => {
  // Arrange
  await page.goto("/celulares")
  await page.locator('[data-testid="emulator-profile-open"][data-machine="mestre"]').first().click()
  const dialog = page.getByTestId("emulator-profile-dialog")

  // Act
  await dialog.getByTestId("emulator-profile-ram").click()
  await page.getByRole("option", { name: "4 GB" }).click()
  await dialog.getByTestId("emulator-profile-screen").click()
  await page.getByRole("option", { name: /1080 × 2400/ }).click()
  await dialog.getByTestId("emulator-profile-save").click()

  // Assert
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/Emuladores deste servidor: 1080×2400 · 420 dpi · 4 GB/)).toBeVisible({ timeout: 10_000 })
})

test("valores fora do permitido não deixam salvar", async ({ page }) => {
  // Arrange
  await page.goto("/celulares")
  await page.locator('[data-testid="emulator-profile-open"][data-machine="mestre"]').first().click()
  const dialog = page.getByTestId("emulator-profile-dialog")

  // Act
  await dialog.getByTestId("emulator-profile-width").fill("100")

  // Assert
  await expect(dialog.getByRole("alert")).toBeVisible()
  await expect(dialog.getByTestId("emulator-profile-save")).toBeDisabled()
})
