import { EmulatorProfilesSchema } from "@/core/emulator-profile"
import { readJson } from "@/core/store"
import { ctx } from "@/server/web/context"
import { devicesState } from "@/server/web/data"
import { json, noStore } from "@/server/web/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const { cfg, p } = ctx()
  const [state, profiles] = await Promise.all([
    devicesState(),
    readJson(p.emulatorProfiles, EmulatorProfilesSchema, { profiles: {}, devices: {} }),
  ])
  return json({ ...state, masterId: cfg.machineId, profiles: profiles.profiles, deviceProfiles: profiles.devices }, noStore)
}
