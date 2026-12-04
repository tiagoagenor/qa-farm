import { isSafeId } from "@/core/ids"
import { buildLiveCompare, suggestBaseline } from "@/core/live-compare"
import { listQueues, readQueue } from "@/server/web/data"
import { error, json, noStore } from "@/server/web/http"
import { readReport } from "@/server/web/report"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * "Ao vivo × referência" da fila [id] (B). Referência = ?a= ou a escolhida na fila. Sem referência, devolve só a
 * sugestão (mesmo projeto e ambiente, mais casos em comum). Mensagens já sem segredos (vêm do relatório).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isSafeId(id)) return error("Fila não encontrada", 404)
  const qb = await readQueue(id)
  if (!qb) return error("Fila não encontrada", 404)
  const asked = new URL(req.url).searchParams.get("a")
  const a = asked ?? qb.baselineId ?? null
  if (a && !isSafeId(a)) return error("Fila de referência inválida", 400)

  if (!a || a === id) {
    const all = await listQueues()
    const view = (q: (typeof all)[number]) => ({ ...q, testIds: q.items.map((i) => i.testId) })
    const s = suggestBaseline(view(qb), all.map(view))
    const mine = new Set(qb.items.map((i) => i.testId))
    return json(
      {
        baselineId: null,
        suggestion: s
          ? {
              id: s.id,
              name: s.name,
              createdAt: s.createdAt,
              common: s.testIds.filter((t) => mine.has(t)).length,
            }
          : null,
      },
      noStore,
    )
  }
  const [ra, rb] = await Promise.all([readReport(a), readReport(id)])
  if (!rb) return error("Fila não encontrada", 404)
  if (!ra) return error("Fila de referência não encontrada (pode ter sido apagada)", 404)
  return json({ baselineId: a, model: buildLiveCompare(ra, rb) }, noStore)
}
