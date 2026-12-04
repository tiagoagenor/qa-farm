import type { EmulatorProfile } from "@/core/emulator-profile"
import type { FarmOp } from "@/server/farm"

/** Anexa o perfil da máquina (e dos celulares com perfil próprio) a uma operação de ligar. */
export function withProfiles(
  op: FarmOp,
  p: { profile?: EmulatorProfile; devices: Record<string, EmulatorProfile> },
): FarmOp {
  if (op.kind === "start") {
    const profiles = Object.keys(p.devices).length ? p.devices : undefined
    return p.profile || profiles ? { ...op, ...(p.profile ? { profile: p.profile } : {}), ...(profiles ? { profiles } : {}) } : op
  }
  if (op.kind === "startOne") {
    const profile = p.devices[String(op.index)] ?? p.profile
    return profile ? { ...op, profile } : op
  }
  return op
}
