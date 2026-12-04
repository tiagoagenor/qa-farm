import { type CompareQueueInfo, compareQueueInfo, outcomeOf } from "./compare"
import type { ReportCase, ReportModel } from "./report"

// "Ao vivo × referência": B (fila rodando) contra A (referência), PAREADO POR CASO. As filas rodam em ordens
// diferentes e em vários celulares; comparar "% concluído de A" com "% de B" faria as linhas se cruzarem sem
// mudança nenhuma. Aqui o eixo X são os casos que B já decidiu (passou/falhou) e que A também decidiu, na ordem
// em que B terminou; as duas linhas contam falhas NOS MESMOS CASOS. Sem imports de node:* (roda no navegador).

export const LIVE_SCHEMA = "qafarm.live-compare/v1" as const
/** tamanho do bloco das barras (casos pareados) */
export const LIVE_BLOCK = 10
/** abaixo disso o gráfico espera ("aguardando casos em comum") */
export const LIVE_MIN_POINTS = 5
/** abaixo dessa fração de casos em comum, a referência provavelmente é ruim */
export const LIVE_MIN_OVERLAP = 0.3

export type LiveKind = "regressao" | "corrigido" | "continua_falhando" | "continua_passando"
/** instável por emulador = falhou só em emulador e passou em físico/BrowserStack (sinal da fazenda) */
export type FlakyKind = "emulador" | "app"

export interface LivePoint {
  /** 1..N (posição no eixo X) */
  x: number
  /** falhas acumuladas de A e de B até este ponto (mesmos casos) */
  a: number
  b: number
  kind: LiveKind
  itemId: string
  name: string
  folder: string
  endedAt: string | null
  /** B passou na repetição */
  flaky: FlakyKind | null
  /** B falhou também em físico/BrowserStack (não é coisa do emulador) */
  confirmed: boolean
  group: string | null
}

export interface LiveCrossing {
  x: number
  /** b_above = B passou a ter mais falhas que A */
  dir: "b_above" | "b_below"
}

export interface LiveBlock {
  from: number
  to: number
  up: number
  down: number
}

export type FeedKind = "regressao" | "corrigido" | "instavel" | "provisoria"
export interface FeedEntry {
  kind: FeedKind
  itemId: string
  name: string
  folder: string
  at: string | null
  detail: string | null
  confirmed?: boolean
  flaky?: FlakyKind | null
}

export interface LiveModel {
  schema: typeof LIVE_SCHEMA
  a: CompareQueueInfo
  b: CompareQueueInfo
  warnings: string[]
  totals: {
    /** casos de B */
    b: number
    /** casos de B que existem em A (pareáveis) */
    paired: number
    /** pontos do gráfico (decididos nas duas) */
    decided: number
    /** casos de B sem resultado final (rodando, na fila ou repetindo) */
    pending: number
    /** falharam e ainda vão repetir */
    provisional: number
    /** só em B / só em A */
    novos: number
    removidos: number
    /** infra, configuração, cancelado em A ou B */
    inconclusivos: number
  }
  kpis: {
    regressao: number
    /** causas distintas (grupo de erro) entre as regressões */
    causes: number
    confirmed: number
    corrigido: number
    instaveis: number
    instaveisEmulador: number
  }
  points: LivePoint[]
  crossings: LiveCrossing[]
  blocks: LiveBlock[]
  /** divergências mais recentes primeiro (até 50) */
  feed: FeedEntry[]
}

/** chave de casamento: id do catálogo + plataforma (fila "cada caso nos dois") + ocorrência na fila */
function keyed(cases: ReportCase[]): Map<string, ReportCase> {
  const seen = new Map<string, number>()
  const out = new Map<string, ReportCase>()
  for (const c of cases) {
    const base = c.platform ? `${c.testId}@${c.platform}` : c.testId
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    out.set(n > 1 ? `${base}#${n}` : base, c)
  }
  return out
}

export function flakyOf(c: ReportCase): FlakyKind | null {
  if (c.cls !== "instavel") return null
  const stable = (k: string | null) => k === "physical" || k === "cloud"
  return c.failedOn.length > 0 && c.failedOn.every((k) => k === "emulator") && stable(c.passedOn)
    ? "emulador"
    : "app"
}

const confirmedOf = (c: ReportCase) => c.failedOn.some((k) => k === "physical" || k === "cloud")
const time = (s: string | null) => (s ? Date.parse(s) : Number.MAX_SAFE_INTEGER)

export function buildLiveCompare(ra: ReportModel, rb: ReportModel): LiveModel {
  const A = keyed(ra.cases)
  const B = keyed(rb.cases)
  const decided: Array<{ ca: ReportCase; cb: ReportCase; kind: LiveKind }> = []
  const feed: FeedEntry[] = []
  let paired = 0
  let pending = 0
  let provisional = 0
  let novos = 0
  let inconclusivos = 0
  let instaveis = 0
  let instaveisEmulador = 0

  for (const [key, cb] of B) {
    const ca = A.get(key)
    const ob = outcomeOf(cb.cls)
    if (cb.cls === "pendente") pending++
    if (cb.provisional) {
      provisional++
      feed.push({
        kind: "provisoria",
        itemId: cb.id,
        name: cb.name,
        folder: cb.folder,
        at: cb.endedAt,
        detail: cb.message,
      })
    }
    if (cb.cls === "instavel") {
      const f = flakyOf(cb)
      instaveis++
      if (f === "emulador") instaveisEmulador++
      feed.push({
        kind: "instavel",
        itemId: cb.id,
        name: cb.name,
        folder: cb.folder,
        at: cb.endedAt,
        detail: null,
        flaky: f,
      })
    }
    if (!ca) {
      novos++
      continue
    }
    paired++
    const oa = outcomeOf(ca.cls)
    if (ca.cls === "pendente" || cb.cls === "pendente") continue
    if (oa === "other" || ob === "other") {
      inconclusivos++
      continue
    }
    const kind: LiveKind =
      oa === "pass"
        ? ob === "pass"
          ? "continua_passando"
          : "regressao"
        : ob === "pass"
          ? "corrigido"
          : "continua_falhando"
    decided.push({ ca, cb, kind })
  }
  const removidos = [...A.keys()].filter((k) => !B.has(k)).length

  decided.sort((x, y) => time(x.cb.endedAt) - time(y.cb.endedAt) || x.cb.name.localeCompare(y.cb.name))
  const points: LivePoint[] = []
  const crossings: LiveCrossing[] = []
  let fa = 0
  let fb = 0
  let sign = 0
  for (const [i, d] of decided.entries()) {
    if (outcomeOf(d.ca.cls) === "fail") fa++
    if (outcomeOf(d.cb.cls) === "fail") fb++
    const x = i + 1
    const s = Math.sign(fb - fa)
    if (s !== 0 && sign !== 0 && s !== sign) crossings.push({ x, dir: s > 0 ? "b_above" : "b_below" })
    if (s !== 0) sign = s
    const confirmed = d.kind === "regressao" && confirmedOf(d.cb)
    points.push({
      x,
      a: fa,
      b: fb,
      kind: d.kind,
      itemId: d.cb.id,
      name: d.cb.name,
      folder: d.cb.folder,
      endedAt: d.cb.endedAt,
      flaky: flakyOf(d.cb),
      confirmed,
      group: d.cb.group,
    })
    if (d.kind === "regressao" || d.kind === "corrigido")
      feed.push({
        kind: d.kind,
        itemId: d.cb.id,
        name: d.cb.name,
        folder: d.cb.folder,
        at: d.cb.endedAt,
        detail: d.kind === "regressao" ? d.cb.message : null,
        ...(d.kind === "regressao" ? { confirmed } : {}),
      })
  }

  const blocks: LiveBlock[] = []
  for (let i = 0; i < points.length; i += LIVE_BLOCK) {
    const chunk = points.slice(i, i + LIVE_BLOCK)
    blocks.push({
      from: chunk[0].x,
      to: chunk[chunk.length - 1].x,
      up: chunk.filter((p) => p.kind === "regressao").length,
      down: chunk.filter((p) => p.kind === "corrigido").length,
    })
  }

  const regressions = points.filter((p) => p.kind === "regressao")
  const warnings: string[] = []
  if (ra.queue.project !== rb.queue.project)
    warnings.push("As filas são de projetos diferentes: quase nenhum caso casa.")
  if (ra.queue.env !== rb.queue.env)
    warnings.push(
      `Ambientes diferentes (${ra.queue.env.toUpperCase()} × ${rb.queue.env.toUpperCase()}): diferenças podem ser do ambiente, não do app.`,
    )
  if (ra.queue.platform !== rb.queue.platform)
    warnings.push("Plataformas diferentes (Android/iPhone): só os casos em comum entram.")
  if (
    ra.app &&
    rb.app &&
    ra.app.versionName === rb.app.versionName &&
    ra.app.versionCode === rb.app.versionCode
  )
    warnings.push(
      `As duas filas usam o mesmo app (${rb.app.versionName}): diferenças vêm do ambiente ou de instabilidade, não do app.`,
    )
  if (ra.queue.retries !== rb.queue.retries || ra.queue.retryOnStable !== rb.queue.retryOnStable)
    warnings.push(
      `Repetições diferentes (A: ${ra.queue.retries}${ra.queue.retryOnStable ? " em físico/BrowserStack" : ""} × B: ${rb.queue.retries}${rb.queue.retryOnStable ? " em físico/BrowserStack" : ""}): quem repete mais tende a passar mais.`,
    )
  if (ra.queue.status === "running" || ra.queue.status === "paused")
    warnings.push("A referência (A) ainda está rodando: só entram casos que ela já terminou.")
  if (B.size > 0 && paired / B.size < LIVE_MIN_OVERLAP)
    warnings.push(
      `Só ${paired} de ${B.size} casos existem na referência: escolha uma fila com mais casos em comum.`,
    )

  feed.sort((x, y) => time(y.at) - time(x.at))
  return {
    schema: LIVE_SCHEMA,
    a: compareQueueInfo(ra),
    b: compareQueueInfo(rb),
    warnings,
    totals: {
      b: B.size,
      paired,
      decided: points.length,
      pending,
      provisional,
      novos,
      removidos,
      inconclusivos,
    },
    kpis: {
      regressao: regressions.length,
      causes: new Set(regressions.map((p) => p.group ?? p.itemId)).size,
      confirmed: regressions.filter((p) => p.confirmed).length,
      corrigido: points.filter((p) => p.kind === "corrigido").length,
      instaveis,
      instaveisEmulador,
    },
    points,
    crossings,
    blocks,
    feed: feed.slice(0, 50),
  }
}

/**
 * Referência sugerida para B: fila do mesmo projeto e ambiente, criada antes, com mais casos em comum
 * (desempate: mais recente). `cases` = testIds de cada fila.
 */
export function suggestBaseline<
  Q extends { id: string; createdAt: string; project?: string; env: string; testIds: string[] },
>(b: Q, all: Q[]): Q | undefined {
  const mine = new Set(b.testIds)
  let best: { q: Q; common: number } | undefined
  for (const q of all) {
    if (
      q.id === b.id ||
      q.createdAt >= b.createdAt ||
      (q.project ?? "robot") !== (b.project ?? "robot") ||
      q.env !== b.env
    )
      continue
    const common = q.testIds.filter((t) => mine.has(t)).length
    if (!common) continue
    if (!best || common > best.common || (common === best.common && q.createdAt > best.q.createdAt))
      best = { q, common }
  }
  return best?.q
}
