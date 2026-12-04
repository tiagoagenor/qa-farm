import { afterEach, describe, expect, it } from "vitest"

import { type Harness, makeHarness } from "./harness"
import { startFakeWorker, WORKER_TOKEN } from "./worker"

let h: Harness | null = null
let worker: Awaited<ReturnType<typeof startFakeWorker>> | null = null
afterEach(async () => {
  await worker?.stop()
  worker = null
  await h?.cleanup()
  h = null
})

const PKG = "com.exemplo.App.hml" // app do harness: versionCode 5528, md5 "x"

async function workerWith(md5: string) {
  worker = await startFakeWorker({ emulators: 1 })
  await worker.world((w) => {
    for (const d of w.devices) {
      d.installed[PKG] = 5528 // mesmo versionCode do APK da fila
      d.apkMd5 = { [PKG]: md5 }
    }
  })
  h = await makeHarness({ emulators: 0 })
  await h.command({ type: "add_machine", id: "server02", name: "server02", host: "127.0.0.1", sshUser: "s", sshPort: 22, maxDevices: 6, directUrl: worker.url, token: WORKER_TOKEN })
  await h.tickUntil(() => h!.runner.snapshotForTests().devices.find((d) => d.machineId === "server02" && d.state === "ready") || undefined, 30_000)
  return (await worker.readWorld()).devices[0].installs ?? 0
}

describe("build do app conferido pelo md5 antes de liberar o celular", () => {
  it("celular da server02 com outro build e o mesmo versionCode é reinstalado antes de receber caso", async () => {
    // Arrange / Act
    const installs = await workerWith("0123456789abcdef0123456789abcdef")

    // Assert
    const app = h!.runner.snapshotForTests().devices.find((d) => d.machineId === "server02")?.app
    expect([installs, h!.logs.some((l) => l.includes("outro build instalado")), app?.verified, app?.versionCode]).toEqual([1, true, true, 5528])
  })

  it("celular da server02 já com o mesmo APK (md5 igual) não reinstala", async () => {
    // Arrange / Act
    const installs = await workerWith("x")

    // Assert
    expect(installs).toBe(0)
  })
})
