import { expect, type Page, test } from "@playwright/test"

import { catalogIds, command, ensureApp, ensureDevices, login } from "./helpers"

async function finishedQueue(page: Page, names: string[], label: string) {
  const ids = await catalogIds(page.request, (n) => names.includes(n))
  const appId = await ensureApp(page.request)
  const res = await command(page.request, {
    type: "create_queue",
    input: { name: `comparar ${label} ${Date.now()}`, appId, env: "hml", timeoutSec: 120, retries: 0, testIds: ids },
  })
  const id = res.data!.queueId as string
  await expect.poll(async () => (await (await page.request.get(`/api/queues/${id}`)).json()).queue.status, { timeout: 90_000 }).toBe("done")
  return id
}

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 3)
})

test("comparar duas filas: abre pela fila com a anterior sugerida, mostra novos, removidos e o que continua falhando", async ({ page }) => {
  // Arrange
  const a = await finishedQueue(page, ["CT_LOGIN_01-Caso-PASS", "CT_LOGIN_03-Caso-FAIL", "CT_CARTOES_02-Caso-PASS"], "A")
  const b = await finishedQueue(page, ["CT_LOGIN_01-Caso-PASS", "CT_LOGIN_03-Caso-FAIL", "CT_CARTOES_03-Caso-PASS"], "B")
  await page.goto(`/filas/${b}`)

  // Act
  await page.getByTestId("open-compare-queue").click()

  // Assert
  await expect(page).toHaveURL(new RegExp(`/filas/comparar\\?.*a=${a}`))
  await expect(page.getByTestId("kpi-novo")).toContainText("1")
  await expect(page.getByTestId("kpi-continua")).toContainText("1")
  await expect(page.getByTestId("kpi-regressao")).toContainText("0")
  await expect(page.getByTestId("compare-row")).toHaveCount(4)
  await expect(page.getByTestId("compare-device").first()).toHaveText(/^server01 · farm-\d+/)
  await page.getByTestId("kpi-novo").click()
  await expect(page.getByTestId("compare-row")).toHaveCount(1)
  await expect(page.getByTestId("compare-row")).toHaveAttribute("data-kind", "novo")
  const csv = await page.request.get(`/api/queues/compare?a=${a}&b=${b}&format=csv`)
  expect((await csv.text()).includes("Removido;CT_CARTOES_02-Caso-PASS")).toBe(true)
})

test("escolher a fila no modal igual à tela Filas: busca, filtra e troca a fila B", async ({ page }) => {
  // Arrange
  const a = await finishedQueue(page, ["CT_LOGIN_01-Caso-PASS"], "modal-A")
  const b1 = await finishedQueue(page, ["CT_LOGIN_01-Caso-PASS"], "modal-B1")
  const b2 = await finishedQueue(page, ["CT_LOGIN_03-Caso-FAIL"], "modal-B2")
  await page.goto(`/filas/comparar?a=${a}&b=${b1}`)

  // Act
  await page.getByTestId("compare-b").click()
  const dialog = page.getByTestId("compare-b-dialog")
  await expect(dialog.locator(`[data-testid="queue-picker-row"][data-id="${a}"]`)).toHaveAttribute("aria-disabled", "true")
  await dialog.getByTestId("queue-picker-search").fill("modal-B2")
  await expect(dialog.getByTestId("queue-picker-row")).toHaveCount(1)
  await dialog.getByTestId("queue-picker-row").click()

  // Assert
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(new RegExp(`b=${b2}`))
  await expect(page.getByTestId("compare-b")).toContainText("modal-B2")
  await expect(page.getByTestId("kpi-novo")).toContainText("1")
})
