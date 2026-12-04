"use client"

import { Settings2 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  DEFAULT_EMULATOR_PROFILE,
  EMULATOR_HOST_OVERHEAD_MB,
  type EmulatorProfile,
  EmulatorProfileSchema,
  profileLabel,
  RAM_PRESETS_MB,
  SCREEN_PRESETS,
} from "@/core/emulator-profile"
import { sendCommand } from "@/lib/client"

import { PhonePreview } from "./phone-preview"

const presetKey = (p: Pick<EmulatorProfile, "lcdWidth" | "lcdHeight" | "lcdDensity">) =>
  `${p.lcdWidth}x${p.lcdHeight}@${p.lcdDensity}`

/**
 * Memória e tela dos emuladores de uma máquina, ou de um celular só (`serial`), que pode seguir o padrão da
 * máquina ou ter perfil próprio. Vale ao ligar; "reiniciar agora" aplica já.
 */
export function EmulatorProfileDialog({
  machineId,
  serial,
  machineDefault,
  hasOverride = false,
  open: openProp,
  onOpenChange,
  name,
  current,
  emulators,
  memAvailableMb,
  disabled,
  onSaved,
  size = "sm",
}: {
  /** um celular só (serial da tela) */
  serial?: string
  /** padrão da máquina do celular (modo celular) */
  machineDefault?: EmulatorProfile
  /** o celular já tem perfil próprio */
  hasOverride?: boolean
  /** controle externo (abre pelo menu do cartão, sem botão) */
  open?: boolean
  onOpenChange?: (o: boolean) => void
  /** "default" no topo da página (ao lado de Ligar), "sm" nas seções das máquinas */
  size?: "sm" | "default"
  /** undefined = servidor mestre */
  machineId?: string
  name: string
  current?: EmulatorProfile
  emulators: number
  memAvailableMb?: number
  disabled?: boolean
  onSaved: () => void
}) {
  const base = current ?? DEFAULT_EMULATOR_PROFILE
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = (o: boolean) => (onOpenChange ? onOpenChange(o) : setOpenState(o))
  const device = !!serial
  const [inherit, setInherit] = useState(device && !hasOverride)
  const [ram, setRam] = useState(String(base.ramMb))
  const [w, setW] = useState(String(base.lcdWidth))
  const [h, setH] = useState(String(base.lcdHeight))
  const [d, setD] = useState(String(base.lcdDensity))
  const [restart, setRestart] = useState(false)
  const [sending, setSending] = useState(false)

  const shown = inherit ? (machineDefault ?? DEFAULT_EMULATOR_PROFILE) : null
  const profile = shown ?? {
    ramMb: Number(ram),
    lcdWidth: Number(w),
    lcdHeight: Number(h),
    lcdDensity: Number(d),
  }
  const valid = EmulatorProfileSchema.safeParse(profile)
  const preset = SCREEN_PRESETS.find((p) => presetKey(p) === presetKey(profile))
  const perEmuGb = (profile.ramMb + EMULATOR_HOST_OVERHEAD_MB) / 1024
  const changedRam = profile.ramMb - base.ramMb

  function reset() {
    setInherit(device && !hasOverride)
    setRam(String(base.ramMb))
    setW(String(base.lcdWidth))
    setH(String(base.lcdHeight))
    setD(String(base.lcdDensity))
    setRestart(false)
  }

  async function save() {
    if (!valid.success) return
    setSending(true)
    const r = await sendCommand(
      device
        ? { type: "set_emulator_profile", serial, profile: inherit ? null : valid.data, restart }
        : { type: "set_emulator_profile", machineId, profile: valid.data, restart },
    )
    setSending(false)
    if (r?.ok) {
      setOpen(false)
      onSaved()
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) reset()
      }}
    >
      {!device && (
        <DialogTrigger asChild>
          <Button
            size={size}
            variant="outline"
            disabled={disabled}
            data-testid="emulator-profile-open"
            data-machine={machineId ?? "mestre"}
          >
            <Settings2 /> Memória e tela
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-3xl" data-testid="emulator-profile-dialog">
        <DialogHeader>
          <DialogTitle>{device ? `Celular ${name}` : `Emuladores de ${name}`}</DialogTitle>
          <DialogDescription>
            {device
              ? "Só este celular. Ele pode seguir o padrão da máquina ou ter memória e tela próprias; muda quando reinicia."
              : "Padrão da máquina: vale para todo emulador que ela ligar (menos os que têm perfil próprio). Os que já estão ligados só mudam quando reiniciam."}
          </DialogDescription>
        </DialogHeader>
        {device && (
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="grid gap-1">
              <Label htmlFor="ep-inherit">Usar o padrão da máquina</Label>
              <p className="text-muted-foreground text-xs">
                {profileLabel(machineDefault ?? DEFAULT_EMULATOR_PROFILE)}. Desligue para escolher memória e
                tela só deste celular.
              </p>
            </div>
            <Switch
              id="ep-inherit"
              checked={inherit}
              onCheckedChange={setInherit}
              data-testid="emulator-profile-inherit"
            />
          </div>
        )}
        <div className="grid gap-6 sm:grid-cols-[1fr_auto]">
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Memória (RAM do Android)</Label>
              <Select value={String(profile.ramMb)} onValueChange={setRam} disabled={inherit}>
                <SelectTrigger data-testid="emulator-profile-ram">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...RAM_PRESETS_MB, base.ramMb])]
                    .sort((a, b) => a - b)
                    .map((mb) => (
                      <SelectItem key={mb} value={String(mb)}>
                        {mb / 1024} GB
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">
                No servidor cada emulador ocupa cerca de {perEmuGb.toFixed(1)} GB ({emulators} ligado(s) ≈{" "}
                {(perEmuGb * emulators).toFixed(1)} GB
                {memAvailableMb !== undefined
                  ? `; ${(memAvailableMb / 1024).toFixed(1)} GB livres agora`
                  : ""}
                ).
                {changedRam > 0 &&
                  emulators > 0 &&
                  ` Com o novo valor, ${emulators} emulador(es) usam mais ${((changedRam * emulators) / 1024).toFixed(1)} GB.`}
              </p>
            </div>
            <div className="grid gap-2">
              <Label>Tela</Label>
              <Select
                value={preset ? presetKey(preset) : "custom"}
                disabled={inherit}
                onValueChange={(v) => {
                  const p = SCREEN_PRESETS.find((x) => presetKey(x) === v)
                  if (!p) return
                  setW(String(p.lcdWidth))
                  setH(String(p.lcdHeight))
                  setD(String(p.lcdDensity))
                }}
              >
                <SelectTrigger data-testid="emulator-profile-screen">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCREEN_PRESETS.map((p) => (
                    <SelectItem key={presetKey(p)} value={presetKey(p)}>
                      {p.label}
                    </SelectItem>
                  ))}
                  <SelectItem value="custom" disabled>
                    Personalizada (preencha abaixo)
                  </SelectItem>
                </SelectContent>
              </Select>
              <div className="grid grid-cols-3 gap-2">
                <div className="grid gap-1">
                  <Label htmlFor="ep-w" className="text-muted-foreground text-xs">
                    Largura (px)
                  </Label>
                  <Input
                    id="ep-w"
                    type="number"
                    min={480}
                    max={1600}
                    disabled={inherit}
                    value={String(profile.lcdWidth)}
                    onChange={(e) => setW(e.target.value)}
                    data-testid="emulator-profile-width"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="ep-h" className="text-muted-foreground text-xs">
                    Altura (px)
                  </Label>
                  <Input
                    id="ep-h"
                    type="number"
                    min={800}
                    max={3200}
                    disabled={inherit}
                    value={String(profile.lcdHeight)}
                    onChange={(e) => setH(e.target.value)}
                    data-testid="emulator-profile-height"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="ep-d" className="text-muted-foreground text-xs">
                    Densidade (dpi)
                  </Label>
                  <Input
                    id="ep-d"
                    type="number"
                    min={160}
                    max={640}
                    disabled={inherit}
                    value={String(profile.lcdDensity)}
                    onChange={(e) => setD(e.target.value)}
                    data-testid="emulator-profile-density"
                  />
                </div>
              </div>
              <p className="text-muted-foreground text-xs">
                Telas maiores deixam o emulador mais pesado (1080×2400 usa bem mais memória e CPU que
                720×1600). Telas muito baixas podem esconder botões do app.
              </p>
              {!valid.success && (
                <p className="text-destructive text-xs" role="alert">
                  Valores fora do permitido: memória de 1,5 a 8 GB; largura 480–1600; altura 800–3200;
                  densidade 160–640.
                </p>
              )}
            </div>
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="grid gap-1">
                <Label htmlFor="ep-restart">
                  {device ? "Reiniciar este celular agora" : "Reiniciar os emuladores agora"}
                </Label>
                <p className="text-muted-foreground text-xs">
                  {device
                    ? "Desliga e liga de novo só este celular com a configuração nova. Se estiver rodando um caso, salva sem reiniciar."
                    : `Desliga e liga de novo os emuladores de ${name} com o novo perfil. Recusado se houver caso rodando nesta máquina.`}
                </p>
              </div>
              <Switch
                id="ep-restart"
                checked={restart}
                onCheckedChange={setRestart}
                data-testid="emulator-profile-restart"
              />
            </div>
          </div>
          <div className="sm:border-l sm:pl-6">
            <p className="text-muted-foreground mb-2 text-center text-xs font-medium">
              Como a tela vai ficar
            </p>
            <PhonePreview width={profile.lcdWidth} height={profile.lcdHeight} density={profile.lcdDensity} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!valid.success || sending} data-testid="emulator-profile-save">
            {sending ? "Salvando…" : restart ? "Salvar e reiniciar" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
