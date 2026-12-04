import { expect, type Page, test } from "@playwright/test"

import { catalogIds, command, ensureApp, ensureDevices, login } from "./helpers"

async function queueOf(page: Page, label: string, extra: Record<string, unknown> = {}) {
  const ids = await catalogIds(page.request, (n) => n.startsWith("CT_LOGIN_0"))
  const appId = await ensureApp(page.request)
  const res = await command(page.request, {
    type: "create_queue",
    input: { name: `ao vivo ${label} ${Date.now()}`, appId, env: "hml", timeoutSec: 120, retries: 0, allowSameAccount: true, testIds: ids, ...extra },
  })
  return res.data!.queueId as string
}
const done = async (page: Page, id: string) =>
  expect.poll(async () => (await (await page.request.get(`/api/queues/${id}`)).json()).queue.status, { timeout: 90_000 }).toBe("done")

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 4)
})

test("Ao vivo × referência: sem referência sugere a anterior; escolhida, mostra gráfico pareado e KPIs", async ({ page }) => {
  // Arrange
  const a = await queueOf(page, "A")
  await done(page, a)
  const b = await queueOf(page, "B")
  await page.goto(`/filas/${b}`)

  // Act
  await page.getByTestId("open-live-compare").click()
  await expect(page.getByTestId("live-no-baseline")).toBeVisible()
  await expect(page.getByTestId("live-use-suggestion")).toContainText("ao vivo A")
  await page.getByTestId("live-use-suggestion").click()

  // Assert
  await expect(page.getByTestId("live-baseline")).toContainText("ao vivo A", { timeout: 15_000 })
  await done(page, b)
  await expect(page.getByTestId("duel-chart")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId("live-kpi-pareados")).toContainText("8") // 9 casos − 1 infra (inconclusivo)
  await expect(page.getByTestId("live-kpi-regressao")).toContainText("0")
  await expect(page.getByTestId("live-verdict")).toContainText("mesmo número de falhas")
  await page.getByTestId("duel-chart").hover()
  await expect(page.getByTestId("duel-tooltip")).toContainText("Caso")
})

test("criar fila com 'Comparar com' no Avançado já deixa a referência escolhida", async ({ page }) => {
  // Arrange
  const a = await queueOf(page, "ref")
  await done(page, a)
  await page.goto("/testes?projeto=robot")
  await page.getByTestId("catalog-search").fill("CT_LOGIN_01-Caso-PASS")
  await page.getByTestId("select-visible").click()
  await page.getByTestId("open-create-queue").click()

  // Act
  await expect(page.getByTestId("queue-advanced-summary")).toContainText("compara com ao vivo ref")
  await page.getByTestId("create-queue-submit").click()
  await expect(page).toHaveURL(/\/filas\/queue_/, { timeout: 30_000 })
  await page.getByTestId("open-live-compare").click()

  // Assert
  await expect(page.getByTestId("live-baseline")).toContainText("ao vivo ref")
})
