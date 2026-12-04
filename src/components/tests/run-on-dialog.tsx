"use client"

import { Check, Search, Smartphone } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

import { StatusBadge } from "@/components/panel/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { type Project, PROJECT_ENVS } from "@/core/giat"
import type { AppMeta, CatalogEntry, Device, Env } from "@/core/types"
import { getJson, sendCommand } from "@/lib/client"
import { DEVICE_STATE } from "@/lib/format"
import { cn } from "@/lib/utils"

const KIND_LABEL = { emulator: "Emulador", physical: "Físico", cloud: "BrowserStack" } as const
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
/** iPhone do BrowserStack: o nome da vaga traz "· iOS" */
const isIphone = (d: Device) => d.kind === "cloud" && / · iOS /.test(d.name ?? "")

/** Por que o celular não pode ser escolhido (undefined = pode). */
function blockedReason(d: Device): string | undefined {
  if (d.kind === "physical" && !d.enabled) return "Celular físico desativado: ative \"Usar nos testes\" em Celulares"
  if (d.enabled === false) return "Fora dos testes (\"Usar nos testes\" desligado)"
  if (d.off) return "Desligado"
  if (d.state === "external") return "Celular externo (não é da fazenda)"
  return undefined
}

/** "Rodar em…": cria uma fila com os casos escolhidos presa a um celular. */
export function RunOnDialog({
  open,
  onOpenChange,
  entries,
  project = "robot",
  onCreated,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  entries: CatalogEntry[]
  project?: Project
  onCreated?: () => void
}) {
  const router = useRouter()
  const giat = project === "giat"
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [apps, setApps] = useState<AppMeta[] | null>(null)
  const [serial, setSerial] = useState("")
  const [filter, setFilter] = useState("")
  const [appId, setAppId] = useState("")
  const [env, setEnv] = useState<Env>("hml")
  const [shots, setShots] = useState<"errors" | "all">("all")
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    setSerial("")
    setFilter("")
    getJson<{ devices: Device[] }>("/api/devices")
      .then((r) => setDevices(r.devices.filter((d) => d.index)))
      .catch(() => setDevices([]))
    getJson<{ apps: AppMeta[] }>("/api/apps")
      .then((r) => setApps(r.apps))
      .catch(() => setApps([]))
  }, [open])

  const shown = useMemo(() => {
    const words = fold(filter).split(/\s+/).filter(Boolean)
    const list = (devices ?? []).filter((d) => {
      if (!giat && isIphone(d)) return false // Robot é só Android
      const text = fold(`${d.name ?? ""} ${d.model ?? ""} ${d.serial} ${d.machineId ?? "server01"} ${KIND_LABEL[d.kind]}`)
      return words.every((w) => text.includes(w))
    })
    const rank = (d: Device) => (blockedReason(d) ? 3 : d.state === "ready" ? 0 : d.state === "busy" ? 1 : 2)
    return list.sort((a, b) => rank(a) - rank(b) || (a.name ?? a.serial).localeCompare(b.name ?? b.serial, "pt-BR", { numeric: true }))
  }, [devices, filter, giat])
  const groups = useMemo(() => {
    const m = new Map<string, Device[]>()
    for (const d of shown) {
      const k = d.kind === "cloud" ? "BrowserStack" : (d.machineId ?? "server01")
      m.set(k, [...(m.get(k) ?? []), d])
    }
    return [...m.entries()]
  }, [shown])

  const device = devices?.find((d) => d.serial === serial)
  const ios = !!device && isIphone(device)
  const appsFor = (apps ?? []).filter((a) => (a.platform === "ios") === ios)
  useEffect(() => {
    if (!appsFor.some((a) => a.id === appId)) setAppId(appsFor[0]?.id ?? "")
  }, [appsFor, appId])

  const label = device ? (device.kind === "physical" ? (device.model ?? device.name) : device.name) ?? device.serial : ""
  const name = entries.length === 1 ? `${entries[0].name} em ${label}` : `${entries.length} casos em ${label}`

  async function submit() {
    if (!device) return
    setSending(true)
    const res = await sendCommand({
      type: "create_queue",
      input: {
        name: name.slice(0, 120),
        appId,
        env,
        ...(giat ? { project: "giat" as const } : {}),
        platform: ios ? "ios" : "android",
        timeoutSec: 15 * 60,
        retries: 0,
        closeAppAfter: true,
        allowSameAccount: true,
        shots,
        pinSerial: device.serial,
        testIds: entries.map((e) => e.id),
      },
    })
    setSending(false)
    if (res?.ok && res.data?.queueId) {
      onOpenChange(false)
      onCreated?.()
      router.push(`/filas/${res.data.queueId}`)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-lg" data-testid="run-on-dialog">
        <DialogHeader>
          <DialogTitle>Rodar {entries.length === 1 ? "o caso" : `${entries.length} casos`} em um celular</DialogTitle>
          <DialogDescription className="truncate">
            {entries.length === 1 ? entries[0].name : "Os casos rodam um depois do outro no celular escolhido."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            className="pl-8"
            placeholder="Filtrar por modelo, serial, máquina ou tipo"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            data-testid="run-on-filter"
            aria-label="Filtrar celulares"
          />
        </div>
        <div role="listbox" aria-label="Celulares" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1" style={{ maxHeight: "40vh" }}>
          {devices === null ? (
            <p className="text-muted-foreground py-6 text-center text-sm">Carregando celulares…</p>
          ) : groups.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">Nenhum celular com esse filtro.</p>
          ) : (
            groups.map(([group, list]) => (
              <div key={group} className="mb-2">
                <p className="text-muted-foreground px-2 py-1 text-xs font-medium">{group}</p>
                {list.map((d) => {
                  const blocked = blockedReason(d)
                  return (
                    <button
                      key={d.serial}
                      type="button"
                      role="option"
                      aria-selected={d.serial === serial}
                      aria-disabled={!!blocked}
                      disabled={!!blocked}
                      title={blocked}
                      onClick={() => setSerial(d.serial)}
                      data-testid="run-on-device"
                      data-serial={d.serial}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm outline-none",
                        blocked ? "cursor-not-allowed opacity-50" : "hover:bg-muted focus-visible:bg-muted",
                        d.serial === serial && "bg-primary/10",
                      )}
                    >
                      <Smartphone className="text-muted-foreground size-4 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{d.kind === "physical" ? (d.model ?? d.name) : d.name}</span>
                        <span className="text-muted-foreground block truncate font-mono text-[11px]">
                          {blocked ?? (d.state === "busy" && d.currentTestName ? `ocupado: ${d.currentTestName}` : d.serial)}
                        </span>
                      </span>
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {isIphone(d) ? "iPhone" : KIND_LABEL[d.kind]}
                      </Badge>
                      <StatusBadge {...DEVICE_STATE[d.state]} />
                      {d.serial === serial && <Check className="size-4 shrink-0" />}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>
        {device && (
          <div className="grid gap-3 border-t pt-3">
            {device.state !== "ready" && (
              <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="run-on-wait">
                {DEVICE_STATE[device.state].label}: o caso entra na fila e começa quando este celular ficar livre.
              </p>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 grid gap-1.5">
                <Label>{ios ? "App (.ipa)" : "App (APK)"}</Label>
                {appsFor.length === 0 ? (
                  <p className="text-destructive text-sm" data-testid="run-on-no-app">
                    {ios ? "Nenhum .ipa enviado (página Apps)." : "Nenhum APK enviado (página Apps)."}
                  </p>
                ) : (
                  <Select value={appId} onValueChange={setAppId}>
                    <SelectTrigger className="w-full" data-testid="run-on-app">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {appsFor.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.versionName} ({a.versionCode}) · {a.originalName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label>Ambiente</Label>
                <Select value={env} onValueChange={(v) => setEnv(v as Env)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECT_ENVS[project].map((e) => (
                      <SelectItem key={e} value={e}>
                        {giat ? e.toUpperCase() : e}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 grid gap-1.5">
                <Label>Prints</Label>
                <Select value={shots} onValueChange={(v) => setShots(v as typeof shots)}>
                  <SelectTrigger data-testid="run-on-shots">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os passos</SelectItem>
                    <SelectItem value="errors">Só nas falhas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={!device || !appId || sending} data-testid="run-on-submit">
            {sending ? "Criando…" : device ? `Rodar no ${label}` : "Escolha um celular"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
