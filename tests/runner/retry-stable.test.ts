import { afterEach, describe, expect, it } from "vitest"

import type { Queue } from "@/core/types"

import { type Harness, makeHarness, queueInput } from "./harness"

let h: Harness | null = null
afterEach(async () => {
  await h?.cleanup()
  h = null
})

const live = (id: string) => h!.runner.snapshotForTests().queues.find((q) => q.id === id)
const done = (q: Queue | undefined) => !!q && (q.status === "done" || q.status === "canceled")
const ready = (serial: string) => h!.runner.snapshotForTests().devices.find((d) => d.serial === serial)?.state === "ready"

describe("repetir falhas em celular físico ou BrowserStack", () => {
  it("falhou no emulador: a repetição espera o físico, mesmo com o emulador livre, e grava o tipo do celular", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1, physical: ["FAKE-PHYSICAL-01"] })
    await h.tickUntil(() => ready("emulator-5554") || undefined)
    const ids = await h.catalogIds((n) => n === "CT_LOGIN_03-Caso-FAIL")
    const qid = (await h.command({ type: "create_queue", input: { ...queueInput(ids, { retries: 1 }), retryOnStable: true } })).data!
      .queueId as string
    await h.tickUntil(() => live(qid)!.items[0].attempts.length === 1 || undefined)

    // Act
    await h.command({ type: "set_physical", serial: "FAKE-PHYSICAL-01", enabled: true })
    const q = await h.tickUntil(() => (done(live(qid)) ? live(qid) : undefined), 30_000)

    // Assert
    const atts = q.items[0].attempts
    expect(atts.map((a) => [a.serial, a.deviceKind, a.status])).toEqual([
      ["emulator-5554", "emulator", "failed"],
      ["FAKE-PHYSICAL-01", "physical", "failed"],
    ])
  })

  it("sem a opção, a repetição vai para qualquer celular livre (como antes)", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1 })
    await h.tickUntil(() => ready("emulator-5554") || undefined)
    const ids = await h.catalogIds((n) => n === "CT_LOGIN_03-Caso-FAIL")

    // Act
    const qid = (await h.command({ type: "create_queue", input: queueInput(ids, { retries: 1 }) })).data!.queueId as string
    const q = await h.tickUntil(() => (done(live(qid)) ? live(qid) : undefined), 30_000)

    // Assert
    expect(q.items[0].attempts.map((a) => a.serial)).toEqual(["emulator-5554", "emulator-5554"])
  })
})
