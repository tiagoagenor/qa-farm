"use client"

import { useMemo, useRef, useState } from "react"

import type { LiveBlock, LiveCrossing, LivePoint } from "@/core/live-compare"
import { cn } from "@/lib/utils"

// Gráfico do "Ao vivo × referência": falhas acumuladas de A (tracejada) e de B (sólida) nos MESMOS casos, em
// degraus (a contagem só muda quando um caso termina). A área entre as linhas fica vermelha onde B tem mais
// falhas e verde onde tem menos. Marcadores (◆ cruzamento, ◌ passou na repetição) são HTML por cima do SVG para
// não deformar com o preserveAspectRatio="none".

const W = 1000
const H = 300

/** teto "bonito" do eixo Y (1, 2, 5, 10, 20, 50…) */
export function niceMax(v: number): number {
  if (v <= 4) return Math.max(1, v)
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}

const STATUS_TEXT: Record<LivePoint["kind"], string> = {
  regressao: "começou a falhar",
  corrigido: "corrigido",
  continua_falhando: "falhou nas duas",
  continua_passando: "passou nas duas",
}

export function DuelChart({
  points,
  crossings,
  xMax,
  onOpen,
}: {
  points: LivePoint[]
  crossings: LiveCrossing[]
  /** fim do eixo X (casos pareáveis): fixo para o gráfico não "pular" a cada atualização */
  xMax: number
  onOpen?: (p: LivePoint) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const last = points[points.length - 1]
  const xm = Math.max(1, xMax, points.length)
  const ym = niceMax(Math.max(last?.a ?? 0, last?.b ?? 0, 1))
  const sx = (x: number) => (x / xm) * W
  const sy = (v: number) => H - (v / ym) * H
  const px = (x: number) => `${(x / xm) * 100}%`
  const py = (v: number) => `${100 - (v / ym) * 100}%`

  const { pathA, pathB, areas } = useMemo(() => {
    let pa = `M0,${H}`
    let pb = `M0,${H}`
    let prev = { x: 0, a: 0, b: 0 }
    const rects: Array<{ x: number; w: number; y: number; h: number; up: boolean }> = []
    for (const p of points) {
      // trecho [prev.x, p.x] com os valores de prev; no fim, sobe/desce para os de p
      if (prev.a !== prev.b)
        rects.push({
          x: sx(prev.x),
          w: sx(p.x) - sx(prev.x),
          y: sy(Math.max(prev.a, prev.b)),
          h: Math.abs(sy(prev.a) - sy(prev.b)),
          up: prev.b > prev.a,
        })
      pa += ` H${sx(p.x)} V${sy(p.a)}`
      pb += ` H${sx(p.x)} V${sy(p.b)}`
      prev = p
    }
    return { pathA: pa, pathB: pb, areas: rects }
    // sx/sy dependem de xm/ym
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, xm, ym])

  const ticks = Array.from(new Set([0, ym / 2, ym].map((v) => Math.round(v))))
  const hp = hover === null ? null : points[hover]

  function move(e: React.MouseEvent) {
    const r = box.current?.getBoundingClientRect()
    if (!r || !points.length) return
    const x = ((e.clientX - r.left) / r.width) * xm
    let i = points.findIndex((p) => p.x >= x)
    if (i < 0) i = points.length - 1
    setHover(i)
  }

  const summary = last
    ? `Nos mesmos ${last.x} casos: A ${last.a} falha(s), B ${last.b} falha(s) (${last.b - last.a >= 0 ? "+" : ""}${last.b - last.a}).`
    : "Sem casos em comum ainda."

  return (
    <div className="grid grid-cols-[2rem_1fr] gap-x-2" data-testid="duel-chart">
      <div className="text-muted-foreground relative text-right text-[10px] tabular-nums">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: py(t) }}>
            {t}
          </span>
        ))}
      </div>
      <div
        ref={box}
        className="relative h-[300px] cursor-crosshair"
        onMouseMove={move}
        onMouseLeave={() => setHover(null)}
        onClick={() => hp && onOpen?.(hp)}
        role="img"
        aria-label={summary}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          {ticks.map((t) => (
            <line
              key={t}
              x1={0}
              x2={W}
              y1={sy(t)}
              y2={sy(t)}
              className="stroke-border"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {areas.map((r, i) => (
            <rect
              key={i}
              x={r.x}
              y={r.y}
              width={Math.max(0, r.w)}
              height={r.h}
              className={r.up ? "fill-red-500/15" : "fill-emerald-500/15"}
            />
          ))}
          <path
            d={pathA}
            fill="none"
            strokeWidth={2}
            strokeDasharray="6 4"
            className="stroke-muted-foreground"
            vectorEffect="non-scaling-stroke"
            data-testid="duel-line-a"
          />
          <path
            d={pathB}
            fill="none"
            strokeWidth={2.5}
            className="stroke-red-500"
            vectorEffect="non-scaling-stroke"
            data-testid="duel-line-b"
          />
          {last && last.x < xm && (
            <line
              x1={sx(last.x)}
              x2={sx(last.x)}
              y1={0}
              y2={H}
              strokeDasharray="2 4"
              className="stroke-muted-foreground/60"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {points
          .filter((p) => p.flaky)
          .map((p) => (
            <span
              key={`f${p.x}`}
              className="bg-background pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-500"
              style={{ left: px(p.x), top: py(p.b) }}
              title={`Passou na repetição: ${p.name}`}
              data-testid="duel-flaky"
            />
          ))}
        {crossings.slice(-3).map((c) => {
          const p = points[c.x - 1]
          return (
            <span
              key={`c${c.x}`}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: px(c.x), top: py(p?.b ?? 0) }}
              data-testid="duel-crossing"
            >
              <span
                className={cn(
                  "block size-3 rotate-45 border-2",
                  c.dir === "b_above"
                    ? "border-red-500 bg-red-500/40"
                    : "border-emerald-500 bg-emerald-500/40",
                )}
              />
              <span className="bg-background/90 absolute top-3 left-1/2 -translate-x-1/2 rounded px-1 text-[10px] whitespace-nowrap">
                {c.dir === "b_above" ? "B passou A" : "B voltou abaixo de A"} · caso {c.x}
              </span>
            </span>
          )
        })}
        {hp && (
          <>
            <span
              className="bg-foreground/30 pointer-events-none absolute inset-y-0 w-px"
              style={{ left: px(hp.x) }}
            />
            <div
              className="bg-popover text-popover-foreground pointer-events-none absolute z-10 w-64 rounded-md border p-2 text-xs shadow-md"
              style={{ left: `min(calc(${px(hp.x)} + 8px), calc(100% - 16rem))`, top: 8 }}
              data-testid="duel-tooltip"
            >
              <p className="truncate font-medium">
                Caso {hp.x} · {hp.name}
              </p>
              <p className="text-muted-foreground truncate">{hp.folder}</p>
              <p className="mt-1 tabular-nums">
                A: {hp.a} falha(s) · B: {hp.b} ({hp.b - hp.a >= 0 ? "+" : ""}
                {hp.b - hp.a})
              </p>
              <p
                className={cn(
                  hp.kind === "regressao"
                    ? "text-red-600 dark:text-red-400"
                    : hp.kind === "corrigido"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground",
                )}
              >
                {STATUS_TEXT[hp.kind]}
                {hp.confirmed && " · confirmado em físico/BrowserStack"}
                {hp.flaky &&
                  ` · passou na repetição (${hp.flaky === "emulador" ? "instável no emulador" : "instável"})`}
              </p>
              {onOpen && <p className="text-muted-foreground mt-1">Clique para abrir o caso</p>}
            </div>
          </>
        )}
      </div>
      <span />
      <div className="text-muted-foreground mt-1 flex justify-between text-[10px] tabular-nums">
        <span>0</span>
        <span>casos concluídos nas duas filas (ordem em que B terminou)</span>
        <span>{xm}</span>
      </div>
    </div>
  )
}

/** Barras por bloco de 10 casos: ▲ começaram a falhar (vermelho), ▼ corrigidos (verde). Mesmo eixo X do gráfico. */
export function DivergingBars({ blocks, xMax }: { blocks: LiveBlock[]; xMax: number }) {
  const xm = Math.max(1, xMax, blocks[blocks.length - 1]?.to ?? 0)
  const m = Math.max(1, ...blocks.map((b) => Math.max(b.up, b.down)))
  return (
    <div className="grid grid-cols-[2rem_1fr] gap-x-2" data-testid="diverging-bars">
      <div className="text-muted-foreground flex flex-col justify-between py-1 text-right text-[10px]">
        <span>▲ {m}</span>
        <span>▼ {m}</span>
      </div>
      <div
        className="relative h-[120px]"
        role="img"
        aria-label={`Por bloco de 10 casos: ${blocks.map((b) => `${b.from}–${b.to}: ${b.up} começaram a falhar, ${b.down} corrigidos`).join("; ")}`}
      >
        <span className="bg-border absolute inset-x-0 top-1/2 h-px" />
        {blocks.map((b) => {
          const left = ((b.from - 1) / xm) * 100
          const width = ((b.to - b.from + 1) / xm) * 100
          return (
            <div
              key={b.from}
              className="absolute inset-y-0"
              style={{ left: `${left}%`, width: `${width}%` }}
              title={`Casos ${b.from}–${b.to}: ▲ ${b.up} · ▼ ${b.down}`}
            >
              {b.up > 0 && (
                <div
                  className="absolute inset-x-[12%] bottom-1/2 rounded-t-sm bg-red-500"
                  style={{ height: `${(b.up / m) * 50}%` }}
                  data-testid="bar-up"
                />
              )}
              {b.down > 0 && (
                <div
                  className="absolute inset-x-[12%] top-1/2 rounded-b-sm bg-emerald-500"
                  style={{ height: `${(b.down / m) * 50}%` }}
                  data-testid="bar-down"
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
