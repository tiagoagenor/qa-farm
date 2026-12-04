"use client"

import { AlertTriangle, ArrowLeft, GitCompareArrows } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { DivergingBars, DuelChart } from "@/components/charts/duel-chart"
import { EmptyState, PageHeader } from "@/components/panel/page-header"
import { StatusBadge } from "@/components/panel/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { LIVE_MIN_POINTS, type FeedEntry, type LiveModel } from "@/core/live-compare"
import { usePoll } from "@/hooks/use-poll"
import { sendCommand } from "@/lib/client"
import { formatDateTime, QUEUE_STATUS, type Tone } from "@/lib/format"
import { cn } from "@/lib/utils"

import { QueuePickerDialog } from "./queue-picker-dialog"
import type { QueueSummaryDto } from "./types"

type LiveDto =
  | { baselineId: null; suggestion: { id: string; name: string; createdAt: string; common: number } | null }
  | { baselineId: string; model: LiveModel }

const FEED: Record<FeedEntry["kind"], { icon: string; tone: string; label: string }> = {
  regressao: { icon: "▲", tone: "text-red-600 dark:text-red-400", label: "começou a falhar" },
  corrigido: { icon: "▼", tone: "text-emerald-600 dark:text-emerald-400", label: "corrigido" },
  instavel: { icon: "◌", tone: "text-amber-600 dark:text-amber-400", label: "passou na repetição" },
  provisoria: { icon: "…", tone: "text-muted-foreground", label: "falhou, vai repetir" },
}

function ago(at: string | null, now: number): string {
  if (!at) return ""
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  return `${Math.round(s / 3600)} h`
}

/** "Ao vivo × referência": a fila [id] (B) contra uma fila de referência (A), pareada por caso. */
export function LiveCompare({ id }: { id: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const { data: list } = usePoll<{ queues: QueueSummaryDto[] }>("/api/queues", 30_000)
  const queues = list?.queues ?? []
  const me = queues.find((q) => q.id === id)
  const running = !me || me.status === "running" || me.status === "paused"
  const { data, error, loading, reload } = usePoll<LiveDto>(
    `/api/queues/${id}/live`,
    running ? 5_000 : 60_000,
  )
  const sameProject = queues.filter((q) => (q.project ?? "robot") === (me?.project ?? "robot"))

  async function setBaseline(baselineId: string | null) {
    setBusy(true)
    const r = await sendCommand({ type: "set_queue_baseline", queueId: id, baselineId })
    setBusy(false)
    if (r?.ok) {
      // o comando é aplicado pelo runner: espera um pouco e recarrega
      setTimeout(() => void reload(), 600)
      setTimeout(() => void reload(), 2000)
    }
  }

  const model = data && "model" in data ? data.model : null
  const header = (
    <PageHeader
      title="Ao vivo × referência"
      description={
        me ? (
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge {...QUEUE_STATUS[me.status]} />
            {running ? `${Math.round(me.progress * 100)}% · atualiza a cada 5 s` : "fila terminada"}
          </span>
        ) : undefined
      }
      actions={
        <>
          <Button variant="outline" asChild>
            <Link href={`/filas/${id}`}>
              <ArrowLeft /> Fila
            </Link>
          </Button>
          {model && (
            <Button variant="outline" asChild>
              <Link href={`/filas/comparar?a=${model.a.id}&b=${id}`} data-testid="live-full-compare">
                <GitCompareArrows /> Comparação completa
              </Link>
            </Button>
          )}
        </>
      }
    />
  )

  if (loading && !data)
    return (
      <div>
        {header}
        <Skeleton className="h-96" />
      </div>
    )
  if (error && !data)
    return (
      <div>
        {header}
        <EmptyState title="Não consegui carregar">{error}</EmptyState>
      </div>
    )
  if (!data) return null

  if (!model)
    return (
      <div>
        {header}
        <div
          className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center"
          data-testid="live-no-baseline"
        >
          <p className="font-medium">Escolha a fila de referência (A)</p>
          <p className="text-muted-foreground max-w-lg text-sm">
            Esta fila (B) é comparada caso a caso com a referência, enquanto roda. Use uma fila do mesmo
            projeto e ambiente com os mesmos casos — normalmente a última que rodou antes desta versão.
          </p>
          {"suggestion" in data && data.suggestion && (
            <Button
              disabled={busy}
              onClick={() => setBaseline(data.suggestion!.id)}
              data-testid="live-use-suggestion"
            >
              Usar “{data.suggestion.name}” · {formatDateTime(data.suggestion.createdAt)} ·{" "}
              {data.suggestion.common} caso(s) em comum
            </Button>
          )}
          <div className="w-full max-w-md">
            <QueuePickerDialog
              title="Escolha a fila de referência (A)"
              value=""
              queues={sameProject}
              exclude={id}
              excludeLabel="é esta fila"
              onChange={(v) => setBaseline(v)}
              testId="live-pick-baseline"
            />
          </div>
        </div>
      </div>
    )

  const m = model
  const now = Date.now()
  const xMax = m.totals.paired
  const enough = m.totals.decided >= LIVE_MIN_POINTS
  const diff = (m.points[m.points.length - 1]?.b ?? 0) - (m.points[m.points.length - 1]?.a ?? 0)
  const open = (itemId: string) => router.push(`/filas/${id}?caso=${encodeURIComponent(itemId)}`)

  return (
    <div className="grid gap-4">
      {header}
      <Card className="gap-3 py-4">
        <CardContent className="grid items-end gap-3 px-4 md:grid-cols-[1fr_auto_1fr]">
          <div className="grid min-w-0 gap-1.5">
            <span className="text-muted-foreground text-xs">A · referência (clique para trocar)</span>
            <QueuePickerDialog
              title="Trocar a fila de referência (A)"
              value={m.a.id}
              queues={sameProject}
              exclude={id}
              excludeLabel="é esta fila"
              onChange={(v) => setBaseline(v)}
              fallbackLabel={m.a.name}
              testId="live-baseline"
            />
          </div>
          <span className="text-muted-foreground justify-self-center pb-3 text-sm">vs</span>
          <div className="grid min-w-0 gap-1.5">
            <span className="text-muted-foreground text-xs">B · esta fila</span>
            <div className="rounded-md border px-3 py-2">
              <p className="truncate text-sm font-medium">{m.b.name}</p>
              <p className="text-muted-foreground truncate text-xs">
                {formatDateTime(m.b.createdAt)} · {m.b.total} caso(s) ·{" "}
                {m.b.project === "giat" ? `GI-App-Test ${m.b.env.toUpperCase()}` : `Robot ${m.b.env}`}
                {m.b.app ? ` · app ${m.b.app.versionName} (${m.b.app.versionCode})` : ""}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {m.warnings.length > 0 && (
        <div
          className="grid gap-1 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm"
          data-testid="live-warnings"
        >
          {m.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /> {w}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="live-kpis">
        <Kpi
          tone="fail"
          icon="▲"
          title="Começaram a falhar"
          value={m.kpis.regressao}
          testId="live-kpi-regressao"
          hint={
            m.kpis.regressao
              ? `${m.kpis.causes} causa(s)${m.kpis.confirmed ? ` · ${m.kpis.confirmed} confirmada(s) em físico/BrowserStack` : ""}`
              : "passaram em A, falharam em B"
          }
        />
        <Kpi
          tone="ok"
          icon="▼"
          title="Corrigidos"
          value={m.kpis.corrigido}
          hint="falharam em A, passaram em B"
          testId="live-kpi-corrigido"
        />
        <Kpi
          tone="warn"
          icon="◌"
          title="Instáveis"
          value={m.kpis.instaveis}
          testId="live-kpi-instaveis"
          hint={
            m.kpis.instaveisEmulador
              ? `${m.kpis.instaveisEmulador} só no emulador (passaram no físico/BrowserStack)`
              : "passaram na repetição"
          }
        />
        <Kpi
          tone="info"
          icon="⇄"
          title="Pareados"
          value={m.totals.decided}
          hint={`de ${m.totals.paired} em comum · ${m.totals.novos} novo(s) · ${m.totals.inconclusivos} inconclusivo(s)`}
          testId="live-kpi-pareados"
        />
        <Kpi
          tone="muted"
          icon="…"
          title="Faltam"
          value={m.totals.pending}
          hint={
            m.totals.provisional
              ? `${m.totals.provisional} vão repetir depois de falhar`
              : "casos de B sem resultado"
          }
          testId="live-kpi-faltam"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="min-w-0 gap-3">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Falhas acumuladas nos mesmos casos</CardTitle>
            <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-xs">
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-5 bg-red-500" /> B (esta fila)
              </span>
              <span className="flex items-center gap-1">
                <span className="border-muted-foreground inline-block w-5 border-t-2 border-dashed" /> A
                (referência)
              </span>
              <span>◆ cruzamento</span>
              <span className="text-amber-600">◌ passou na repetição</span>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {!enough ? (
              <p className="text-muted-foreground py-16 text-center text-sm" data-testid="live-waiting">
                Aguardando casos em comum ({m.totals.decided}/{LIVE_MIN_POINTS}). O gráfico aparece quando
                houver casos terminados nas duas filas.
              </p>
            ) : (
              <>
                <p
                  className={cn(
                    "text-sm",
                    diff > 0
                      ? "text-red-600 dark:text-red-400"
                      : diff < 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground",
                  )}
                  data-testid="live-verdict"
                >
                  {diff > 0
                    ? `B tem ${diff} falha(s) a mais que A nos mesmos ${m.totals.decided} casos.`
                    : diff < 0
                      ? `B tem ${-diff} falha(s) a menos que A nos mesmos ${m.totals.decided} casos.`
                      : `B e A têm o mesmo número de falhas nos mesmos ${m.totals.decided} casos.`}
                  {m.totals.decided < 20 && " Ainda poucos casos: espere mais antes de concluir."}
                </p>
                <DuelChart
                  points={m.points}
                  crossings={m.crossings}
                  xMax={xMax}
                  onOpen={(p) => open(p.itemId)}
                />
                <div>
                  <p className="text-muted-foreground mb-1 text-xs">
                    Saldo a cada 10 casos: ▲ começaram a falhar · ▼ corrigidos
                  </p>
                  <DivergingBars blocks={m.blocks} xMax={xMax} />
                </div>
                <Link
                  href={`/filas/comparar?a=${m.a.id}&b=${id}`}
                  className="text-muted-foreground text-xs underline-offset-2 hover:underline"
                >
                  ver como tabela
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 gap-2">
          <CardHeader>
            <CardTitle className="text-base">Divergências recentes</CardTitle>
          </CardHeader>
          <CardContent className="px-2">
            {m.feed.length === 0 ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                Nada diferente da referência até agora.
              </p>
            ) : (
              <ul className="flex max-h-[560px] flex-col gap-0.5 overflow-y-auto" data-testid="live-feed">
                {m.feed.map((f) => {
                  const k = FEED[f.kind]
                  return (
                    <li key={`${f.kind}-${f.itemId}`} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => open(f.itemId)}
                        className="hover:bg-muted flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left"
                        data-testid="live-feed-item"
                        data-kind={f.kind}
                      >
                        <span className={cn("w-3 shrink-0 font-mono", k.tone)} aria-hidden>
                          {k.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{f.name}</span>
                          <span className={cn("block truncate text-[11px]", k.tone)}>
                            {k.label}
                            {f.confirmed && " · confirmado em físico/BrowserStack"}
                            {f.flaky === "emulador" && " · só no emulador"}
                          </span>
                          {f.detail && (
                            <span className="text-muted-foreground block truncate text-[11px]">
                              {f.detail.split("\n")[0]}
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                          {ago(f.at, now)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

const KPI_TONE: Record<Tone, string> = {
  ok: "text-emerald-700 dark:text-emerald-400",
  fail: "text-red-700 dark:text-red-400",
  warn: "text-amber-700 dark:text-amber-400",
  info: "text-sky-700 dark:text-sky-400",
  run: "text-sky-700 dark:text-sky-400",
  muted: "text-muted-foreground",
}

function Kpi({
  tone,
  icon,
  title,
  value,
  hint,
  testId,
}: {
  tone: Tone
  icon: string
  title: string
  value: number
  hint: string
  testId: string
}) {
  return (
    <div className="rounded-lg border p-3" data-testid={testId}>
      <p className="text-muted-foreground text-xs">
        <span className={KPI_TONE[tone]} aria-hidden>
          {icon}
        </span>{" "}
        {title}
      </p>
      <p className={cn("text-2xl font-semibold tabular-nums", value > 0 && KPI_TONE[tone])}>{value}</p>
      <p className="text-muted-foreground truncate text-[11px]" title={hint}>
        {hint}
      </p>
    </div>
  )
}
