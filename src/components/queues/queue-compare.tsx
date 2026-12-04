"use client"

import { AlertTriangle, ArrowLeftRight, ArrowLeft, Download, TrendingDown, TrendingUp } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

import { EmptyState, PageHeader } from "@/components/panel/page-header"
import { StatusBadge } from "@/components/panel/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CHANGE_LABEL, type ChangeKind, type CompareModel, type CompareRow, type CompareSide } from "@/core/compare"
import { caseClassLabel, type CaseClass } from "@/core/report"
import { usePoll } from "@/hooks/use-poll"
import { formatDateTime, formatDuration, QUEUE_STATUS, type Tone } from "@/lib/format"
import { cn } from "@/lib/utils"

import type { QueueSummaryDto } from "./types"

const KIND_TONE: Record<ChangeKind, Tone> = {
  regressao: "fail",
  corrigido: "ok",
  continua_falhando: "warn",
  continua_passando: "muted",
  novo: "info",
  removido: "muted",
  inconclusivo: "muted",
}
const CLASS_TONE: Record<CaseClass, Tone> = {
  aprovado: "ok",
  instavel: "warn",
  produto: "fail",
  tempo: "fail",
  infra: "warn",
  config: "warn",
  cancelado: "muted",
  pendente: "muted",
}
/** ordem dos filtros: o que pede atenção primeiro */
const KINDS: ChangeKind[] = ["regressao", "corrigido", "novo", "continua_falhando", "inconclusivo", "removido", "continua_passando"]
type Filter = ChangeKind | "todos" | "mais_lento" | "mais_rapido"

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`.replace(".", ","))
const shortFolder = (f: string) => f.replace(/^(scenarios|tests)\//, "")
const signed = (sec: number) => `${sec > 0 ? "+" : sec < 0 ? "−" : ""}${formatDuration(Math.abs(sec))}`
const queueLabel = (q: QueueSummaryDto) =>
  `${q.name} · ${formatDateTime(q.createdAt)} · ${q.project === "giat" ? `GI-App-Test ${q.env.toUpperCase()}` : `Robot ${q.env}`}`

/** Fila anterior do mesmo projeto (de preferência com o mesmo nome) — sugestão para o "antes". */
function previousOf(b: QueueSummaryDto, all: QueueSummaryDto[]): QueueSummaryDto | undefined {
  const older = all.filter((q) => q.id !== b.id && q.createdAt < b.createdAt && (q.project ?? "robot") === (b.project ?? "robot"))
  return older.find((q) => q.name === b.name && q.env === b.env) ?? older.find((q) => q.env === b.env) ?? older[0]
}

/** Compara duas filas caso a caso: o que começou a falhar, o que foi corrigido, o que é novo e o tempo. */
export function QueueCompare() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { data: list } = usePoll<{ queues: QueueSummaryDto[] }>("/api/queues", 30_000)
  const queues = useMemo(() => [...(list?.queues ?? [])].sort((x, y) => y.createdAt.localeCompare(x.createdAt)), [list])
  const a = params.get("a") ?? ""
  const b = params.get("b") ?? ""
  const [filter, setFilter] = useState<Filter>("todos")
  const [search, setSearch] = useState("")

  const setPair = (na: string, nb: string) => {
    const q = new URLSearchParams(params)
    if (na) q.set("a", na)
    else q.delete("a")
    if (nb) q.set("b", nb)
    else q.delete("b")
    router.replace(`${pathname}?${q}`, { scroll: false })
  }

  // sugestão: B = fila pedida (ou a mais recente); A = a anterior do mesmo projeto
  useEffect(() => {
    if (!queues.length || (a && b)) return
    const qb = queues.find((q) => q.id === b) ?? queues[0]
    const qa = a ? queues.find((q) => q.id === a) : previousOf(qb, queues)
    setPair(qa?.id ?? "", qb.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queues.length, a, b])

  const ready = !!a && !!b && a !== b
  const running = [a, b].some((id) => queues.find((q) => q.id === id)?.status === "running")
  const { data: cmp, error } = usePoll<CompareModel>(ready ? `/api/queues/compare?a=${a}&b=${b}` : null, running ? 20_000 : 3_600_000)

  const rows = useMemo(() => {
    if (!cmp) return []
    const s = search.trim().toLowerCase()
    return cmp.rows.filter(
      (r) =>
        (filter === "todos" || r.kind === filter || r.trend === filter) &&
        (!s || r.name.toLowerCase().includes(s) || r.folder.toLowerCase().includes(s) || (r.b?.message ?? r.a?.message ?? "").toLowerCase().includes(s)),
    )
  }, [cmp, filter, search])
  const shown = rows.slice(0, 500)

  return (
    <div className="grid gap-4" data-testid="queue-compare">
      <PageHeader
        title="Comparar filas"
        description="Escolha a fila de antes (A) e a de depois (B): os casos são casados pelo caso do catálogo."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/filas">
                <ArrowLeft /> Filas
              </Link>
            </Button>
            {cmp && (
              <Button variant="outline" asChild>
                <a href={`/api/queues/compare?a=${a}&b=${b}&format=csv`} data-testid="compare-csv">
                  <Download /> Exportar CSV
                </a>
              </Button>
            )}
          </>
        }
      />

      <Card className="gap-3 py-4">
        <CardContent className="grid items-end gap-3 px-4 md:grid-cols-[1fr_auto_1fr]">
          <QueuePicker label="Antes (A)" value={a} queues={queues} exclude={b} onChange={(v) => setPair(v, b)} testId="compare-a" />
          <Button
            variant="outline"
            size="icon"
            className="justify-self-center"
            aria-label="Trocar A e B"
            title="Trocar A e B"
            disabled={!a || !b}
            onClick={() => setPair(b, a)}
          >
            <ArrowLeftRight />
          </Button>
          <QueuePicker label="Depois (B)" value={b} queues={queues} exclude={a} onChange={(v) => setPair(a, v)} testId="compare-b" />
        </CardContent>
      </Card>

      {!ready ? (
        <EmptyState title="Escolha duas filas">A comparação aparece aqui.</EmptyState>
      ) : !cmp ? (
        error ? (
          <EmptyState title="Não consegui comparar">{error}</EmptyState>
        ) : (
          <p className="text-muted-foreground text-sm">Comparando…</p>
        )
      ) : (
        <>
          {cmp.warnings.map((w) => (
            <p key={w} className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
              <AlertTriangle className="size-4 shrink-0 text-amber-600" /> {w}
            </p>
          ))}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              tone="fail"
              title="Começaram a falhar"
              value={cmp.counts.regressao}
              hint="passaram em A e falharam em B"
              onClick={() => setFilter("regressao")}
              testId="kpi-regressao"
            />
            <Kpi tone="ok" title="Corrigidos" value={cmp.counts.corrigido} hint="falharam em A e passaram em B" onClick={() => setFilter("corrigido")} testId="kpi-corrigido" />
            <Kpi
              tone="info"
              title="Novos"
              value={cmp.counts.novo}
              hint={`só em B · ${cmp.counts.removido} só em A`}
              onClick={() => setFilter("novo")}
              testId="kpi-novo"
            />
            <Kpi
              tone="warn"
              title="Continuam falhando"
              value={cmp.counts.continua_falhando}
              hint={`${cmp.rows.filter((r) => r.errorChanged).length} com outro erro · ${cmp.counts.inconclusivo} inconclusivo(s)`}
              onClick={() => setFilter("continua_falhando")}
              testId="kpi-continua"
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="gap-2 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">Aprovação</CardTitle>
                <CardDescription className="text-xs">passaram ÷ (passaram + falharam), sem infraestrutura</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 px-4 text-sm">
                <Side label="A" info={cmp.a} />
                <Side label="B" info={cmp.b} delta={cmp.a.passRate !== null && cmp.b.passRate !== null ? cmp.b.passRate - cmp.a.passRate : null} />
              </CardContent>
            </Card>
            <Card className="gap-2 py-4" data-testid="compare-time">
              <CardHeader className="px-4">
                <CardTitle className="text-sm">Tempo</CardTitle>
                <CardDescription className="text-xs">
                  {cmp.time.compared} caso(s) que passaram nas duas · muda quando varia mais de 20% e de 5 s
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 px-4 text-sm">
                <p>
                  Soma: {formatDuration(cmp.time.sumA)} → <strong>{formatDuration(cmp.time.sumB)}</strong>{" "}
                  <Delta sec={cmp.time.sumB - cmp.time.sumA} ratio={cmp.time.sumA ? (cmp.time.sumB - cmp.time.sumA) / cmp.time.sumA : null} />
                  {cmp.time.medianDeltaSec !== null && Math.abs(cmp.time.medianDeltaSec) >= 1 && (
                    <span className="text-muted-foreground"> · mediana por caso {signed(cmp.time.medianDeltaSec)}</span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setFilter("mais_lento")} data-testid="filter-slower">
                    <TrendingUp className="text-red-600" /> {cmp.time.slower} mais lento(s)
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setFilter("mais_rapido")}>
                    <TrendingDown className="text-emerald-600" /> {cmp.time.faster} mais rápido(s)
                  </Button>
                  <span className="text-muted-foreground self-center text-xs">
                    execução da fila: {formatDuration(cmp.a.execSec)} → {formatDuration(cmp.b.execSec)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <div className="flex flex-wrap items-center gap-2">
                <FilterChip active={filter === "todos"} onClick={() => setFilter("todos")} label="Todos" n={cmp.rows.length} />
                {KINDS.filter((k) => cmp.counts[k] > 0).map((k) => (
                  <FilterChip key={k} active={filter === k} onClick={() => setFilter(k)} label={CHANGE_LABEL[k]} n={cmp.counts[k]} tone={KIND_TONE[k]} />
                ))}
                {(filter === "mais_lento" || filter === "mais_rapido") && (
                  <FilterChip active onClick={() => setFilter("todos")} label={filter === "mais_lento" ? "Mais lentos" : "Mais rápidos"} n={rows.length} />
                )}
                <Input
                  className="ml-auto h-8 w-full sm:w-64"
                  placeholder="Buscar caso, pasta ou erro"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  data-testid="compare-search"
                />
              </div>
            </CardHeader>
            <CardContent className="px-4">
              {rows.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhum caso neste filtro.</p>
              ) : (
                <Table data-testid="compare-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mudança</TableHead>
                      <TableHead>Caso</TableHead>
                      <TableHead>A</TableHead>
                      <TableHead>B</TableHead>
                      <TableHead className="text-right">Tempo A → B</TableHead>
                      <TableHead>Erro</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((r) => (
                      <Row key={`${r.testId}|${r.kind}`} r={r} a={a} b={b} />
                    ))}
                  </TableBody>
                </Table>
              )}
              {rows.length > shown.length && (
                <p className="text-muted-foreground mt-2 text-xs">
                  Mostrando {shown.length} de {rows.length}. Use a busca, os filtros ou o CSV para ver todos.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

function QueuePicker({
  label,
  value,
  queues,
  exclude,
  onChange,
  testId,
}: {
  label: string
  value: string
  queues: QueueSummaryDto[]
  exclude: string
  onChange: (v: string) => void
  testId: string
}) {
  const current = queues.find((q) => q.id === value)
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="w-full min-w-0" data-testid={testId}>
          <SelectValue placeholder="Escolha a fila">
            {current && <span className="truncate">{queueLabel(current)}</span>}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {queues
            .filter((q) => q.id !== exclude)
            .map((q) => (
              <SelectItem key={q.id} value={q.id}>
                <span className="grid">
                  <span>{q.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {formatDateTime(q.createdAt)} · {q.project === "giat" ? `GI-App-Test ${q.env.toUpperCase()}` : `Robot ${q.env}`} · {q.total} casos ·{" "}
                    {QUEUE_STATUS[q.status].label}
                  </span>
                </span>
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      {current && (
        <Link href={`/filas/${current.id}/relatorio`} className="text-muted-foreground truncate text-xs underline-offset-2 hover:underline">
          {current.id} · relatório
        </Link>
      )}
    </div>
  )
}

const TONE_TEXT: Record<Tone, string> = {
  ok: "text-emerald-700 dark:text-emerald-400",
  fail: "text-red-700 dark:text-red-400",
  warn: "text-amber-700 dark:text-amber-400",
  info: "text-sky-700 dark:text-sky-400",
  run: "text-sky-700 dark:text-sky-400",
  muted: "text-muted-foreground",
}

function Kpi({ tone, title, value, hint, onClick, testId }: { tone: Tone; title: string; value: number; hint: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} className="text-left" data-testid={testId}>
      <Card className="hover:bg-muted/40 gap-1 py-4 transition-colors">
        <CardHeader className="px-4">
          <CardDescription className="text-xs">{title}</CardDescription>
          <CardTitle className={cn("text-3xl tabular-nums", value > 0 && TONE_TEXT[tone])}>{value}</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground px-4 text-xs">{hint}</CardContent>
      </Card>
    </button>
  )
}

function Side({ label, info, delta }: { label: string; info: CompareModel["a"]; delta?: number | null }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-muted-foreground text-xs">
        {label} · {info.app ? `app ${info.app.versionName} (${info.app.versionCode})` : "app removido"}
      </span>
      <span className="text-2xl font-semibold tabular-nums">
        {pct(info.passRate)}
        {delta !== undefined && delta !== null && Math.abs(delta) >= 0.001 && (
          <span className={cn("ml-2 text-sm", delta > 0 ? TONE_TEXT.ok : TONE_TEXT.fail)}>
            {delta > 0 ? "+" : "−"}
            {pct(Math.abs(delta)).replace("%", " p.p.")}
          </span>
        )}
      </span>
      <span className="text-muted-foreground text-xs">{info.total} casos</span>
    </div>
  )
}

function Delta({ sec, ratio }: { sec: number | null; ratio: number | null }) {
  if (sec === null) return null
  if (Math.abs(sec) < 1) return <span className={TONE_TEXT.muted}>(sem mudança)</span>
  const tone = sec > 0 ? TONE_TEXT.fail : sec < 0 ? TONE_TEXT.ok : TONE_TEXT.muted
  return (
    <span className={cn("tabular-nums", tone)}>
      ({signed(sec)}
      {ratio !== null && Math.abs(ratio) >= 0.005 ? `, ${ratio > 0 ? "+" : "−"}${Math.round(Math.abs(ratio) * 100)}%` : ""})
    </span>
  )
}

function FilterChip({ active, onClick, label, n, tone }: { active: boolean; onClick: () => void; label: string; n: number; tone?: Tone }) {
  return (
    <Button variant={active ? "default" : "outline"} size="sm" className="h-8" onClick={onClick} data-testid="compare-filter">
      <span className={cn(!active && tone && n > 0 && TONE_TEXT[tone])}>{label}</span>
      <span className="tabular-nums opacity-70">{n}</span>
    </Button>
  )
}

function SideCell({ s, queueId }: { s: CompareSide | null; queueId: string }) {
  if (!s) return <span className="text-muted-foreground text-xs">—</span>
  return (
    <span className="inline-flex flex-col gap-0.5">
      <StatusBadge label={caseClassLabel(s.cls)} tone={CLASS_TONE[s.cls]} />
      {s.machine && (
        <Link href={`/filas/${queueId}`} className="text-muted-foreground text-[11px] underline-offset-2 hover:underline">
          {s.machine}
          {s.attempts > 1 ? ` · ${s.attempts} tentativas` : ""}
        </Link>
      )}
    </span>
  )
}

function Row({ r, a, b }: { r: CompareRow; a: string; b: string }) {
  const msg = r.kind === "corrigido" || r.kind === "removido" ? r.a?.message : (r.b?.message ?? r.a?.message)
  return (
    <TableRow data-testid="compare-row" data-kind={r.kind}>
      <TableCell className="align-top">
        <StatusBadge label={CHANGE_LABEL[r.kind]} tone={KIND_TONE[r.kind]} />
        {r.errorChanged && <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">outro erro</p>}
      </TableCell>
      <TableCell className="max-w-72 align-top whitespace-normal">
        <p className="font-medium break-words">{r.name}</p>
        <p className="text-muted-foreground text-xs break-all">{shortFolder(r.folder)}</p>
      </TableCell>
      <TableCell className="align-top">
        <SideCell s={r.a} queueId={a} />
      </TableCell>
      <TableCell className="align-top">
        <SideCell s={r.b} queueId={b} />
      </TableCell>
      <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
        {formatDuration(r.a?.durationSec)} → {formatDuration(r.b?.durationSec)}
        {r.deltaSec !== null && Math.abs(r.deltaSec) >= 1 && (
          <p className={cn(r.trend === "mais_lento" ? TONE_TEXT.fail : r.trend === "mais_rapido" ? TONE_TEXT.ok : TONE_TEXT.muted)}>
            {signed(r.deltaSec)}
          </p>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground max-w-96 align-top text-xs whitespace-normal">
        {msg ? (
          <span className="line-clamp-3 break-words" title={msg}>
            {msg}
          </span>
        ) : (
          "—"
        )}
      </TableCell>
    </TableRow>
  )
}
