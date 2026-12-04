import { describe, expect, it } from "vitest"

import { parseDeviceSpecs } from "@/core/emulator-profile"
import { withProfiles } from "@/runner/profiles"

const BIG = { ramMb: 4096, lcdWidth: 1080, lcdHeight: 2400, lcdDensity: 420 }
const STD = { ramMb: 2048, lcdWidth: 720, lcdHeight: 1600, lcdDensity: 320 }

describe("perfil de memória e tela", () => {
  it("lê tela, densidade e memória do celular; o override do wm vence o físico", () => {
    // Arrange
    const out = "Physical size: 1080x2400\nOverride size: 720x1600\nPhysical density: 420\nMemTotal:        2014340 kB\n"

    // Act
    const specs = [parseDeviceSpecs(out), parseDeviceSpecs("Physical size: 720x1600\nPhysical density: 320\n"), parseDeviceSpecs("erro")]

    // Assert
    expect(specs).toEqual([{ width: 720, height: 1600, density: 420, ramMb: 1967 }, { width: 720, height: 1600, density: 320, ramMb: 0 }, null])
  })

  it("ligar vários leva o padrão da máquina e os celulares com perfil próprio; ligar um usa o próprio ou o padrão", () => {
    // Arrange
    const p = { profile: STD, devices: { "3": BIG } }

    // Act
    const all = withProfiles({ kind: "start", count: 4 }, p)
    const three = withProfiles({ kind: "startOne", index: 3 }, p)
    const one = withProfiles({ kind: "startOne", index: 1 }, p)
    const stop = withProfiles({ kind: "stopAll" }, p)
    const none = withProfiles({ kind: "start", count: 2 }, { devices: {} })

    // Assert
    expect([all, three, one, stop, none]).toEqual([
      { kind: "start", count: 4, profile: STD, profiles: { "3": BIG } },
      { kind: "startOne", index: 3, profile: BIG },
      { kind: "startOne", index: 1, profile: STD },
      { kind: "stopAll" },
      { kind: "start", count: 2 },
    ])
  })
})
