"use client"

import { ArrowLeft, ChevronDown, ClipboardCopy, Download, ExternalLink, FileText, GitCompareArrows, Printer } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { EmptyState, PageHeader } from "@/components/panel/page-header"
import { StatusBadge } from "@/components/panel/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { type CaseClass, caseClassLabel, type ReportModel, reportMarkdown } from "@/core/report"
import { usePoll } from "@/hooks/use-poll"
import { formatDateTime, formatDuration, QUEUE_STATUS, type Tone } from "@/lib/format"
import { cn } from "@/lib/utils"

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
/** cores das barras (mesma ordem da composição); o texto ao lado sempre diz o que é */
const BAR: Record<string, string> = {
  aprovado: "bg-emerald-500",
  instavel: "bg-lime-400",
  produto: "bg-red-500",
  tempo: "bg-orange-500",
  infra: "bg-amber-400",
  config: "bg-purple-500",
  cancelado: "bg-zinc-400",
  pendente: "bg-zinc-300 dark:bg-zinc-600",
}
const VERDICT: Record<ReportModel["verdict"]["kind"], { label: string; cls: string }> = {
  aprovada: { label: "Aprovada", cls: "border-emerald-500/50 bg-emerald-500/10" },
  reprovada: { label: "Reprovada", cls: "border-red-500/50 bg-red-500/10" },
  inconclusiva: { label: "Inconclusiva", cls: "border-amber-500/50 bg-amber-500/10" },
  parcial: { label: "Parcial (em andamento)", cls: "border-sky-500/50 bg-sky-500/10" },
}
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 1000) / 10}%`.replace(".", ","))
const PROBLEM: CaseClass[] = ["produto", "tempo", "infra", "config"]
const shortFolder = (f: string) => f.replace(/^(scenarios|tests)\//, "")

/** Relatório da fila: Resumo (gestão) e Falhas (triagem do QA), com exportações. */
export function QueueReport({ id }: { id: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const aba = params.get("aba") === "falhas" ? "falhas" : "resumo"
  const [fast, setFast] = useState(true)
  const { data: r, error } = usePoll<ReportModel>(`/api/queues/${id}/report`, fast ? 15_000 : 3_600_000)
  // fila terminada: os números não mudam mais (sem refazer a tela, que perderia filtros e grupos abertos)
  const finished = !!r && r.verdict.kind !== "parcial"
  useEffect(() => {
    if (finished) setFast(false)
  }, [finished])

  const setAba = (a: string) => {
    const q = new URLSearchParams(params)
    q.set("aba", a)
    router.replace(`${pathname}?${q}`, { scroll: false })
  }

  if (!r) {
    return error ? (
      <EmptyState title="Não consegui montar o relatório">{error}</EmptyState>
    ) : (
      <p className="text-muted-foreground text-sm">Montando o relatório…</p>
    )
  }

  const dl = (format: string) => `/api/queues/${id}/report?format=${format}`
  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(reportMarkdown(r!))
      toast.success("Resumo copiado (Markdown) — cole no Teams ou no Azure")
    } catch {
      toast.error("Não consegui copiar; use Exportar → Markdown")
    }
  }

  return (
    <div className="grid gap-4 print:gap-3" data-testid="queue-report">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            Relatório · {r.queue.name} <StatusBadge {...QUEUE_STATUS[r.queue.status]} />
          </span>
        }
        description={[
          r.queue.project === "giat" ? "GI-App-Test" : "Robot",
          `ambiente ${r.queue.project === "giat" ? r.queue.env.toUpperCase() : r.queue.env}`,
          r.app ? `app ${r.app.versionName} (${r.app.versionCode})` : "app removido do painel",
          `criada ${formatDateTime(r.queue.createdAt)}`,
          r.queue.finishedAt ? `fim ${formatDateTime(r.queue.finishedAt)}` : "em andamento",
          `gerado ${formatDateTime(r.generatedAt)}`,
        ].join(" · ")}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="outline" asChild>
              <Link href={`/filas/${id}`}>
                <ArrowLeft /> Fila
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/filas/comparar?b=${id}`} data-testid="report-compare">
                <GitCompareArrows /> Comparar
              </Link>
            </Button>
            <Button variant="outline" onClick={copyMarkdown} data-testid="report-copy">
              <ClipboardCopy /> Copiar resumo
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button data-testid="report-export">
                  <Download /> Exportar <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Para a gestão</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => window.print()}>
                  <Printer /> PDF (imprimir / salvar como PDF)
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={dl("md")} data-testid="export-md">
                    <FileText /> Markdown (Teams / Azure)
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Para análise</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <a href={dl("csv")} data-testid="export-csv">
                    <Download /> CSV dos casos (Excel)
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={dl("csv-tentativas")} data-testid="export-csv-attempts">
                    <Download /> CSV das tentativas (Excel)
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={dl("json")} data-testid="export-json">
                    <Download /> JSON completo
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <div className={cn("rounded-lg border p-4", VERDICT[r.verdict.kind].cls)} data-testid="report-verdict" data-kind={r.verdict.kind}>
        <p className="text-lg font-semibold">{VERDICT[r.verdict.kind].label}</p>
        <p className="text-sm">{r.verdict.text}</p>
      </div>

      <div className="bg-muted inline-flex w-fit rounded-lg p-1 print:hidden" role="tablist" aria-label="Visão do relatório">
        {(
          [
            ["resumo", "Resumo (gestão)"],
            ["falhas", `Análise de falhas (${r.kpis.failed + r.kpis.timeout + r.kpis.infra + r.kpis.config})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={aba === k}
            onClick={() => setAba(k)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              aba === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`report-tab-${k}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* na impressão (PDF) as duas visões saem em sequência */}
      <section className={cn("grid gap-4", aba !== "resumo" && "hidden print:grid")}>
        <Summary r={r} onFailures={() => setAba("falhas")} />
      </section>
      <section className={cn("grid gap-4", aba !== "falhas" && "hidden print:grid", "print:break-before-page")}>
        <Failures r={r} queueId={id} />
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ resumo ---
function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: Tone }) {
  return (
    <div className="rounded-lg border p-3 break-inside-avoid" data-testid="report-kpi">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", tone === "fail" && "text-red-600 dark:text-red-400", tone === "ok" && "text-emerald-700 dark:text-emerald-400")}>
        {value}
      </p>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  )
}

function Summary({ r, onFailures }: { r: ReportModel; onFailures: () => void }) {
  const k = r.kpis
  const comp: Array<[CaseClass, number]> = [
    ["aprovado", k.passedClean],
    ["instavel", k.passedRetry],
    ["produto", k.failed],
    ["tempo", k.timeout],
    ["infra", k.infra],
    ["config", k.config],
    ["cancelado", k.canceled],
    ["pendente", k.pending],
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label="Casos" value={String(k.total)} hint={`${k.finished} executados · cobertura ${pct(k.coverage)}`} />
        <Kpi label="Aprovação" value={pct(k.passRate)} hint={`${k.passed} de ${k.valid} válidos`} tone={k.failed + k.timeout ? "fail" : "ok"} />
        <Kpi label="Aprovados de primeira" value={String(k.passedClean)} hint={k.valid ? pct(k.passedClean / k.valid) : undefined} />
        <Kpi label="Após nova tentativa" value={String(k.passedRetry)} hint="instáveis" />
        <Kpi label="Reprovados" value={String(k.failed + k.timeout)} hint={`${k.timeout} por tempo esgotado`} tone={k.failed + k.timeout ? "fail" : undefined} />
        <Kpi label="Infra / configuração" value={`${k.infra} / ${k.config}`} hint={`${k.infraAttempts} tentativas com erro de infra`} />
        <Kpi label="Duração média · p95" value={formatDuration(k.avgSec)} hint={`mediana ${formatDuration(k.medianSec)} · p95 ${formatDuration(k.p95Sec)}`} />
        <Kpi label="Tempo de execução" value={formatDuration(k.execSec)} hint={`${k.attempts} tentativas`} />
      </div>

      <Card className="gap-3 py-4 break-inside-avoid">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Composição dos resultados</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 px-4">
          <div className="flex h-6 w-full overflow-hidden rounded-md border" role="img" aria-label="Composição dos resultados" data-testid="report-composition">
            {comp
              .filter(([, n]) => n > 0)
              .map(([c, n]) => (
                <div key={c} className={BAR[c]} style={{ width: `${(n / Math.max(1, k.total)) * 100}%` }} title={`${caseClassLabel(c)}: ${n}`} />
              ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {comp
              .filter(([, n]) => n > 0)
              .map(([c, n]) => (
                <li key={c} className="flex items-center gap-1.5">
                  <span className={cn("inline-block size-3 rounded-sm", BAR[c])} aria-hidden /> {caseClassLabel(c)}: <b className="tabular-nums">{n}</b>
                  <span className="text-muted-foreground">({pct(n / Math.max(1, k.total))})</span>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4 break-inside-avoid">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Por funcionalidade (pasta)</CardTitle>
            <CardDescription>Ordenadas pelas que mais reprovaram</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 px-4" data-testid="report-folders">
            {r.folders.slice(0, 15).map((f) => (
              <div key={f.folder} className="grid gap-1">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="truncate font-medium">{shortFolder(f.folder)}</span>
                  <span className="text-muted-foreground shrink-0 tabular-nums">
                    {f.passed} ✓ · {f.failed} ✗ · {f.total} casos
                  </span>
                </div>
                <div className="bg-muted flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={`${f.folder}: ${f.passed} passaram, ${f.failed} reprovaram de ${f.total}`}>
                  <div className="bg-emerald-500" style={{ width: `${(f.passed / f.total) * 100}%` }} />
                  <div className="bg-red-500" style={{ width: `${(f.failed / f.total) * 100}%` }} />
                </div>
              </div>
            ))}
            {r.folders.length > 15 && <p className="text-muted-foreground text-xs">… e mais {r.folders.length - 15} pastas (veja o CSV)</p>}
          </CardContent>
        </Card>

        <Card className="gap-3 py-4 break-inside-avoid">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Principais causas de falha</CardTitle>
            <CardDescription>Erros parecidos agrupados (números e ids variáveis ignorados)</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 px-4">
            {r.groups.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhuma falha.</p>
            ) : (
              <ol className="grid gap-2">
                {r.groups.slice(0, 5).map((g) => (
                  <li key={g.id} className="flex gap-3 text-sm">
                    <span className="bg-muted h-fit rounded px-2 font-semibold tabular-nums">{g.count}</span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 break-words">{g.label}</span>
                      <span className="text-muted-foreground text-xs">
                        {g.step ? `${g.step} · ` : ""}
                        {g.folders.map(shortFolder).slice(0, 3).join(", ")}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {r.groups.length > 0 && (
              <Button variant="link" className="h-auto justify-start p-0 print:hidden" onClick={onFailures}>
                Ver a análise completa das falhas →
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ falhas ---
function Failures({ r, queueId }: { r: ReportModel; queueId: string }) {
  const [cls, setCls] = useState<string>("problemas")
  const [folder, setFolder] = useState<string>("todas")
  const [machine, setMachine] = useState<string>("todas")
  const [search, setSearch] = useState("")
  const [limit, setLimit] = useState(200)
  const flaky = r.cases.filter((c) => c.cls === "instavel")
  const cases = useMemo(() => {
    const s = search.trim().toLowerCase()
    return r.cases.filter(
      (c) =>
        (cls === "todos" || (cls === "problemas" ? PROBLEM.includes(c.cls) : c.cls === cls)) &&
        (folder === "todas" || c.folder === folder) &&
        (machine === "todas" || c.machine === machine) &&
        (!s || `${c.name} ${c.file} ${c.message ?? ""}`.toLowerCase().includes(s)),
    )
  }, [r.cases, cls, folder, machine, search])

  return (
    <>
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Grupos de erro ({r.groups.length})</CardTitle>
          <CardDescription>Clique para ver os casos de cada grupo. O mesmo erro em várias pastas costuma ser causa única.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 px-4" data-testid="report-groups">
          {r.groups.length === 0 && <p className="text-muted-foreground text-sm">Nenhuma falha nesta fila.</p>}
          {r.groups.map((g) => (
            <details key={g.id} className="rounded-md border p-3 break-inside-avoid open:bg-muted/30" data-testid="report-group">
              <summary className="flex cursor-pointer list-none flex-wrap items-start gap-3">
                <span className="bg-muted rounded px-2 font-semibold tabular-nums">{g.count}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-xs break-words">{g.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {g.classes.map(caseClassLabel).join(", ")}
                    {g.step ? ` · passo ${g.step}` : ""} · {g.folders.length} pasta(s) · máquinas: {g.machines.join(", ")}
                  </span>
                </span>
              </summary>
              <pre className="bg-muted mt-2 max-h-48 overflow-auto rounded p-2 text-xs whitespace-pre-wrap">{g.sample}</pre>
              <ul className="mt-2 grid gap-1 text-sm">
                {g.cases.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    <span className="text-muted-foreground shrink-0 text-xs">{shortFolder(c.folder)}</span>
                    <span className="break-words">{c.name}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4 break-inside-avoid">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Instáveis ({flaky.length})</CardTitle>
            <CardDescription>Passaram só depois de uma nova tentativa: candidatos a teste frágil ou espera curta</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-1 px-4 text-sm">
            {flaky.length === 0 ? (
              <p className="text-muted-foreground">Nenhum.</p>
            ) : (
              flaky.map((c) => (
                <p key={c.id} className="break-words">
                  {c.name} <span className="text-muted-foreground text-xs">· {c.attempts} tentativas</span>
                </p>
              ))
            )}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4 break-inside-avoid">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Por máquina</CardTitle>
            <CardDescription>Falha concentrada numa máquina costuma ser ambiente, não o app</CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            <Table data-testid="report-machines">
              <TableHeader>
                <TableRow>
                  <TableHead>Máquina</TableHead>
                  <TableHead className="text-right">Tentativas</TableHead>
                  <TableHead className="text-right">Passou</TableHead>
                  <TableHead className="text-right">Reprovou</TableHead>
                  <TableHead className="text-right">Infra</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.machines.map((m) => (
                  <TableRow key={m.machine}>
                    <TableCell className="font-medium">{m.machine}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.attempts}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.passed}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {m.failed} <span className="text-muted-foreground text-xs">({pct(m.attempts ? m.failed / m.attempts : null)})</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.infra}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Casos ({cases.length})</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 px-4">
          <div className="flex flex-wrap gap-2 print:hidden">
            <Input placeholder="Buscar caso, arquivo ou erro…" className="w-72" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="report-search" />
            <Select value={cls} onValueChange={setCls}>
              <SelectTrigger className="w-56" data-testid="report-filter-class">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="problemas">Com problema</SelectItem>
                <SelectItem value="todos">Todos</SelectItem>
                {(Object.keys(CLASS_TONE) as CaseClass[]).map((c) => (
                  <SelectItem key={c} value={c}>
                    {caseClassLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={folder} onValueChange={setFolder}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as pastas</SelectItem>
                {r.folders.map((f) => (
                  <SelectItem key={f.folder} value={f.folder}>
                    {shortFolder(f.folder)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={machine} onValueChange={setMachine}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as máquinas</SelectItem>
                {r.machines.map((m) => (
                  <SelectItem key={m.machine} value={m.machine}>
                    {m.machine}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Table data-testid="report-cases">
            <TableHeader>
              <TableRow>
                <TableHead>Caso</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead className="text-right">Tent.</TableHead>
                <TableHead>Duração</TableHead>
                <TableHead>Celular</TableHead>
                <TableHead>Erro</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cases.slice(0, limit).map((c) => (
                <TableRow key={c.id} data-testid="report-case" data-class={c.cls}>
                  <TableCell className="max-w-xs whitespace-normal">
                    <p className="break-words">{c.name}</p>
                    <p className="text-muted-foreground text-xs">{shortFolder(c.folder)}</p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge label={caseClassLabel(c.cls)} tone={CLASS_TONE[c.cls]} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.attempts}</TableCell>
                  <TableCell className="tabular-nums">{formatDuration(c.durationSec)}</TableCell>
                  <TableCell className="text-xs">
                    {c.serial ?? "—"}
                    {c.cloudUrl && (
                      <a href={c.cloudUrl} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 underline print:hidden">
                        vídeo <ExternalLink className="size-3" />
                      </a>
                    )}
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    {c.message ? (
                      <p className="line-clamp-3 font-mono text-xs break-words text-red-700 dark:text-red-400" title={c.message}>
                        {c.message}
                      </p>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {cases.length > limit && (
            <Button variant="outline" className="print:hidden" onClick={() => setLimit((l) => l + 200)}>
              Mostrar mais ({cases.length - limit} restantes)
            </Button>
          )}
          <p className="text-muted-foreground text-xs print:hidden">
            Para abrir o print, o console e o vídeo de um caso, use a{" "}
            <Link href={`/filas/${queueId}`} className="underline">
              página da fila
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </>
  )
}
