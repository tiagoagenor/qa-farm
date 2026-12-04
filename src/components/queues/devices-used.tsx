"use client"

import { ChevronDown, ChevronRight, Smartphone } from "lucide-react"
import { useMemo, useState } from "react"

import { StatusBadge } from "@/components/panel/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { deviceUsage, type DeviceUsage } from "@/core/queue-logic"
import type { Queue } from "@/core/types"
import { formatDateTime, formatDuration, ITEM_STATUS } from "@/lib/format"

/** serial sem o prefixo da máquina ("server02:emulator-5554" → "emulator-5554") */
const shortSerial = (u: DeviceUsage) => (u.serial.includes(":") && !u.serial.startsWith("browserstack:") ? u.serial.slice(u.serial.indexOf(":") + 1) : u.serial)

/** Quais celulares rodaram a fila e em quais casos (cada tentativa fica gravada com o celular). */
export function DevicesUsed({ queue, peak, onOpenItem }: { queue: Queue; peak: number; onOpenItem: (itemId: string) => void }) {
  const usage = useMemo(() => deviceUsage(queue), [queue])
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  if (!usage.length) return null
  const toggle = (s: string) =>
    setExpanded((cur) => {
      const next = new Set(cur)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })

  return (
    <Card className="mb-4 gap-2 py-4" data-testid="devices-used">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Smartphone className="size-4" /> Celulares usados: {usage.length}
          </CardTitle>
          <CardDescription className="text-xs">
            no máximo {peak} rodando ao mesmo tempo · clique num celular para ver os casos que ele rodou
          </CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} data-testid="devices-used-toggle">
          {open ? <ChevronDown /> : <ChevronRight />} {open ? "Esconder" : "Ver celulares"}
        </Button>
      </CardHeader>
      {open && (
        <CardContent className="px-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Celular</TableHead>
                <TableHead>Máquina</TableHead>
                <TableHead className="text-right">Tentativas</TableHead>
                <TableHead className="text-right">Passou</TableHead>
                <TableHead className="text-right">Falhou</TableHead>
                <TableHead className="text-right">Outros</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usage.map((u) => (
                <DeviceRows key={u.serial} u={u} expanded={expanded.has(u.serial)} onToggle={() => toggle(u.serial)} onOpenItem={onOpenItem} />
              ))}
            </TableBody>
          </Table>
        </CardContent>
      )}
    </Card>
  )
}

function DeviceRows({ u, expanded, onToggle, onOpenItem }: { u: DeviceUsage; expanded: boolean; onToggle: () => void; onOpenItem: (id: string) => void }) {
  return (
    <>
      <TableRow className="cursor-pointer" onClick={onToggle} data-testid="device-used-row" data-serial={u.serial}>
        <TableCell>
          <span className="flex items-center gap-1">
            {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            <span className="font-mono text-xs">{shortSerial(u)}</span>
            {u.device && <span className="text-muted-foreground text-xs">· {u.device}</span>}
          </span>
        </TableCell>
        <TableCell className="text-xs">{u.machine}</TableCell>
        <TableCell className="text-right tabular-nums">{u.attempts}</TableCell>
        <TableCell className="text-right text-emerald-600 tabular-nums">{u.passed}</TableCell>
        <TableCell className="text-right text-red-600 tabular-nums">{u.failed}</TableCell>
        <TableCell className="text-muted-foreground text-right tabular-nums">{u.other}</TableCell>
      </TableRow>
      {expanded && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={6} className="bg-muted/30 py-2">
            <ul className="grid gap-1">
              {u.tests.map((t) => (
                <li key={`${t.itemId}-${t.n}`} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground w-28 tabular-nums">{formatDateTime(t.startedAt)}</span>
                  <StatusBadge {...ITEM_STATUS[t.status === "running" ? "running" : t.status]} />
                  <button type="button" className="text-left font-medium underline-offset-2 hover:underline" onClick={() => onOpenItem(t.itemId)}>
                    {t.name}
                  </button>
                  {t.n > 1 && <span className="text-muted-foreground">tentativa {t.n}</span>}
                  <span className="text-muted-foreground tabular-nums">{formatDuration(t.durationSec)}</span>
                </li>
              ))}
            </ul>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}
