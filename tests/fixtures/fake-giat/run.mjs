// GI-App-Test de mentira (modo simulado da fazenda): mesmo contrato de linha de comando do run.mjs real.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const a = process.argv.slice(2)
const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined)

if (a.includes("--list")) {
  const walk = (d) => fs.readdirSync(path.join(here, "tests", d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".mjs") ? [path.join(d, e.name)] : [])
  const rels = walk("")
  console.log(JSON.stringify(rels.map((rel) => ({ rel, name: `Caso ${path.basename(rel, ".mjs")}`, tags: [] }))))
  process.exit(0)
}

const rel = a[0]
const serial = opt("-d")
const json = opt("--json")
if (!(process.env.GIAT_ALLOWED_DEVICES ?? "").split(",").includes(serial)) process.exit(2)
if (!rel || !fs.existsSync(path.join(here, "tests", rel))) process.exit(2)
const leak = Object.keys(process.env).filter((k) => k.startsWith("QAFARM_"))
// vaga do BrowserStack: sessão "na nuvem" (o id vai para a fazenda marcar o resultado)
if (process.env.GIAT_BS_APP && process.env.GIAT_SESSION_FILE)
  fs.writeFileSync(process.env.GIAT_SESSION_FILE, JSON.stringify({ sessionId: `fake-giat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }))
console.log(`▶ GI-App-Test (simulado) ${rel} em ${serial} · ${opt("--env")} · ${process.env.APPIUM_URL} · systemPort ${process.env.SYSTEM_PORT}${process.env.GIAT_BS_APP ? ` · app ${process.env.GIAT_BS_APP} em ${process.env.GIAT_BS_DEVICE} · appium ${process.env.GIAT_BS_APPIUM_VERSION} · plataforma ${process.env.GIAT_BS_PLATFORM}` : ""}`)
const speed = Number(process.env.GIAT_FAKE_MS ?? 400)
setTimeout(() => {
  const fail = rel.includes("FAIL")
  const infra = rel.includes("INFRA")
  const result = { rel, name: rel, ok: !fail && !infra, infra, error: fail ? "Elemento 'Entrar' não apareceu" : infra ? "Appium não respondeu" : undefined, leak }
  // passo a passo: 3 passos; com GIAT_SHOTS=all, print das ações (e do passo que falhou) em GIAT_STEPS_DIR
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")
  const steps = [
    { id: 1, method: "tap", file: rel, line: 5, source: "await app.tap(app.byText('Entrar'))", ok: true, ms: 120 },
    { id: 2, method: "getText", file: rel, line: 6, source: "await app.getText(app.byId('saldo'))", ok: true, ms: 40 },
    { id: 3, method: "expectVisible", file: rel, line: 7, source: "await app.expectVisible(app.byText('Início'))", ok: !fail, ms: 900, ...(fail ? { error: result.error } : {}) },
  ]
  if (process.env.GIAT_SHOTS === "all" && process.env.GIAT_STEPS_DIR) {
    fs.mkdirSync(process.env.GIAT_STEPS_DIR, { recursive: true })
    for (const st of steps) {
      if (st.method === "getText" && st.ok) continue
      st.shot = path.join(process.env.GIAT_STEPS_DIR, `${String(st.id).padStart(4, "0")}.png`)
      fs.writeFileSync(st.shot, PNG)
    }
  }
  result.steps = steps.map(({ id, ...st }) => st)
  if (json) fs.writeFileSync(json, JSON.stringify({ passed: result.ok ? 1 : 0, failed: result.ok ? 0 : 1, results: [result] }))
  console.log(result.ok ? "✓ passou" : `✗ ${result.error}`)
  process.exit(result.ok ? 0 : infra ? 3 : 1)
}, speed)
process.on("SIGTERM", () => process.exit(143))
