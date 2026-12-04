import type { DeviceState, ItemStatus, QueueStatus } from "@/core/types"

export type Tone = "ok" | "fail" | "warn" | "info" | "muted" | "run"

export const ITEM_STATUS: Record<ItemStatus, { label: string; tone: Tone }> = {
  queued: { label: "Na fila", tone: "muted" },
  running: { label: "Rodando", tone: "run" },
  passed: { label: "Passou", tone: "ok" },
  failed: { label: "Falhou", tone: "fail" },
  timeout: { label: "Tempo esgotado", tone: "warn" },
  infra_error: { label: "Erro de infra", tone: "warn" },
  config_error: { label: "Erro de configuração", tone: "fail" },
  canceled: { label: "Cancelado", tone: "muted" },
}

/** Rótulo do caso considerando a repetição em aparelho estável e o celular escolhido. */
export function itemBadge(
  it: { status: ItemStatus; attempts: Array<{ status: string }>; pinSerial?: string },
  /** waitingStable: para onde a repetição espera ("celular físico", "BrowserStack" ou "físico/BrowserStack") */
  opts: { waitingStable?: string | false } = {},
): { label: string; tone: Tone } {
  if (it.status === "queued" && opts.waitingStable) return { label: `Aguardando ${opts.waitingStable}`, tone: "info" }
  if (it.status === "queued" && it.pinSerial && it.attempts.length === 0) return { label: "Aguardando o celular", tone: "muted" }
  if (it.status === "passed" && it.attempts.slice(0, -1).some((a) => a.status === "failed" || a.status === "timeout"))
    return { label: "Passou na repetição", tone: "warn" }
  return ITEM_STATUS[it.status]
}

/** Tipo do celular de uma tentativa, para o painel. */
export const DEVICE_KIND_LABEL = { emulator: "emulador", physical: "físico", cloud: "BrowserStack" } as const

export const QUEUE_STATUS: Record<QueueStatus, { label: string; tone: Tone }> = {
  running: { label: "Rodando", tone: "run" },
  paused: { label: "Pausada", tone: "warn" },
  canceled: { label: "Cancelada", tone: "muted" },
  done: { label: "Concluída", tone: "ok" },
}

export const DEVICE_STATE: Record<DeviceState, { label: string; tone: Tone }> = {
  offline: { label: "Desligado", tone: "muted" },
  booting: { label: "Iniciando", tone: "info" },
  installing: { label: "Preparando", tone: "info" },
  ready: { label: "Pronto", tone: "ok" },
  busy: { label: "Ocupado", tone: "run" },
  maintenance: { label: "Manutenção", tone: "warn" },
  external: { label: "Externo", tone: "muted" },
}

export const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  fail: "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30",
  warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30",
  run: "bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30",
  muted: "bg-muted text-muted-foreground border-border",
}

/**
 * 75 → "1min 15s"; 3725 → "1h 2min". Com `precise` (contador ao vivo) mostra sempre os segundos:
 * 3725 → "1h 2min 5s", 120 → "2min 0s".
 */
export function formatDuration(sec: number | null | undefined, precise = false): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "—"
  const s = Math.max(0, Math.floor(precise ? sec : Math.round(sec)))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return precise || s % 60 ? `${m}min ${s % 60}s` : `${m}min`
  const h = Math.floor(m / 60)
  if (precise) return `${h}h ${m % 60}min ${s % 60}s`
  return m % 60 ? `${h}h ${m % 60}min` : `${h}h`
}

/** "Esperas ×N": fatores oferecidos na tela (multiplicam as variáveis TIMEOUT* do projeto). */
export const WAIT_FACTORS = [1, 1.5, 2, 3] as const
export const RETRY_OPTIONS = Array.from({ length: 11 }, (_, i) => i)

export function formatFactor(f: number | undefined): string {
  return `×${String(f ?? 1).replace(".", ",")}`
}

export function durationBetween(start?: string, end?: string, now: number = Date.now()): number | null {
  if (!start) return null
  const a = Date.parse(start)
  const b = end ? Date.parse(end) : now
  return Number.isFinite(a) && Number.isFinite(b) ? (b - a) / 1000 : null
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** URL de um arquivo de execução, com cada segmento codificado. */
export function runFileUrl(dir: string, file: string): string {
  return `/api/runs/${[...dir.split("/"), file].map(encodeURIComponent).join("/")}`
}
