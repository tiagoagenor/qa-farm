"use client"

import { Camera, ChevronDown, MonitorPlay, MoreVertical, Power, PowerOff, RotateCw, Settings2, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import { DEFAULT_EMULATOR_PROFILE, type EmulatorProfile, profileLabel } from "@/core/emulator-profile"
import type { Device } from "@/core/types"
import { EmptyState, PageHeader } from "@/components/panel/page-header"
import { StatusBadge } from "@/components/panel/status-badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import { usePoll } from "@/hooks/use-poll"
import { sendCommand } from "@/lib/client"
import { DEVICE_STATE } from "@/lib/format"
import { cn } from "@/lib/utils"
import { MACHINE_STATE, type MachineRow, type MachinesDto } from "@/components/machines/machine-admin"

import { LiveScreenDialog, type ScreenInfo } from "./live-screen"
import { EmulatorProfileDialog } from "./emulator-profile-dialog"
import { ScreenDialog } from "./screen-dialog"

interface DevicesDto {
  updatedAt: string | null
  devices: Device[]
  adbRaw: string
  desired: number
  farmJob: { command: string; startedAt: string } | null
  activeAppId: string | null
  masterId: string
  profiles: Record<string, EmulatorProfile>
  deviceProfiles: Record<string, EmulatorProfile>
}

/** "server02:emulator-5556" → "server02:2"; "emulator-5554" → "<mestre>:1" (chave do perfil próprio) */
function deviceProfileKey(d: Device, masterId: string): string | null {
  if (d.kind !== "emulator") return null
  const local = d.machineId ? d.serial.slice(d.machineId.length + 1) : d.serial
  const port = Number(/^emulator-(\d+)$/.exec(local)?.[1])
  if (!port) return null
  return `${d.machineId ?? masterId}:${(port - 5554) / 2 + 1}`
}

const gb = (mb: number) => `${(Math.round((mb / 1024) * 2) / 2).toString().replace(".", ",")} GB`

interface MachineGroup {
  id: string
  name: string
  master: boolean
  machine?: MachineRow
  devices: Device[]
}

/** Seção de uma máquina na página Celulares: estado, saúde resumida e ligar/desligar só dela. */
function MachineSection({
  group,
  busy,
  run,
  health,
  profile,
  onProfileSaved,
  children,
}: {
  group: MachineGroup
  busy: boolean
  run: (cmd: Parameters<typeof sendCommand>[0]) => Promise<void>
  profile?: EmulatorProfile
  onProfileSaved: () => void
  health?: {
    sample: { memAvailableMb: number; cpuPct: number; temp: { packageC: number | null } } | null
    health: { level: "ok" | "warn" | "crit" }
  }
  children: React.ReactNode
}) {
  const [n, setN] = useState(String(group.machine?.maxDevices ?? 5))
  const num = Number(n)
  const st = group.machine?.status
  const state = st ? (MACHINE_STATE[st.state] ?? MACHINE_STATE.pending) : null
  const s = health?.sample
  return (
    <section data-testid="machine-section" data-machine={group.id}>
      <div className="mb-3 flex flex-wrap items-center gap-2 border-b pb-2">
        <h2 className="text-base font-semibold">{group.name}</h2>
        {group.master ? <StatusBadge label="mestre" tone="info" /> : state && <StatusBadge {...state} />}
        <span className="text-muted-foreground text-xs tabular-nums">
          {group.devices.filter((d) => d.state === "ready" || d.state === "busy").length}/
          {group.devices.length} pronto(s)
          {s &&
            ` · ${(s.memAvailableMb / 1024).toFixed(1)} GB livres · CPU ${Math.round(s.cpuPct)}%${s.temp.packageC !== null ? ` · ${s.temp.packageC} °C` : ""}`}
        </span>
        {health && health.health.level !== "ok" && (
          <StatusBadge
            label={health.health.level === "crit" ? "saúde crítica" : "atenção"}
            tone={health.health.level === "crit" ? "fail" : "warn"}
          />
        )}
        {group.id !== "browserstack" && (
          <span className="text-muted-foreground text-xs" data-testid="emulator-profile-label">
            · {profileLabel(profile ?? DEFAULT_EMULATOR_PROFILE)}
          </span>
        )}
        {group.id !== "browserstack" && (
          <div className={cn("flex items-center gap-2", group.master && "ml-auto")}>
            <EmulatorProfileDialog
              machineId={group.master ? undefined : group.id}
              name={group.name}
              current={profile}
              emulators={group.devices.filter((d) => d.kind === "emulator").length}
              memAvailableMb={s?.memAvailableMb}
              disabled={busy}
              onSaved={onProfileSaved}
            />
          </div>
        )}
        {!group.master && group.machine && (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={group.machine.maxDevices}
              className="h-8 w-16"
              value={n}
              onChange={(e) => setN(e.target.value)}
              aria-label={`Quantidade de celulares em ${group.name}`}
            />
            <Button
              size="sm"
              disabled={busy || !Number.isInteger(num) || num < 1 || num > group.machine.maxDevices}
              onClick={() => run({ type: "start_devices", count: num, machineId: group.id })}
              data-testid="machine-section-start"
            >
              <Power /> Ligar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || group.devices.length === 0}
              onClick={() => run({ type: "stop_all_devices", machineId: group.id })}
            >
              Desligar
            </Button>
          </div>
        )}
      </div>
      {st?.lastError && !group.master && <p className="text-muted-foreground mb-2 text-xs">{st.lastError}</p>}
      {children}
    </section>
  )
}

export function DeviceGrid() {
  const { data, loading, reload } = usePoll<DevicesDto>("/api/devices", 3000)
  const { data: machinesData } = usePoll<MachinesDto>("/api/machines", 5000)
  const { data: metricsData } = usePoll<{
    machines: Array<{
      id: string
      sample: { memAvailableMb: number; cpuPct: number; temp: { packageC: number | null } } | null
      health: { level: "ok" | "warn" | "crit" }
    }>
  }>("/api/machines/metrics", 5000)
  const [count, setCount] = useState("15")
  const [screen, setScreen] = useState<string | null>(null)
  const [live, setLive] = useState<string | null>(null)
  const { data: screenInfo } = usePoll<ScreenInfo>("/api/screen", 10_000)
  const liveOn = !!screenInfo?.alive && screenInfo.max > 0
  const [busy, setBusy] = useState(false)
  const [profileSerial, setProfileSerial] = useState<string | null>(null)
  const devices = data?.devices ?? []
  const masterId = data?.masterId ?? ""
  const machineProfile = (d: Device) => data?.profiles?.[d.machineId ?? masterId]
  const ownProfile = (d: Device) => {
    const k = deviceProfileKey(d, masterId)
    return k ? data?.deviceProfiles?.[k] : undefined
  }
  const emulators = devices.filter((d) => d.kind === "emulator")
  const physicalOn = devices.filter((d) => d.kind === "physical" && d.enabled).length

  async function run(cmd: Parameters<typeof sendCommand>[0]) {
    setBusy(true)
    await sendCommand(cmd)
    setBusy(false)
    void reload()
  }

  const renderCard = (d: Device) => (
    <Card
      key={d.serial}
      className="gap-3 py-4"
      data-testid="device-card"
      data-serial={d.serial}
      data-state={d.state}
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-4">
        <div className="min-w-0">
          <CardTitle className="truncate font-mono text-sm" title={d.serial}>
            {d.machineId ? d.serial.slice(d.machineId.length + 1) : d.serial}
          </CardTitle>
          <p className="text-muted-foreground mt-1 text-xs">
            {d.kind === "emulator"
              ? `${d.name} · emulador`
              : d.kind === "cloud"
                ? `${d.name} · BrowserStack`
                : `${d.model ?? "aparelho"} · físico`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <StatusBadge {...DEVICE_STATE[d.state]} />
          {d.kind === "emulator" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`Ações de ${d.serial}`}>
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => setProfileSerial(d.serial)}
                  data-testid="device-profile-open"
                >
                  <Settings2 /> Memória e tela deste celular
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={d.state === "busy" || d.off}
                  onClick={() => run({ type: "restart_device", serial: d.serial })}
                >
                  <RotateCw /> Reiniciar celular
                </DropdownMenuItem>
                {d.off ? (
                  <DropdownMenuItem
                    onClick={() => run({ type: "start_device", serial: d.serial })}
                    data-testid="device-start-one"
                  >
                    <Power /> Ligar este celular
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={d.state === "busy"}
                    title={d.state === "busy" ? "Ocupado com um caso" : undefined}
                    onClick={() => run({ type: "stop_device", serial: d.serial })}
                    data-testid="device-stop-one"
                  >
                    <PowerOff /> Desligar este celular
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-2 px-4 text-xs">
        <DeviceSpecsLine
          d={d}
          target={
            d.kind === "emulator"
              ? (ownProfile(d) ?? machineProfile(d) ?? DEFAULT_EMULATOR_PROFILE)
              : undefined
          }
          own={!!ownProfile(d)}
        />
        {(d.kind === "physical" || d.kind === "emulator" || d.kind === "cloud") && (
          <div className="bg-muted/40 flex items-center justify-between gap-3 rounded-md border px-3 py-2">
            <div className="grid gap-0.5">
              <Label htmlFor={`use-${d.serial}`} className="text-xs font-medium">
                Usar nos testes
              </Label>
              <span className="text-muted-foreground text-[11px]">
                {d.enabled ? "Recebe casos das filas" : "Desativado — não recebe casos"}
              </span>
            </div>
            <Switch
              id={`use-${d.serial}`}
              checked={!!d.enabled}
              disabled={busy || (d.kind === "physical" && d.enabled && d.state === "busy")}
              onCheckedChange={(v) =>
                run(
                  d.kind === "physical"
                    ? { type: "set_physical", serial: d.serial, enabled: v }
                    : d.kind === "cloud"
                      ? { type: "bs_set_slot_enabled", id: Number(d.serial.split(":")[1]), enabled: v }
                      : { type: "set_emulator_enabled", serial: d.serial, enabled: v },
                )
              }
              aria-label={`Usar ${d.serial} nos testes`}
              data-testid={
                d.kind === "physical"
                  ? "physical-switch"
                  : d.kind === "cloud"
                    ? "cloud-switch"
                    : "emulator-switch"
              }
            />
          </div>
        )}
        {d.app ? (
          <div className="grid gap-0.5" data-testid="device-app">
            <p className="flex items-center gap-1">
              <span className="text-muted-foreground">App:</span>
              {d.app.versionName ? `${d.app.versionName} (${d.app.versionCode})` : `versionCode ${d.app.versionCode}`}
              {d.app.verified ? (
                <span
                  className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400"
                  title="O md5 do APK instalado é o mesmo do APK da fila"
                >
                  <ShieldCheck className="size-3" /> conferido
                </span>
              ) : (
                <span className="text-muted-foreground" title="Ainda não conferido pelo md5, ou não é o APK da fila ativa">
                  · não conferido
                </span>
              )}
            </p>
            {d.app.name && (
              <p className="text-muted-foreground font-mono text-[11px] leading-snug break-all" title={d.app.name}>
                {d.app.name}
              </p>
            )}
          </div>
        ) : (
          d.appVersionCode !== undefined && <p className="text-muted-foreground">App instalado: versionCode {d.appVersionCode}</p>
        )}
        {d.state === "busy" && d.currentQueueId && (
          <p className="truncate">
            Rodando:{" "}
            <Link
              href={`/filas/${d.currentQueueId}`}
              className="font-medium underline"
              title={d.currentTestName}
            >
              {d.currentTestName}
            </Link>
          </p>
        )}
        {d.note && <p className="text-muted-foreground">{d.note}</p>}
        {d.off && d.state === "offline" && d.adbState === "missing" && (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            disabled={busy}
            onClick={() => run({ type: "start_device", serial: d.serial })}
            data-testid="device-start-one-card"
          >
            <Power /> Ligar
          </Button>
        )}
        {d.kind === "cloud" && (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            disabled={d.state !== "busy"}
            title={
              d.state !== "busy"
                ? "O celular do BrowserStack só existe enquanto um caso roda nesta vaga"
                : undefined
            }
            onClick={() => setScreen(d.serial)}
            data-testid="device-screen-cloud"
          >
            <Camera /> Ver tela
          </Button>
        )}
        {d.adbState === "device" && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="w-fit" onClick={() => setScreen(d.serial)}>
              <Camera /> Ver tela
            </Button>
            {liveOn && d.kind !== "cloud" && (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => setLive(d.serial)}
                data-testid="device-live"
              >
                <MonitorPlay /> Ao vivo
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )

  // agrupado por máquina (só quando há workers cadastrados)
  const workers = machinesData?.machines ?? []
  const groups: MachineGroup[] = [
    {
      id: machinesData?.master.id ?? "mestre",
      name: machinesData?.master.id ?? "mestre",
      master: true,
      devices: devices.filter((d) => !d.machineId),
    },
    ...workers.map((m) => ({
      id: m.id,
      name: m.name,
      master: false,
      machine: m,
      devices: devices.filter((d) => d.machineId === m.id),
    })),
    ...(devices.some((d) => d.kind === "cloud")
      ? [
          {
            id: "browserstack",
            name: "BrowserStack",
            master: false,
            devices: devices.filter((d) => d.kind === "cloud"),
          },
        ]
      : []),
  ].filter((g) => g.master || workers.length > 0 || devices.some((d) => d.kind === "cloud"))
  const metricsById = new Map((metricsData?.machines ?? []).map((m) => [m.id, m]))

  const n = Number(count)
  const validCount = Number.isInteger(n) && n >= 1 && n <= 18

  return (
    <div>
      <PageHeader
        title="Celulares"
        description={`${emulators.filter((d) => d.state === "ready").length} pronto(s), ${emulators.filter((d) => d.state === "busy").length} ocupado(s) de ${emulators.length} emulador(es)${data?.desired ? ` · alvo: ${data.desired}` : ""}${physicalOn ? ` · ${physicalOn} aparelho(s) físico(s) ativado(s)` : ""}. Emuladores deste servidor: ${profileLabel(data?.profiles?.[data.masterId] ?? DEFAULT_EMULATOR_PROFILE)}.`}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={18}
                className="w-20"
                value={count}
                onChange={(e) => setCount(e.target.value)}
                aria-label="Quantidade de celulares"
                data-testid="start-count"
              />
              <Button
                disabled={!validCount || busy}
                onClick={() => run({ type: "start_devices", count: n })}
                data-testid="start-devices"
              >
                <Power /> Ligar
              </Button>
            </div>
            {groups.length <= 1 && (
              <EmulatorProfileDialog
                name={data?.masterId ?? "este servidor"}
                current={data?.profiles?.[data.masterId]}
                emulators={emulators.filter((d) => !d.machineId).length}
                memAvailableMb={metricsById.get(data?.masterId ?? "")?.sample?.memAvailableMb}
                disabled={busy}
                onSaved={() => void reload()}
                size="default"
              />
            )}
            <Button variant="outline" disabled={busy} onClick={() => run({ type: "restart_appiums" })}>
              <RotateCw /> Reiniciar Appiums
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={busy || emulators.length === 0}>
                  Desligar todos
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Desligar todos os emuladores?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Só é permitido sem casos em execução. Os dados dos celulares são mantidos. O aparelho
                    físico não é afetado.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Voltar</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => run({ type: "stop_all_devices" })}>
                    Desligar
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        }
      />
      {data?.farmJob && (
        <div className="mb-4 rounded-md border border-sky-500/40 bg-sky-500/10 p-3 text-sm">
          Em andamento: {data.farmJob.command} (desde{" "}
          {new Date(data.farmJob.startedAt).toLocaleTimeString("pt-BR")})…
        </div>
      )}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : devices.length === 0 ? (
        <EmptyState title="Nenhum celular no ADB">Informe a quantidade e clique em Ligar.</EmptyState>
      ) : (
        <>
          {groups.length <= 1 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {devices.map(renderCard)}
            </div>
          ) : (
            <div className="grid gap-8">
              {groups.map((g) => (
                <MachineSection
                  key={g.id}
                  group={g}
                  busy={busy}
                  run={run}
                  health={metricsById.get(g.id)}
                  profile={data?.profiles?.[g.id]}
                  onProfileSaved={() => void reload()}
                >
                  {g.devices.length ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {g.devices.map(renderCard)}
                    </div>
                  ) : (
                    <p className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
                      Nenhum celular ligado nesta máquina.
                    </p>
                  )}
                </MachineSection>
              ))}
            </div>
          )}
        </>
      )}
      <Collapsible className="mt-6">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm">
            <ChevronDown /> Diagnóstico (adb devices -l)
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="bg-muted/40 mt-2 overflow-auto rounded-md border p-3 font-mono text-xs">
            {data?.adbRaw || "(vazio)"}
          </pre>
        </CollapsibleContent>
      </Collapsible>
      <ScreenDialog serial={screen} onClose={() => setScreen(null)} />
      {profileSerial &&
        (() => {
          const d = devices.find((x) => x.serial === profileSerial)
          if (!d) return null
          return (
            <EmulatorProfileDialog
              key={profileSerial}
              serial={d.serial}
              name={d.machineId ? `${d.serial} (${d.name})` : `${d.serial} (${d.name})`}
              open
              onOpenChange={(o) => !o && setProfileSerial(null)}
              hasOverride={!!ownProfile(d)}
              machineDefault={machineProfile(d)}
              current={ownProfile(d) ?? machineProfile(d)}
              emulators={1}
              memAvailableMb={metricsById.get(d.machineId ?? masterId)?.sample?.memAvailableMb}
              disabled={busy}
              onSaved={() => void reload()}
            />
          )
        })()}
      <LiveScreenDialog serial={live} onClose={() => setLive(null)} />
    </div>
  )
}

/** Tela e memória reais do celular; avisa quando ele tem perfil próprio ou quando a configuração nova espera reiniciar. */
function DeviceSpecsLine({ d, target, own }: { d: Device; target?: EmulatorProfile; own: boolean }) {
  const s = d.specs
  if (!s && !target) return null
  const pending =
    !!s &&
    !!target &&
    (s.width !== target.lcdWidth ||
      s.height !== target.lcdHeight ||
      s.density !== target.lcdDensity ||
      Math.abs(s.ramMb - target.ramMb) > 512)
  return (
    <p
      className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px]"
      data-testid="device-specs"
    >
      <span className="tabular-nums">
        {s
          ? `${s.width}×${s.height} · ${s.density} dpi · ${s.ramMb ? gb(s.ramMb) : "—"}`
          : "lendo a configuração…"}
      </span>
      {own && <span className="rounded border px-1 text-[10px]">perfil próprio</span>}
      {pending && target && (
        <span className="text-amber-700 dark:text-amber-400" title={`Configurado: ${profileLabel(target)}`}>
          · reinicie para aplicar
        </span>
      )}
    </p>
  )
}
