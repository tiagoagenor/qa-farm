import { describe, expect, it } from "vitest"

import { compareCsv, compareReports, timeTrend } from "@/core/compare"
import { buildReport, deviceOf } from "@/core/report"
import type { Attempt, Item } from "@/core/types"

import { attempt, item, queue } from "../helpers/builders"

const NOW = new Date("2026-09-24T12:00:00.000Z")
const at = (sec: number) => new Date(Date.parse("2026-09-24T10:00:00.000Z") + sec * 1000).toISOString()
/** caso terminado com o status e a duração dados (nomes sintéticos) */
const c = (name: string, status: Attempt["status"], dur: number, message?: string): Item =>
  item(name, [], { status: status as Item["status"], attempts: [attempt({ status, startedAt: at(0), endedAt: at(dur), message })] })
const rep = (items: Item[], over = {}) => buildReport(queue(items, { status: "done", ...over }), null, { now: NOW })

describe("comparador de filas", () => {
  it("classifica cada caso: começou a falhar, corrigido, continua, novo, removido e inconclusivo", () => {
    // Arrange
    const a = rep([c("A", "passed", 10), c("B", "failed", 10, "x"), c("C", "failed", 10, "x"), c("D", "passed", 10), c("E", "passed", 10), c("R", "passed", 10)])
    const b = rep([c("A", "failed", 10, "y"), c("B", "passed", 10), c("C", "failed", 10, "x"), c("D", "passed", 10), c("E", "infra_error", 3), c("N", "passed", 10)])

    // Act
    const cmp = compareReports(a, b)
    const kinds = Object.fromEntries(cmp.rows.map((r) => [r.name, r.kind]))

    // Assert
    expect([kinds, cmp.counts.regressao, cmp.rows[0].name]).toEqual([
      { A: "regressao", B: "corrigido", C: "continua_falhando", D: "continua_passando", E: "inconclusivo", N: "novo", R: "removido" },
      1,
      "A",
    ])
  })

  it("tempo: só conta como mudança acima de 20% e de 5 s; soma e mediana só dos que passaram nas duas", () => {
    // Arrange
    const a = rep([c("A", "passed", 100), c("B", "passed", 100), c("C", "passed", 10), c("F", "passed", 10)])
    const b = rep([c("A", "passed", 150), c("B", "passed", 110), c("C", "passed", 4), c("F", "failed", 99, "x")])

    // Act
    const cmp = compareReports(a, b)
    const trend = Object.fromEntries(cmp.rows.map((r) => [r.name, r.trend]))

    // Assert
    expect([trend, cmp.time]).toEqual([
      { A: "mais_lento", B: "igual", C: "mais_rapido", F: null },
      { compared: 3, slower: 1, faster: 1, sumA: 210, sumB: 264, medianDeltaSec: 10 },
    ])
  })

  it("falha nas duas com outro erro é marcada; ambiente diferente e fila rodando geram aviso", () => {
    // Arrange
    const a = rep([c("A", "failed", 10, "Elemento login não apareceu")], { env: "hml" })
    const b = rep([c("A", "failed", 10, "Timeout no servidor 500")], { env: "prod", status: "running" })

    // Act
    const cmp = compareReports(a, b)

    // Assert
    expect([cmp.rows[0].errorChanged, cmp.warnings.length]).toEqual([true, 2])
  })

  it("CSV com BOM, rótulos em português e diferença negativa como número", () => {
    // Arrange
    const cmp = compareReports(rep([c("A", "passed", 100)]), rep([c("A", "passed", 40)]))

    // Act
    const out = compareCsv(cmp)

    // Assert
    expect([out.startsWith("﻿mudanca;caso;"), out.includes("Continua passando;A;"), out.includes(";100;40;-60;mais rápido;")]).toEqual([true, true, true])
  })

  it("variação pequena é 'igual'; sem duração não há tendência", () => {
    // Arrange / Act
    const r = [timeTrend(10, 14), timeTrend(null, 10), timeTrend(60, 80)]

    // Assert
    expect(r.map((x) => x.trend)).toEqual(["igual", null, "mais_lento"])
  })

  it("mostra em qual celular cada lado rodou: máquina e nome do celular (BrowserStack pelo modelo)", () => {
    // Arrange
    const run = (name: string, over: Partial<Attempt>): Item =>
      item(name, [], { status: "passed", attempts: [attempt({ status: "passed", startedAt: at(0), endedAt: at(10), ...over })] })
    const a = rep([run("A", { serial: "emulator-5556", device: "farm-02" }), run("B", { serial: "browserstack:3", device: "Pixel 8 · Android 14.0" })])
    const b = rep([run("A", { serial: "server02:emulator-5558", machineId: "server02", device: "server02 · farm-03" }), run("B", { serial: "emulator-5554" })])

    // Act
    const cmp = compareReports(a, b)
    const sides = Object.fromEntries(cmp.rows.map((r) => [r.name, [r.a?.machine, r.a?.device, r.b?.machine, r.b?.device]]))

    // Assert
    expect([sides, compareCsv(cmp).includes("server02 · farm-03")]).toEqual([
      {
        A: ["server01", "farm-02", "server02", "farm-03"],
        B: ["BrowserStack", "Pixel 8 · Android 14.0", "server01", "emulator-5554"],
      },
      true,
    ])
  })
})

describe("deviceOf", () => {
  it("tira o prefixo da máquina do nome ou do serial", () => {
    // Act
    const out = [
      deviceOf({ device: "server02 · farm-01", serial: "server02:emulator-5554", machineId: "server02" }),
      deviceOf({ serial: "server02:emulator-5554", machineId: "server02" }),
      deviceOf({ device: "SM_A075M", serial: "ABC" }),
    ]

    // Assert
    expect(out).toEqual(["farm-01", "emulator-5554", "SM_A075M"])
  })
})
