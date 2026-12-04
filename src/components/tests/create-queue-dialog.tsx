"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { type Project, PROJECT_ENVS, PROJECT_LABEL } from "@/core/giat"
import type { AppMeta, CatalogEntry, Env, Platform } from "@/core/types"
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
import { Switch } from "@/components/ui/switch"
import { getJson, sendCommand } from "@/lib/client"
import { formatFactor, RETRY_OPTIONS, WAIT_FACTORS } from "@/lib/format"
import { defaultQueueName } from "@/lib/queue-name"

export function CreateQueueDialog({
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
  const giat = project === "giat"
  const testIds = entries.map((e) => e.id)
  const router = useRouter()
  const [allApps, setApps] = useState<AppMeta[] | null>(null)
  // iPhone (BrowserStack) só no GI-App-Test: o projeto Robot é Android
  const [platform, setPlatform] = useState<Platform>("android")
  const [iosSlots, setIosSlots] = useState<number | null>(null)
  const ios = giat && platform === "ios"
  const apps = allApps?.filter((a) => (a.platform ?? "android") === (ios ? "ios" : "android")) ?? null
  const [name, setName] = useState("")
  const [nameTouched, setNameTouched] = useState(false)
  const [appId, setAppId] = useState("")
  const [env, setEnv] = useState<Env>("hml")
  const [timeoutMin, setTimeoutMin] = useState("15")
  const [retries, setRetries] = useState("0")
  const [closeAppAfter, setCloseAppAfter] = useState(true)
  const [allowSameAccount, setAllowSameAccount] = useState(true)
  const [waitFactor, setWaitFactor] = useState("2")
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    setNameTouched(false)
    getJson<{ apps: AppMeta[] }>("/api/apps")
      .then((r) => setApps(r.apps))
      .catch(() => setApps([]))
    if (giat)
      getJson<{ enabled: boolean; slots: Array<{ os?: string; enabled: boolean }> }>("/api/browserstack")
        .then((r) => setIosSlots(r.enabled ? r.slots.filter((x) => x.os === "ios" && x.enabled).length : 0))
        .catch(() => setIosSlots(0))
  }, [open, giat])

  // app escolhido sempre da plataforma escolhida (troca de Android ↔ iPhone volta ao mais recente dela)
  useEffect(() => {
    if (!apps) return
    if (!apps.some((a) => a.id === appId)) setAppId(apps[0]?.id ?? "")
  }, [apps, appId])

  // nome sugerido: "{versão-build} {pasta}" ou "{versão-build} Fila {data}" — acompanha o APK escolhido
  const app = apps?.find((a) => a.id === appId) ?? null
  const suggested = defaultQueueName(app, entries)
  useEffect(() => {
    if (open && !nameTouched) setName(suggested)
  }, [open, nameTouched, suggested])

  const timeoutSec = Math.round(Number(timeoutMin) * 60)
  const valid =
    name.trim() && appId && timeoutSec >= 10 && Number.isInteger(Number(retries)) && (!ios || (iosSlots ?? 0) > 0)

  async function submit() {
    setSending(true)
    const res = await sendCommand({
      type: "create_queue",
      input: giat
        ? {
            name: name.trim(),
            appId,
            env,
            project,
            timeoutSec,
            retries: Number(retries),
            closeAppAfter,
            allowSameAccount: true,
            testIds,
          }
        : {
            name: name.trim(),
            appId,
            env,
            timeoutSec,
            retries: Number(retries),
            closeAppAfter,
            allowSameAccount,
            waitFactor: Number(waitFactor),
            testIds,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Criar fila com {testIds.length} caso(s)</DialogTitle>
          <DialogDescription>
            {PROJECT_LABEL[project]} · cada celular livre pega o próximo caso da fila automaticamente.
            {giat &&
              (ios
                ? " Os casos rodam só nos iPhones do BrowserStack, com o app .ipa escolhido."
                : " Os casos do GI-App-Test rodam nos celulares Android da fazenda e do BrowserStack.")}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="q-name">Nome</Label>
            <Input
              id="q-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setNameTouched(true)
              }}
              maxLength={120}
              data-testid="queue-name"
            />
          </div>
          {giat && (
            <div className="grid gap-2">
              <Label>Celulares</Label>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plataforma">
                {(
                  [
                    ["android", "Android", "Fazenda + BrowserStack · APK"],
                    ["ios", "iPhone", "BrowserStack · .ipa"],
                  ] as const
                ).map(([k, label, hint]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={platform === k}
                    onClick={() => setPlatform(k)}
                    data-testid={`queue-platform-${k}`}
                    className={`grid gap-0.5 rounded-md border p-2 text-left text-sm transition ${platform === k ? "border-primary bg-primary/5 ring-primary ring-1" : "hover:bg-muted"}`}
                  >
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground text-xs">{hint}</span>
                  </button>
                ))}
              </div>
              {ios && iosSlots === 0 && (
                <p className="text-destructive text-xs" data-testid="queue-no-iphone">
                  Nenhum iPhone ativo no BrowserStack. Adicione um em Máquinas → BrowserStack.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-2">
            <Label>App</Label>
            {apps && apps.length === 0 ? (
              <p className="text-destructive text-sm" data-testid="queue-no-app">
                {ios
                  ? "Nenhum app de iPhone (.ipa) enviado. Envie um .ipa na página Apps."
                  : "Nenhum APK enviado. Envie um na página Apps."}
              </p>
            ) : (
              <>
                <Select value={appId} onValueChange={setAppId}>
                  <SelectTrigger
                    className="w-full min-w-0 [&>span]:truncate"
                    data-testid="queue-app"
                    title={app?.originalName}
                  >
                    <SelectValue placeholder={ios ? "Escolha o .ipa" : "Escolha o APK"}>
                      {app ? `${app.versionName} (${app.versionCode})` : null}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="max-w-[min(36rem,calc(100vw-2rem))]">
                    {(apps ?? []).map((a) => (
                      <SelectItem
                        key={a.id}
                        value={a.id}
                        textValue={`${a.versionName} (${a.versionCode}) · ${a.originalName}`}
                        className="items-start"
                      >
                        <span className="grid min-w-0 gap-0.5 whitespace-normal">
                          <span className="font-medium">
                            {a.versionName} ({a.versionCode})
                          </span>
                          <span className="text-muted-foreground text-xs break-all">{a.originalName}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {app && (
                  <p className="text-muted-foreground text-xs break-all" data-testid="queue-app-file">
                    {app.originalName}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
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
            <div className="grid gap-2">
              <Label htmlFor="q-timeout">Timeout (min)</Label>
              <Input
                id="q-timeout"
                type="number"
                min={0.2}
                step={0.5}
                value={timeoutMin}
                onChange={(e) => setTimeoutMin(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Tentativas extras</Label>
              <Select value={retries} onValueChange={setRetries}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RETRY_OPTIONS.map(String).map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {!giat && (
            <>
              <div className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="grid gap-1">
                  <Label>Esperas do teste</Label>
                  <p className="text-muted-foreground text-xs">
                    Multiplica os tempos de espera do projeto (TIMEOUT_S, TIMEOUT, TIMEOUT_M, TIMEOUT_L…).
                    Emulador é mais lento que o aparelho físico; o teste só espera mais quando o elemento
                    realmente demora.
                  </p>
                </div>
                <Select value={waitFactor} onValueChange={setWaitFactor}>
                  <SelectTrigger className="w-24" data-testid="queue-wait-factor">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WAIT_FACTORS.map((f) => (
                      <SelectItem key={f} value={String(f)}>
                        {formatFactor(f)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="grid gap-1">
                  <Label htmlFor="q-same-account">Usar vários celulares com a mesma conta</Label>
                  <p className="text-muted-foreground text-xs">
                    Os casos saem em sequência para qualquer celular livre, mesmo usando a mesma conta (cada
                    caso faz o próprio login). Desligue se o app derrubar a sessão quando a conta entra em
                    outro aparelho.
                  </p>
                </div>
                <Switch
                  id="q-same-account"
                  checked={allowSameAccount}
                  onCheckedChange={setAllowSameAccount}
                  data-testid="queue-same-account"
                />
              </div>
            </>
          )}
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="grid gap-1">
              <Label htmlFor="q-close-app">Fechar o app ao terminar cada caso</Label>
              <p className="text-muted-foreground text-xs">
                Evita que o app fique aberto (tocando vídeo) no celular parado, gastando CPU e memória do
                servidor.
              </p>
            </div>
            <Switch
              id="q-close-app"
              checked={closeAppAfter}
              onCheckedChange={setCloseAppAfter}
              data-testid="queue-close-app"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={!valid || sending} data-testid="create-queue-submit">
            {sending ? "Criando…" : "Criar fila"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
