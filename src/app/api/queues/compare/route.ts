import { compareCsv, compareReports } from "@/core/compare"
import { isSafeId } from "@/core/ids"
import { error, json, noStore } from "@/server/web/http"
import { readReport } from "@/server/web/report"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** ?a=<fila antes>&b=<fila depois>[&format=csv] — compara caso a caso (mensagens já sem segredos). */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams
  const a = sp.get("a") ?? ""
  const b = sp.get("b") ?? ""
  if (!isSafeId(a) || !isSafeId(b)) return error("Escolha as duas filas", 400)
  if (a === b) return error("Escolha duas filas diferentes", 400)
  const [ra, rb] = await Promise.all([readReport(a), readReport(b)])
  if (!ra || !rb) return error("Fila não encontrada", 404)
  const cmp = compareReports(ra, rb)
  if (sp.get("format") === "csv") {
    const name = `qafarm-comparacao-${a.slice(6, 14)}-x-${b.slice(6, 14)}.csv`
    return new Response(compareCsv(cmp), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }
  return json(cmp, noStore)
}
