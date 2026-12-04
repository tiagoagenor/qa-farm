"use client"

/**
 * Celular em miniatura na proporção da tela escolhida. Os elementos (barra de status, título, campos e botão)
 * têm o tamanho em dp de um app comum, então a densidade muda o quanto cabe na tela, como no aparelho.
 */
export function PhonePreview({ width, height, density }: { width: number; height: number; density: number }) {
  const ok = width > 0 && height > 0 && density > 0
  const H = 260
  const ratio = ok ? width / height : 9 / 20
  const W = Math.round(H * ratio)
  const scale = ok ? H / height : 0
  const dp = (n: number) => Math.max(1, n * (density / 160) * scale) // dp → px da miniatura
  const wDp = ok ? Math.round((width * 160) / density) : 0
  const hDp = ok ? Math.round((height * 160) / density) : 0

  return (
    <div className="flex flex-col items-center gap-2" data-testid="phone-preview" aria-hidden={!ok}>
      <div
        className="border-foreground/70 bg-background relative overflow-hidden rounded-[18px] border-[3px] shadow-sm"
        style={{ width: W + 6, height: H + 6 }}
        role="img"
        aria-label={
          ok
            ? `Prévia de uma tela ${width} por ${height} pixels, ${wDp} por ${hDp} dp`
            : "Prévia indisponível"
        }
      >
        {ok && (
          <div className="flex h-full flex-col" style={{ padding: dp(16) }}>
            <div
              className="text-muted-foreground flex items-center justify-between"
              style={{ height: dp(24), fontSize: dp(11) }}
            >
              <span>9:41</span>
              <span className="bg-foreground/70 rounded-full" style={{ width: dp(8), height: dp(8) }} />
            </div>
            <div
              className="bg-foreground/80 rounded"
              style={{ height: dp(22), width: "60%", marginTop: dp(24) }}
            />
            <div
              className="bg-muted-foreground/40 rounded"
              style={{ height: dp(12), width: "85%", marginTop: dp(10) }}
            />
            <div
              className="border-muted-foreground/40 rounded border"
              style={{ height: dp(48), marginTop: dp(28) }}
            />
            <div
              className="border-muted-foreground/40 rounded border"
              style={{ height: dp(48), marginTop: dp(12) }}
            />
            <div className="flex-1" />
            <div className="bg-primary rounded" style={{ height: dp(48) }} />
            <div
              className="bg-foreground/40 mx-auto rounded-full"
              style={{ height: dp(4), width: "35%", marginTop: dp(12) }}
            />
          </div>
        )}
      </div>
      <div className="text-muted-foreground text-center text-xs leading-tight">
        {ok ? (
          <>
            <p className="text-foreground font-medium tabular-nums">
              {width} × {height} px
            </p>
            <p className="tabular-nums">
              ≈ {wDp} × {hDp} dp · proporção {simplifiedRatio(width, height)}
            </p>
            <p>campos e botão com 48 dp, como num app comum</p>
          </>
        ) : (
          <p>Preencha largura, altura e densidade</p>
        )}
      </div>
    </div>
  )
}

/** 720×1600 → "9:20"; aproxima para a proporção comum mais próxima quando não divide exato */
function simplifiedRatio(w: number, h: number): string {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const g = gcd(w, h)
  const [a, b] = [w / g, h / g]
  if (a <= 30 && b <= 60) return `${a}:${b}`
  return `≈ 9:${Math.round((h / w) * 9 * 10) / 10}`.replace(".", ",")
}
