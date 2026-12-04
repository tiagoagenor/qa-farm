// Leitura de Info.plist (XML ou binário "bplist00") para o .ipa enviado no painel. Função pura: só o que a
// fazenda precisa (strings, números, booleanos, listas e dicionários), sem dependência externa.

export type PlistValue = string | number | boolean | null | PlistValue[] | { [k: string]: PlistValue }

const MAX_DEPTH = 32

export function parsePlist(buf: Buffer): PlistValue {
  if (buf.subarray(0, 8).toString("latin1") === "bplist00") return parseBinary(buf)
  return parseXml(buf.toString("utf8"))
}

// ------------------------------------------------------------------- XML ---
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
      : (ENTITIES[e] ?? all),
  )

function parseXml(text: string): PlistValue {
  // [tudo, "/" de fechamento, tag, "/" de auto-fechada, texto até a próxima tag] (<?xml?>, <!DOCTYPE> e comentários ficam de fora)
  const tokens = [...text.matchAll(/<(\/?)(\w+)(?:\s[^>]*?)?(\/?)>([^<]*)/g)]
  let i = tokens.findIndex((t) => t[2] === "plist" && !t[1])
  if (i < 0) throw new Error("Info.plist inválido")
  i++
  const value = (depth: number): PlistValue => {
    if (depth > MAX_DEPTH) throw new Error("Info.plist muito aninhado")
    const t = tokens[i++]
    if (!t || t[1]) throw new Error("Info.plist inválido")
    const [, , tag, selfClose, rest] = t
    if (selfClose) {
      if (tag === "true") return true
      if (tag === "false") return false
      if (tag === "dict") return {}
      if (tag === "array") return []
      if (tag === "string") return ""
      return null
    }
    if (tag === "dict" || tag === "array") {
      const out: PlistValue[] = []
      const obj: Record<string, PlistValue> = {}
      for (;;) {
        const n = tokens[i]
        if (!n) throw new Error("Info.plist inválido")
        if (n[1] && n[2] === tag) {
          i++
          break
        }
        if (tag === "dict") {
          if (n[2] !== "key") throw new Error("Info.plist inválido")
          i += 2 // <key>texto</key>
          obj[decode(n[4])] = value(depth + 1)
        } else out.push(value(depth + 1))
      }
      return tag === "dict" ? obj : out
    }
    i++ // fecha a tag simples
    if (tag === "string" || tag === "date" || tag === "data") return decode(rest)
    if (tag === "integer" || tag === "real") return Number(rest.trim())
    return null
  }
  return value(0)
}

// --------------------------------------------------------------- binário ---
function parseBinary(buf: Buffer): PlistValue {
  if (buf.length < 40) throw new Error("Info.plist inválido")
  const t = buf.length - 32
  const offSize = buf[t + 6]
  const refSize = buf[t + 7]
  const numObjects = Number(buf.readBigUInt64BE(t + 8))
  const top = Number(buf.readBigUInt64BE(t + 16))
  const tableAt = Number(buf.readBigUInt64BE(t + 24))
  if (!offSize || !refSize || numObjects > 1_000_000 || tableAt + numObjects * offSize > t)
    throw new Error("Info.plist inválido")
  const uint = (at: number, size: number) => {
    let v = 0
    for (let k = 0; k < size; k++) v = v * 256 + buf[at + k]
    return v
  }
  const offsetOf = (ref: number) => {
    if (ref >= numObjects) throw new Error("Info.plist inválido")
    return uint(tableAt + ref * offSize, offSize)
  }
  /** tamanho no nibble baixo; 0xF = inteiro logo depois */
  const lengthAt = (at: number): [number, number] => {
    const low = buf[at] & 0x0f
    if (low !== 0x0f) return [low, at + 1]
    const size = 1 << (buf[at + 1] & 0x0f)
    return [uint(at + 2, size), at + 2 + size]
  }
  const obj = (ref: number, depth: number): PlistValue => {
    if (depth > MAX_DEPTH) throw new Error("Info.plist muito aninhado")
    const at = offsetOf(ref)
    const marker = buf[at]
    const high = marker >> 4
    switch (high) {
      case 0x0:
        return marker === 0x09 ? true : marker === 0x08 ? false : null
      case 0x1: {
        const size = 1 << (marker & 0x0f)
        return size === 8 ? Number(buf.readBigInt64BE(at + 1)) : uint(at + 1, size)
      }
      case 0x2:
        return (marker & 0x0f) === 3 ? buf.readDoubleBE(at + 1) : buf.readFloatBE(at + 1)
      case 0x3:
        return new Date((buf.readDoubleBE(at + 1) + 978307200) * 1000).toISOString()
      case 0x4: {
        const [len, start] = lengthAt(at)
        return buf.subarray(start, start + len).toString("base64")
      }
      case 0x5: {
        const [len, start] = lengthAt(at)
        return buf.subarray(start, start + len).toString("latin1")
      }
      case 0x6: {
        const [len, start] = lengthAt(at)
        const b = Buffer.from(buf.subarray(start, start + len * 2))
        return b.swap16().toString("utf16le")
      }
      case 0xa: {
        const [len, start] = lengthAt(at)
        return Array.from({ length: len }, (_, k) => obj(uint(start + k * refSize, refSize), depth + 1))
      }
      case 0xd: {
        const [len, start] = lengthAt(at)
        const out: Record<string, PlistValue> = {}
        for (let k = 0; k < len; k++) {
          const key = obj(uint(start + k * refSize, refSize), depth + 1)
          out[String(key)] = obj(uint(start + (len + k) * refSize, refSize), depth + 1)
        }
        return out
      }
      default:
        return null
    }
  }
  return obj(top, 0)
}

// ------------------------------------------------------------------- IPA ---
export interface IpaInfo {
  bundleId: string
  versionName: string
  versionCode: number
  minOs: string
  name: string
  platforms: string[]
}

/** Campos do Info.plist do app; null se não for o Info.plist de um app iOS. */
export function ipaInfo(plist: PlistValue): IpaInfo | null {
  if (!plist || typeof plist !== "object" || Array.isArray(plist)) return null
  const str = (k: string) => (typeof plist[k] === "string" ? (plist[k] as string).trim() : "")
  const bundleId = str("CFBundleIdentifier")
  if (!bundleId) return null
  const build = str("CFBundleVersion")
  const short = str("CFBundleShortVersionString")
  // CFBundleVersion pode ser "245" ou "1.2.3": versionCode é o número inteiro (ou a última parte)
  const versionCode = /^\d+$/.test(build) ? Number(build) : Number(build.split(".").pop()) || 0
  const platforms = Array.isArray(plist.CFBundleSupportedPlatforms)
    ? plist.CFBundleSupportedPlatforms.filter((x): x is string => typeof x === "string")
    : []
  return {
    bundleId,
    versionName: short || build || "?",
    versionCode: Math.min(versionCode, 2_147_483_647),
    minOs: str("MinimumOSVersion"),
    name: str("CFBundleDisplayName") || str("CFBundleName"),
    platforms,
  }
}

/** Motivos para recusar o .ipa no BrowserStack (lista vazia = aceito). */
export function ipaProblems(info: IpaInfo): string[] {
  const problems: string[] = []
  if (info.platforms.includes("iPhoneSimulator") && !info.platforms.includes("iPhoneOS"))
    problems.push("Este .ipa é build de simulador; o BrowserStack precisa de build para aparelho (iPhoneOS)")
  return problems
}
