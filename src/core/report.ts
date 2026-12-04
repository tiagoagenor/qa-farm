import { isSecretField } from "./massa"
import { TERMINAL_ITEM_STATUSES } from "./queue-logic"
import type { AppMeta, Attempt, Item, ItemStatus, Queue } from "./types"

// Relatório de uma fila (página /filas/[id]/relatorio e exportações). Funções puras: a fila entra, o modelo
// sai já sem segredos — o navegador e os arquivos exportados só recebem o modelo, nunca a massa crua.

export const REPORT_SCHEMA = "qafarm.report/v1"
/** Cobertura mínima para a fila poder ser "Aprovada" (abaixo disso é "Inconclusiva"). */
export const MIN_COVERAGE = 0.9
const MASK = "•••"

export type CaseClass = "aprovado" | "instavel" | "produto" | "tempo" | "infra" | "config" | "cancelado" | "pendente"
export type VerdictKind = "parcial" | "aprovada" | "reprovada" | "inconclusiva"

export interface ReportCase {
  id: string
  /** id do caso no catálogo (estável entre filas: chave do comparador) */
  testId: string
  name: string
  file: string
  folder: string
  status: ItemStatus
  cls: CaseClass
  attempts: number
  durationSec: number | null
  machine: string | null
  serial: string | null
  /** nome do celular (farm-01, modelo do físico ou do BrowserStack); null se a tentativa não guardou */
  device: string | null
  /** plataforma do caso na fila "cada caso nos dois" (Android + iPhone); null nas demais */
  platform: "android" | "ios" | null
  /** fim da última tentativa terminada (ordem do "ao vivo") */
  endedAt: string | null
  /** tipos de aparelho das tentativas que falharam e o da que passou (instável por emulador × app) */
  failedOn: Array<"emulator" | "physical" | "cloud" | "unknown">
  passedOn: "emulator" | "physical" | "cloud" | "unknown" | null
  /** ainda vai repetir depois de uma falha (resultado provisório) */
  provisional: boolean
  /** nome lógico da conta (nunca login, CPF ou e-mail) */
  account: string | null
  message: string | null
  step: string | null
  group: string | null
  cloudUrl: string | null
}

export interface ReportAttempt {
  itemId: string
  name: string
  n: number
  status: Attempt["status"]
  machine: string
  serial: string
  startedAt: string
  endedAt: string | null
  durationSec: number | null
  account: string | null
  message: string | null
}

export interface ErrorGroup {
  id: string
  label: string
  step: string | null
  count: number
  classes: CaseClass[]
  cases: Array<{ id: string; name: string; folder: string }>
  folders: string[]
  machines: string[]
  sample: string
}

export interface ReportModel {
  schema: typeof REPORT_SCHEMA
  generatedAt: string
  queue: {
    id: string
    name: string
    project: "robot" | "giat"
    env: string
    status: Queue["status"]
    createdAt: string
    finishedAt: string | null
    retries: number
    timeoutSec: number
    retryOnStable: boolean
    platform: "android" | "ios" | "both"
    /** fila de referência do "ao vivo" */
    baselineId: string | null
  }
  app: { versionName: string; versionCode: number; file: string } | null
  verdict: { kind: VerdictKind; text: string }
  kpis: {
    total: number
    finished: number
    valid: number
    passed: number
    passedClean: number
    passedRetry: number
    failed: number
    timeout: number
    infra: number
    config: number
    canceled: number
    pending: number
    /** passed / válidos (passed + failed + timeout) */
    passRate: number | null
    /** terminais não cancelados / total */
    coverage: number
    avgSec: number | null
    medianSec: number | null
    p95Sec: number | null
    /** 1º início → último fim das tentativas (aproximado: inclui pausas) */
    execSec: number | null
    attempts: number
    infraAttempts: number
  }
  folders: Array<{ folder: string; total: number; passed: number; failed: number; other: number }>
  machines: Array<{ machine: string; attempts: number; passed: number; failed: number; infra: number; other: number }>
  groups: ErrorGroup[]
  cases: ReportCase[]
  attempts: ReportAttempt[]
}

// ------------------------------------------------------------------ segredos ---
/** Valores secretos vistos na massa da fila (senhas, tokens, PIN) + extras (ex.: chave do BrowserStack). */
export function queueSecrets(queue: Queue, extra: string[] = []): string[] {
  const out = new Set(extra.filter((s) => s && s.length >= 3))
  for (const it of queue.items)
    for (const a of it.attempts)
      for (const m of a.massa ?? [])
        if (m.kind === "conta")
          for (const [k, v] of Object.entries(m.fields)) if (isSecretField(k) && v && v.length >= 3) out.add(v)
  return [...out].sort((a, b) => b.length - a.length)
}

/** Troca cada segredo (inteiro) por •••. */
export function maskText(text: string, secrets: string[]): string {
  let out = text
  for (const s of secrets) out = out.split(s).join(MASK)
  return out
}

// ----------------------------------------------------------- erros/grupos ---
/** "Passo: login-sucesso.mjs:39 — await …" → "login-sucesso.mjs:39" */
function stepOf(message: string): string | null {
  const m = /^Passo:\s*([^\s—]+)/m.exec(message)
  return m ? m[1] : null
}

/** 1ª linha do erro sem números variáveis, ids, horas e textos longos entre aspas (para agrupar). */
export function normalizeError(message: string): { key: string; label: string; step: string | null } {
  const step = stepOf(message)
  const lines = message
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("Passo:"))
  // "Setup failed:" e afins: a causa está na linha seguinte
  const first = (lines[0]?.endsWith(":") && lines[1] ? `${lines[0]} ${lines[1]}` : (lines[0] ?? "")).trim()
  const label = first.slice(0, 200)
  const norm = first
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "#")
    .replace(/\b\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?\b/g, "#")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "#")
    .replace(/\b[0-9a-f]{8,}\b/gi, "#")
    .replace(/\b\d+(\.\d+)?\s*(ms|s|seconds?|segundos?)\b/gi, "#")
    .replace(/\b\d+\b/g, "#") // números soltos; dígitos dentro de identificadores (ct_login_01) ficam
    .replace(/(["'])[^"']{41,}\1/g, '"…"')
    .replace(/\s+/g, " ")
    .toLowerCase()
    .slice(0, 160)
  return { key: step ? `${step}|${norm}` : norm, label, step }
}

function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6)
}

// ------------------------------------------------------------------ cálculo ---
const VALID_ATTEMPT = new Set(["passed", "failed", "timeout"])
const secs = (a: Attempt) => (a.endedAt ? Math.max(0, (Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000) : null)
const machineOf = (a: Attempt) => a.machineId ?? "server01"
const kindOf = (a: Attempt) =>
  a.deviceKind ?? (a.serial.startsWith("browserstack:") ? "cloud" : /(^|:)emulator-/.test(a.serial) ? "emulator" : "unknown")
/** Nome do celular sem o prefixo da máquina ("server02 · farm-03" → "farm-03"); sem nome, o serial. */
export function deviceOf(a: Pick<Attempt, "device" | "serial" | "machineId">): string {
  const m = a.machineId
  if (a.device) return m && a.device.startsWith(`${m} · `) ? a.device.slice(m.length + 3) : a.device
  return m && a.serial.startsWith(`${m}:`) ? a.serial.slice(m.length + 1) : a.serial
}
const folderOf = (file: string) => (file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : file)
const accountOf = (a: Attempt | undefined) =>
  (a?.massa ?? []).filter((m) => m.kind === "conta").map((m) => (m.kind === "conta" ? m.account : "")).join(", ") || null

function classOf(it: Item): CaseClass {
  switch (it.status) {
    case "passed":
      return it.attempts.some((a) => a.status === "failed" || a.status === "timeout") ? "instavel" : "aprovado"
    case "failed":
      return "produto"
    case "timeout":
      return "tempo"
    case "infra_error":
      return "infra"
    case "config_error":
      return "config"
    case "canceled":
      return "cancelado"
    default:
      return "pendente"
  }
}

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]
}

export function buildReport(
  queue: Queue,
  app: AppMeta | null,
  opts: { now?: Date; secrets?: string[] } = {},
): ReportModel {
  const secrets = opts.secrets ?? queueSecrets(queue)
  const mask = (t: string | undefined | null) => (t ? maskText(t, secrets) : null)

  const cases: ReportCase[] = []
  const attempts: ReportAttempt[] = []
  const groups = new Map<string, ErrorGroup>()
  const folders = new Map<string, ReportModel["folders"][number]>()
  const machines = new Map<string, ReportModel["machines"][number]>()
  const durations: number[] = []
  let firstStart: string | undefined
  let lastEnd: string | undefined

  for (const it of queue.items) {
    const cls = classOf(it)
    const last = it.attempts.at(-1)
    const lastEnded = [...it.attempts].reverse().find((a) => a.endedAt && VALID_ATTEMPT.has(a.status))
    const folder = folderOf(it.file)
    const message = it.status === "passed" ? null : mask(last?.message)
    let groupId: string | null = null
    if (message && ["produto", "tempo", "infra", "config"].includes(cls)) {
      const n = normalizeError(message)
      groupId = hash(n.key)
      const g =
        groups.get(groupId) ??
        ({ id: groupId, label: n.label, step: n.step, count: 0, classes: [], cases: [], folders: [], machines: [], sample: message.slice(0, 1000) } satisfies ErrorGroup)
      g.count++
      if (!g.classes.includes(cls)) g.classes.push(cls)
      g.cases.push({ id: it.id, name: it.name, folder })
      if (!g.folders.includes(folder)) g.folders.push(folder)
      if (last && !g.machines.includes(machineOf(last))) g.machines.push(machineOf(last))
      groups.set(groupId, g)
    }
    const d = lastEnded ? secs(lastEnded) : null
    if (d !== null && it.status !== "timeout" && lastEnded?.status !== "timeout") durations.push(d)
    cases.push({
      id: it.id,
      testId: it.testId,
      name: it.name,
      file: it.file,
      folder,
      status: it.status,
      cls,
      attempts: it.attempts.length,
      durationSec: d,
      machine: last ? machineOf(last) : null,
      serial: last?.serial ?? null,
      device: last ? deviceOf(last) : null,
      platform: it.platform ?? null,
      endedAt: lastEnded?.endedAt ?? null,
      failedOn: it.attempts.filter((a) => a.status === "failed" || a.status === "timeout").map(kindOf),
      passedOn: (() => {
        const p = it.attempts.find((a) => a.status === "passed")
        return p ? kindOf(p) : null
      })(),
      provisional: (it.status === "queued" || it.status === "running") && it.attempts.some((a) => a.status === "failed" || a.status === "timeout"),
      account: accountOf(last),
      message,
      step: message ? normalizeError(message).step : null,
      group: groupId,
      cloudUrl: last?.cloudUrl ?? null,
    })

    const f = folders.get(folder) ?? { folder, total: 0, passed: 0, failed: 0, other: 0 }
    f.total++
    if (it.status === "passed") f.passed++
    else if (it.status === "failed" || it.status === "timeout") f.failed++
    else f.other++
    folders.set(folder, f)

    for (const a of it.attempts) {
      if (!firstStart || a.startedAt < firstStart) firstStart = a.startedAt
      if (a.endedAt && (!lastEnd || a.endedAt > lastEnd)) lastEnd = a.endedAt
      attempts.push({
        itemId: it.id,
        name: it.name,
        n: a.n,
        status: a.status,
        machine: machineOf(a),
        serial: a.serial,
        startedAt: a.startedAt,
        endedAt: a.endedAt ?? null,
        durationSec: secs(a),
        account: accountOf(a),
        message: mask(a.message),
      })
      const m = machines.get(machineOf(a)) ?? { machine: machineOf(a), attempts: 0, passed: 0, failed: 0, infra: 0, other: 0 }
      m.attempts++
      if (a.status === "passed") m.passed++
      else if (a.status === "failed" || a.status === "timeout") m.failed++
      else if (a.status === "infra_error") m.infra++
      else m.other++
      machines.set(m.machine, m)
    }
  }

  const count = (c: CaseClass) => cases.filter((x) => x.cls === c).length
  const passedClean = count("aprovado")
  const passedRetry = count("instavel")
  const passed = passedClean + passedRetry
  const failed = count("produto")
  const timeout = count("tempo")
  const infra = count("infra")
  const config = count("config")
  const canceled = count("cancelado")
  const pending = count("pendente")
  const valid = passed + failed + timeout
  const total = queue.items.length
  const finished = queue.items.filter((i) => TERMINAL_ITEM_STATUSES.has(i.status) && i.status !== "canceled").length
  const coverage = total ? finished / total : 0
  const sorted = [...durations].sort((a, b) => a - b)
  const done = queue.status === "done" || queue.status === "canceled"

  const kpis: ReportModel["kpis"] = {
    total,
    finished,
    valid,
    passed,
    passedClean,
    passedRetry,
    failed,
    timeout,
    infra,
    config,
    canceled,
    pending,
    passRate: valid ? passed / valid : null,
    coverage,
    avgSec: sorted.length ? sorted.reduce((s, x) => s + x, 0) / sorted.length : null,
    medianSec: percentile(sorted, 0.5),
    p95Sec: percentile(sorted, 0.95),
    execSec: firstStart && lastEnd ? Math.max(0, (Date.parse(lastEnd) - Date.parse(firstStart)) / 1000) : null,
    attempts: attempts.length,
    infraAttempts: attempts.filter((a) => a.status === "infra_error").length,
  }

  return {
    schema: REPORT_SCHEMA,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    queue: {
      id: queue.id,
      name: queue.name,
      project: queue.project ?? "robot",
      env: queue.env,
      status: queue.status,
      createdAt: queue.createdAt,
      finishedAt: queue.finishedAt ?? null,
      retries: queue.options.retries,
      timeoutSec: queue.options.timeoutSec,
      retryOnStable: queue.options.retryOnStable === true,
      platform: queue.platform ?? "android",
      baselineId: queue.baselineId ?? null,
    },
    app: app ? { versionName: app.versionName, versionCode: app.versionCode, file: app.originalName } : null,
    verdict: verdictOf(done, kpis),
    kpis,
    folders: [...folders.values()].sort((a, b) => b.failed - a.failed || a.folder.localeCompare(b.folder)),
    machines: [...machines.values()].sort((a, b) => b.attempts - a.attempts),
    groups: [...groups.values()].sort((a, b) => b.count - a.count),
    cases,
    attempts,
  }
}

/** 0,813 → "81,3%" (mesma forma que a tela) */
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toString().replace(".", ",")}%`

export function verdictOf(done: boolean, k: ReportModel["kpis"]): ReportModel["verdict"] {
  const reprov = k.failed + k.timeout
  if (!done)
    return { kind: "parcial", text: `Fila em andamento: ${k.finished} de ${k.total} casos concluídos (${pct(k.coverage)}). Os números ainda vão mudar.` }
  if (k.coverage < MIN_COVERAGE)
    return { kind: "inconclusiva", text: `Só ${pct(k.coverage)} dos casos foram executados (mínimo ${pct(MIN_COVERAGE)}).` }
  if (reprov > 0)
    return {
      kind: "reprovada",
      text: `${reprov} caso(s) reprovado(s)${k.timeout ? ` (${k.timeout} por tempo esgotado)` : ""}; aprovação de ${k.passRate === null ? "—" : pct(k.passRate)} dos casos válidos.`,
    }
  if (k.valid === 0 || k.infra + k.config > 0)
    return {
      kind: "inconclusiva",
      text: `${k.infra + k.config} caso(s) não puderam ser avaliados por erro de infraestrutura ou configuração.`,
    }
  return {
    kind: "aprovada",
    text: `Todos os ${k.valid} casos válidos passaram${k.passedRetry ? ` (${k.passedRetry} só depois de nova tentativa)` : ""}.`,
  }
}

// ------------------------------------------------------------- exportação ---
const CLASS_LABEL: Record<CaseClass, string> = {
  aprovado: "Aprovado",
  instavel: "Aprovado após nova tentativa",
  produto: "Reprovado",
  tempo: "Tempo esgotado",
  infra: "Infraestrutura",
  config: "Configuração",
  cancelado: "Cancelado",
  pendente: "Pendente",
}
export const caseClassLabel = (c: CaseClass) => CLASS_LABEL[c]

/** Célula CSV segura: aspas quando preciso e ' na frente de =, +, -, @, tab e CR (fórmula no Excel). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v)
  // número puro (ex.: -12,5) não é fórmula: fica como número para o Excel ordenar
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s)) s = `'${s}`
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function csv(rows: unknown[][]): string {
  return `﻿${rows.map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`
}

const n1 = (x: number | null) => (x === null ? "" : (Math.round(x * 10) / 10).toString().replace(".", ","))

export function casesCsv(r: ReportModel): string {
  return csv([
    ["id", "caso", "arquivo", "pasta", "status", "classe", "tentativas", "duracao_s", "maquina", "celular", "conta", "grupo_erro", "passo", "erro"],
    ...r.cases.map((c) => [
      c.id,
      c.name,
      c.file,
      c.folder,
      c.status,
      CLASS_LABEL[c.cls],
      c.attempts,
      n1(c.durationSec),
      c.machine,
      c.serial,
      c.account,
      c.group,
      c.step,
      c.message?.split("\n")[0] ?? "",
    ]),
  ])
}

export function attemptsCsv(r: ReportModel): string {
  return csv([
    ["item", "caso", "tentativa", "status", "maquina", "celular", "inicio", "fim", "duracao_s", "conta", "erro"],
    ...r.attempts.map((a) => [a.itemId, a.name, a.n, a.status, a.machine, a.serial, a.startedAt, a.endedAt, n1(a.durationSec), a.account, a.message?.split("\n")[0] ?? ""]),
  ])
}

const md = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ")
const fmtSec = (s: number | null) => (s === null ? "—" : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`)

/** Resumo para colar no Teams/Azure (sem links: o painel fica na rede interna). */
export function reportMarkdown(r: ReportModel): string {
  const k = r.kpis
  const lines = [
    `## Relatório · ${md(r.queue.name)}`,
    "",
    `**${r.verdict.kind.toUpperCase()}** — ${md(r.verdict.text)}`,
    "",
    `Projeto ${r.queue.project === "giat" ? "GI-App-Test" : "Robot"} · ambiente ${r.queue.env.toUpperCase()}${r.app ? ` · app ${r.app.versionName} (${r.app.versionCode})` : ""} · gerado em ${r.generatedAt}`,
    "",
    "| Indicador | Valor |",
    "|---|---|",
    `| Casos | ${k.total} (${k.finished} executados, cobertura ${pct(k.coverage)}) |`,
    `| Aprovação (válidos) | ${k.passRate === null ? "—" : pct(k.passRate)} — ${k.passed} de ${k.valid} |`,
    `| Aprovados de primeira / após nova tentativa | ${k.passedClean} / ${k.passedRetry} |`,
    `| Reprovados / tempo esgotado | ${k.failed} / ${k.timeout} |`,
    `| Infraestrutura / configuração | ${k.infra} / ${k.config} |`,
    `| Duração média / p95 | ${fmtSec(k.avgSec)} / ${fmtSec(k.p95Sec)} |`,
    `| Tempo de execução | ${fmtSec(k.execSec)} |`,
  ]
  if (r.groups.length) {
    lines.push("", "### Principais causas de falha", "", "| Qtd | Erro | Passo |", "|---|---|---|")
    for (const g of r.groups.slice(0, 10)) lines.push(`| ${g.count} | ${md(g.label)} | ${g.step ? md(g.step) : "—"} |`)
  }
  const reprov = r.cases.filter((c) => ["produto", "tempo", "infra", "config"].includes(c.cls))
  if (reprov.length) {
    lines.push("", `### Casos com problema (${reprov.length})`, "")
    for (const c of reprov.slice(0, 50)) lines.push(`- **${md(c.name)}** — ${CLASS_LABEL[c.cls]}${c.message ? `: ${md(c.message.split("\n")[0].slice(0, 160))}` : ""}`)
    if (reprov.length > 50) lines.push(`- … e mais ${reprov.length - 50}`)
  }
  return `${lines.join("\n")}\n`
}

/** Nome de arquivo ASCII: qafarm-<slug>-<aaaammdd>.<ext> */
export function reportFileName(r: ReportModel, ext: string): string {
  const slug =
    r.queue.name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\w.-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "fila"
  return `qafarm-relatorio-${slug}-${r.generatedAt.slice(0, 10).replace(/-/g, "")}.${ext}`
}
