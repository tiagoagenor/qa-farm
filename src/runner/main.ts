import { loadConfig } from "@/core/config"
import { dataPaths } from "@/core/paths"
import { createAdapters } from "@/server/adapters"

import { acquireLock, releaseLock } from "./lock"
import { Runner } from "./runner"

const TICK_MS = 1000

async function main() {
  const cfg = loadConfig()
  const lock = dataPaths(cfg.dataDir).runnerLock
  if (!acquireLock(lock)) {
    console.log("[runner] outro runner já está ativo para esta pasta de dados; saindo")
    process.exit(0)
  }
  const runner = new Runner(cfg, createAdapters(cfg))
  await runner.init()

  let stopping = false
  const stop = async (sig: string) => {
    if (stopping) return
    stopping = true
    console.log(`[runner] recebido ${sig}, encerrando`)
    await runner.shutdown()
    releaseLock(lock)
    process.exit(0)
  }
  // promessa esquecida sem catch não pode derrubar o runner (mataria todos os casos rodando e deixaria túneis
  // ssh órfãos): registra e segue
  process.on("unhandledRejection", (e) => console.error("[runner] erro não tratado (seguindo):", e))
  process.on("SIGTERM", () => void stop("SIGTERM"))
  process.on("SIGINT", () => void stop("SIGINT"))

  for (;;) {
    if (stopping) return
    await runner.tick()
    await new Promise((r) => setTimeout(r, TICK_MS))
  }
}

void main()
