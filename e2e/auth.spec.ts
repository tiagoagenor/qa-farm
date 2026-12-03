import { expect, request as pwRequest, test } from "@playwright/test"

import { PASSWORD, USER } from "./helpers"

for (const [caso, user, pass] of [
  ["senha errada", USER, "senha-errada"],
  ["usuário errado", "outro", PASSWORD],
]) {
  test(`${caso} mostra erro e não entra`, async ({ page }) => {
    // Arrange
    await page.goto("/filas")

    // Act
    await page.getByLabel("Usuário").fill(user)
    await page.getByLabel("Senha").fill(pass)
    await page.getByRole("button", { name: "Entrar" }).click()

    // Assert
    await expect(page.getByTestId("login-error")).toHaveText("Usuário ou senha incorretos")
    await expect(page).toHaveURL(/\/login/)
  })
}

test("usuário e senha certos entram e voltam para a página pedida", async ({ page }) => {
  // Arrange
  await page.goto("/celulares")

  // Act
  await page.getByLabel("Usuário").fill(USER)
  await page.getByLabel("Senha").fill(PASSWORD)
  await page.getByRole("button", { name: "Entrar" }).click()

  // Assert
  await expect(page).toHaveURL(/\/celulares$/)
  await expect(page.getByRole("heading", { name: "Celulares" })).toBeVisible()
})

test("API sem login responde 401", async ({ baseURL }) => {
  // Arrange
  const anon = await pwRequest.newContext({ baseURL })

  // Act
  const responses = await Promise.all([anon.get("/api/queues"), anon.post("/api/upload?name=x.apk", { data: "PK" }), anon.get("/api/runs/x/y")])

  // Assert
  expect(responses.map((r) => r.status())).toEqual([401, 401, 401])
})
