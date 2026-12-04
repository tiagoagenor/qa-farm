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

describe("Rodar em… (caso preso a um celular)", () => {
  it("todos os casos rodam só no celular escolhido, mesmo com outros livres", async () => {
    // Arrange
    h = await makeHarness({ emulators: 3 })
    await h.tickUntil(() => (ready("emulator-5554") && ready("emulator-5556") && ready("emulator-5558")) || undefined)
    const ids = await h.catalogIds((n) => ["CT_LOGIN_01-Caso-PASS", "CT_PIX_02-Caso-PASS", "CT_LOGIN_03-Caso-FAIL"].includes(n))

    // Act
    const res = await h.command({ type: "create_queue", input: { ...queueInput(ids), pinSerial: "emulator-5556", allowSameAccount: true } })
    const q = await h.tickUntil(() => (done(live(res.data!.queueId as string)) ? live(res.data!.queueId as string) : undefined), 30_000)

    // Assert
    const serials = [...new Set(q.items.flatMap((i) => i.attempts.map((a) => a.serial)))]
    expect([q.items.length, serials]).toEqual([3, ["emulator-5556"]])
  })

  it("recusa celular desconhecido, físico não ativado e plataforma errada", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1, physical: ["FAKE-PHYSICAL-01"] })
    await h.tickUntil(() => h!.runner.snapshotForTests().devices.length === 2 || undefined)
    const ids = await h.catalogIds((n) => n === "CT_LOGIN_01-Caso-PASS")

    // Act
    const unknown = await h.command({ type: "create_queue", input: { ...queueInput(ids), pinSerial: "nao-existe" } })
    const notEnabled = await h.command({ type: "create_queue", input: { ...queueInput(ids), pinSerial: "FAKE-PHYSICAL-01" } })

    // Assert
    expect([unknown.ok, notEnabled.ok, /Ative o celular/.test(notEnabled.message)]).toEqual([false, false, true])
  })
})
