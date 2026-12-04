import { describe, expect, it } from "vitest"

import { expiredStepDirs, parseGiatSteps, stepShotsExpired } from "@/core/giat-steps"
import type { Queue } from "@/core/types"

describe("parseGiatSteps", () => {
  it("lê os passos do 1º resultado e guarda só o nome NNNN.png do print", () => {
    // Arrange
    const raw = JSON.stringify({
      results: [
        {
          steps: [
            { method: "tap", file: "a.mjs", line: 3, source: "await app.tap(x)", ok: true, ms: 10, shot: "/x/steps/0001.png" },
            { method: "expectText", line: 4, ok: false, error: "não achou", shot: "../../etc/passwd" },
          ],
        },
      ],
    })

    // Act
    const steps = parseGiatSteps(raw)

    // Assert
    expect(steps).toEqual([
      { n: 1, method: "tap", file: "a.mjs", line: 3, source: "await app.tap(x)", ok: true, ms: 10, shot: "0001.png" },
      { n: 2, method: "expectText", file: null, line: 4, source: "", ok: false, error: "não achou" },
    ])
  })

  it("arquivo ausente, quebrado ou sem passos vira lista vazia", () => {
    // Act
    const out = [parseGiatSteps(undefined), parseGiatSteps("{"), parseGiatSteps('{"results":[{}]}')]

    // Assert
    expect(out).toEqual([[], [], []])
  })
})

describe("retenção dos prints de passo", () => {
  it("só tentativas terminadas há mais de 7 dias", () => {
    // Arrange
    const now = Date.parse("2026-12-10T00:00:00Z")
    const att = (dir: string, endedAt?: string) => ({ dir, endedAt })
    const q = {
      items: [{ attempts: [att("q/i/a1", "2026-12-01T00:00:00Z"), att("q/i/a2", "2026-12-05T00:00:00Z"), att("q/i/a3")] }],
    } as unknown as Queue

    // Act
    const dirs = expiredStepDirs([q], now)

    // Assert
    expect([dirs, stepShotsExpired("2026-12-01T00:00:00Z", now), stepShotsExpired(undefined, now)]).toEqual([
      ["q/i/a1/steps"],
      true,
      false,
    ])
  })
})
