import { describe, expect, it } from "vitest"

import { deviceUsage, peakParallel, summarize } from "@/core/queue-logic"

import { attempt, item, queue } from "../helpers/builders"

const t = (sec: number) => new Date(Date.parse("2026-09-24T10:00:00.000Z") + sec * 1000).toISOString()

describe("celulares usados na fila", () => {
  it("máximo em paralelo conta só quem rodou ao mesmo tempo (fim e início no mesmo instante não somam)", () => {
    // Arrange
    const iv = [
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 10, end: 20 }, // começa quando o 1º termina
      { start: 30, end: null }, // ainda rodando
    ]

    // Act
    const peak = peakParallel(iv)

    // Assert
    expect(peak).toBe(2)
  })

  it("lista cada celular com as tentativas, o nome gravado e o resultado; resumo traz total e pico", () => {
    // Arrange
    const q = queue([
      item("A", [], {
        status: "passed",
        attempts: [
          attempt({ serial: "server02:emulator-5554", machineId: "server02", device: "farm-01", status: "infra_error", startedAt: t(0), endedAt: t(5) }),
          attempt({ n: 2, serial: "emulator-5554", device: "farm-01", status: "passed", startedAt: t(6), endedAt: t(40) }),
        ],
      }),
      item("B", [], { status: "failed", attempts: [attempt({ serial: "emulator-5554", device: "farm-01", status: "failed", startedAt: t(41), endedAt: t(60) })] }),
      item("C", [], { status: "running", attempts: [attempt({ serial: "browserstack:2", device: "Samsung Galaxy S22", startedAt: t(10) })] }),
    ])

    // Act
    const u = deviceUsage(q)
    const s = summarize(q)

    // Assert
    expect([
      u.map((x) => [x.serial, x.machine, x.device, x.attempts, x.passed, x.failed, x.other, x.tests.map((y) => y.name)]),
      s.devicesUsed,
      s.peakParallel,
    ]).toEqual([
      [
        ["emulator-5554", "server01", "farm-01", 2, 1, 1, 0, ["A", "B"]],
        ["browserstack:2", "BrowserStack", "Samsung Galaxy S22", 1, 0, 0, 0, ["C"]],
        ["server02:emulator-5554", "server02", "farm-01", 1, 0, 0, 1, ["A"]],
      ],
      3,
      2,
    ])
  })
})
