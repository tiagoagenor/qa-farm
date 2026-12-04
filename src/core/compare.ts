import { type CaseClass, csvCell, type ReportCase, type ReportModel } from "./report"

// Comparador de filas: A = fila de referência (antes), B = fila nova (depois). Os casos são casados pelo id do
// catálogo; o resultado diz o que começou a falhar, o que foi corrigido, o que é novo e como o tempo mudou.
// Sem imports de node:* — também roda no navegador.

export const COMPARE_SCHEMA = "qafarm.compare/v1" as const

/** pass = passou (de primeira ou na nova tentativa); fail = reprovado/tempo esgotado; other = não diz nada do app */
export type Outcome = "pass" | "fail" | "other"

export type ChangeKind =
  | "regressao" // passou em A, falhou em B
  | "corrigido" // falhou em A, passou em B
  | "continua_falhando"
  | "continua_passando"
  | "novo" // só em B
  | "removido" // só em A
  | "inconclusivo" // infra, configuração, cancelado ou pendente em uma das duas

export const CHANGE_LABEL: Record<ChangeKind, string> = {
  regressao: "Começou a falhar",
  corrigido: "Corrigido",
  continua_falhando: "Continua falhando",
  continua_passando: "Continua passando",
  novo: "Novo",
  removido: "Removido",
  inconclusivo: "Inconclusivo",
}

/** variação de tempo que conta como "mudou": mais de 20% e mais de 5 s */
export const TIME_CHANGE_RATIO = 0.2
export const TIME_CHANGE_MIN_SEC = 5

export type TimeTrend = "mais_lento" | "mais_rapido" | "igual" | null

export interface CompareSide {
  status: ReportCase["status"]
  cls: CaseClass
  outcome: Outcome
  durationSec: number | null
  attempts: number
  machine: string | null
  /** celular da última tentativa (farm-01, modelo do físico ou do BrowserStack) */
  device: string | null
  message: string | null
  group: string | null
}

export interface CompareRow {
  testId: string
  name: string
  folder: string
  kind: ChangeKind
  a: CompareSide | null
  b: CompareSide | null
  /** B − A em segundos (só quando os dois têm duração) */
  deltaSec: number | null
  /** (B − A) / A */
  deltaRatio: number | null
  trend: TimeTrend
  /** falhou nas duas, mas com outro erro */
  errorChanged: boolean
}

export interface CompareQueueInfo {
  id: string
  name: string
  project: ReportModel["queue"]["project"]
  env: string
  status: ReportModel["queue"]["status"]
  createdAt: string
  app: ReportModel["app"]
  total: number
  passRate: number | null
  medianSec: number | null
  execSec: number | null
}

export interface CompareModel {
  schema: typeof COMPARE_SCHEMA
  a: CompareQueueInfo
  b: CompareQueueInfo
  /** avisos para quem lê (ex.: projetos/ambientes diferentes, fila ainda rodando) */
  warnings: string[]
  counts: Record<ChangeKind, number>
  time: {
    /** casos que passaram nas duas e têm duração nas duas */
    compared: number
    slower: number
    faster: number
    /** soma das durações desses casos em A e em B */
    sumA: number
    sumB: number
    medianDeltaSec: number | null
  }
  rows: CompareRow[]
}

export function outcomeOf(cls: CaseClass): Outcome {
  if (cls === "aprovado" || cls === "instavel") return "pass"
  if (cls === "produto" || cls === "tempo") return "fail"
  return "other"
}

function side(c: ReportCase): CompareSide {
  return {
    status: c.status,
    cls: c.cls,
    outcome: outcomeOf(c.cls),
    durationSec: c.durationSec,
    attempts: c.attempts,
    machine: c.serial?.startsWith("browserstack:") ? "BrowserStack" : c.machine,
    device: c.device,
    message: c.message,
    group: c.group,
  }
}

function kindOf(a: CompareSide | null, b: CompareSide | null): ChangeKind {
  if (!a) return "novo"
  if (!b) return "removido"
  if (a.outcome === "other" || b.outcome === "other") return "inconclusivo"
  if (a.outcome === "pass") return b.outcome === "pass" ? "continua_passando" : "regressao"
  return b.outcome === "pass" ? "corrigido" : "continua_falhando"
}

export function timeTrend(a: number | null, b: number | null): { deltaSec: number | null; deltaRatio: number | null; trend: TimeTrend } {
  if (a === null || b === null) return { deltaSec: null, deltaRatio: null, trend: null }
  const deltaSec = b - a
  const deltaRatio = a > 0 ? deltaSec / a : null
  const big = Math.abs(deltaSec) > TIME_CHANGE_MIN_SEC && (deltaRatio === null || Math.abs(deltaRatio) > TIME_CHANGE_RATIO)
  return { deltaSec, deltaRatio, trend: !big ? "igual" : deltaSec > 0 ? "mais_lento" : "mais_rapido" }
}

/** casos casados pelo id do catálogo; o mesmo caso repetido na fila casa pela ordem em que aparece */
function keyed(cases: ReportCase[]): Map<string, ReportCase> {
  const seen = new Map<string, number>()
  const out = new Map<string, ReportCase>()
  for (const c of cases) {
    // fila "cada caso nos dois": o mesmo caso no Android e no iPhone são linhas diferentes
    const base = c.platform ? `${c.testId}@${c.platform}` : c.testId
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    out.set(n ? `${base}#${n + 1}` : base, c)
  }
  return out
}

export function compareQueueInfo(r: ReportModel): CompareQueueInfo {
  return {
    id: r.queue.id,
    name: r.queue.name,
    project: r.queue.project,
    env: r.queue.env,
    status: r.queue.status,
    createdAt: r.queue.createdAt,
    app: r.app,
    total: r.kpis.total,
    passRate: r.kpis.passRate,
    medianSec: r.kpis.medianSec,
    execSec: r.kpis.execSec,
  }
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Ordem da tabela: primeiro o que pede atenção. */
const ORDER: ChangeKind[] = ["regressao", "corrigido", "novo", "continua_falhando", "inconclusivo", "removido", "continua_passando"]

export function compareReports(ra: ReportModel, rb: ReportModel): CompareModel {
  const A = keyed(ra.cases)
  const B = keyed(rb.cases)
  const rows: CompareRow[] = []
  for (const key of new Set([...A.keys(), ...B.keys()])) {
    const ca = A.get(key)
    const cb = B.get(key)
    const a = ca ? side(ca) : null
    const b = cb ? side(cb) : null
    const kind = kindOf(a, b)
    const t = kind === "continua_passando" ? timeTrend(a!.durationSec, b!.durationSec) : { ...timeTrend(a?.durationSec ?? null, b?.durationSec ?? null), trend: null }
    const ref = (cb ?? ca)!
    rows.push({
      testId: ref.testId,
      name: ref.name,
      folder: ref.folder,
      kind,
      a,
      b,
      ...t,
      errorChanged: kind === "continua_falhando" && a!.group !== b!.group,
    })
  }
  rows.sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind) || x.folder.localeCompare(y.folder) || x.name.localeCompare(y.name))

  const counts = Object.fromEntries(ORDER.map((k) => [k, 0])) as Record<ChangeKind, number>
  for (const r of rows) counts[r.kind]++
  const timed = rows.filter((r) => r.kind === "continua_passando" && r.deltaSec !== null)

  const warnings: string[] = []
  if (ra.queue.project !== rb.queue.project) warnings.push("As filas são de projetos diferentes: quase nenhum caso vai casar.")
  else if (ra.queue.env !== rb.queue.env) warnings.push(`Ambientes diferentes (${ra.queue.env.toUpperCase()} × ${rb.queue.env.toUpperCase()}): diferenças podem ser do ambiente, não do app.`)
  for (const [r, l] of [[ra, "A"], [rb, "B"]] as const)
    if (r.queue.status === "running" || r.queue.status === "paused")
      warnings.push(`A fila ${l} ainda não terminou: casos pendentes aparecem como inconclusivos.`)

  return {
    schema: COMPARE_SCHEMA,
    a: compareQueueInfo(ra),
    b: compareQueueInfo(rb),
    warnings,
    counts,
    time: {
      compared: timed.length,
      slower: timed.filter((r) => r.trend === "mais_lento").length,
      faster: timed.filter((r) => r.trend === "mais_rapido").length,
      sumA: timed.reduce((s, r) => s + r.a!.durationSec!, 0),
      sumB: timed.reduce((s, r) => s + r.b!.durationSec!, 0),
      medianDeltaSec: median(timed.map((r) => r.deltaSec!)),
    },
    rows,
  }
}

/** CSV (Excel em pt-BR: BOM + ";"), sem senhas — as mensagens já vêm mascaradas do relatório. */
const num = (x: number | null | undefined) => (x === null || x === undefined ? "" : (Math.round(x * 10) / 10).toString().replace(".", ","))

export function compareCsv(c: CompareModel): string {
  const head = ["mudanca", "caso", "pasta", "status_a", "status_b", "celular_a", "celular_b", "tempo_a_s", "tempo_b_s", "diferenca_s", "tempo", "erro_a", "erro_b"]
  const lines = c.rows.map((r) =>
    [
      CHANGE_LABEL[r.kind],
      r.name,
      r.folder,
      r.a?.status ?? "",
      r.b?.status ?? "",
      [r.a?.machine, r.a?.device].filter(Boolean).join(" · "),
      [r.b?.machine, r.b?.device].filter(Boolean).join(" · "),
      num(r.a?.durationSec),
      num(r.b?.durationSec),
      num(r.deltaSec),
      r.trend === "mais_lento" ? "mais lento" : r.trend === "mais_rapido" ? "mais rápido" : r.trend === "igual" ? "igual" : "",
      r.a?.message ?? "",
      r.b?.message ?? "",
    ]
      .map(csvCell)
      .join(";"),
  )
  return `﻿${[head.join(";"), ...lines].join("\r\n")}\r\n`
}
