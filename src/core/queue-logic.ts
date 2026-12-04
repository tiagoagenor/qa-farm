import type {
  Attempt,
  AttemptStatus,
  CatalogEntry,
  CreateQueueInput,
  Item,
  ItemStatus,
  Queue,
  QueueOptions,
  RunResult,
} from "./types"

export const MAX_INFRA_REQUEUES = 3

export const TERMINAL_ITEM_STATUSES: ReadonlySet<ItemStatus> = new Set([
  "passed",
  "failed",
  "timeout",
  "infra_error",
  "config_error",
  "canceled",
])

export const RERUNNABLE_STATUSES: ReadonlySet<ItemStatus> = new Set(["failed", "timeout", "infra_error"])

export function itemId(n: number): string {
  return `i${String(n).padStart(4, "0")}`
}

export function isSafeItemId(id: string): boolean {
  return /^i\d{4,5}$/.test(id)
}

/** Monta a fila a partir do pedido da UI e do catálogo. Ids desconhecidos vão para `missing`. */
export function buildQueue(
  id: string,
  input: CreateQueueInput,
  catalog: Map<string, CatalogEntry>,
  now: Date,
): { queue: Queue; missing: string[] } {
  const missing: string[] = []
  const seen = new Set<string>()
  const items: Item[] = []
  // Android + iPhone com cada caso nas duas: um item por plataforma (o nome mostra qual)
  const each = input.platform === "both" && input.spread === "each"
  for (const testId of input.testIds) {
    if (seen.has(testId)) continue
    seen.add(testId)
    const e = catalog.get(testId)
    if (!e) {
      missing.push(testId)
      continue
    }
    for (const platform of each ? (["android", "ios"] as const) : [undefined])
      items.push({
        id: itemId(items.length + 1),
        testId,
        name: platform ? `${e.name} [${platform === "ios" ? "iPhone" : "Android"}]` : e.name,
        fileLongName: e.fileLongName,
        file: e.file,
        accounts: e.accounts,
        status: "queued",
        infraRequeues: 0,
        failRetries: 0,
        attempts: [],
        ...(platform ? { platform } : {}),
        ...(input.pinSerial ? { pinSerial: input.pinSerial } : {}),
      })
  }
  const options: QueueOptions = {
    timeoutSec: input.timeoutSec,
    retries: input.retries,
    closeAppAfter: input.closeAppAfter ?? true,
    allowSameAccount: input.allowSameAccount ?? false,
    waitFactor: input.waitFactor ?? 1,
    ...(input.retryOnStable ? { retryOnStable: true } : {}),
    // os dois = ausente (padrão); só um = guardado
    ...(input.retryOnStable && input.retryOn && new Set(input.retryOn).size === 1 ? { retryOn: [input.retryOn[0]] } : {}),
    ...(input.shots && input.shots !== "errors" ? { shots: input.shots } : {}),
  }
  return {
    queue: {
      id,
      name: input.name,
      createdAt: now.toISOString(),
      appId: input.appId,
      env: input.env,
      ...(input.project === "giat" ? { project: "giat" as const } : {}),
      ...(input.platform === "ios" ? { platform: "ios" as const } : {}),
      ...(input.platform === "both"
        ? { platform: "both" as const, iosAppId: input.iosAppId, spread: input.spread ?? "next" }
        : {}),
      ...(input.baselineId ? { baselineId: input.baselineId } : {}),
      status: "running",
      options,
      items,
    },
    missing,
  }
}

/** Status final do item depois de uma tentativa, aplicando re-enfileiramento de infra e retries. */
export function nextItemStatus(
  item: Item,
  result: AttemptStatus,
  retries: number,
): { status: ItemStatus; infraRequeues: number; failRetries: number } {
  const base = { infraRequeues: item.infraRequeues, failRetries: item.failRetries }
  switch (result) {
    case "infra_error":
      return item.infraRequeues < MAX_INFRA_REQUEUES
        ? { ...base, status: "queued", infraRequeues: item.infraRequeues + 1 }
        : { ...base, status: "infra_error" }
    case "failed":
    case "timeout":
      return item.failRetries < retries
        ? { ...base, status: "queued", failRetries: item.failRetries + 1 }
        : { ...base, status: result }
    case "running":
      return { ...base, status: "running" }
    default:
      return { ...base, status: result }
  }
}

/** Quanto a repetição espera por um celular físico/BrowserStack antes de aceitar qualquer celular. */
export const STABLE_WAIT_MS = 10 * 60_000
export const stableDeadline = (from: Date) => new Date(from.getTime() + STABLE_WAIT_MS).toISOString()

export type StableKind = "physical" | "cloud"
/** Para quais aparelhos a repetição de uma falha vai ([] = repetição em qualquer celular). */
export function retryTargets(q: Pick<Queue, "options">): StableKind[] {
  if (q.options.retryOnStable !== true) return []
  return q.options.retryOn?.length ? [...new Set(q.options.retryOn)] : ["physical", "cloud"]
}
export const RETRY_TARGET_LABEL = (kinds: StableKind[]) =>
  kinds.length === 2 ? "físico/BrowserStack" : kinds[0] === "physical" ? "celular físico" : "BrowserStack"

/** A repetição deste caso ainda só aceita celular físico/BrowserStack? */
export function waitsForStable(q: Queue, it: Item, now: number): boolean {
  return (
    q.options.retryOnStable === true &&
    !it.pinSerial &&
    it.status === "queued" &&
    it.failRetries > 0 &&
    !!it.stableUntil &&
    Date.parse(it.stableUntil) > now
  )
}

/** Aplica o resultado de uma tentativa ao item (imutável). */
export function applyResult(queue: Queue, itemIdValue: string, n: number, res: RunResult, endedAt: Date): Queue {
  const items = queue.items.map((it) => {
    if (it.id !== itemIdValue) return it
    const attempts = it.attempts.map((a) =>
      a.n === n
        ? {
            ...a,
            status: res.status,
            endedAt: endedAt.toISOString(),
            message: res.message,
            teardownMessage: res.teardownMessage,
            screenshots: res.screenshots,
            massa: res.massa ?? a.massa,
            cloudUrl: res.cloudUrl ?? a.cloudUrl,
            pgid: undefined,
          }
        : a,
    )
    const next =
      queue.status === "canceled"
        ? { status: "canceled" as const, infraRequeues: it.infraRequeues, failRetries: it.failRetries }
        : nextItemStatus(it, res.status, queue.options.retries)
    // falhou e volta para a fila: a repetição espera um celular físico/BrowserStack (até o prazo)
    const repeat = queue.options.retryOnStable && next.status === "queued" && next.failRetries > it.failRetries
    return { ...it, ...next, attempts, ...(repeat ? { stableUntil: stableDeadline(endedAt) } : {}) }
  })
  return finalizeIfDone({ ...queue, items }, endedAt)
}

export function isQueueFinished(queue: Queue): boolean {
  return queue.items.every((i) => TERMINAL_ITEM_STATUSES.has(i.status))
}

export function finalizeIfDone(queue: Queue, now: Date): Queue {
  if (queue.status === "done") return queue
  if (!isQueueFinished(queue)) return queue
  return {
    ...queue,
    status: queue.status === "canceled" ? "canceled" : "done",
    finishedAt: queue.finishedAt ?? now.toISOString(),
  }
}

/** Cancela: itens na fila viram `canceled`; os rodando continuam até o runner matá-los. */
export function cancelQueue(queue: Queue, now: Date): Queue {
  const items = queue.items.map((i) => (i.status === "queued" ? { ...i, status: "canceled" as const } : i))
  return finalizeIfDone({ ...queue, status: "canceled", items }, now)
}

export interface QueueSummary {
  total: number
  counts: Record<ItemStatus, number>
  finished: number
  progress: number // 0..1
  avgDurationSec: number | null
  minDurationSec: number | null
  maxDurationSec: number | null
  startedAt?: string
  lastEndedAt?: string
  /** celulares diferentes que rodaram casos desta fila */
  devicesUsed: number
  /** máximo de celulares rodando casos desta fila ao mesmo tempo */
  peakParallel: number
}

/** Máximo de tentativas simultâneas (fim antes de início no mesmo instante; sem fim = ainda rodando). */
export function peakParallel(intervals: Array<{ start: number; end: number | null }>): number {
  const ev: Array<[number, number]> = []
  for (const i of intervals) {
    ev.push([i.start, 1])
    if (i.end !== null) ev.push([i.end, -1])
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let cur = 0
  let peak = 0
  for (const [, d] of ev) {
    cur += d
    peak = Math.max(peak, cur)
  }
  return peak
}

export interface DeviceUsage {
  /** serial na fazenda ("server02:emulator-5554", "browserstack:3", serial do físico) */
  serial: string
  machine: string
  device: string | null
  attempts: number
  passed: number
  failed: number
  other: number
  tests: Array<{ itemId: string; name: string; n: number; status: Attempt["status"]; startedAt: string; durationSec: number | null }>
}

/** Quem rodou o quê: cada celular usado na fila e as tentativas dele (mais usado primeiro). */
export function deviceUsage(queue: Queue): DeviceUsage[] {
  const by = new Map<string, DeviceUsage>()
  for (const it of queue.items)
    for (const a of it.attempts) {
      const u =
        by.get(a.serial) ??
        ({
          serial: a.serial,
          machine: a.serial.startsWith("browserstack:") ? "BrowserStack" : (a.machineId ?? "server01"), // mesmo nome do relatório
          device: null,
          attempts: 0,
          passed: 0,
          failed: 0,
          other: 0,
          tests: [],
        } satisfies DeviceUsage)
      if (a.device) u.device = a.device
      u.attempts++
      if (a.status === "passed") u.passed++
      else if (a.status === "failed" || a.status === "timeout") u.failed++
      else if (a.status !== "running") u.other++
      u.tests.push({
        itemId: it.id,
        name: it.name,
        n: a.n,
        status: a.status,
        startedAt: a.startedAt,
        durationSec: a.endedAt ? (Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000 : null,
      })
      by.set(a.serial, u)
    }
  for (const u of by.values()) u.tests.sort((x, y) => x.startedAt.localeCompare(y.startedAt))
  return [...by.values()].sort((x, y) => y.attempts - x.attempts || x.serial.localeCompare(y.serial))
}

export function summarize(queue: Queue): QueueSummary {
  const counts = Object.fromEntries(
    ["queued", "running", "passed", "failed", "timeout", "infra_error", "config_error", "canceled"].map((s) => [
      s,
      0,
    ]),
  ) as Record<ItemStatus, number>
  const durations: number[] = []
  let startedAt: string | undefined
  let lastEndedAt: string | undefined
  const serials = new Set<string>()
  const intervals: Array<{ start: number; end: number | null }> = []
  for (const it of queue.items) {
    counts[it.status] += 1
    for (const a of it.attempts) {
      serials.add(a.serial)
      intervals.push({ start: Date.parse(a.startedAt), end: a.endedAt ? Date.parse(a.endedAt) : a.status === "running" ? null : Date.parse(a.startedAt) })
      if (!startedAt || a.startedAt < startedAt) startedAt = a.startedAt
      if (a.endedAt) {
        if (!lastEndedAt || a.endedAt > lastEndedAt) lastEndedAt = a.endedAt
        if (a.status === "passed" || a.status === "failed") {
          durations.push((Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000)
        }
      }
    }
  }
  const total = queue.items.length
  const finished = queue.items.filter((i) => TERMINAL_ITEM_STATUSES.has(i.status)).length
  return {
    total,
    counts,
    finished,
    progress: total === 0 ? 1 : finished / total,
    avgDurationSec: durations.length ? durations.reduce((s, d) => s + d, 0) / durations.length : null,
    minDurationSec: durations.length ? Math.min(...durations) : null,
    maxDurationSec: durations.length ? Math.max(...durations) : null,
    startedAt,
    lastEndedAt,
    devicesUsed: serials.size,
    peakParallel: peakParallel(intervals),
  }
}

/** Tempo total da fila: desde a criação até terminar (ou até `now`, se ainda está ativa). */
export function queueElapsedSec(queue: { createdAt: string; finishedAt?: string | null }, nowMs: number): number {
  const end = queue.finishedAt ? Date.parse(queue.finishedAt) : nowMs
  return Math.max(0, (end - Date.parse(queue.createdAt)) / 1000)
}

/**
 * Tempo mínimo teórico (s) para itens ainda não terminados: o maior entre
 * (itens ÷ celulares) e (maior carga de uma única conta), vezes a duração média.
 */
export function minTheoreticalSec(
  items: Pick<Item, "accounts" | "status">[],
  devices: number,
  avgSec: number,
): number {
  const pending = items.filter((i) => !TERMINAL_ITEM_STATUSES.has(i.status as ItemStatus))
  if (pending.length === 0 || devices <= 0) return 0
  const perAccount = new Map<string, number>()
  for (const it of pending) for (const a of it.accounts) perAccount.set(a, (perAccount.get(a) ?? 0) + 1)
  const maxAccount = Math.max(0, ...perAccount.values())
  const rounds = Math.max(Math.ceil(pending.length / devices), maxAccount)
  return rounds * avgSec
}

/** Status de caso que pode ser rodado de novo individualmente. */
export const RETRYABLE_ITEM_STATUSES: ReadonlySet<ItemStatus> = new Set(["failed", "timeout", "infra_error", "config_error"])

/**
 * Coloca um caso que falhou de volta na fila (mesma fila, nova tentativa; o histórico é mantido).
 * A fila volta a rodar. Retorna null se o caso não existe ou não está numa situação de falha.
 */
export function reopenItem(queue: Queue, itemIdValue: string): Queue | null {
  const it = queue.items.find((i) => i.id === itemIdValue)
  if (!it || !RETRYABLE_ITEM_STATUSES.has(it.status)) return null
  return {
    ...queue,
    status: "running",
    finishedAt: undefined,
    items: queue.items.map((i) => (i.id === itemIdValue ? { ...i, status: "queued", infraRequeues: 0, failRetries: 0 } : i)),
  }
}

/**
 * Muda as tentativas extras de uma fila a qualquer momento (inclusive rodando ou já terminada):
 * - aumentou: casos que terminaram em falha/tempo esgotado e ainda têm tentativa sobrando voltam para a fila
 *   (fila terminada volta a rodar; fila pausada continua pausada; cancelada só guarda o valor)
 * - diminuiu: casos na fila por uma nova tentativa acima do novo limite voltam ao resultado da última tentativa
 */
export function setQueueRetries(queue: Queue, retries: number): { queue: Queue; reopened: number; reverted: number } {
  let reopened = 0
  let reverted = 0
  const canReopen = queue.status !== "canceled"
  const items = queue.items.map((it) => {
    const last = it.attempts[it.attempts.length - 1]
    if (canReopen && (it.status === "failed" || it.status === "timeout") && it.failRetries < retries) {
      reopened++
      return {
        ...it,
        status: "queued" as const,
        failRetries: it.failRetries + 1,
        ...(queue.options.retryOnStable ? { stableUntil: stableDeadline(new Date()) } : {}),
      }
    }
    if (it.status === "queued" && it.failRetries > retries && last && (last.status === "failed" || last.status === "timeout")) {
      reverted++
      return { ...it, status: last.status, failRetries: it.failRetries - 1 }
    }
    return it
  })
  const next: Queue = { ...queue, options: { ...queue.options, retries }, items }
  if (reopened > 0 && queue.status === "done") {
    next.status = "running"
    next.finishedAt = undefined
  }
  return { queue: reverted > 0 ? finalizeIfDone(next, new Date()) : next, reopened, reverted }
}

/** Ids dos casos que devem entrar em "re-rodar falhas". */
export function failedTestIds(queue: Queue): string[] {
  return queue.items.filter((i) => RERUNNABLE_STATUSES.has(i.status)).map((i) => i.testId)
}
