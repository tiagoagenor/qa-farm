import { describe, expect, it } from "vitest"

import {
  attemptsCsv,
  buildReport,
  casesCsv,
  csvCell,
  maskText,
  normalizeError,
  queueSecrets,
  reportFileName,
  reportMarkdown,
} from "@/core/report"
import type { Attempt, MassaEntry } from "@/core/types"

import { attempt, item, queue } from "../helpers/builders"

const NOW = new Date("2026-09-24T12:00:00.000Z")
const at = (min: number, sec = 0) => new Date(Date.parse("2026-09-24T10:00:00.000Z") + min * 60_000 + sec * 1000).toISOString()
const done = (status: Attempt["status"], start: number, dur: number, over: Partial<Attempt> = {}): Attempt =>
  attempt({ status, startedAt: at(start), endedAt: at(start, dur), ...over })
// massa sintética (nada copiado de log real)
const conta = (senha: string): MassaEntry[] => [
  { kind: "conta", account: "usuario_teste", var: "${DATA_MASSA}", fields: { username: "pessoa@exemplo.test", password: senha } },
]

describe("relatório da fila", () => {
  it("infra seguida de sucesso é aprovado de primeira; falha seguida de sucesso é instável", () => {
    // Arrange
    const q = queue(
      [
        item("A", [], { status: "passed", attempts: [done("infra_error", 0, 5, { n: 1 }), done("passed", 1, 30, { n: 2 })] }),
        item("B", [], { status: "passed", attempts: [done("failed", 0, 20, { n: 1 }), done("passed", 2, 40, { n: 2 })] }),
      ],
      { status: "done" },
    )

    // Act
    const r = buildReport(q, null, { now: NOW })

    // Assert
    expect([r.cases.map((c) => c.cls), r.kpis.passedClean, r.kpis.passedRetry, r.kpis.passRate, r.kpis.infraAttempts, r.verdict.kind]).toEqual([
      ["aprovado", "instavel"],
      1,
      1,
      1,
      1,
      "aprovada",
    ])
  })

  it("timeout reprova a fila e fica fora do p95; infra e configuração ficam fora da taxa", () => {
    // Arrange
    const q = queue(
      [
        item("A", [], { status: "passed", attempts: [done("passed", 0, 10)] }),
        item("B", [], { status: "timeout", attempts: [done("timeout", 0, 900)] }),
        item("C", [], { status: "infra_error", attempts: [done("infra_error", 0, 5)] }),
        item("D", [], { status: "config_error", attempts: [done("config_error", 0, 1)] }),
      ],
      { status: "done" },
    )

    // Act
    const r = buildReport(q, null, { now: NOW })

    // Assert
    expect([r.kpis.valid, r.kpis.passRate, r.kpis.p95Sec, r.verdict.kind, r.verdict.text.includes("tempo esgotado")]).toEqual([2, 0.5, 10, "reprovada", true])
  })

  it("fila cancelada com pouca cobertura é inconclusiva; fila rodando é parcial", () => {
    // Arrange
    const items = [item("A", [], { status: "passed", attempts: [done("passed", 0, 10)] }), item("B", [], { status: "canceled" }), item("C", [], { status: "canceled" })]

    // Act
    const canceled = buildReport(queue(items, { status: "canceled" }), null, { now: NOW })
    const running = buildReport(queue([items[0], item("B", [], { status: "running", attempts: [attempt()] })]), null, { now: NOW })

    // Assert
    expect([canceled.verdict.kind, canceled.kpis.coverage, running.verdict.kind, running.cases[1].durationSec]).toEqual([
      "inconclusiva",
      1 / 3,
      "parcial",
      null,
    ])
  })

  it("senha da massa nunca aparece: erro mascarado, conta só pelo nome lógico", () => {
    // Arrange
    const msg = "Login falhou para pessoa@exemplo.test com s3nhaSecreta!"
    const q = queue([item("A", [], { status: "failed", attempts: [done("failed", 0, 10, { message: msg, massa: conta("s3nhaSecreta!") })] })], { status: "done" })

    // Act
    const r = buildReport(q, null, { now: NOW })
    const all = JSON.stringify(r) + casesCsv(r) + attemptsCsv(r) + reportMarkdown(r)

    // Assert
    expect([all.includes("s3nhaSecreta!"), all.includes("pessoa@exemplo.test com •••"), r.cases[0].account]).toEqual([false, true, "usuario_teste"])
  })

  it("erros iguais com números e ids diferentes caem no mesmo grupo; passo do GI-App-Test agrupa", () => {
    // Arrange
    const a = normalizeError("Element id=4f3a9c2b1e did not appear after 15000ms (tentativa 12)")
    const b = normalizeError("Element id=99aa7710ff did not appear after 30000ms (tentativa 7)")
    const c = normalizeError("elemento não apareceu\nPasso: login-sucesso.mjs:39 — await app.tap(x)")

    // Act
    const same = a.key === b.key

    // Assert
    expect([same, c.step, c.label]).toEqual([true, "login-sucesso.mjs:39", "elemento não apareceu"])
  })

  it("CSV com BOM, ponto e vírgula e proteção contra fórmula", () => {
    // Arrange
    const q = queue([item('=HYPERLINK("http://x")', [], { status: "failed", attempts: [done("failed", 0, 10, { message: "-1 erro; com aspas \"x\"" })] })], {
      status: "done",
    })

    // Act
    const out = casesCsv(buildReport(q, null, { now: NOW }))

    // Assert
    expect([out.startsWith("﻿id;caso;"), out.includes(`'=HYPERLINK`), out.includes(`"'-1 erro; com aspas ""x"""`), csvCell("+1"), csvCell("ok")]).toEqual([
      true,
      true,
      true,
      "'+1",
      "ok",
    ])
  })

  it("APK apagado não quebra; nome de arquivo é ASCII", () => {
    // Arrange
    const q = queue([], { status: "done", name: "Cartões · regressão/HML" })

    // Act
    const r = buildReport(q, null, { now: NOW })

    // Assert
    expect([r.app, r.verdict.kind, reportFileName(r, "csv")]).toEqual([null, "inconclusiva", "qafarm-relatorio-Cartoes-regressao-HML-20260924.csv"])
  })

  it("segredos vêm dos campos de senha/token/PIN da massa e mascaram o texto", () => {
    // Arrange
    const q = queue([item("A", [], { status: "passed", attempts: [done("passed", 0, 1, { massa: conta("abc123") })] })])

    // Act
    const s = queueSecrets(q, ["chave-bs"])

    // Assert
    expect([s.sort(), maskText("x abc123 y chave-bs", s)]).toEqual([["abc123", "chave-bs"], "x ••• y •••"])
  })

  it("erro do Robot que começa com 'Setup failed:' usa a linha seguinte como causa", () => {
    // Arrange
    const msg = "Setup failed:\nWebDriverException: sessão não abriu em 60 s"

    // Act
    const n = normalizeError(msg)

    // Assert
    expect(n.label).toBe("Setup failed: WebDriverException: sessão não abriu em 60 s")
  })
})
