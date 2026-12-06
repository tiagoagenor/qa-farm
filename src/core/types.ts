import { z } from "zod"

import { DeviceSpecsSchema, EmulatorProfileSchema } from "./emulator-profile"
import { ProjectSchema } from "./giat"
import { BranchNameSchema } from "./project-git"

// ---------------------------------------------------------------- apps ---
export const PlatformSchema = z.enum(["android", "ios"])
export type Platform = z.infer<typeof PlatformSchema>

export const QueuePlatformSchema = z.enum(["android", "ios", "both"])
export type QueuePlatform = z.infer<typeof QueuePlatformSchema>
export const SpreadSchema = z.enum(["next", "each"])
export type Spread = z.infer<typeof SpreadSchema>

export const AppMetaSchema = z.object({
  id: z.string(),
  /** ausente = Android (APK); ios = .ipa, roda só nas vagas de iPhone do BrowserStack */
  platform: PlatformSchema.optional(),
  /** iOS: versão mínima do iOS (MinimumOSVersion) */
  minOs: z.string().optional(),
  originalName: z.string(),
  package: z.string(),
  versionName: z.string(),
  versionCode: z.number().int(),
  minSdk: z.number().int(),
  abis: z.array(z.string()),
  launchableActivity: z.string(),
  md5: z.string(),
  size: z.number().int(),
  uploadedAt: z.string(),
})
export type AppMeta = z.infer<typeof AppMetaSchema>

// ------------------------------------------------------------- catalog ---
export const CatalogEntrySchema = z.object({
  id: z.string(), // "<arquivo relativo>::<nome do caso>"
  name: z.string(),
  fileLongName: z.string(), // "<SuíteDoArquivo>.<nome do caso>" (usado no --test)
  suite: z.string(),
  file: z.string(), // relativo à raiz do projeto Robot (ex.: scenarios/login/login.robot)
  folder: z.string(), // ex.: scenarios/login
  line: z.number().int(),
  tags: z.array(z.string()),
  accounts: z.array(z.string()),
  duplicate: z.boolean(),
})
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>

export const CatalogSchema = z.object({
  generatedAt: z.string(),
  snapshotHash: z.string(),
  total: z.number().int(),
  entries: z.array(CatalogEntrySchema),
})
export type Catalog = z.infer<typeof CatalogSchema>

// -------------------------------------------------------------- queues ---
export const ENVIRONMENTS = ["hml", "dev", "pre"] as const
/** Ambiente da fila: hml/dev/pre (Robot) ou hml/prod/mock (GI-App-Test) — ver PROJECT_ENVS */
export const EnvSchema = z.enum(["hml", "dev", "pre", "prod", "mock"])
export type Env = z.infer<typeof EnvSchema>

export const ITEM_STATUSES = [
  "queued",
  "running",
  "passed",
  "failed",
  "timeout",
  "infra_error",
  "config_error",
  "canceled",
] as const
export const ItemStatusSchema = z.enum(ITEM_STATUSES)
export type ItemStatus = z.infer<typeof ItemStatusSchema>

export const ATTEMPT_STATUSES = [
  "running",
  "passed",
  "failed",
  "timeout",
  "infra_error",
  "config_error",
  "canceled",
] as const
export const AttemptStatusSchema = z.enum(ATTEMPT_STATUSES)
export type AttemptStatus = z.infer<typeof AttemptStatusSchema>

/** Massa de dados usada no caso (gravada pelo listener scripts/robot/qafarm_massa.py em massa.json). */
export const MassaEntrySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("conta"), account: z.string(), var: z.string(), fields: z.record(z.string(), z.string()) }),
  z.object({ kind: z.literal("gerado"), source: z.string(), var: z.string(), value: z.string() }),
])
export type MassaEntry = z.infer<typeof MassaEntrySchema>

export const AttemptSchema = z.object({
  n: z.number().int(),
  serial: z.string(),
  startedAt: z.string(),
  endedAt: z.string().optional(),
  status: AttemptStatusSchema,
  message: z.string().optional(),
  teardownMessage: z.string().optional(),
  dir: z.string(), // relativo a runs/
  machineId: z.string().optional(), // máquina do celular (ausente = mestre)
  /** nome do celular quando o caso rodou (farm-01, modelo do físico, modelo do BrowserStack) */
  device: z.string().optional(),
  pgid: z.number().int().optional(),
  /** máquina onde o robot rodou (ausente = mestre) */
  robotOn: z.string().optional(),
  screenshots: z.array(z.string()).optional(),
  massa: z.array(MassaEntrySchema).optional(),
  /** link da sessão no BrowserStack (vídeo e logs) */
  cloudUrl: z.string().optional(),
  /** tipo do celular quando o caso rodou */
  deviceKind: z.enum(["emulator", "physical", "cloud"]).optional(),
})
export type Attempt = z.infer<typeof AttemptSchema>

export const ItemSchema = z.object({
  id: z.string(),
  testId: z.string(),
  name: z.string(),
  fileLongName: z.string(),
  file: z.string(),
  accounts: z.array(z.string()),
  status: ItemStatusSchema,
  infraRequeues: z.number().int(),
  failRetries: z.number().int(),
  attempts: z.array(AttemptSchema),
  /** fila "Android + iPhone" com cada caso nas duas plataformas: este item só roda nela */
  platform: PlatformSchema.optional(),
  /** repetição esperando celular físico/BrowserStack até este horário (ISO); depois, qualquer celular */
  stableUntil: z.string().optional(),
  /** "Rodar em…": o caso só roda neste celular (serial da tela) */
  pinSerial: z.string().optional(),
})
export type Item = z.infer<typeof ItemSchema>

export const QUEUE_STATUSES = ["running", "paused", "canceled", "done"] as const
export const QueueStatusSchema = z.enum(QUEUE_STATUSES)
export type QueueStatus = z.infer<typeof QueueStatusSchema>

export const QueueOptionsSchema = z.object({
  timeoutSec: z.number().int().min(10).max(24 * 3600),
  retries: z.number().int().min(0).max(10),
  /** fecha o app (force-stop) ao fim de cada caso — o app deixado aberto segue tocando vídeo e gastando CPU */
  closeAppAfter: z.boolean().optional(), // ausente = true
  /** casos com a mesma conta rodam em vários celulares ao mesmo tempo (cada caso faz o próprio login); ausente = trava por conta */
  allowSameAccount: z.boolean().optional(),
  /** multiplica as esperas do projeto (TIMEOUT_*) — emulador é mais lento que aparelho físico; ausente = 1 */
  waitFactor: z.number().min(1).max(5).optional(),
  /** falhou (failed/timeout) → a nova tentativa vai para celular físico ou BrowserStack (até STABLE_WAIT_MS;
   *  depois, qualquer celular). Ausente = desligado (filas antigas) */
  retryOnStable: z.boolean().optional(),
  /** com retryOnStable: para quais aparelhos a repetição vai (ausente = físico e BrowserStack) */
  retryOn: z.array(z.enum(["physical", "cloud"])).min(1).optional(),
  /** prints: errors = só nas falhas (padrão, ausente) · all = depois de cada passo */
  shots: z.enum(["errors", "all"]).optional(),
})
export type QueueOptions = z.infer<typeof QueueOptionsSchema>

export const QueueSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  finishedAt: z.string().optional(),
  appId: z.string(),
  env: EnvSchema,
  /** projeto de testes (ausente = Robot) */
  project: ProjectSchema.optional(),
  /** ausente = Android (celulares da fazenda + BrowserStack Android); ios = só iPhones do BrowserStack (appId é o
   *  .ipa); both = Android e iPhone juntos (appId é o APK e iosAppId o .ipa) */
  platform: QueuePlatformSchema.optional(),
  /** fila "both": o .ipa usado nos iPhones */
  iosAppId: z.string().optional(),
  /** fila "both": next = cada caso uma vez, no próximo celular livre; each = cada caso no Android e no iPhone */
  spread: SpreadSchema.optional(),
  /** fila de referência do "Ao vivo × referência" (mesmo projeto) */
  baselineId: z.string().optional(),
  status: QueueStatusSchema,
  options: QueueOptionsSchema,
  snapshotHash: z.string().optional(),
  items: z.array(ItemSchema),
})
export type Queue = z.infer<typeof QueueSchema>

// ------------------------------------------------------------- devices ---
export const DEVICE_STATES = [
  "offline",
  "booting",
  "installing",
  "ready",
  "busy",
  "maintenance",
  "external",
] as const
export const DeviceStateSchema = z.enum(DEVICE_STATES)
export type DeviceState = z.infer<typeof DeviceStateSchema>

export const DeviceSchema = z.object({
  serial: z.string(),
  kind: z.enum(["emulator", "physical", "cloud"]),
  adbState: z.string(),
  index: z.number().int().optional(),
  name: z.string().optional(),
  model: z.string().optional(),
  state: DeviceStateSchema,
  appVersionCode: z.number().int().optional(),
  currentQueueId: z.string().optional(),
  currentItemId: z.string().optional(),
  currentTestName: z.string().optional(),
  qemuPid: z.number().int().optional(),
  /** APK da fila ativa neste celular: conferido pelo md5 (verified) ou só pelo versionCode */
  app: z
    .object({ name: z.string().optional(), versionName: z.string().optional(), versionCode: z.number().int(), verified: z.boolean() })
    .optional(),
  /** emulador desligado pelo usuário (só volta pelo "Ligar") */
  off: z.boolean().optional(),
  enabled: z.boolean().optional(), // "Usar nos testes": físico ativado / emulador no conjunto de testes
  note: z.string().optional(),
  updatedAt: z.string(),
  machineId: z.string().optional(), // máquina (ausente = mestre)
  /** tela e memória lidas do próprio celular */
  specs: DeviceSpecsSchema.nullable().optional(),
})
export type Device = z.infer<typeof DeviceSchema>

export const DevicesStateSchema = z.object({
  updatedAt: z.string(),
  devices: z.array(DeviceSchema),
  adbRaw: z.string(),
  appiumReady: z.record(z.string(), z.boolean()),
})
export type DevicesState = z.infer<typeof DevicesStateSchema>

export const RunnerStateSchema = z.object({
  pid: z.number().int(),
  startedAt: z.string(),
  heartbeatAt: z.string(),
  fake: z.boolean(),
  activeAppId: z.string().optional(),
  pgids: z.array(z.number().int()),
  /** robots rodando nos workers (o runner novo manda encerrar: o caso volta para a fila) */
  remoteRuns: z.array(z.object({ host: z.string(), runId: z.string() })).optional(),
  farmJob: z.object({ command: z.string(), startedAt: z.string() }).optional(),
  catalogStatus: z.enum(["missing", "building", "ready", "error"]),
  catalogError: z.string().optional(),
})
export type RunnerState = z.infer<typeof RunnerStateSchema>

export const DesiredSchema = z.object({
  devices: z.number().int().min(0).max(18),
  /** emuladores desejados em cada worker (id da máquina → quantidade) */
  machines: z.record(z.string(), z.number().int().min(0).max(18)).optional(),
  /** emuladores desligados um a um pelo usuário ("máquina:índice local"): a reconciliação não religa */
  off: z.array(z.string()).optional(),
})

/** Aparelhos físicos ativados para testes: serial → índice fixo (portas do Appium/UiAutomator2). */
export const PhysicalStateSchema = z.object({ enabled: z.record(z.string(), z.number().int()) })
export type PhysicalState = z.infer<typeof PhysicalStateSchema>

/** Ajustes do painel (gravados pelo runner em state/settings.json). */
export const SettingsSchema = z.object({
  /** máximo de casos rodando ao mesmo tempo no pool todo (o robot de todo caso roda no mestre); 0 = sem limite */
  maxParallel: z.number().int().min(0).max(200).default(0),
  /** máximo de celulares com tela ao vivo (scrcpy no painel) ao mesmo tempo; 0 = desligado */
  maxScreenSessions: z.number().int().min(0).max(20).default(3),
})
export type Settings = z.infer<typeof SettingsSchema>

/** Emuladores tirados do conjunto de testes pela chave "Usar nos testes" (ligados, mas sem receber casos). */
export const EmulatorsDisabledSchema = z.object({ disabled: z.array(z.string()) })
export type Desired = z.infer<typeof DesiredSchema>

// ------------------------------------------------------------ commands ---
export const CreateQueueInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  appId: z.string().min(1),
  env: EnvSchema,
  project: ProjectSchema.optional(), // ausente = Robot
  /** ausente = pela plataforma do app escolhido (APK → android, .ipa → ios) */
  platform: QueuePlatformSchema.optional(),
  /** platform both: o .ipa (appId é o APK) */
  iosAppId: z.string().min(1).optional(),
  /** platform both: ausente = next */
  spread: SpreadSchema.optional(),
  timeoutSec: z.number().int().min(10).max(24 * 3600),
  retries: z.number().int().min(0).max(10),
  closeAppAfter: z.boolean().optional(), // ausente = true
  allowSameAccount: z.boolean().optional(), // ausente = false (trava por conta)
  waitFactor: z.number().min(1).max(5).optional(), // ausente = 1
  retryOnStable: z.boolean().optional(), // ausente = desligado
  /** com retryOnStable: só físico, só BrowserStack ou os dois (ausente = os dois) */
  retryOn: z.array(z.enum(["physical", "cloud"])).min(1).optional(),
  shots: z.enum(["errors", "all"]).optional(), // ausente = só nas falhas
  /** "Rodar em…": todos os casos só rodam neste celular */
  pinSerial: z.string().min(1).max(100).optional(),
  /** fila de referência para o "Ao vivo × referência" */
  baselineId: z.string().min(1).max(100).optional(),
  testIds: z.array(z.string()).min(1).max(5000),
})
export type CreateQueueInput = z.infer<typeof CreateQueueInputSchema>

export const CommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create_queue"), input: CreateQueueInputSchema }),
  z.object({ type: z.literal("pause_queue"), queueId: z.string() }),
  z.object({ type: z.literal("resume_queue"), queueId: z.string() }),
  z.object({ type: z.literal("cancel_queue"), queueId: z.string() }),
  z.object({ type: z.literal("rerun_failed"), queueId: z.string() }),
  z.object({ type: z.literal("retry_item"), queueId: z.string(), itemId: z.string() }),
  z.object({ type: z.literal("set_queue_retries"), queueId: z.string(), retries: z.number().int().min(0).max(10) }),
  /** fila de referência do "ao vivo"; null tira */
  z.object({ type: z.literal("set_queue_baseline"), queueId: z.string(), baselineId: z.string().max(100).nullable() }),
  z.object({ type: z.literal("set_queue_wait_factor"), queueId: z.string(), waitFactor: z.number().min(1).max(5) }),
  z.object({
    type: z.literal("set_settings"),
    maxParallel: z.number().int().min(0).max(200).optional(),
    maxScreenSessions: z.number().int().min(0).max(20).optional(),
  }),
  z.object({ type: z.literal("bs_set_enabled"), enabled: z.boolean() }),
  z.object({
    type: z.literal("bs_add_slot"),
    device: z.string().min(1).max(80),
    osVersion: z.string().min(1).max(20),
    os: z.enum(["android", "ios"]).optional(), // ausente = android
  }),
  z.object({ type: z.literal("bs_remove_slot"), id: z.number().int() }),
  z.object({ type: z.literal("bs_set_run_on"), machineId: z.string().max(32).nullable() }),
  z.object({ type: z.literal("bs_set_slot_enabled"), id: z.number().int(), enabled: z.boolean() }),
  z.object({ type: z.literal("delete_queue"), queueId: z.string() }),
  z.object({ type: z.literal("clear_queues") }),
  z.object({ type: z.literal("start_devices"), count: z.number().int().min(1).max(18), machineId: z.string().optional() }),
  z.object({ type: z.literal("stop_all_devices"), machineId: z.string().optional() }),
  z.object({
    type: z.literal("set_emulator_profile"),
    /** ausente = servidor mestre */
    machineId: z.string().optional(),
    /** um celular só (serial da tela, ex.: "server02:emulator-5556"); profile null = volta ao padrão da máquina */
    serial: z.string().min(1).max(100).optional(),
    profile: EmulatorProfileSchema.nullable(),
    /** desliga e liga de novo os emuladores da máquina para o perfil valer já */
    restart: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("add_machine"),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/),
    name: z.string().trim().min(1).max(60),
    host: z.string().trim().min(1).max(255),
    sshUser: z.string().trim().min(1).max(64),
    sshPort: z.number().int().min(1).max(65535).default(22),
    maxDevices: z.number().int().min(1).max(18).default(6),
    /** só no modo simulado: URL direta de um agente fake */
    directUrl: z.string().url().optional(),
    token: z.string().min(16).optional(),
  }),
  z.object({
    type: z.literal("update_machine"),
    id: z.string(),
    name: z.string().trim().min(1).max(60).optional(),
    host: z.string().trim().min(1).max(255).optional(),
    sshUser: z.string().trim().min(1).max(64).optional(),
    sshPort: z.number().int().min(1).max(65535).optional(),
    maxDevices: z.number().int().min(1).max(18).optional(),
  }),
  z.object({ type: z.literal("remove_machine"), id: z.string() }),
  z.object({ type: z.literal("set_machine_enabled"), id: z.string(), enabled: z.boolean() }),
  z.object({ type: z.literal("set_machine_run_robot"), id: z.string(), enabled: z.boolean() }),
  z.object({ type: z.literal("project_fetch"), project: ProjectSchema.optional() }),
  z.object({ type: z.literal("project_update"), branch: BranchNameSchema, project: ProjectSchema.optional() }),
  z.object({ type: z.literal("project_preview"), branch: BranchNameSchema, project: ProjectSchema.optional() }),
  z.object({ type: z.literal("test_machine"), id: z.string() }),
  z.object({ type: z.literal("deploy_machine"), id: z.string() }),
  z.object({ type: z.literal("rotate_machine_token"), id: z.string() }),
  z.object({ type: z.literal("restart_device"), serial: z.string() }),
  z.object({ type: z.literal("stop_device"), serial: z.string().min(1).max(100) }),
  z.object({ type: z.literal("start_device"), serial: z.string().min(1).max(100) }),
  z.object({ type: z.literal("set_physical"), serial: z.string().min(1).max(100), enabled: z.boolean() }),
  /** celular físico: apagar (on=false) ou acender (on=true) a tela; o aparelho continua ligado e no adb */
  z.object({ type: z.literal("screen_power"), serial: z.string().min(1).max(100), on: z.boolean() }),
  z.object({ type: z.literal("set_emulator_enabled"), serial: z.string().min(1).max(100), enabled: z.boolean() }),
  z.object({ type: z.literal("restart_appiums") }),
  z.object({ type: z.literal("delete_app"), appId: z.string() }),
  z.object({ type: z.literal("refresh_catalog"), project: ProjectSchema.optional() }),
])
export type Command = z.infer<typeof CommandSchema>
export type CommandType = Command["type"]

export const CommandEnvelopeSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  command: CommandSchema,
})
export type CommandEnvelope = z.infer<typeof CommandEnvelopeSchema>

export const CommandResultSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  processedAt: z.string(),
  command: CommandSchema,
  ok: z.boolean(),
  message: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
})
export type CommandResult = z.infer<typeof CommandResultSchema>

// --------------------------------------------------------------- result ---
export const RunResultSchema = z.object({
  status: AttemptStatusSchema,
  message: z.string().optional(),
  teardownMessage: z.string().optional(),
  elapsedMs: z.number().optional(),
  exitCode: z.number().nullable().optional(),
  screenshots: z.array(z.string()),
  hasOutputXml: z.boolean(),
  massa: z.array(MassaEntrySchema).optional(),
  cloudUrl: z.string().optional(),
  finishedAt: z.string().optional(), // término real da tentativa (usado ao recuperar após reinício)
})
export type RunResult = z.infer<typeof RunResultSchema>
