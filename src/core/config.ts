import os from "node:os"
import path from "node:path"

import { type ThrottleConfig, throttleConfigFromEnv } from "./cpu-throttle"
import { type HealthConfig, healthConfigFromEnv } from "./health"

export interface Config {
  repoRoot: string
  dataDir: string
  fake: boolean
  fakeScenario?: string
  fakeSpeed: number
  fakeIoDelayMs: number
  /** usuário do painel (QAFARM_USER; padrão "admin") */
  user: string
  password: string
  secret: string
  robotProject: string
  robotBin: string
  pythonBin: string
  aapt2: string
  appiumBin: string
  adbBin: string
  farmHome: string
  sdkRoot: string
  javaHome: string
  appiumBasePort: number
  devicesPerAppium: number
  maxDevices: number
  /**
   * Freio de emergência: não começa caso novo com menos que isso de memória livre (MB).
   * A memória do emulador já está reservada por ele estar ligado; o caso em si (Robot + sessão Appium) custa pouco.
   */
  minFreeMemMb: number
  /** Memória que cada caso novo acrescenta enquanto roda (Robot + sessão Appium), descontada ao começar vários de uma vez. */
  caseMemMb: number
  /** memória do MESTRE usada pelo processo robot de um caso em celular remoto */
  robotMemMb: number
  /** BrowserStack App Automate (credenciais só no .env do painel) */
  bsUser: string
  bsKey: string
  bsApiUrl: string
  bsHubUrl: string
  /** vagas da conta que a fazenda deixa livres (o time usa a mesma conta; evita cair na fila do BrowserStack) */
  bsReserve: number
  /** arquivo de esperas do projeto Robot (relativo à raiz do projeto), multiplicado pelo "Esperas ×N" da fila */
  robotTimeoutFile: string
  /** worker sem resposta há mais que isso = offline: casos dele viram erro de infra e voltam para a fila */
  remoteOfflineMs: number
  installConcurrency: number
  /** nome desta máquina no painel (a mestre) */
  machineId: string
  /** intervalo de leitura da saúde da máquina (ms) */
  metricsIntervalMs: number
  health: HealthConfig
  /** limite gradual de casos por CPU no mestre */
  throttle: ThrottleConfig
  /** projeto GI-App-Test (QA_Automacao_TESTE); o recurso só aparece se existir run.mjs nele */
  giatDir: string
  /** GI-Mock no mestre (ambiente MOCK do GI-App-Test): porta no host; 0 = sem GI-Mock */
  gimockPort: number
  /** porta que o app do flavor de mock chama no celular (localhost:<porta>) */
  gimockDevicePort: number
  /** versão do Appium pedida ao BrowserStack nos casos do GI-App-Test (o padrão de lá não tem mobile: terminateApp) */
  bsAppiumVersion: string
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && v !== undefined && v !== "" ? n : fallback
}

/** Lê a configuração do ambiente (process.env). Sem efeitos colaterais. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const home = env.HOME ?? os.homedir()
  const repoRoot = env.QAFARM_REPO_ROOT ?? process.cwd()
  const sdkRoot = env.ANDROID_SDK_ROOT ?? path.join(home, "android-sdk")
  const robotProject = env.QAFARM_ROBOT_PROJECT ?? path.join(home, "www/QA_Automacao_APP")
  const dataDir = path.resolve(repoRoot, env.QAFARM_DATA_DIR ?? path.join(home, "qa-farm-data"))
  return {
    repoRoot,
    dataDir,
    fake: env.QAFARM_FAKE === "1",
    fakeScenario: env.QAFARM_FAKE_SCENARIO,
    fakeSpeed: num(env.QAFARM_FAKE_SPEED, 1),
    fakeIoDelayMs: num(env.QAFARM_FAKE_IO_DELAY_MS, 0),
    user: env.QAFARM_USER?.trim() || "admin",
    password: env.QAFARM_PASSWORD ?? "",
    secret: env.QAFARM_SECRET ?? "",
    robotProject,
    robotBin: env.QAFARM_ROBOT_BIN ?? path.join(robotProject, ".venv/bin/robot"),
    pythonBin: env.QAFARM_PYTHON_BIN ?? path.join(robotProject, ".venv/bin/python"),
    aapt2: env.QAFARM_AAPT2 ?? path.join(sdkRoot, "build-tools/37.0.0/aapt2"),
    appiumBin: env.QAFARM_APPIUM_BIN ?? path.join(home, "node/bin/appium"),
    adbBin: env.QAFARM_ADB_BIN ?? path.join(sdkRoot, "platform-tools/adb"),
    farmHome: env.QAFARM_FARM_HOME ?? path.join(home, "android-farm"),
    sdkRoot,
    javaHome: env.JAVA_HOME ?? path.join(home, "jdk"),
    appiumBasePort: num(env.QAFARM_APPIUM_BASE_PORT, 4800),
    devicesPerAppium: Math.max(1, num(env.QAFARM_DEVICES_PER_APPIUM, 5)),
    maxDevices: num(env.QAFARM_MAX_DEVICES, 18),
    minFreeMemMb: num(env.QAFARM_MIN_FREE_MEM_MB, 1500),
    caseMemMb: num(env.QAFARM_CASE_MEM_MB, 150),
    robotMemMb: num(env.QAFARM_ROBOT_MEM_MB, 120),
    robotTimeoutFile: env.QAFARM_ROBOT_TIMEOUT_FILE ?? "testsData/timeoutVariables.py",
    bsUser: env.QAFARM_BS_USER ?? "",
    bsKey: env.QAFARM_BS_KEY ?? "",
    bsApiUrl: env.QAFARM_BS_API_URL ?? "https://api-cloud.browserstack.com",
    bsHubUrl: env.QAFARM_BS_HUB_URL ?? "https://hub.browserstack.com/wd/hub",
    bsReserve: num(env.QAFARM_BS_RESERVE, 1),
    remoteOfflineMs: num(env.QAFARM_REMOTE_OFFLINE_MS, 15_000),
    // troca de versão do APK: instala em até 5 celulares ao mesmo tempo (cada emulador usa os próprios núcleos)
    installConcurrency: num(env.QAFARM_INSTALL_CONCURRENCY, 5),
    machineId: env.QAFARM_MACHINE_ID || os.hostname().split(".")[0] || "server01",
    metricsIntervalMs: num(env.QAFARM_METRICS_INTERVAL_MS, 2000),
    health: { ...healthConfigFromEnv(env), memCritMb: num(env.QAFARM_MIN_FREE_MEM_MB, 1500) },
    throttle: throttleConfigFromEnv(env),
    giatDir: env.QAFARM_GIAT_DIR ?? path.join(home, "www/QA_Automacao_TESTE"),
    gimockPort: num(env.QAFARM_GIMOCK_PORT, 0),
    gimockDevicePort: num(env.QAFARM_GIMOCK_DEVICE_PORT, 3000),
    bsAppiumVersion: env.QAFARM_BS_APPIUM_VERSION ?? "2.6.0",
  }
}
