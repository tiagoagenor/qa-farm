import { expect, request as pwRequest, test } from "@playwright/test"

import { catalogIds, command, ensureApp, ensureDevices, login } from "./helpers"

/** Fila terminada com 1 aprovado, 1 reprovado e 1 de infra (a massa simulada tem a senha "123456"). */
async function finishedQueue(page: import("@playwright/test").Page) {
  const ids = await catalogIds(page.request, (n) => ["CT_LOGIN_01-Caso-PASS", "CT_LOGIN_03-Caso-FAIL", "CT_PIX_05-Caso-INFRA"].includes(n))
  const appId = await ensureApp(page.request)
  const res = await command(page.request, {
    type: "create_queue",
    input: { name: `relatório ${Date.now()}`, appId, env: "hml", timeoutSec: 120, retries: 0, testIds: ids },
  })
  const id = res.data!.queueId as string
  await expect.poll(async () => (await (await page.request.get(`/api/queues/${id}`)).json()).queue.status, { timeout: 90_000 }).toBe("done")
  return id
}

test.beforeEach(async ({ page }) => {
  await login(page)
  await ensureDevices(page.request, 3)
})

test("relatório abre pela fila com veredito, indicadores e a análise de falhas agrupada", async ({ page }) => {
  // Arrange
  const id = await finishedQueue(page)
  await page.goto(`/filas/${id}`)

  // Act
  await page.getByTestId("open-report").click()

  // Assert
  await expect(page).toHaveURL(new RegExp(`/filas/${id}/relatorio`))
  await expect(page.getByTestId("report-verdict")).toHaveAttribute("data-kind", "reprovada")
  await expect(page.getByTestId("report-kpi")).toHaveCount(8)
  await expect(page.getByTestId("report-composition")).toBeVisible()
  await page.getByTestId("report-tab-falhas").click()
  await expect(page).toHaveURL(/aba=falhas/)
  await expect(page.getByTestId("report-group").first()).toBeVisible()
  await expect(page.getByTestId("report-case")).toHaveCount(2) // "com problema": reprovado + infra
  await expect(page.locator("body")).not.toContainText("123456")
})

test("exportações: CSV com BOM e sem senha, JSON versionado, Markdown com veredito", async ({ page }) => {
  // Arrange
  const id = await finishedQueue(page)
  const get = (f: string) => page.request.get(`/api/queues/${id}/report?format=${f}`)

  // Act
  const [csvRes, csvT, jsonRes, mdRes] = await Promise.all([get("csv"), get("csv-tentativas"), get("json"), get("md")])
  const csv = await csvRes.text()
  const all = csv + (await csvT.text()) + (await jsonRes.text()) + (await mdRes.text())

  // Assert
  expect([
    csvRes.headers()["content-disposition"].includes("attachment; filename=\"qafarm-relatorio-"),
    (await csvRes.body())[0] === 0xef,
    csv.split("\r\n")[0].replace("﻿", ""),
    (await jsonRes.json()).schema,
    (await mdRes.text()).includes("**REPROVADA**"),
    all.includes("123456"),
    all.includes("fake@teste.com"),
  ]).toEqual([true, true, "id;caso;arquivo;pasta;status;classe;tentativas;duracao_s;maquina;celular;conta;grupo_erro;passo;erro", "qafarm.report/v1", true, false, false])
})

test("relatório sem login responde 401", async ({ baseURL }) => {
  // Arrange
  const anon = await pwRequest.newContext({ baseURL })

  // Act
  const r = await anon.get("/api/queues/queue_20260101-000000_000000/report?format=csv")

  // Assert
  expect(r.status()).toBe(401)
})
