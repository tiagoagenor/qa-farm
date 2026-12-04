import fs from "node:fs"
import path from "node:path"

import { expect, test } from "@playwright/test"

import { makeZip } from "../tests/fixtures/ipa/make-zip"
import { command, ensureApp, login, tmpFile } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
})

test.afterEach(async ({ page }) => {
  await command(page.request, { type: "bs_set_enabled", enabled: false })
  const bs = await (await page.request.get("/api/browserstack")).json()
  for (const s of bs.slots) await command(page.request, { type: "bs_remove_slot", id: s.id })
})

/** .ipa sintético (Info.plist de exemplo) e único por execução, para não cair como duplicado */
function ipaFile(): string {
  const plist = fs.readFileSync(path.join(__dirname, "../tests/fixtures/ipa/Info.bin.plist"))
  const zip = makeZip([
    { name: "Payload/Exemplo.app/Info.plist", data: plist, deflate: true },
    { name: "Payload/Exemplo.app/build.txt", data: Buffer.from(String(Date.now())) },
  ])
  return tmpFile(`Exemplo-${Date.now()}.ipa`, zip)
}

test("iPhone no BrowserStack: envia o .ipa, adiciona o iPhone pelo modal e a fila de iPhone roda só nele", async ({ page }) => {
  // Arrange
  await ensureApp(page.request) // APK Android também existe: o diálogo separa os dois
  await page.goto("/apps")
  await page.getByTestId("apk-input").setInputFiles(ipaFile())
  await expect(page.getByTestId("upload-ok")).toContainText(".ipa aceito (iPhone)")
  await expect(page.getByTestId("upload-ok")).toContainText("com.exemplo.app · versão 7.30.0 (610)")
  await page.goto("/maquinas")
  const card = page.getByTestId("browserstack-card")
  await expect(card.getByTestId("bs-plan")).toContainText("Sessões em uso", { timeout: 20_000 })
  await card.getByTestId("bs-device-select").click()
  const dialog = page.getByTestId("bs-device-dialog")
  await dialog.getByTestId("bs-os-ios").click()
  await expect(dialog.getByRole("option")).toHaveText(["iPhone 15 · iOS 17"])
  await dialog.getByRole("option", { name: "iPhone 15 · iOS 17" }).click()
  await card.getByTestId("bs-add-slot").click()
  await expect(card.getByTestId("bs-slot-ios")).toHaveCount(1, { timeout: 15_000 })
  await card.getByTestId("bs-enabled").click()
  await expect(card).toContainText("Ligado", { timeout: 15_000 })

  // Act
  await page.goto("/testes?projeto=giat")
  await expect(page.getByTestId("tree-folder")).toHaveCount(3, { timeout: 20_000 })
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()
  await page.getByTestId("queue-platform-ios").click()
  await expect(page.getByTestId("queue-app-file")).toContainText(".ipa")
  await page.getByTestId("create-queue-submit").click()

  // Assert
  await expect(page).toHaveURL(/\/filas\/queue_/, { timeout: 30_000 })
  // 3 casos normais terminam; o caso INFRA do projeto simulado trava a única vaga (disjuntor), como no Android
  await expect(page.getByTestId("queue-progress")).toContainText("3 de 5 concluído(s)", { timeout: 120_000 })
  const id = page.url().split("/filas/")[1]
  await command(page.request, { type: "cancel_queue", queueId: id })
  const body = (await (await page.request.get(`/api/queues/${id}`)).json()) as {
    queue?: { platform?: string; items: Array<{ attempts: Array<{ serial: string }> }> }
  }
  const serials = new Set(body.queue!.items.flatMap((i) => i.attempts.map((a) => a.serial)))
  expect([body.queue!.platform, [...serials]]).toEqual(["ios", ["browserstack:1"]])
})

test("criar fila de iPhone sem iPhone ativo avisa e não deixa criar", async ({ page }) => {
  // Arrange
  await page.goto("/testes?projeto=giat")
  await expect(page.getByTestId("tree-folder")).toHaveCount(3, { timeout: 20_000 })
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()

  // Act
  await page.getByTestId("queue-platform-ios").click()

  // Assert
  await expect(page.getByTestId("queue-no-iphone")).toBeVisible()
  await expect(page.getByTestId("create-queue-submit")).toBeDisabled()
})
