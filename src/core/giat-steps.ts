import type { Queue } from "./types"

// Passo a passo do GI-App-Test (giat.json → results[0].steps). Com a opção "Todos os passos" (GIAT_SHOTS=all)
// cada ação tem um print em <tentativa>/steps/NNNN.png.

export const STEP_SHOTS_DIR = "steps"
export const STEP_SHOTS_KEEP_MS = 7 * 24 * 60 * 60_000

export type GiatStep = {
  n: number
  method: string
  file: string | null
  line: number | null
  source: string
  ok?: boolean
  ms?: number
  error?: string
  /** nome do print dentro de steps/ (NNNN.png) */
  shot?: string
}

const SHOT = /^\d{4}\.png$/
const str = (v: unknown) => (typeof v === "string" ? v : undefined)

/** Passos do 1º resultado do giat.json; tolera arquivo ausente/quebrado (lista vazia). */
export function parseGiatSteps(raw: string | undefined | null): GiatStep[] {
  if (!raw) return []
  let d: unknown
  try {
    d = JSON.parse(raw)
  } catch {
    return []
  }
  const r = (d as { results?: unknown[] })?.results?.[0] as { steps?: unknown } | undefined
  if (!Array.isArray(r?.steps)) return []
  return r.steps.flatMap((s: unknown, i): GiatStep[] => {
    if (!s || typeof s !== "object") return []
    const o = s as Record<string, unknown>
    const shotName = str(o.shot)?.split(/[\\/]/).pop()
    return [
      {
        n: i + 1,
        method: str(o.method) ?? "?",
        file: str(o.file) ?? null,
        line: typeof o.line === "number" ? o.line : null,
        source: str(o.source) ?? "",
        ...(typeof o.ok === "boolean" ? { ok: o.ok } : {}),
        ...(typeof o.ms === "number" ? { ms: o.ms } : {}),
        ...(str(o.error) ? { error: str(o.error) } : {}),
        ...(shotName && SHOT.test(shotName) ? { shot: shotName } : {}),
      },
    ]
  })
}

/** Pastas steps/ (relativas a runs/) de tentativas terminadas há mais de 7 dias. */
export function expiredStepDirs(queues: Iterable<Queue>, now: number): string[] {
  const out: string[] = []
  for (const q of queues)
    for (const it of q.items)
      for (const a of it.attempts)
        if (a.endedAt && now - Date.parse(a.endedAt) > STEP_SHOTS_KEEP_MS)
          out.push(`${a.dir}/${STEP_SHOTS_DIR}`)
  return out
}

export const stepShotsExpired = (endedAt: string | undefined, now: number) =>
  !!endedAt && now - Date.parse(endedAt) > STEP_SHOTS_KEEP_MS
