import "server-only"

import { buildReport, queueSecrets, type ReportModel } from "@/core/report"
import { readJson } from "@/core/store"
import { AppMetaSchema } from "@/core/types"
import { giatSecrets } from "@/server/project-git"

import { ctx } from "./context"
import { readQueue } from "./data"

/** Relatório da fila já sem segredos (massa, chave do BrowserStack, .env do GI-App-Test). */
export async function readReport(id: string): Promise<ReportModel | null> {
  const { cfg, p } = ctx()
  const q = await readQueue(id)
  if (!q) return null
  const [app, extra] = await Promise.all([
    readJson(p.appMeta(q.appId), AppMetaSchema.nullable(), null),
    giatSecrets(cfg).catch(() => [] as string[]),
  ])
  return buildReport(q, app, { secrets: queueSecrets(q, extra) })
}
