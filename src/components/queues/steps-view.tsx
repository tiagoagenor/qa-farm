"use client"

import { Check, ChevronLeft, ChevronRight, ExternalLink, ImageOff, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { type GiatStep, STEP_SHOTS_DIR, stepShotsExpired } from "@/core/giat-steps"
import { runFileUrl } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Passos do giat.json de uma tentativa (carregados pelo ItemSheet). */
export function StepsView({
  dir,
  steps,
  endedAt,
  title,
}: {
  dir: string
  steps: GiatStep[]
  endedAt?: string
  title: string
}) {
  const withShots = steps.some((s) => s.shot)
  const [onlyShots, setOnlyShots] = useState(withShots)
  const [open, setOpen] = useState<number | null>(null) // índice em `shots`
  const failRef = useRef<HTMLLIElement>(null)
  const expired = stepShotsExpired(endedAt, Date.now())
  const failed = steps.find((s) => s.ok === false)
  const shown = onlyShots ? steps.filter((s) => s.shot || s.ok === false) : steps
  const shots = useMemo(() => steps.filter((s) => s.shot), [steps])
  const current = open === null ? null : shots[open]
  const go = (d: number) => setOpen((i) => (i === null ? i : (i + d + shots.length) % shots.length))
  const stepsDir = `${dir}/${STEP_SHOTS_DIR}`

  useEffect(() => {
    setOnlyShots(withShots)
  }, [withShots])
  useEffect(() => {
    if (open === null || shots.length < 2) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1)
      if (e.key === "ArrowLeft") go(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shots.length])

  if (!steps.length)
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">Esta tentativa não registrou passos.</p>
    )

  return (
    <div className="grid gap-2" data-testid="steps-view">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {failed && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => failRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })}
            data-testid="steps-goto-fail"
          >
            Ir para a falha (passo {failed.n})
          </Button>
        )}
        {withShots && (
          <label className="flex items-center gap-2">
            <Switch checked={onlyShots} onCheckedChange={setOnlyShots} data-testid="steps-only-shots" />
            Só ações com print
          </label>
        )}
        <span className="text-muted-foreground ml-auto text-xs">
          {shown.length} de {steps.length} passo(s)
        </span>
      </div>
      {!withShots && (
        <p className="text-muted-foreground text-xs">
          Sem prints por passo: crie a fila com Prints = “Todos os passos” para ver a tela depois de cada
          ação.
        </p>
      )}
      {withShots && expired && (
        <p className="text-muted-foreground flex items-center gap-1 text-xs">
          <ImageOff className="size-3.5" /> Prints dos passos apagados (ficam 7 dias).
        </p>
      )}
      <ol className="grid gap-1">
        {shown.map((s) => (
          <li
            key={s.n}
            ref={s === failed ? failRef : undefined}
            className={cn(
              "flex items-start gap-3 rounded-md border p-2",
              s.ok === false && "border-red-500/40 bg-red-500/5",
            )}
            data-testid="step-row"
            data-ok={s.ok === undefined ? "" : String(s.ok)}
          >
            <span className="text-muted-foreground w-8 shrink-0 pt-0.5 text-right font-mono text-xs">
              {s.n}
            </span>
            <span className="pt-0.5">
              {s.ok === false ? (
                <X className="size-4 text-red-600" />
              ) : s.ok ? (
                <Check className="size-4 text-emerald-600" />
              ) : (
                <span className="text-muted-foreground text-xs">…</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-xs break-words">{s.source || s.method}</p>
              <p className="text-muted-foreground text-[11px]">
                {s.file ? `${s.file}:${s.line ?? "?"}` : `linha ${s.line ?? "?"}`}
                {s.ms !== undefined &&
                  ` · ${s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1).replace(".", ",")} s`}`}
              </p>
              {s.error && (
                <p className="mt-1 font-mono text-[11px] break-words text-red-700 dark:text-red-400">
                  {s.error}
                </p>
              )}
            </div>
            {s.shot && !expired && (
              <button
                type="button"
                className="shrink-0 cursor-zoom-in rounded focus-visible:ring-2 focus-visible:outline-none"
                onClick={() => setOpen(shots.indexOf(s))}
                data-testid="step-thumb"
                title={`Passo ${s.n}`}
              >
                <img
                  src={runFileUrl(stepsDir, s.shot)}
                  alt={`Tela depois do passo ${s.n}`}
                  loading="lazy"
                  className="h-24 w-auto rounded border object-contain"
                />
              </button>
            )}
          </li>
        ))}
      </ol>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-3xl" data-testid="step-shot-dialog">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">
              Passo {current?.n} · {title}
            </DialogTitle>
            <DialogDescription className="truncate font-mono text-xs">
              {current?.source || current?.method}
            </DialogDescription>
          </DialogHeader>
          {current?.shot && (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => go(-1)}
                disabled={shots.length < 2}
                aria-label="Passo anterior"
              >
                <ChevronLeft />
              </Button>
              <img
                src={runFileUrl(stepsDir, current.shot)}
                alt={`Tela depois do passo ${current.n}`}
                className="max-h-[70vh] min-w-0 flex-1 object-contain"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => go(1)}
                disabled={shots.length < 2}
                aria-label="Próximo passo"
              >
                <ChevronRight />
              </Button>
            </div>
          )}
          {current?.shot && (
            <Button variant="outline" size="sm" asChild className="justify-self-start">
              <a href={runFileUrl(stepsDir, current.shot)} target="_blank" rel="noreferrer">
                Abrir em nova aba <ExternalLink />
              </a>
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
