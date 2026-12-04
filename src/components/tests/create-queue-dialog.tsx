"use client"

import { ChevronRight } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { type Project, PROJECT_ENVS, PROJECT_LABEL } from "@/core/giat"
import type { AppMeta, CatalogEntry, Env, QueuePlatform, Spread } from "@/core/types"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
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
  const [platformPick, setPlatform] = useState<QueuePlatform | null>(null) // null = ainda não escolhido (padrão)
  const [spread, setSpread] = useState<Spread>("next")
  const [iosSlots, setIosSlots] = useState<number | null>(null)
  const apks = allApps?.filter((a) => (a.platform ?? "android") === "android") ?? null
  const ipas = allApps?.filter((a) => a.platform === "ios") ?? null
  // padrão: Android + iPhone quando dá (há .ipa e iPhone ativo); senão, Android
  const platform: QueuePlatform = !giat
    ? "android"
    : (platformPick ?? (ipas?.length && (iosSlots ?? 0) > 0 ? "both" : "android"))
  const useApk = platform !== "ios"
  const useIpa = platform !== "android"
  const [name, setName] = useState("")
  const [nameTouched, setNameTouched] = useState(false)
  const [apkId, setApkId] = useState("")
  const [ipaId, setIpaId] = useState("")
  const [env, setEnv] = useState<Env>("hml")
  const [timeoutMin, setTimeoutMin] = useState("15")
  const [retries, setRetries] = useState("1")
  // repetição da falha em aparelho estável (físico/BrowserStack): ligada por padrão
  const [retryOnStable, setRetryOnStable] = useState(true)
  const [shots, setShots] = useState<"errors" | "all">("errors")
  const [stableCount, setStableCount] = useState<number | null>(null)
  const [closeAppAfter, setCloseAppAfter] = useState(true)
  const [allowSameAccount, setAllowSameAccount] = useState(true)
  const [waitFactor, setWaitFactor] = useState("2")
  const [sending, setSending] = useState(false)
  const [advanced, setAdvanced] = useState(false)

  useEffect(() => {
    if (!open) return
    setNameTouched(false)
    setPlatform(null)
    getJson<{ apps: AppMeta[] }>("/api/apps")
      .then((r) => setApps(r.apps))
      .catch(() => setApps([]))
    // aparelhos estáveis em uso (físico ativado ou vaga do BrowserStack ligada) para avisar quando não há nenhum
    getJson<{ devices: Array<{ kind: string; enabled?: boolean; state: string }> }>("/api/devices")
      .then((r) =>
        setStableCount(
          r.devices.filter(
            (d) =>
              (d.kind === "physical" ? d.enabled === true : d.kind === "cloud" && d.enabled !== false) &&
              d.state !== "offline",
          ).length,
        ),
      )
      .catch(() => setStableCount(null))
    if (giat)
      getJson<{ enabled: boolean; slots: Array<{ os?: string; enabled: boolean }> }>("/api/browserstack")
        .then((r) => setIosSlots(r.enabled ? r.slots.filter((x) => x.os === "ios" && x.enabled).length : 0))
        .catch(() => setIosSlots(0))
  }, [open, giat])

  // começa no app mais recente de cada plataforma
  useEffect(() => {
    if (apks && !apks.some((a) => a.id === apkId)) setApkId(apks[0]?.id ?? "")
    if (ipas && !ipas.some((a) => a.id === ipaId)) setIpaId(ipas[0]?.id ?? "")
  }, [apks, ipas, apkId, ipaId])

  const appId = useApk ? apkId : ipaId
  // nome sugerido: "{versão-build} {pasta}" ou "{versão-build} Fila {data}" — acompanha o app escolhido
  const app = allApps?.find((a) => a.id === appId) ?? null
  const suggested = defaultQueueName(app, entries)
  useEffect(() => {
    if (open && !nameTouched) setName(suggested)
  }, [open, nameTouched, suggested])

  const timeoutSec = Math.round(Number(timeoutMin) * 60)
  const valid =
    name.trim() &&
    (!useApk || apkId) &&
    (!useIpa || (ipaId && (iosSlots ?? 0) > 0)) &&
    timeoutSec >= 10 &&
    Number.isInteger(Number(retries))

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
            platform,
            ...(platform === "both" ? { iosAppId: ipaId, spread } : {}),
            timeoutSec,
            retries: Number(retries),
            retryOnStable,
            shots,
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
            retryOnStable,
            shots,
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
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Criar fila com {testIds.length} caso(s)</DialogTitle>
          <DialogDescription>
            {PROJECT_LABEL[project]} · cada celular livre pega o próximo caso da fila automaticamente.
            {giat &&
              (platform === "ios"
                ? " Os casos rodam só nos iPhones do BrowserStack, com o .ipa escolhido."
                : platform === "both"
                  ? " Android (fazenda + BrowserStack) e iPhone (BrowserStack) ao mesmo tempo."
                  : " Os casos rodam nos celulares Android da fazenda e do BrowserStack.")}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid min-h-0 gap-4 overflow-y-auto px-1 py-0.5">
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
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Plataforma">
                {(
                  [
                    ["android", "Só Android", "Fazenda + BrowserStack · APK"],
                    ["ios", "Só iPhone", "BrowserStack · .ipa"],
                    ["both", "Android + iPhone", "APK e .ipa juntos"],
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
              {useIpa && iosSlots === 0 && (
                <p className="text-destructive text-xs" data-testid="queue-no-iphone">
                  Nenhum iPhone ativo no BrowserStack. Adicione um em Máquinas → BrowserStack.
                </p>
              )}
            </div>
          )}
          {useApk && (
            <AppPicker
              label={useIpa ? "APK (Android)" : "App"}
              apps={apks}
              value={apkId}
              onChange={setApkId}
              empty="Nenhum APK enviado. Envie um na página Apps."
              placeholder="Escolha o APK"
              testid="queue-app"
            />
          )}
          {useIpa && (
            <AppPicker
              label={useApk ? ".ipa (iPhone)" : "App"}
              apps={ipas}
              value={ipaId}
              onChange={setIpaId}
              empty="Nenhum app de iPhone (.ipa) enviado. Envie um .ipa na página Apps."
              placeholder="Escolha o .ipa"
              testid={useApk ? "queue-ipa" : "queue-app"}
            />
          )}
          {platform === "both" && (
            <div className="grid gap-2">
              <Label>Como dividir os casos</Label>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Como dividir os casos">
                {(
                  [
                    [
                      "next",
                      "Próximo celular livre",
                      "Cada caso roda uma vez, no primeiro celular livre (Android ou iPhone)",
                    ],
                    ["each", "Cada caso nos dois", "O mesmo caso roda no Android e no iPhone"],
                  ] as const
                ).map(([k, label, hint]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={spread === k}
                    onClick={() => setSpread(k)}
                    data-testid={`queue-spread-${k}`}
                    className={`grid gap-0.5 rounded-md border p-2 text-left text-sm transition ${spread === k ? "border-primary bg-primary/5 ring-primary ring-1" : "hover:bg-muted"}`}
                  >
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground text-xs">{hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="grid gap-1">
              <Label htmlFor="q-retry-stable">Repetir falhas em celular físico ou BrowserStack</Label>
              <p className="text-muted-foreground text-xs">
                A 1ª tentativa roda em qualquer celular. Se o caso falhar, a nova tentativa vai para um
                aparelho físico ou do BrowserStack, que não sofrem com a lentidão do emulador (espera até 10
                min por um livre; depois, qualquer celular).
              </p>
              {retryOnStable && stableCount === 0 && (
                <p
                  className="text-xs text-amber-700 dark:text-amber-400"
                  data-testid="queue-retry-stable-none"
                >
                  Nenhum celular físico ou BrowserStack ativo agora: a repetição vai para qualquer celular.
                </p>
              )}
              {retryOnStable && retries === "0" && (
                <p
                  className="text-xs text-amber-700 dark:text-amber-400"
                  data-testid="queue-retry-stable-zero"
                >
                  Com 0 tentativas extras não há repetição: escolha ao menos 1.
                </p>
              )}
            </div>
            <Switch
              id="q-retry-stable"
              checked={retryOnStable}
              onCheckedChange={(v) => {
                setRetryOnStable(v)
                if (v && retries === "0") setRetries("1")
              }}
              data-testid="queue-retry-stable"
            />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="grid gap-1">
              <Label>Prints</Label>
              <p className="text-muted-foreground text-xs">
                {shots === "all"
                  ? "Um print depois de cada passo, para ver o passo a passo no detalhe do caso. Deixa cada caso alguns segundos mais lento e usa mais disco (apagados em 7 dias)."
                  : "Print da tela quando o caso falha."}
                {!giat &&
                  shots === "all" &&
                  " No Robot, por enquanto, só o passo a passo do GI-App-Test tem prints."}
              </p>
            </div>
            <Select value={shots} onValueChange={(v) => setShots(v as typeof shots)}>
              <SelectTrigger className="w-40" data-testid="queue-shots">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="errors">Só nas falhas</SelectItem>
                <SelectItem value="all">Todos os passos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Collapsible open={advanced} onOpenChange={setAdvanced} className="grid gap-3">
            <CollapsibleTrigger
              className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-left text-sm"
              data-testid="queue-advanced"
            >
              <ChevronRight
                className={`size-4 shrink-0 transition-transform ${advanced ? "rotate-90" : ""}`}
              />
              <span className="text-foreground font-medium">Avançado</span>
              <span className="truncate" data-testid="queue-advanced-summary">
                · timeout {timeoutMin} min{!giat && ` · esperas ${formatFactor(Number(waitFactor))}`}
                {!giat && (allowSameAccount ? " · mesma conta" : " · uma conta por vez")}
                {closeAppAfter ? " · fecha o app" : " · app fica aberto"}
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="q-timeout">Timeout por caso (min)</Label>
                <Input
                  id="q-timeout"
                  type="number"
                  min={0.2}
                  step={0.5}
                  value={timeoutMin}
                  onChange={(e) => setTimeoutMin(e.target.value)}
                  className="w-32"
                  data-testid="queue-timeout"
                />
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
                        Os casos saem em sequência para qualquer celular livre, mesmo usando a mesma conta
                        (cada caso faz o próprio login). Desligue se o app derrubar a sessão quando a conta
                        entra em outro aparelho.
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
            </CollapsibleContent>
          </Collapsible>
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

/** Escolha do app (APK ou .ipa) com o nome do arquivo embaixo. */
function AppPicker({
  label,
  apps,
  value,
  onChange,
  empty,
  placeholder,
  testid,
}: {
  label: string
  apps: AppMeta[] | null
  value: string
  onChange: (id: string) => void
  empty: string
  placeholder: string
  testid: string
}) {
  const app = apps?.find((a) => a.id === value) ?? null
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      {apps && apps.length === 0 ? (
        <p className="text-destructive text-sm" data-testid={`${testid}-empty`}>
          {empty}
        </p>
      ) : (
        <>
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger
              className="w-full min-w-0 [&>span]:truncate"
              data-testid={testid}
              title={app?.originalName}
            >
              <SelectValue placeholder={placeholder}>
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
            <p className="text-muted-foreground text-xs break-all" data-testid={`${testid}-file`}>
              {app.originalName}
            </p>
          )}
        </>
      )}
    </div>
  )
}
