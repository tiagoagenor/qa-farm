import { expect, test } from "@playwright/test"

import { catalogIds, command, ensureApp, ensureDevices, login } from "./helpers"

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 3)
})

test("fila mostra quantos celulares usou, o máximo em paralelo e os casos de cada celular", async ({ page }) => {
  // Arrange
  const ids = await catalogIds(page.request, (n) => ["CT_LOGIN_01-Caso-PASS", "CT_CARTOES_02-Caso-PASS", "CT_CARTOES_03-Caso-PASS"].includes(n))
  const appId = await ensureApp(page.request)
  const res = await command(page.request, {
    type: "create_queue",
    input: { name: `celulares ${Date.now()}`, appId, env: "hml", timeoutSec: 120, retries: 0, testIds: ids },
  })
  const id = res.data!.queueId as string
  await expect.poll(async () => (await (await page.request.get(`/api/queues/${id}`)).json()).queue.status, { timeout: 90_000 }).toBe("done")
  await page.goto(`/filas/${id}`)

  // Act
  await page.getByTestId("devices-used-toggle").click()
  const rows = page.getByTestId("device-used-row")
  const n = await rows.count()
  await rows.first().click()

  // Assert
  await expect(page.getByTestId("devices-used")).toContainText(`Celulares usados: ${n}`)
  const peak = Number(await page.getByTestId("devices-peak").innerText())
  expect(n >= 1 && peak >= 1 && peak <= n).toBe(true)
  await expect(page.getByTestId("devices-used").getByRole("button", { name: /CT_(LOGIN|CARTOES)_0\d-Caso-PASS/ }).first()).toBeVisible()
  const q = (await (await page.request.get(`/api/queues/${id}`)).json()).queue
  expect(q.items.every((i: { attempts: Array<{ device?: string }> }) => i.attempts.every((a) => !!a.device))).toBe(true)
})
