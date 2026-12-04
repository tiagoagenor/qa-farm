import { afterEach, describe, expect, it, vi } from "vitest"

import { readWorld } from "@/server/fake-world"

import { type Harness, makeHarness, queueInput } from "./harness"
import { startFakeWorker, WORKER_TOKEN } from "./worker"

let h: Harness | null = null
let worker: Awaited<ReturnType<typeof startFakeWorker>> | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await worker?.stop()
  worker = null
  await h?.cleanup()
  h = null
})

/** alguns ciclos do runner (com o tempo real andando entre eles) */
async function ticks(n = 8): Promise<void> {
  for (let i = 0; i < n; i++) {
    await h!.runner.tick()
    await new Promise((r) => setTimeout(r, 60))
  }
}
const dev = (serial: string) => h!.runner.snapshotForTests().devices.find((d) => d.serial === serial)

describe("ligar e desligar um celular só", () => {
  it("desligado pelo usuário não é religado pela reconciliação e continua visível; Ligar traz de volta", async () => {
    // Arrange
    h = await makeHarness({ emulators: 0 })
    await h.command({ type: "start_devices", count: 3 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 3 || undefined)

    // Act
    const stop = await h.command({ type: "stop_device", serial: "emulator-5556" })
    await h.tickUntil(async () => (!(await readWorld(h!.dataDir)).devices.some((d) => d.serial === "emulator-5556") && dev("emulator-5556")?.adbState === "missing") || undefined)
    const real = Date.now.bind(Date)
    vi.spyOn(Date, "now").mockImplementation(() => real() + 6 * 60_000) // passa a janela da reconciliação
    await ticks()
    const whileOff = [(await readWorld(h.dataDir)).devices.map((d) => d.serial).sort(), dev("emulator-5556")?.state, dev("emulator-5556")?.off]
    const start = await h.command({ type: "start_device", serial: "emulator-5556" })
    await h.tickUntil(() => (dev("emulator-5556")?.state === "ready" && !dev("emulator-5556")?.off) || undefined, 30_000)

    // Assert
    expect([stop.ok, whileOff, start.ok]).toEqual([true, [["emulator-5554", "emulator-5558"], "offline", true], true])
  })

  it("celular rodando um caso não desliga; 'Ligar N' esquece os desligados", async () => {
    // Arrange
    h = await makeHarness({ emulators: 1 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 1 || undefined)
    const ids = await h.catalogIds((n) => n === "CT_LOGIN_05-Caso-SLOW-PASS")
    await h.command({ type: "create_queue", input: queueInput(ids) })
    const ra = await h.tickUntil(() => h!.runner.snapshotForTests().running[0] || undefined)

    // Act
    const busy = await h.command({ type: "stop_device", serial: ra.serial })
    await h.command({ type: "start_devices", count: 2 })
    await h.tickUntil(async () => (await h!.readyCount()) >= 2 || undefined, 30_000)
    await h.command({ type: "stop_device", serial: "emulator-5556" })
    await h.command({ type: "start_devices", count: 2 })
    await h.tickUntil(async () => (dev("emulator-5556")?.state === "ready" && !dev("emulator-5556")?.off) || undefined, 30_000)

    // Assert
    expect([busy.ok, busy.message.includes("ocupado")]).toEqual([false, true])
  })

  it("celular da server02 desliga e liga sozinho pelo agente", async () => {
    // Arrange
    h = await makeHarness({ emulators: 0 })
    worker = await startFakeWorker({ emulators: 0 })
    await h.command({ type: "add_machine", id: "server02", name: "server02", host: "127.0.0.1", sshUser: "s", sshPort: 22, maxDevices: 6, directUrl: worker.url, token: WORKER_TOKEN })
    await h.command({ type: "start_devices", count: 2, machineId: "server02" })
    await h.tickUntil(() => h!.runner.snapshotForTests().devices.filter((d) => d.machineId === "server02" && d.state === "ready").length === 2 || undefined, 30_000)

    // Act
    const stop = await h.command({ type: "stop_device", serial: "server02:emulator-5556" })
    await h.tickUntil(async () => ((await worker!.readWorld()).devices.length === 1 && dev("server02:emulator-5556")?.adbState === "missing") || undefined, 30_000)
    await ticks()
    const remaining = (await worker.readWorld()).devices.map((d) => d.serial)
    const offFlag = dev("server02:emulator-5556")?.off
    const start = await h.command({ type: "start_device", serial: "server02:emulator-5556" })
    await h.tickUntil(async () => ((await worker!.readWorld()).devices.length === 2 ? true : undefined), 30_000)

    // Assert
    expect([stop.ok, remaining, offFlag, start.ok]).toEqual([true, ["emulator-5554"], true, true])
  })
})
