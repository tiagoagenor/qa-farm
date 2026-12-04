import { describe, expect, it } from "vitest"

import { buildLiveCompare, suggestBaseline } from "@/core/live-compare"
import { buildReport } from "@/core/report"
import type { Attempt, Item, Queue } from "@/core/types"

import { attempt, item, queue } from "../helpers/builders"

const NOW = new Date("2026-09-24T12:00:00.000Z")
const at = (sec: number) => new Date(Date.parse("2026-09-24T10:00:00.000Z") + sec * 1000).toISOString()
/** caso decidido: status final e o instante em que terminou (nomes sintéticos) */
const c = (name: string, status: Attempt["status"], end: number, over: Partial<Attempt> = {}): Item =>
  item(name, [], {
    status: status as Item["status"],
    attempts: [
      attempt({
        status,
        startedAt: at(end - 5),
        endedAt: at(end),
        serial: "emulator-5554",
        deviceKind: "emulator",
        message: status === "passed" ? undefined : "erro x",
        ...over,
      }),
    ],
  })
const rep = (items: Item[], over: Partial<Queue> = {}) =>
  buildReport(queue(items, { status: "done", ...over }), null, { now: NOW })

describe("ao vivo × referência", () => {
  it("pareia por caso: a ordem diferente das filas não cria cruzamento falso", () => {
    // Arrange: mesmos resultados, ordem invertida em B
    const names = ["A", "B", "C", "D", "E", "F"]
    const st = (n: string): Attempt["status"] => (n === "B" || n === "E" ? "failed" : "passed")
    const a = rep(names.map((n, i) => c(n, st(n), i + 1)))
    const b = rep([...names].reverse().map((n, i) => c(n, st(n), i + 1)))

    // Act
    const live = buildLiveCompare(a, b)

    // Assert
    expect([
      live.points.map((p) => p.a - p.b),
      live.crossings,
      live.kpis.regressao,
      live.kpis.corrigido,
    ]).toEqual([[0, 0, 0, 0, 0, 0], [], 0, 0])
  })

  it("linhas, cruzamento e barras: B passa a falhar mais que A depois de corrigir um caso", () => {
    // Arrange: B corrige X1 e depois quebra Y1 e Y2
    const a = rep([c("X1", "failed", 1), c("Y1", "passed", 2), c("Y2", "passed", 3), c("Z", "passed", 4)])
    const b = rep([c("X1", "passed", 1), c("Y1", "failed", 2), c("Y2", "failed", 3), c("Z", "passed", 4)])

    // Act
    const live = buildLiveCompare(a, b)

    // Assert
    expect([
      live.points.map((p) => [p.x, p.a, p.b, p.kind]),
      live.crossings,
      live.blocks,
      live.feed.map((f) => [f.kind, f.name]),
    ]).toEqual([
      [
        [1, 1, 0, "corrigido"],
        [2, 1, 1, "regressao"],
        [3, 1, 2, "regressao"],
        [4, 1, 2, "continua_passando"],
      ],
      [{ x: 3, dir: "b_above" }],
      [{ from: 1, to: 4, up: 2, down: 1 }],
      [
        ["regressao", "Y2"],
        ["regressao", "Y1"],
        ["corrigido", "X1"],
      ],
    ])
  })

  it("falha provisória (vai repetir) não entra no gráfico; instável por emulador × app; regressão confirmada no físico", () => {
    // Arrange
    const a = rep([c("P", "passed", 1), c("E", "passed", 2), c("F", "passed", 3), c("R", "passed", 4)])
    const provisoria = item("P", [], {
      status: "queued",
      attempts: [attempt({ status: "failed", startedAt: at(1), endedAt: at(2), message: "erro" })],
    })
    const emu = item("E", [], {
      status: "passed",
      attempts: [
        attempt({ n: 1, status: "failed", startedAt: at(1), endedAt: at(2), deviceKind: "emulator" }),
        attempt({ n: 2, status: "passed", startedAt: at(3), endedAt: at(4), deviceKind: "physical" }),
      ],
    })
    const app = item("F", [], {
      status: "passed",
      attempts: [
        attempt({ n: 1, status: "failed", startedAt: at(1), endedAt: at(2), deviceKind: "physical" }),
        attempt({ n: 2, status: "passed", startedAt: at(3), endedAt: at(5), deviceKind: "physical" }),
      ],
    })
    const conf = item("R", [], {
      status: "failed",
      attempts: [
        attempt({ n: 1, status: "failed", startedAt: at(1), endedAt: at(2), deviceKind: "emulator" }),
        attempt({ n: 2, status: "failed", startedAt: at(3), endedAt: at(6), serial: "browserstack:1" }),
      ],
    })
    const b = rep([provisoria, emu, app, conf], { status: "running" })

    // Act
    const live = buildLiveCompare(a, b)

    // Assert
    expect([
      live.points.map((p) => [p.name, p.kind, p.flaky, p.confirmed]),
      live.totals.provisional,
      live.totals.pending,
      [live.kpis.instaveis, live.kpis.instaveisEmulador, live.kpis.confirmed],
    ]).toEqual([
      [
        ["E", "continua_passando", "emulador", false],
        ["F", "continua_passando", "app", false],
        ["R", "regressao", null, true],
      ],
      1,
      1,
      [2, 1, 1],
    ])
  })

  it("novos, removidos, inconclusivos e avisos de referência ruim", () => {
    // Arrange
    const a = rep([c("A", "passed", 1), c("OLD", "passed", 2), c("I", "passed", 3)], {
      env: "hml",
      options: { timeoutSec: 900, retries: 0 },
    })
    const b = rep(
      [
        c("A", "passed", 1),
        c("I", "infra_error", 2),
        c("N1", "passed", 3),
        c("N2", "passed", 4),
        c("N3", "passed", 5),
        c("N4", "passed", 6),
        c("N5", "passed", 7),
      ],
      {
        env: "prod",
        options: { timeoutSec: 900, retries: 1, retryOnStable: true },
      },
    )

    // Act
    const live = buildLiveCompare(a, b)

    // Assert
    expect([live.totals, live.warnings.map((w) => w.split(" ")[0])]).toEqual([
      { b: 7, paired: 2, decided: 1, pending: 0, provisional: 0, novos: 5, removidos: 1, inconclusivos: 1 },
      ["Ambientes", "Repetições", "Só"],
    ])
  })

  it("Android + iPhone 'cada caso nos dois': o mesmo caso em cada plataforma casa com a sua", () => {
    // Arrange
    const both = (st: [Attempt["status"], Attempt["status"]]) =>
      [c("L", st[0], 1, {}), c("L", st[1], 2, {})].map((it, i) => ({
        ...it,
        id: `L${i}`,
        platform: (i ? "ios" : "android") as Item["platform"],
      }))
    const a = rep(both(["passed", "failed"]))
    const b = rep(both(["passed", "failed"]).reverse())

    // Act
    const live = buildLiveCompare(a, b)

    // Assert
    expect(live.points.map((p) => p.kind)).toEqual(["continua_passando", "continua_falhando"]) // sem a plataforma na chave, viraria regressão + corrigido
  })
})

describe("sugestão de referência", () => {
  it("mesmo projeto e ambiente, criada antes, com mais casos em comum (empate: a mais recente)", () => {
    // Arrange
    const q = (id: string, createdAt: string, testIds: string[], over = {}) => ({
      id,
      createdAt,
      env: "hml",
      testIds,
      ...over,
    })
    const b = q("b", "2026-12-04", ["1", "2", "3"])
    const all = [
      b,
      q("velha", "2026-12-01", ["1", "2"]),
      q("recente", "2026-12-02", ["2", "3"]),
      q("pouco", "2026-12-03", ["1"]),
      q("prod", "2026-12-03", ["1", "2", "3"], { env: "prod" }),
      q("futura", "2026-12-05", ["1", "2", "3"]),
    ]

    // Act
    const s = suggestBaseline(b, all)

    // Assert
    expect(s?.id).toBe("recente")
  })
})
