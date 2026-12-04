import { devicesState, listQueues, readMetrics, runnerStatus } from "@/server/web/data"
import { json, noStore } from "@/server/web/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const [runner, devices, queues, metrics] = await Promise.all([runnerStatus(), devicesState(), listQueues(), readMetrics()])
  const levels = metrics.machines.map((m) => (m.ageMs !== null && m.ageMs > 15_000 ? "warn" : m.health.level))
  const emulators = devices.devices.filter((d) => d.kind === "emulator")
  // menu: celulares de todos os tipos (emuladores, físicos ativados, BrowserStack); físico não ativado fica de fora
  const all = devices.devices.filter((d) => d.state !== "external")
  const active = all.filter((d) => d.enabled !== false && (d.state === "ready" || d.state === "busy"))
  return json(
    {
      runner: { alive: runner.alive, ageMs: runner.ageMs, fake: runner.state?.fake ?? false, catalogStatus: runner.state?.catalogStatus ?? "missing", catalogError: runner.state?.catalogError ?? null, farmJob: runner.state?.farmJob ?? null },
      devices: {
        total: devices.devices.length,
        emulators: emulators.length,
        ready: emulators.filter((d) => d.state === "ready").length,
        busy: emulators.filter((d) => d.state === "busy").length,
        desired: devices.desired,
        /** prontos ou rodando, com "Usar nos testes" ligado */
        active: active.length,
        /** todos os celulares da tela Celulares */
        all: all.length,
      },
      activeQueues: queues.filter((q) => q.status === "running" || q.status === "paused").length,
      health: levels.includes("crit") ? "crit" : levels.includes("warn") ? "warn" : "ok",
    },
    noStore,
  )
}
