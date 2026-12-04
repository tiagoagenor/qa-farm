"use client"

import { useVirtualizer } from "@tanstack/react-virtual"
import { AlertTriangle, ArrowLeftRight, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileCode2, Folder, FolderOpen, ListPlus, RefreshCw, Smartphone, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"

import { type Project, PROJECT_LABEL } from "@/core/giat"
import type { CatalogEntry } from "@/core/types"
import { minTheoreticalSec } from "@/core/queue-logic"
import { EmptyState, PageHeader } from "@/components/panel/page-header"
import { MultiSelect } from "@/components/panel/multi-select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { usePoll } from "@/hooks/use-poll"
import { filterEntries, folderOptions, tagOptions, toggleRange } from "@/lib/catalog-filter"
import { allGroupKeys, buildTreeRows, groupCheck, toggleGroup } from "@/lib/catalog-tree"
import { sendCommand } from "@/lib/client"
import { formatDuration } from "@/lib/format"

import { CreateQueueDialog } from "./create-queue-dialog"
import { RunOnDialog } from "./run-on-dialog"

interface CatalogResponse {
  status: string
  error: string | null
  generatedAt: string | null
  total: number
  entries: CatalogEntry[]
}

const ROW_H = 44

export function TestCatalog({ project = "robot" }: { project?: Project }) {
  const STORAGE_KEY = project === "giat" ? "qafarm:selected:giat" : "qafarm:selected"
  const { data, loading, reload } = usePoll<CatalogResponse>(project === "giat" ? "/api/catalog?project=giat" : "/api/catalog", 15_000)
  const { data: overview } = usePoll<{ devices: { emulators: number; ready: number; busy: number } }>("/api/overview", 10_000)
  const entries = useMemo(() => data?.entries ?? [], [data])
  const [search, setSearch] = useState("")
  const [folders, setFolders] = useState<Set<string>>(new Set())
  const [tags, setTags] = useState<Set<string>>(new Set())
  const [onlySelected, setOnlySelected] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [lastIndex, setLastIndex] = useState<number | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [runOn, setRunOn] = useState<CatalogEntry[] | null>(null)
  const parentRef = useRef<HTMLDivElement>(null)

  // seleção sobrevive a recarregar a página (conveniência local)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) setSelected(new Set(JSON.parse(raw) as string[]))
    } catch {
      /* sem storage */
    }
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...selected]))
    } catch {
      /* sem storage */
    }
  }, [selected])

  // remove da seleção casos que não existem mais no catálogo
  const known = useMemo(() => new Set(entries.map((e) => e.id)), [entries])
  const selectedValid = useMemo(() => [...selected].filter((id) => known.has(id)), [selected, known])

  const visible = useMemo(
    () => filterEntries(entries, { search, folders, tags, onlySelected }, selected),
    [entries, search, folders, tags, onlySelected, selected],
  )
  const folderOpts = useMemo(() => folderOptions(entries), [entries])
  const tagOpts = useMemo(() => tagOptions(entries), [entries])
  const selectedEntries = useMemo(() => entries.filter((e) => selected.has(e.id)), [entries, selected])
  const devices = Math.max(1, (overview?.devices.ready ?? 0) + (overview?.devices.busy ?? 0) || overview?.devices.emulators || 1)
  const minSec = minTheoreticalSec(selectedEntries.map((e) => ({ accounts: e.accounts, status: "queued" })), devices, 120)
  const withoutAccount = selectedEntries.filter((e) => e.accounts.length === 0).length

  // com busca/filtro ativo a árvore aparece aberta para mostrar onde está cada caso encontrado
  const filtering = !!(search.trim() || folders.size || tags.size || onlySelected)
  const rows = useMemo(() => buildTreeRows(visible, expanded, filtering), [visible, expanded, filtering])
  const testRows = useMemo(() => rows.flatMap((r) => (r.kind === "test" ? [r.entry] : [])), [rows])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  })

  const allVisibleSelected = visible.length > 0 && visible.every((e) => selected.has(e.id))

  function selectVisible() {
    const next = new Set(selected)
    if (allVisibleSelected) for (const e of visible) next.delete(e.id)
    else for (const e of visible) next.add(e.id)
    setSelected(next)
  }

  function toggleExpand(key: string) {
    const next = new Set(expanded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setExpanded(next)
  }

  async function refreshCatalog() {
    const r = await sendCommand(project === "giat" ? { type: "refresh_catalog", project } : { type: "refresh_catalog" })
    if (r?.ok) setTimeout(() => void reload(), project === "giat" ? 500 : 3000)
  }

  return (
    <div>
      <PageHeader
        title={`Testes · ${PROJECT_LABEL[project]}`}
        description={
          data
            ? `${data.total} casos no catálogo${data.generatedAt ? ` · atualizado ${new Date(data.generatedAt).toLocaleString("pt-BR")}` : ""}`
            : PROJECT_LABEL[project]
        }
        actions={
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/testes" data-testid="switch-project">
                <ArrowLeftRight /> Trocar projeto
              </Link>
            </Button>
            <Button variant="outline" onClick={refreshCatalog}>
              <RefreshCw /> Atualizar catálogo
            </Button>
          </div>
        }
      />

      {data && data.status !== "ready" && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="size-4 text-amber-600" />
          {data.status === "building" && "Gerando o catálogo a partir do projeto… isso leva alguns segundos."}
          {data.status === "missing" && "Catálogo ainda não foi gerado. Aguarde o runner ou clique em Atualizar catálogo."}
          {data.status === "error" && `Erro ao gerar o catálogo: ${data.error}`}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          placeholder="Buscar por nome, arquivo, tag ou conta…"
          className="w-full sm:w-80"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="catalog-search"
        />
        <MultiSelect label="Pastas" options={folderOpts} value={folders} onChange={setFolders} testId="filter-folders" />
        <MultiSelect label="Tags" options={tagOpts} value={tags} onChange={setTags} testId="filter-tags" />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={onlySelected} onCheckedChange={(v) => setOnlySelected(v === true)} />
          Só selecionados
        </label>
        {(search || folders.size || tags.size || onlySelected) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("")
              setFolders(new Set())
              setTags(new Set())
              setOnlySelected(false)
            }}
          >
            <X /> Limpar filtros
          </Button>
        )}
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="sm" disabled={filtering} onClick={() => setExpanded(new Set(allGroupKeys(entries)))} data-testid="expand-all">
            <ChevronsUpDown /> Expandir tudo
          </Button>
          <Button variant="ghost" size="sm" disabled={filtering} onClick={() => setExpanded(new Set())}>
            <ChevronsDownUp /> Recolher
          </Button>
        </div>
        <span className="text-muted-foreground text-sm" data-testid="visible-count">
          {visible.length} de {entries.length} casos
        </span>
      </div>

      {loading && !data ? (
        <div className="grid gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState title="Nenhum caso no catálogo">Aguarde a geração ou clique em Atualizar catálogo.</EmptyState>
      ) : (
        <div className="rounded-md border">
          <div className="bg-muted/50 text-muted-foreground grid grid-cols-[40px_minmax(0,3fr)_minmax(0,1.4fr)_minmax(0,1fr)_32px] items-center gap-2 border-b px-3 py-2 text-xs font-medium">
            <Checkbox
              checked={allVisibleSelected ? true : visible.some((e) => selected.has(e.id)) ? "indeterminate" : false}
              onCheckedChange={selectVisible}
              aria-label="Selecionar todos os filtrados"
              data-testid="select-visible"
            />
            <span>Pasta / arquivo / caso</span>
            <span>Tags</span>
            <span>Conta de teste</span>
          </div>
          <div ref={parentRef} className="h-[calc(100vh-330px)] min-h-[320px] overflow-auto" data-testid="catalog-rows">
            <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
              {virtualizer.getVirtualItems().map((vrow) => {
                const r = rows[vrow.index]
                const style = { height: ROW_H, transform: `translateY(${vrow.start}px)` }
                const indent = { paddingLeft: `${r.depth * 20}px` }
                if (r.kind !== "test") {
                  const open = filtering || expanded.has(r.key)
                  const count = r.ids.length
                  const sel = r.ids.filter((id) => selected.has(id)).length
                  return (
                    <div
                      key={r.key}
                      className={`hover:bg-muted/40 absolute inset-x-0 grid cursor-pointer grid-cols-[40px_minmax(0,1fr)] items-center gap-2 border-b px-3 text-sm ${r.kind === "folder" ? "bg-muted/30 font-semibold" : "font-medium"}`}
                      style={style}
                      onClick={() => !filtering && toggleExpand(r.key)}
                      data-testid={r.kind === "folder" ? "tree-folder" : "tree-file"}
                      data-key={r.key}
                    >
                      <span onClick={(ev) => ev.stopPropagation()} className="flex">
                        <Checkbox
                          checked={groupCheck(r.ids, selected)}
                          onCheckedChange={() => setSelected(toggleGroup(r.ids, selected))}
                          aria-label={`Selecionar ${r.name}`}
                          data-testid="group-check"
                        />
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5" style={indent}>
                        {open ? <ChevronDown className="size-4 shrink-0 opacity-60" /> : <ChevronRight className="size-4 shrink-0 opacity-60" />}
                        {r.kind === "folder" ? (
                          open ? <FolderOpen className="size-4 shrink-0 text-amber-600" /> : <Folder className="size-4 shrink-0 text-amber-600" />
                        ) : (
                          <FileCode2 className="size-4 shrink-0 text-sky-600" />
                        )}
                        <span className="truncate" title={r.key}>
                          {r.name}
                        </span>
                        <span className="text-muted-foreground ml-1 shrink-0 text-xs font-normal">
                          {count} caso{count === 1 ? "" : "s"}
                          {sel > 0 && ` · ${sel} selecionado${sel === 1 ? "" : "s"}`}
                        </span>
                      </span>
                    </div>
                  )
                }
                const e = r.entry
                const checked = selected.has(e.id)
                const ti = testRows.indexOf(e)
                return (
                  <div
                    key={r.key}
                    className={`hover:bg-muted/40 absolute inset-x-0 grid cursor-pointer grid-cols-[40px_minmax(0,3fr)_minmax(0,1.4fr)_minmax(0,1fr)_32px] items-center gap-2 border-b px-3 text-sm ${checked ? "bg-primary/5" : ""}`}
                    style={style}
                    onClick={(ev) => {
                      setSelected(toggleRange(selected, testRows, lastIndex, ti, ev.shiftKey))
                      setLastIndex(ti)
                    }}
                    data-testid="catalog-row"
                  >
                    <Checkbox checked={checked} aria-label={`Selecionar ${e.name}`} tabIndex={-1} className="pointer-events-none" />
                    <span className="truncate" style={{ paddingLeft: `${r.depth * 20 + 20}px` }} title={`${e.name}\n${e.file}:${e.line}`}>
                      {e.name}
                    </span>
                    <span className="flex gap-1 overflow-hidden">
                      {e.tags.slice(0, 2).map((t) => (
                        <Badge key={t} variant="secondary" className="max-w-[140px] truncate text-[11px]">
                          {t}
                        </Badge>
                      ))}
                      {e.tags.length > 2 && <span className="text-muted-foreground text-xs">+{e.tags.length - 2}</span>}
                    </span>
                    <span className="truncate text-xs">
                      {e.accounts.length ? (
                        e.accounts.join(", ")
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-amber-600">sem conta detectada</span>
                          </TooltipTrigger>
                          <TooltipContent>Roda sem trava de conta — pode conflitar com outro caso que use a mesma conta.</TooltipContent>
                        </Tooltip>
                      )}
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`Rodar ${e.name} em um celular`}
                          data-testid="catalog-row-run-on"
                          onClick={(ev) => {
                            ev.stopPropagation()
                            setRunOn([e])
                          }}
                        >
                          <Smartphone />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Rodar em um celular escolhido…</TooltipContent>
                    </Tooltip>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      <div className="bg-background/95 sticky bottom-0 z-20 -mx-4 mt-3 border-t backdrop-blur md:-mx-6">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <span className="text-sm font-medium" data-testid="selected-count">
            {selectedValid.length} selecionado(s)
          </span>
          {selectedValid.length > 0 && (
            <span className="text-muted-foreground text-sm">
              tempo mínimo ~{formatDuration(minSec)} com {devices} celular(es)
              {withoutAccount > 0 && ` · ${withoutAccount} sem conta detectada`}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" disabled={!selectedValid.length} onClick={() => setSheet(true)}>
              Ver selecionados
            </Button>
            <Button variant="ghost" disabled={!selectedValid.length} onClick={() => setSelected(new Set())}>
              Limpar
            </Button>
            <Button
              variant="outline"
              disabled={!selectedValid.length}
              onClick={() => setRunOn(selectedEntries)}
              data-testid="open-run-on"
            >
              <Smartphone /> Rodar em…
            </Button>
            <Button disabled={!selectedValid.length} onClick={() => setDialog(true)} data-testid="open-create-queue">
              <ListPlus /> Criar fila
            </Button>
          </div>
        </div>
      </div>

      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{selectedEntries.length} caso(s) selecionado(s)</SheetTitle>
            <SheetDescription>Remova o que não quiser antes de criar a fila.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-1 overflow-auto px-4 pb-4">
            {selectedEntries.map((e) => (
              <div key={e.id} className="flex items-center gap-2 rounded border px-2 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate" title={e.name}>
                  {e.name}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${e.name}`}
                  onClick={() => {
                    const next = new Set(selected)
                    next.delete(e.id)
                    setSelected(next)
                  }}
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <RunOnDialog
        open={runOn !== null}
        onOpenChange={(o) => !o && setRunOn(null)}
        entries={runOn ?? []}
        project={project}
      />
      <CreateQueueDialog open={dialog} onOpenChange={setDialog} entries={selectedEntries} project={project} onCreated={() => setSelected(new Set())} />
    </div>
  )
}
