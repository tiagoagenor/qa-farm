import fs from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { ipaInfo, ipaProblems, parsePlist } from "@/core/parsers/plist"

const fixture = (f: string) => fs.readFileSync(path.resolve(__dirname, "../fixtures/ipa", f))

describe("parsePlist / ipaInfo", () => {
  it("lê o Info.plist em XML (entidades, listas, dicionário aninhado, <true/>)", () => {
    // Arrange
    const buf = fixture("Info.xml.plist")

    // Act
    const plist = parsePlist(buf) as Record<string, unknown>

    // Assert
    expect([plist.CFBundleDisplayName, plist.CFBundleSupportedPlatforms, plist.UIRequiresFullScreen, plist.Nested]).toEqual([
      "Exemplo & Cia",
      ["iPhoneOS"],
      true,
      { n: 42 },
    ])
  })

  it("lê o Info.plist binário (bplist00, com texto UTF-16)", () => {
    // Arrange
    const buf = fixture("Info.bin.plist")

    // Act
    const info = ipaInfo(parsePlist(buf))

    // Assert
    expect(info).toEqual({
      bundleId: "com.exemplo.app",
      versionName: "7.30.0",
      versionCode: 610,
      minOs: "15.0",
      name: "Exemplo ação",
      platforms: ["iPhoneOS"],
    })
  })

  it("CFBundleVersion com pontos vira o número da última parte; sem bundle id não é app", () => {
    // Arrange
    const withDots = { CFBundleIdentifier: "a.b", CFBundleVersion: "1.2.45" }

    // Act
    const a = ipaInfo(withDots)
    const b = ipaInfo({ CFBundleVersion: "1" })

    // Assert
    expect([a?.versionCode, a?.versionName, b]).toEqual([45, "1.2.45", null])
  })

  it("build de simulador é recusado; de aparelho é aceito", () => {
    // Arrange
    const base = { bundleId: "a.b", versionName: "1", versionCode: 1, minOs: "", name: "" }

    // Act
    const sim = ipaProblems({ ...base, platforms: ["iPhoneSimulator"] })
    const dev = ipaProblems({ ...base, platforms: ["iPhoneOS"] })

    // Assert
    expect([sim.length, dev]).toEqual([1, []])
  })

  it("XML quebrado lança erro em vez de devolver lixo", () => {
    // Arrange
    const broken = Buffer.from("<plist><dict><key>a</key>")

    // Act
    const run = () => parsePlist(broken)

    // Assert
    expect(run).toThrow()
  })
})
