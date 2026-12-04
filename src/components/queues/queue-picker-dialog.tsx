"use client"

import { Check, ChevronsUpDown, Search } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { StatusBadge } from "@/components/panel/status-badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { queueElapsedSec } from "@/core/queue-logic"
import { formatDateTime, formatDuration, QUEUE_STATUS } from "@/lib/format"
import { cn } from "@/lib/utils"

import { elapsedRange, ResultBar } from "./queue-list"
import type { QueueSummaryDto } from "./types"

type ProjectFilter = "todos" | "robot" | "giat"
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const projectLabel = (q: QueueSummaryDto) =>
  q.project === "giat" ? `GI-App-Test · ${q.env.toUpperCase()}` : `Robot · ${q.env}`
const failedOf = (q: QueueSummaryDto) =>
  q.counts.failed + q.counts.timeout + q.counts.infra_error + q.counts.config_error

/**
 * Botão que mostra a fila escolhida e abre um modal com a mesma tabela da tela Filas (busca por nome/id/data,
 * filtro de projeto) para escolher a fila A ou B da comparação.
 */
export function QueuePickerDialog({
  title,
  value,
  queues,
  exclude,
  excludeLabel,
  onChange,
  testId,
  fallbackLabel,
}: {
  title: string
  value: string
  queues: QueueSummaryDto[]
  exclude: string
  excludeLabel: string
  onChange: (v: string) => void
  testId: string
  /** nome a mostrar quando a fila escolhida não está na lista (ex.: de outro projeto ou fora do filtro) */
  fallbackLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [project, setProject] = useState<ProjectFilter>("todos")
  const current = queues.find((q) => q.id === value)
  const other = queues.find((q) => q.id === exclude)

  // ao abrir: mesmo projeto da outra fila (o mais comum é comparar filas do mesmo projeto)
  useEffect(() => {
    if (!open) return
    setSearch("")
    setProject(other ? (other.project === "giat" ? "giat" : "robot") : "todos")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const shown = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean)
    return queues.filter((q) => {
      if (project !== "todos" && (q.project === "giat" ? "giat" : "robot") !== project) return false
      const text = fold(
        `${q.name} ${q.id} ${formatDateTime(q.createdAt)} ${projectLabel(q)} ${QUEUE_STATUS[q.status].label}`,
      )
      return words.every((w) => text.includes(w))
    })
  }, [queues, search, project])
  const count = (p: ProjectFilter) =>
    p === "todos"
      ? queues.length
      : queues.filter((q) => (q.project === "giat" ? "giat" : "robot") === p).length
  const now = Date.now()

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-auto w-full min-w-0 justify-between gap-2 py-2 text-left font-normal"
        onClick={() => setOpen(true)}
        data-testid={testId}
      >
        {current ? (
          <span className="grid min-w-0">
            <span className="truncate font-medium">{current.name}</span>
            <span className="text-muted-foreground truncate text-xs">
              {formatDateTime(current.createdAt)} · {current.total} caso(s) · {projectLabel(current)}
            </span>
          </span>
        ) : fallbackLabel ? (
          <span className="truncate font-medium">{fallbackLabel}</span>
        ) : (
          <span className="text-muted-foreground">Escolha a fila</span>
        )}
        <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex max-h-[88vh] flex-col gap-3 sm:max-w-5xl"
          data-testid={`${testId}-dialog`}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Clique na fila para escolher. A mais recente fica em cima.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-60 flex-1">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                autoFocus
                className="pl-8"
                placeholder="Buscar por nome, pasta, data (04/12) ou id"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar fila"
                data-testid="queue-picker-search"
              />
            </div>
            {(
              [
                ["todos", "Todos"],
                ["robot", "Robot"],
                ["giat", "GI-App-Test"],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                size="sm"
                variant={project === k ? "secondary" : "ghost"}
                onClick={() => setProject(k)}
                aria-pressed={project === k}
                data-testid={`queue-picker-project-${k}`}
              >
                {label} <span className="text-muted-foreground tabular-nums">{count(k)}</span>
              </Button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border">
            <Table>
              <TableHeader className="bg-background sticky top-0 z-10">
                <TableRow>
                  <TableHead>Fila</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[200px]">Resultado</TableHead>
                  <TableHead className="text-right">✅</TableHead>
                  <TableHead className="text-right">❌</TableHead>
                  <TableHead className="text-right">Duração</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-muted-foreground py-8 text-center">
                      Nenhuma fila com esse filtro.
                    </TableCell>
                  </TableRow>
                ) : (
                  shown.map((q) => {
                    const isOther = q.id === exclude
                    const selected = q.id === value
                    return (
                      <TableRow
                        key={q.id}
                        data-testid="queue-picker-row"
                        data-id={q.id}
                        aria-selected={selected}
                        aria-disabled={isOther}
                        tabIndex={isOther ? -1 : 0}
                        title={isOther ? excludeLabel : undefined}
                        onClick={() => {
                          if (isOther) return
                          onChange(q.id)
                          setOpen(false)
                        }}
                        onKeyDown={(e) => {
                          if (isOther || (e.key !== "Enter" && e.key !== " ")) return
                          e.preventDefault()
                          onChange(q.id)
                          setOpen(false)
                        }}
                        className={cn(
                          "outline-none",
                          isOther ? "cursor-not-allowed opacity-50" : "focus-visible:bg-muted cursor-pointer",
                          selected && "bg-primary/10 hover:bg-primary/15",
                        )}
                      >
                        <TableCell className="max-w-[420px]">
                          <div className="flex items-center gap-1.5">
                            {selected && <Check className="size-4 shrink-0" />}
                            <span className="truncate font-medium">{q.name}</span>
                          </div>
                          <div className="text-muted-foreground truncate text-xs">
                            {formatDateTime(q.createdAt)} · {q.total} caso(s) · {projectLabel(q)}
                            {isOther && ` · ${excludeLabel}`}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge {...QUEUE_STATUS[q.status]} />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <ResultBar s={q} />
                            <span className="text-muted-foreground w-10 text-right text-xs">
                              {Math.round(q.progress * 100)}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{q.counts.passed}</TableCell>
                        <TableCell className="text-right tabular-nums">{failedOf(q)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatDuration(queueElapsedSec(elapsedRange(q), now), true)}
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
