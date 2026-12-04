"use client"

import { Check, ChevronDown, Cloud, Plus, Search, Trash2 } from "lucide-react"
import { useMemo, useState } from "react"

import { StatusBadge } from "@/components/panel/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { slotLabel } from "@/core/browserstack"
import { usePoll } from "@/hooks/use-poll"
import { sendCommand } from "@/lib/client"
import { cn } from "@/lib/utils"

import type { MachinesDto } from "./machine-admin"

interface BsDto {
  enabled: boolean
  runOn?: string
  slots: Array<{ id: number; device: string; osVersion: string; os?: "android" | "ios"; enabled: boolean }>
  status: {
    updatedAt: string
    configured: boolean
    user: string
    plan: {
      parallel_sessions_running: number
      parallel_sessions_max_allowed: number
      queued_sessions?: number
    } | null
    error?: string
    ourRunning: number
  } | null
  devices: Array<{ device: string; os: string; os_version: string }>
}

/** BrowserStack como mais uma fonte de celulares: liga/desliga, vagas (modelo + Android/iOS) e uso da conta. */
export function BrowserStackCard() {
  const { data, reload } = usePoll<BsDto>("/api/browserstack", 4000)
  const { data: machines } = usePoll<MachinesDto>("/api/machines", 10_000)
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState("")
  const options = useMemo(
    () =>
      (data?.devices ?? [])
        .filter((d) => d.os === "android" || d.os === "ios")
        .map((d) => ({
          value: `${d.os}|${d.device}|${d.os_version}`,
          label: slotLabel({ device: d.device, osVersion: d.os_version, os: d.os }),
          os: d.os as "android" | "ios",
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { numeric: true })),
    [data?.devices],
  )

  async function run(cmd: Parameters<typeof sendCommand>[0]) {
    setBusy(true)
    await sendCommand(cmd)
    setBusy(false)
    void reload()
  }

  const st = data?.status
  const plan = st?.plan
  const configured = st?.configured ?? false
  return (
    <Card className="mt-6 gap-4 py-5" data-testid="browserstack-card">
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-5">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Cloud className="size-5" /> BrowserStack
            {data && (
              <StatusBadge
                label={data.enabled ? "Ligado" : "Desligado"}
                tone={data.enabled ? "ok" : "muted"}
              />
            )}
          </CardTitle>
          <CardDescription>
            Celulares reais na nuvem como mais uma fonte da fazenda. Cada vaga roda um caso por vez no modelo
            escolhido; a conta é compartilhada com o time (o painel sempre deixa 1 sessão livre).
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="bs-on" className="text-sm">
            {data?.enabled ? "Ligado" : "Desligado"}
          </Label>
          <Switch
            id="bs-on"
            checked={!!data?.enabled}
            disabled={busy || !configured}
            onCheckedChange={(v) => run({ type: "bs_set_enabled", enabled: v })}
            data-testid="bs-enabled"
          />
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 px-5 text-sm">
        {!configured ? (
          <p
            className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs"
            data-testid="bs-not-configured"
          >
            Credenciais não configuradas: defina QAFARM_BS_USER e QAFARM_BS_KEY no .env do painel (servidor
            mestre) e reinicie o painel.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs" data-testid="bs-plan">
            <span>
              Conta: <b>{st?.user}</b>
            </span>
            {plan && (
              <span>
                Sessões em uso: <b>{plan.parallel_sessions_running}</b> de{" "}
                {plan.parallel_sessions_max_allowed} (nossas: {st?.ourRunning ?? 0}
                {plan.queued_sessions ? ` · na fila do BrowserStack: ${plan.queued_sessions}` : ""})
              </span>
            )}
            {st?.error && <span className="text-red-700 dark:text-red-400">{st.error}</span>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3" data-testid="bs-run-on">
          <Label className="text-sm">Robot dos casos roda em</Label>
          <Select
            value={data?.runOn ?? "__master"}
            disabled={busy || !machines}
            onValueChange={(v) => run({ type: "bs_set_run_on", machineId: v === "__master" ? null : v })}
          >
            <SelectTrigger className="w-64" data-testid="bs-run-on-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__master">{machines?.master.id ?? "mestre"} (mestre)</SelectItem>
              {(machines?.machines ?? []).map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                  {m.status?.robotReady === false ? " (robot não instalado)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs">
            O celular fica na nuvem; só o processo do Robot roda aqui. Com a máquina escolhida fora do ar, os casos do
            BrowserStack esperam.
          </span>
        </div>

        <div className="grid gap-2">
          <p className="font-medium">Vagas</p>
          {(data?.slots ?? []).length === 0 && (
            <p className="text-muted-foreground text-xs">Nenhuma vaga. Adicione um modelo abaixo.</p>
          )}
          {(data?.slots ?? []).map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-3 rounded-md border px-3 py-2"
              data-testid="bs-slot"
              data-slot={s.id}
            >
              <span className="text-muted-foreground w-10 text-xs">#{s.id}</span>
              <span className="flex flex-1 items-center gap-2">
                {slotLabel(s)}
                {s.os === "ios" && (
                  <Badge variant="secondary" data-testid="bs-slot-ios">
                    iPhone · precisa de .ipa
                  </Badge>
                )}
              </span>
              <Label htmlFor={`bs-slot-${s.id}`} className="text-muted-foreground text-xs">
                Usar nos testes
              </Label>
              <Switch
                id={`bs-slot-${s.id}`}
                checked={s.enabled}
                disabled={busy}
                onCheckedChange={(v) => run({ type: "bs_set_slot_enabled", id: s.id, enabled: v })}
                data-testid="bs-slot-switch"
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Remover vaga ${s.id}`}
                disabled={busy}
                onClick={() => run({ type: "bs_remove_slot", id: s.id })}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <ModelPicker options={options} value={pick} onChange={setPick} />
            <Button
              variant="outline"
              disabled={busy || !pick}
              data-testid="bs-add-slot"
              onClick={() => {
                const [os, device, osVersion] = pick.split("|")
                void run({ type: "bs_add_slot", device, osVersion, os: os === "ios" ? "ios" : "android" })
              }}
            >
              <Plus /> Adicionar vaga
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/** sem acento e minúsculo: "Galáxy" acha "galaxy" */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

/** Escolha do modelo num modal: o campo só filtra a lista (todas as palavras precisam aparecer); o clique escolhe. */
function ModelPicker({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string; os: "android" | "ios" }>
  value: string
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState("")
  const [os, setOs] = useState<"all" | "android" | "ios">("all")
  const current = options.find((o) => o.value === value)
  const shown = useMemo(() => {
    const words = fold(filter).split(/\s+/).filter(Boolean)
    const byOs = os === "all" ? options : options.filter((o) => o.os === os)
    return words.length ? byOs.filter((o) => words.every((w) => fold(o.label).includes(w))) : byOs
  }, [options, filter, os])
  const choose = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="w-80 justify-between font-normal"
        disabled={!options.length}
        onClick={() => {
          setFilter("")
          setOpen(true)
        }}
        data-testid="bs-device-select"
      >
        <span className={cn("truncate", !current && "text-muted-foreground")}>
          {current?.label ?? (options.length ? "Escolha o modelo" : "Carregando modelos…")}
        </span>
        <ChevronDown className="opacity-50" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-lg" data-testid="bs-device-dialog">
          <DialogHeader>
            <DialogTitle>Escolher modelo</DialogTitle>
            <DialogDescription>
              {shown.length} de {options.length} modelo(s) do BrowserStack. Digite para filtrar (ex.: s22 12, iphone 15).
              iPhone só roda fila criada com um app .ipa.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-1" role="group" aria-label="Plataforma">
            {(
              [
                ["all", "Todos"],
                ["android", "Android"],
                ["ios", "iPhone"],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={os === k ? "default" : "outline"}
                aria-pressed={os === k}
                onClick={() => setOs(k)}
                data-testid={`bs-os-${k}`}
              >
                {label} ({k === "all" ? options.length : options.filter((o) => o.os === k).length})
              </Button>
            ))}
          </div>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input
              autoFocus
              className="pl-8"
              placeholder="Filtrar por modelo ou versão (Android ou iOS)"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              data-testid="bs-device-filter"
              aria-label="Filtrar modelos"
            />
          </div>
          <div role="listbox" aria-label="Modelos" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {shown.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">Nenhum modelo com esse filtro.</p>
            ) : (
              shown.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  onClick={() => choose(o.value)}
                  className="hover:bg-muted focus-visible:bg-muted flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm outline-none"
                >
                  {o.label}
                  {o.value === value && <Check className="size-4" />}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
