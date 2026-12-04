import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { dataPaths } from "@/core/paths"
import type { Aapt2 } from "@/server/aapt2"
import { readIpaInfo } from "@/server/ipa"
import { receiveApk } from "@/server/web/upload"

import { makeZip } from "../fixtures/ipa/make-zip"

const FIX = path.resolve(__dirname, "../fixtures/ipa")
let dir: string
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "qafarm-ipa-"))
})
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

const noAapt: Aapt2 = { badging: async () => null }
const stream = (b: Buffer) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array(b))
      c.close()
    },
  })

async function ipa(plistFile: string, deflate = true): Promise<Buffer> {
  const plist = await fs.readFile(path.join(FIX, plistFile))
  return makeZip([
    { name: "Payload/", data: Buffer.alloc(0) },
    { name: "Payload/Exemplo.app/Frameworks/x/Info.plist", data: Buffer.from("não é este"), deflate },
    { name: "Payload/Exemplo.app/Info.plist", data: plist, deflate },
    { name: "Payload/Exemplo.app/Exemplo", data: Buffer.alloc(4096, 7), deflate },
  ])
}

describe("readIpaInfo", () => {
  it("acha o Info.plist do app (comprimido ou não) e ignora o dos frameworks", async () => {
    // Arrange
    const a = path.join(dir, "a.ipa")
    const b = path.join(dir, "b.ipa")
    await fs.writeFile(a, await ipa("Info.bin.plist", true))
    await fs.writeFile(b, await ipa("Info.xml.plist", false))

    // Act
    const [ia, ib] = await Promise.all([readIpaInfo(a), readIpaInfo(b)])

    // Assert
    expect([ia?.bundleId, ia?.versionCode, ib?.bundleId, ib?.minOs]).toEqual(["com.exemplo.app", 610, "com.exemplo.app", "15.0"])
  })

  it("arquivo que não é .ipa → null", async () => {
    // Arrange
    const f = path.join(dir, "x.ipa")
    await fs.writeFile(f, makeZip([{ name: "AndroidManifest.xml", data: Buffer.from("x") }]))
    const g = path.join(dir, "y.ipa")
    await fs.writeFile(g, "não é zip")

    // Act
    const r = await Promise.all([readIpaInfo(f), readIpaInfo(g)])

    // Assert
    expect(r).toEqual([null, null])
  })
})

describe("receiveApk com .ipa", () => {
  it("publica o .ipa como app de iPhone (app.ipa + meta com platform ios)", async () => {
    // Arrange
    const p = dataPaths(dir)
    const body = stream(await ipa("Info.bin.plist"))

    // Act
    const r = await receiveApk(body, "Exemplo-7.30.0.ipa", { p, aapt2: noAapt })

    // Assert
    const id = r.ok ? r.app.id : ""
    const stored = await fs.stat(p.appIpa(id)).then((s) => s.size > 0).catch(() => false)
    expect([r.ok && r.app.platform, r.ok && r.app.package, r.ok && r.app.versionName, r.ok && r.app.minOs, stored]).toEqual([
      "ios",
      "com.exemplo.app",
      "7.30.0",
      "15.0",
      true,
    ])
  })

  it(".ipa inválido é recusado com 422", async () => {
    // Arrange
    const p = dataPaths(dir)

    // Act
    const r = await receiveApk(stream(Buffer.from("PK-qualquer-coisa")), "x.ipa", { p, aapt2: noAapt })

    // Assert
    expect([r.ok, !r.ok && r.status]).toEqual([false, 422])
  })
})
