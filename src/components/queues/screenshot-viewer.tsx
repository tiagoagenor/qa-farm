"use client"

import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { runFileUrl } from "@/lib/format"

/**
 * Miniaturas dos prints de uma tentativa: o clique abre o print grande num modal dentro do painel (com
 * anterior/próximo pelas setas do teclado), em vez de uma aba nova.
 */
export function ScreenshotViewer({
  dir,
  files,
  title,
  thumbClassName,
  limit,
}: {
  dir: string
  files: string[]
  title?: string
  /** classe da miniatura (tamanho) */
  thumbClassName: string
  /** quantas miniaturas mostrar (o modal navega por todas) */
  limit?: number
}) {
  const [open, setOpen] = useState<number | null>(null)
  const total = files.length
  const go = (d: number) => setOpen((i) => (i === null ? i : (i + d + total) % total))

  useEffect(() => {
    if (open === null || total < 2) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1)
      if (e.key === "ArrowLeft") go(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, total])

  if (!total) return null
  const shown = limit ? files.slice(0, limit) : files
  const current = open === null ? null : files[open]

  return (
    <>
      {shown.map((f, i) => (
        <button
          key={f}
          type="button"
          title={f}
          onClick={(e) => {
            e.stopPropagation()
            setOpen(i)
          }}
          className="cursor-zoom-in rounded focus-visible:ring-2 focus-visible:outline-none"
          data-testid="screenshot-thumb"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={runFileUrl(dir, f)} alt={f} className={thumbClassName} loading="lazy" />
        </button>
      ))}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          className="flex max-h-[95vh] w-auto max-w-[95vw] flex-col gap-3 sm:max-w-[95vw]"
          onClick={(e) => e.stopPropagation()}
          data-testid="screenshot-modal"
        >
          <DialogHeader>
            <DialogTitle className="pr-6 text-sm">{title ?? "Print"}</DialogTitle>
            <DialogDescription className="font-mono text-xs break-all">
              {current}
              {total > 1 && open !== null && ` · ${open + 1} de ${total}`}
            </DialogDescription>
          </DialogHeader>
          {current && (
            <div className="relative flex min-h-0 items-center justify-center">
              {total > 1 && (
                <Button variant="outline" size="icon" className="absolute left-0 z-10" onClick={() => go(-1)} aria-label="Print anterior">
                  <ChevronLeft />
                </Button>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={runFileUrl(dir, current)}
                alt={current}
                className="max-h-[80vh] max-w-full rounded border object-contain"
                data-testid="screenshot-full"
              />
              {total > 1 && (
                <Button variant="outline" size="icon" className="absolute right-0 z-10" onClick={() => go(1)} aria-label="Próximo print">
                  <ChevronRight />
                </Button>
              )}
            </div>
          )}
          {current && (
            <a
              href={runFileUrl(dir, current)}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground inline-flex items-center gap-1 self-end text-xs underline-offset-2 hover:underline"
            >
              Abrir em nova aba <ExternalLink className="size-3" />
            </a>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
