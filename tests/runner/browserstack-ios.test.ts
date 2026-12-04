import fs from "node:fs/promises"
import path from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { writeJsonAtomic } from "@/core/store"
import type { Queue } from "@/core/types"

import { type Harness, makeHarness, queueInput } from "./harness"

let h: Harness | null = null
afterEach(async () => {
  await h?.cleanup()
  h = null
})

const IPA_ID = "app_20261204-100000_0105aa"
const live = (id: string) => h!.runner.snapshotForTests().queues.find((q) => q.id === id)
const done = (q: Queue | undefined) => !!q && (q.status === "done" || q.status === "canceled")
const fakeBs = async () => JSON.parse(await fs.readFile(path.join(h!.dataDir, "fake", "browserstack.json"), "utf8").catch(() => "{}"))

/** fazenda com 1 emulador, 1 vaga Android e 1 vaga de iPhone no BrowserStack e um .ipa já enviado */
async function farm(opts: { iphone?: boolean } = {}) {
  h = await makeHarness({ emulators: 1, giatDir: path.join(process.cwd(), "tests/fixtures/fake-giat") })
  await fs.mkdir(h.p.app(IPA_ID), { recursive: true })
  await fs.writeFile(h.p.appIpa(IPA_ID), "PK-fake-ipa")
  await writeJsonAtomic(h.p.appMeta(IPA_ID), {
    id: IPA_ID,
    platform: "ios",
    originalName: "app.ipa",
    package: "com.exemplo.app",
    versionName: "7.30.0",
    versionCode: 610,
    minSdk: 0,
    abis: [],
    launchableActivity: "",
    md5: "ipa-md5",
    size: 11,
    uploadedAt: "2026-12-04T10:00:00.000Z",
  })
  await h.command({ type: "bs_add_slot", device: "Samsung Galaxy S22", osVersion: "12.0" })
  if (opts.iphone !== false) await h.command({ type: "bs_add_slot", device: "iPhone 15", osVersion: "17", os: "ios" })
  await h.command({ type: "bs_set_enabled", enabled: true })
  await h.command({ type: "refresh_catalog", project: "giat" })
}

describe("iPhone no BrowserStack (.ipa)", () => {
  it("fila de iPhone roda só na vaga de iPhone e a fila Android nunca cai nela; emulador não recebe o .ipa", async () => {
    // Arrange
    await farm()
    const ids = ["giat:smoke/app_abre.mjs", "giat:login/ct_login_02_FAIL.mjs"]

    // Act
    const iosQ = (await h!.command({ type: "create_queue", input: { ...queueInput(ids), appId: IPA_ID, project: "giat" } })).data!
      .queueId as string
    const andQ = (await h!.command({ type: "create_queue", input: { ...queueInput(ids), project: "giat" } })).data!.queueId as string
    const [qi, qa] = await h!.tickUntil(() => (done(live(iosQ)) && done(live(andQ)) ? [live(iosQ)!, live(andQ)!] : undefined), 40_000)

    // Assert
    const iosAtts = qi.items.flatMap((i) => i.attempts)
    const andAtts = qa.items.flatMap((i) => i.attempts)
    const log = await fs.readFile(path.join(h!.p.runs, iosAtts[0].dir, "console.log"), "utf8")
    const emu = h!.runner.snapshotForTests().devices.find((d) => d.kind === "emulator")
    const bs = await fakeBs()
    expect([
      qi.platform,
      iosAtts.every((a) => a.serial === "browserstack:2"),
      andAtts.some((a) => a.serial === "browserstack:2"),
      /em iPhone 15 · appium .* · plataforma ios/.test(log),
      emu?.appVersionCode,
      bs.uploads.sort(),
    ]).toEqual(["ios", true, false, true, 5528, ["qafarm-ipa-md5", "qafarm-x"]])
  })

  it("fila de iPhone exige GI-App-Test e um iPhone ativo; não bloqueia a fila Android com outro APK", async () => {
    // Arrange
    await farm({ iphone: false })
    const ids = ["giat:smoke/app_abre.mjs"]

    // Act
    const robot = await h!.command({ type: "create_queue", input: { ...queueInput(["x"]), appId: IPA_ID } })
    const noPhone = await h!.command({ type: "create_queue", input: { ...queueInput(ids), appId: IPA_ID, project: "giat" } })
    await h!.command({ type: "bs_add_slot", device: "iPhone 15", osVersion: "17", os: "ios" })
    const ok = await h!.command({ type: "create_queue", input: { ...queueInput(ids), appId: IPA_ID, project: "giat" } })
    const android = await h!.command({ type: "create_queue", input: { ...queueInput(ids), project: "giat" } })

    // Assert
    expect([robot.ok, robot.message, noPhone.ok, /Nenhum iPhone ativo/.test(noPhone.message), ok.ok, android.ok]).toEqual([
      false,
      "Fila com iPhone (.ipa) só roda no GI-App-Test",
      false,
      true,
      true,
      true,
    ])
  })

  it("Android + iPhone, próximo celular livre: cada caso roda uma vez, no Android ou no iPhone, com o app de cada um", async () => {
    // Arrange
    await farm()
    const ids = ["giat:smoke/app_abre.mjs", "giat:login/ct_login_01_valido.mjs", "giat:login/ct_login_02_FAIL.mjs", "giat:flows/login.mjs"]

    // Act
    const res = await h!.command({
      type: "create_queue",
      input: { ...queueInput(ids), project: "giat", platform: "both", iosAppId: IPA_ID, spread: "next" },
    })
    const q = await h!.tickUntil(() => (done(live(res.data!.queueId as string)) ? live(res.data!.queueId as string) : undefined), 40_000)

    // Assert
    const atts = q.items.flatMap((i) => i.attempts)
    const onIphone = atts.filter((a) => a.serial === "browserstack:2")
    const logs = await Promise.all(onIphone.map((a) => fs.readFile(path.join(h!.p.runs, a.dir, "console.log"), "utf8")))
    expect([
      q.platform,
      q.items.length,
      q.items.every((i) => i.attempts.length === 1),
      onIphone.length > 0 && onIphone.length < atts.length,
      logs.every((l) => /bs:\/\/fake-qafarm-ipa-md5 em iPhone 15 .* plataforma ios/.test(l)),
    ]).toEqual(["both", 4, true, true, true])
  })

  it("Android + iPhone, cada caso nos dois: um item por plataforma e cada um roda só na sua", async () => {
    // Arrange
    await farm()
    const ids = ["giat:smoke/app_abre.mjs", "giat:login/ct_login_02_FAIL.mjs"]

    // Act
    const res = await h!.command({
      type: "create_queue",
      input: { ...queueInput(ids), project: "giat", platform: "both", iosAppId: IPA_ID, spread: "each" },
    })
    const q = await h!.tickUntil(() => (done(live(res.data!.queueId as string)) ? live(res.data!.queueId as string) : undefined), 40_000)

    // Assert
    const where = q.items.map((i) => [i.name.replace(/^.* \[/, "["), i.platform, i.attempts.every((a) => (a.serial === "browserstack:2") === (i.platform === "ios"))])
    expect(where).toEqual([
      ["[Android]", "android", true],
      ["[iPhone]", "ios", true],
      ["[Android]", "android", true],
      ["[iPhone]", "ios", true],
    ])
  })

  it("Android + iPhone exige o .ipa e recusa APK no lugar dele", async () => {
    // Arrange
    await farm()
    const ids = ["giat:smoke/app_abre.mjs"]

    // Act
    const noIpa = await h!.command({ type: "create_queue", input: { ...queueInput(ids), project: "giat", platform: "both" } })
    const apkAsIpa = await h!.command({
      type: "create_queue",
      input: { ...queueInput(ids), project: "giat", platform: "both", iosAppId: queueInput(ids).appId },
    })

    // Assert
    expect([noIpa.ok, apkAsIpa.ok, noIpa.message]).toEqual([false, false, "Android + iPhone: escolha também o .ipa do iPhone"])
  })

  it("vaga de iPhone mostra 'iOS' no nome e vagas antigas (sem os) continuam Android", async () => {
    // Arrange
    await farm()

    // Act
    await h!.tickUntil(() => h!.runner.snapshotForTests().devices.filter((d) => d.kind === "cloud").length === 2 || undefined)

    // Assert
    const names = h!.runner
      .snapshotForTests()
      .devices.filter((d) => d.kind === "cloud")
      .map((d) => d.name)
      .sort()
    expect(names).toEqual(["Samsung Galaxy S22 · Android 12.0", "iPhone 15 · iOS 17"])
  })
})
