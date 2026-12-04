import { retryTargets, type StableKind, waitsForStable } from "./queue-logic"
import type { Item, Queue } from "./types"

export interface FreeDevice {
  serial: string
  index: number
  /** máquina do celular (ausente = mestre) */
  machineId?: string
  /** ausente = android; ios = vaga de iPhone do BrowserStack */
  platform?: "android" | "ios"
  /** ausente = emulador */
  kind?: "emulator" | "physical" | "cloud"
}

export interface RunningItem {
  queueId: string
  itemId: string
  serial: string
  accounts: string[]
}

export interface Assignment {
  queueId: string
  itemId: string
  serial: string
}

/** Quantos itens pendentes (na fila ou rodando) usam cada conta, dentro de uma fila. */
function pendingByAccount(items: Item[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const it of items) {
    if (it.status !== "queued" && it.status !== "running") continue
    for (const acc of it.accounts) counts.set(acc, (counts.get(acc) ?? 0) + 1)
  }
  return counts
}

/**
 * Decide quais itens rodam agora e em qual celular. Função pura.
 *
 * Regras:
 * - só filas `running`, da mais antiga para a mais nova;
 * - dentro da fila, primeiro o item cuja conta tem mais trabalho pendente (encurta o caminho crítico);
 *   itens sem conta preenchem as sobras; empates mantêm a ordem original;
 * - nunca dois itens com conta em comum ao mesmo tempo (considerando os que já estão rodando),
 *   exceto em fila com `allowSameAccount`: lá os casos saem em sequência, na ordem da fila, para qualquer
 *   celular livre (cada caso faz o próprio login) — nenhum celular fica parado;
 * - nova tentativa prefere um celular de OUTRA máquina e, depois, um celular onde o item ainda não rodou.
 */
export function schedule(
  queues: Queue[],
  freeDevices: FreeDevice[],
  running: RunningItem[],
  now: number = Date.now(),
  /** tipos de aparelho estável em uso na fazenda (físico ativado, vaga do BrowserStack ligada); true = os dois.
   *  A repetição só espera pelos tipos escolhidos na fila que existem */
  stableExists: boolean | ReadonlySet<StableKind> = true,
): Assignment[] {
  const locked = new Set(running.flatMap((r) => r.accounts))
  const free = [...freeDevices]
  const out: Assignment[] = []

  const ordered = queues
    .filter((q) => q.status === "running")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))

  /** celulares onde o item pode rodar agora */
  const eligibleFor = (q: Queue, it: Item) => {
    // GI-App-Test roda em todos: mestre, workers (Appium pelo túnel) e BrowserStack (sessão na nuvem).
    // Fila de iPhone (.ipa) só nas vagas de iPhone; fila Android nunca nelas; fila "Android + iPhone" no próximo
    // celular livre de qualquer um (ou, com cada caso nas duas, o item já diz a plataforma).
    const qp = q.platform ?? "android"
    const want = it.platform ?? (qp === "both" ? null : qp)
    const targets = stableTargets(q, it)
    return (d: FreeDevice) =>
      (want === null || (d.platform ?? "android") === want) &&
      (!it.pinSerial || d.serial === it.pinSerial) && // "Rodar em…": só naquele celular
      (targets.length === 0 || targets.includes(d.kind as StableKind)) // repetição: físico e/ou BrowserStack
  }
  /** tipos para onde a repetição deste item vai agora ([] = qualquer celular) */
  const kinds: ReadonlySet<StableKind> =
    stableExists === true ? new Set(["physical", "cloud"]) : stableExists === false ? new Set() : stableExists
  function stableTargets(q: Queue, it: Item): StableKind[] {
    if (!waitsForStable(q, it, now)) return []
    return retryTargets(q).filter((k) => kinds.has(k))
  }
  /** passada 1: casos presos a um celular e repetições esperando aparelho estável (não perdem a vez para as
   *  1ªs tentativas de filas mais antigas); passada 2: o resto */
  const special = (q: Queue, it: Item) => !!it.pinSerial || stableTargets(q, it).length > 0

  for (const pass of [1, 2] as const) {
    for (const q of ordered) {
      if (free.length === 0) break
      const shared = q.options.allowSameAccount === true
      const pending = pendingByAccount(q.items)
      const candidates = q.items
        .map((it, pos) => ({ it, pos, weight: shared ? 0 : Math.max(0, ...it.accounts.map((a) => pending.get(a) ?? 0)) }))
        .filter(({ it }) => it.status === "queued" && special(q, it) === (pass === 1))
        .sort((a, b) => b.weight - a.weight || a.pos - b.pos)

      for (const { it } of candidates) {
        if (free.length === 0) break
        const eligible = eligibleFor(q, it)
        if (!free.some(eligible)) continue
        if (!shared && it.accounts.some((a) => locked.has(a))) continue

        const used = new Set(it.attempts.map((a) => a.serial))
        const usedMachines = new Set(it.attempts.map((a) => a.machineId ?? ""))
        const otherMachine = it.attempts.length
          ? free.findIndex((d) => eligible(d) && !usedMachines.has(d.machineId ?? ""))
          : -1
        const unused = free.findIndex((d) => eligible(d) && !used.has(d.serial))
        const idx = otherMachine >= 0 ? otherMachine : unused >= 0 ? unused : free.findIndex(eligible)
        const [dev] = free.splice(idx, 1)
        for (const a of it.accounts) locked.add(a)
        out.push({ queueId: q.id, itemId: it.id, serial: dev.serial })
      }
    }
  }
  return out
}
