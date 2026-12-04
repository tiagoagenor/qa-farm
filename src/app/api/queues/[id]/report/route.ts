import { attemptsCsv, casesCsv, reportFileName, reportMarkdown } from "@/core/report"
import { isSafeId } from "@/core/ids"
import { error, json, noStore } from "@/server/web/http"
import { readReport } from "@/server/web/report"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function download(body: string, type: string, filename: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

/** ?format= (vazio = modelo para a tela) | json | csv | csv-tentativas | md */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isSafeId(id)) return error("Fila não encontrada", 404)
  const r = await readReport(id)
  if (!r) return error("Fila não encontrada", 404)
  switch (new URL(req.url).searchParams.get("format")) {
    case null:
    case "":
      return json(r, noStore)
    case "json":
      return download(`${JSON.stringify(r, null, 2)}\n`, "application/json; charset=utf-8", reportFileName(r, "json"))
    case "csv":
      return download(casesCsv(r), "text/csv; charset=utf-8", reportFileName(r, "csv"))
    case "csv-tentativas":
      return download(attemptsCsv(r), "text/csv; charset=utf-8", reportFileName(r, "tentativas.csv"))
    case "md":
      return download(reportMarkdown(r), "text/markdown; charset=utf-8", reportFileName(r, "md"))
    default:
      return error("Formato inválido (json, csv, csv-tentativas, md)", 400)
  }
}
