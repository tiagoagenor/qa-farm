import { z } from "zod"

// Perfil dos emuladores de uma máquina: memória do Android e tela. Vale para todo emulador que a fazenda
// liga ou religa naquela máquina; os que já estão ligados só mudam ao reiniciar.

export const EmulatorProfileSchema = z.object({
  /** memória do Android (hw.ramSize); no servidor cada emulador usa isso + ~1,9 GB */
  ramMb: z.number().int().min(1536).max(8192),
  lcdWidth: z.number().int().min(480).max(1600),
  lcdHeight: z.number().int().min(800).max(3200),
  lcdDensity: z.number().int().min(160).max(640),
})
export type EmulatorProfile = z.infer<typeof EmulatorProfileSchema>

/** O que a fazenda sempre usou (720x1600 @ 320 dpi e 2 GB: leve e com o botão de login visível). */
export const DEFAULT_EMULATOR_PROFILE: EmulatorProfile = { ramMb: 2048, lcdWidth: 720, lcdHeight: 1600, lcdDensity: 320 }

/** Memória extra do emulador no servidor além da do Android (renderizador de tela + buffers). */
export const EMULATOR_HOST_OVERHEAD_MB = 1900

export const EmulatorProfilesSchema = z.object({ profiles: z.record(z.string(), EmulatorProfileSchema).default({}) })

export const SCREEN_PRESETS: Array<{ label: string; lcdWidth: number; lcdHeight: number; lcdDensity: number }> = [
  { label: "720 × 1600 · 320 dpi (padrão da fazenda)", lcdWidth: 720, lcdHeight: 1600, lcdDensity: 320 },
  { label: "1080 × 2400 · 420 dpi (Galaxy S22, Pixel 7)", lcdWidth: 1080, lcdHeight: 2400, lcdDensity: 420 },
  { label: "1080 × 2340 · 400 dpi (Galaxy A54, Moto G)", lcdWidth: 1080, lcdHeight: 2340, lcdDensity: 400 },
  { label: "720 × 1520 · 280 dpi (aparelho de entrada)", lcdWidth: 720, lcdHeight: 1520, lcdDensity: 280 },
  { label: "1440 × 3120 · 560 dpi (topo de linha)", lcdWidth: 1440, lcdHeight: 3120, lcdDensity: 560 },
]
export const RAM_PRESETS_MB = [2048, 3072, 4096, 6144]

export const profileLabel = (p: EmulatorProfile) => `${p.lcdWidth}×${p.lcdHeight} · ${p.lcdDensity} dpi · ${p.ramMb / 1024} GB`
