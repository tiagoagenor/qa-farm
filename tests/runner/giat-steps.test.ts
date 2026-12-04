import fs from "node:fs/promises"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import { parseGiatSteps } from "@/core/giat-steps"
import { TERMINAL_ITEM_STATUSES } from "@/core/queue-logic"
import type { Queue } from "@/core/types"

import { type Harness, makeHarness, queueInput } from "./harness"

const GIAT = path.join(process.cwd(), "tests/fixtures/fake-giat")
let h: Harness
afterEach(async () => {
  await h?.runner.shutdown()
  await h?.cleanup()
})

const finished = (q: Queue | undefined) => q && q.items.every((i) => TERMINAL_ITEM_STATUSES.has(i.status))
const liveQueue = (id: string) => h.runner.snapshotForTests().queues.find((q) => q.id === id)

async function runFail(shots?: "all" | "errors") {
  h = await makeHarness({ emulators: 1, giatDir: GIAT })
  await h.tickUntil(async () => (await h.readyCount()) >= 1 || undefined)
  await h.command({ type: "refresh_catalog", project: "giat" })
  const cat = JSON.parse(await fs.readFile(h.p.giatCatalog, "utf8")) as { entries: Array<{ id: string; name: string }> }
  const ids = cat.entries.filter((e) => e.name === "Caso ct_login_02_FAIL").map((e) => e.id)
  const created = await h.command({
    type: "create_queue",
    input: { ...queueInput(ids), env: "hml", project: "giat", retries: 0, ...(shots ? { shots } : {}) },
  })
  const q = await h.tickUntil(() => {
    const live = liveQueue(created.data!.queueId as string)
    return finished(live) ? live : undefined
  }, 30_000)
  return q.items[0].attempts[0]
}

describe("prints de todos os passos (GI-App-Test)", () => {
  it("com 'Todos os passos' grava um print por ação e o do passo que falhou em steps/, fora dos prints de falha", async () => {
    // Act
    const a = await runFail("all")

    // Assert
    const dir = path.join(h.p.runs, a.dir)
    const steps = parseGiatSteps(await fs.readFile(path.join(dir, "giat.json"), "utf8"))
    expect([
      (await fs.readdir(path.join(dir, "steps"))).sort(),
      steps.map((s) => [s.method, s.ok, s.shot ?? null]),
      (a.screenshots ?? []).some((f) => f.includes("steps")),
    ]).toEqual([
      ["0001.png", "0003.png"],
      [
        ["tap", true, "0001.png"],
        ["getText", true, null],
        ["expectVisible", false, "0003.png"],
      ],
      false,
    ])
  })

  it("só nas falhas (padrão) não grava prints de passo", async () => {
    // Act
    const a = await runFail()

    // Assert
    const exists = await fs.stat(path.join(h.p.runs, a.dir, "steps")).then(() => true, () => false)
    expect(exists).toBe(false)
  })
})
