import { afterEach, describe, expect, it } from "vitest"

import { readWorld } from "@/server/fake-world"

import { type Harness, makeHarness } from "./harness"

let h: Harness | null = null
afterEach(async () => {
  await h?.cleanup()
  h = null
})

const screenOf = async (serial: string) => (await readWorld(h!.dataDir)).devices.find((d) => d.serial === serial)?.screen

describe("apagar/acender a tela do celular físico", () => {
  it("apaga e acende a tela do físico; emulador e celular desconhecido são recusados", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1, physical: ["FAKE-PHYSICAL-01"] })
    await h.tickUntil(() => h!.runner.snapshotForTests().devices.length === 2 || undefined)

    // Act
    const off = await h.command({ type: "screen_power", serial: "FAKE-PHYSICAL-01", on: false })
    const afterOff = await screenOf("FAKE-PHYSICAL-01")
    const on = await h.command({ type: "screen_power", serial: "FAKE-PHYSICAL-01", on: true })
    const afterOn = await screenOf("FAKE-PHYSICAL-01")
    const emu = await h.command({ type: "screen_power", serial: "emulator-5554", on: false })
    const unknown = await h.command({ type: "screen_power", serial: "nao-existe", on: false })

    // Assert
    expect([off.ok, afterOff, on.ok, afterOn, emu.ok, unknown.ok]).toEqual([true, "off", true, "on", false, false])
  })
})
