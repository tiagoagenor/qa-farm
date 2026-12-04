import { afterEach, describe, expect, it } from "vitest"

import { readWorld } from "@/server/fake-world"

import { type Harness, makeHarness, queueInput } from "./harness"
import { startFakeWorker, WORKER_TOKEN } from "./worker"

let h: Harness | null = null
let worker: Awaited<ReturnType<typeof startFakeWorker>> | null = null
afterEach(async () => {
  await worker?.stop()
  worker = null
  await h?.cleanup()
  h = null
})

const BIG = { ramMb: 4096, lcdWidth: 1080, lcdHeight: 2400, lcdDensity: 420 }

describe("memória e tela dos emuladores por máquina", () => {
  it("perfil salvo no mestre vale para os emuladores ligados depois; reiniciar aplica nos que já estavam ligados", async () => {
    // Arrange
    h = await makeHarness({ emulators: 0 })
    await h.command({ type: "start_devices", count: 1 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 1 || undefined)
    const before = (await readWorld(h.dataDir)).devices[0].profile

    // Act
    const saved = await h.command({ type: "set_emulator_profile", profile: BIG })
    await h.command({ type: "start_devices", count: 2 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 2 || undefined)
    const mixed = (await readWorld(h.dataDir)).devices.map((d) => d.profile?.lcdWidth ?? null)
    const restarted = await h.command({ type: "set_emulator_profile", profile: { ...BIG, ramMb: 3072 }, restart: true })
    await h.tickUntil(async () => {
      const w = await readWorld(h!.dataDir)
      return (w.devices.length === 2 && w.devices.every((d) => d.profile?.ramMb === 3072) && (await h!.readyCount()) >= 2) || undefined
    })

    // Assert
    expect([before, saved.ok, mixed, restarted.ok]).toEqual([undefined, true, [null, 1080], true])
  })

  it("perfil da server02 chega aos emuladores dela pelo agente", async () => {
    // Arrange
    h = await makeHarness({ emulators: 0 })
    worker = await startFakeWorker({ emulators: 0 })
    await h.command({ type: "add_machine", id: "server02", name: "server02", host: "127.0.0.1", sshUser: "s", sshPort: 22, maxDevices: 6, directUrl: worker.url, token: WORKER_TOKEN })
    await h.tickUntil(() => h!.runner.snapshotForTests().devices.length === 0 || undefined)

    // Act
    await h.command({ type: "set_emulator_profile", machineId: "server02", profile: BIG })
    await h.command({ type: "start_devices", count: 2, machineId: "server02" })
    await h.tickUntil(async () => ((await worker!.readWorld()).devices.length === 2 ? true : undefined), 30_000)

    // Assert
    const w = await worker.readWorld()
    expect(w.devices.map((d) => d.profile)).toEqual([BIG, BIG])
  })

  it("reiniciar com caso rodando na máquina é recusado; perfil fora dos limites também", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 1 || undefined)
    const ids = await h.catalogIds((n) => n === "CT_LOGIN_05-Caso-SLOW-PASS")
    await h.command({ type: "create_queue", input: queueInput(ids) })
    await h.tickUntil(() => h!.runner.snapshotForTests().running[0] || undefined)

    // Act
    const busy = await h.command({ type: "set_emulator_profile", profile: BIG, restart: true })
    const bad = await h.command({ type: "set_emulator_profile", profile: { ...BIG, ramMb: 512 } })

    // Assert
    expect([busy.ok, busy.message.includes("casos rodando"), bad.ok]).toEqual([false, true, false])
  })

  it("um celular com perfil próprio: só ele muda ao reiniciar; voltar ao padrão da máquina; a tela real aparece no celular", async () => {
    // Arrange
    h = await makeHarness({ emulators: 0 })
    await h.command({ type: "start_devices", count: 2 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 2 || undefined)

    // Act
    const set = await h.command({ type: "set_emulator_profile", serial: "emulator-5556", profile: BIG, restart: true })
    await h.tickUntil(async () => {
      const d = h!.runner.snapshotForTests().devices.find((x) => x.serial === "emulator-5556")
      return (d?.state === "ready" && d.specs?.width === 1080) || undefined
    }, 30_000)
    const devs = h.runner.snapshotForTests().devices.map((d) => [d.serial, d.specs?.width, d.specs?.ramMb])
    const back = await h.command({ type: "set_emulator_profile", serial: "emulator-5556", profile: null })
    const file = JSON.parse(await (await import("node:fs/promises")).readFile(h.p.emulatorProfiles, "utf8"))

    // Assert
    expect([set.ok, devs, back.ok, file.devices]).toEqual([
      true,
      [
        ["emulator-5554", 720, 2048],
        ["emulator-5556", 1080, 4096],
      ],
      true,
      {},
    ])
  })
})
