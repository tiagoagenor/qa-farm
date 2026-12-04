import fsp from "node:fs/promises"
import { inflateRawSync } from "node:zlib"

import { type IpaInfo, ipaInfo, parsePlist } from "@/core/parsers/plist"

// .ipa é um zip com Payload/<App>.app/Info.plist. Lê só o diretório central e esse arquivo (o .ipa pode ter
// centenas de MB): nada de descompactar tudo.

const MAX_PLIST = 4 * 1024 * 1024
const INFO_PLIST = /^Payload\/[^/]+\.app\/Info\.plist$/

async function readAt(fh: fsp.FileHandle, pos: number, len: number): Promise<Buffer> {
  const buf = Buffer.alloc(len)
  const { bytesRead } = await fh.read(buf, 0, len, pos)
  return buf.subarray(0, bytesRead)
}

/** Info.plist do app dentro do .ipa; null se não for um .ipa. */
export async function readIpaInfoPlist(file: string): Promise<Buffer | null> {
  const fh = await fsp.open(file, "r")
  try {
    const { size } = await fh.stat()
    if (size < 22) return null
    const tailLen = Math.min(size, 65_557)
    const tail = await readAt(fh, size - tailLen, tailLen)
    let eocd = -1
    for (let k = tail.length - 22; k >= 0; k--)
      if (tail.readUInt32LE(k) === 0x06054b50) {
        eocd = k
        break
      }
    if (eocd < 0) return null
    let entries = tail.readUInt16LE(eocd + 10)
    let cdSize = tail.readUInt32LE(eocd + 12)
    let cdOffset = tail.readUInt32LE(eocd + 16)
    if (cdOffset === 0xffffffff || entries === 0xffff) {
      // ZIP64: o localizador fica 20 bytes antes do fim de diretório
      const loc = eocd - 20
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) return null
      const rec = await readAt(fh, Number(tail.readBigUInt64LE(loc + 8)), 56)
      if (rec.length < 56 || rec.readUInt32LE(0) !== 0x06064b50) return null
      entries = Number(rec.readBigUInt64LE(32))
      cdSize = Number(rec.readBigUInt64LE(40))
      cdOffset = Number(rec.readBigUInt64LE(48))
    }
    if (cdSize > 64 * 1024 * 1024 || cdOffset + cdSize > size) return null
    const cd = await readAt(fh, cdOffset, cdSize)
    let p = 0
    for (let n = 0; n < entries && p + 46 <= cd.length; n++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) return null
      const method = cd.readUInt16LE(p + 10)
      let comp = cd.readUInt32LE(p + 20)
      let plain = cd.readUInt32LE(p + 24)
      const nameLen = cd.readUInt16LE(p + 28)
      const extraLen = cd.readUInt16LE(p + 30)
      const commentLen = cd.readUInt16LE(p + 32)
      let local = cd.readUInt32LE(p + 42)
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString("utf8")
      if (INFO_PLIST.test(name)) {
        // ZIP64 no campo extra (id 1): tamanhos/offset que não couberam em 32 bits, nessa ordem
        let e = p + 46 + nameLen
        const end = e + extraLen
        while (e + 4 <= end) {
          const id = cd.readUInt16LE(e)
          const len = cd.readUInt16LE(e + 2)
          if (id === 1) {
            let q = e + 4
            if (plain === 0xffffffff) (plain = Number(cd.readBigUInt64LE(q)), (q += 8))
            if (comp === 0xffffffff) (comp = Number(cd.readBigUInt64LE(q)), (q += 8))
            if (local === 0xffffffff) local = Number(cd.readBigUInt64LE(q))
          }
          e += 4 + len
        }
        if (plain > MAX_PLIST || comp > MAX_PLIST) return null
        const lh = await readAt(fh, local, 30)
        if (lh.length < 30 || lh.readUInt32LE(0) !== 0x04034b50) return null
        const data = await readAt(fh, local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28), comp)
        if (method === 0) return data
        if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_PLIST })
        return null
      }
      p += 46 + nameLen + extraLen + commentLen
    }
    return null
  } finally {
    await fh.close()
  }
}

/** Dados do app iOS (bundle id, versão) do .ipa; null se não for um .ipa válido. */
export async function readIpaInfo(file: string): Promise<IpaInfo | null> {
  try {
    const plist = await readIpaInfoPlist(file)
    return plist ? ipaInfo(parsePlist(plist)) : null
  } catch {
    return null
  }
}
