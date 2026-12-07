// Drilling rod combination engine. Integer arithmetic (0.1 mm units) avoids float drift.

export const SCALE = 10000 // 1 m = 10000 units (0.1 mm)
export const toU = (m: number) => Math.round(m * SCALE)
export const fromU = (u: number) => u / SCALE

export interface RodType { id: string; name: string; length: number; enabled: boolean; preferred?: boolean; maxQty?: number | null }
export interface RodItem { rodId: string; name: string; length: number; qty: number }

export type Severity = 'error' | 'warning' | 'info'
export interface Issue { code: string; severity: Severity; params?: Record<string, string | number> }
export type Status = 'VALID' | 'WARNING' | 'INVALID' | 'INCOMPLETE'

export interface RodAssembly {
  items: RodItem[]
  sections: number
  rodTotal: number
  extension: number
  total: number
  remainingCapacity: number
  status: Status
  issues: Issue[]
}

export type PriorityKey = 'extension' | 'sections' | 'preferred'
export const DEFAULT_PRIORITIES: PriorityKey[] = ['extension', 'sections', 'preferred']

export interface MainRodSpec { length: number; minExtension: number }

/** Evaluate one given selection of rods against R. Pure physical-validity check. */
export function evaluateRods(requiredLength: number, items: RodItem[], rods: RodType[], main: MainRodSpec): RodAssembly {
  const clean = items.filter((i) => i.qty > 0)
  const rodTotalU = clean.reduce((s, i) => s + toU(i.length) * i.qty, 0)
  const Ru = toU(requiredLength)
  const extU = Ru - rodTotalU
  const maxU = toU(main.length)
  const minU = toU(main.minExtension)
  const issues: Issue[] = []
  if (extU < 0) issues.push({ code: 'ROD_EXCEEDS_REQUIRED', severity: 'error', params: { excess: fromU(-extU), total: fromU(rodTotalU), required: requiredLength } })
  if (extU > maxU) issues.push({ code: 'EXTENSION_EXCEEDS_MAX', severity: 'error', params: { extension: fromU(extU), max: main.length, missing: fromU(extU - maxU) } })
  if (extU >= 0 && extU < minU) issues.push({ code: 'EXTENSION_BELOW_MIN', severity: 'error', params: { extension: fromU(extU), min: main.minExtension } })
  for (const i of clean) {
    const r = rods.find((x) => x.id === i.rodId)
    if (r && !r.enabled) issues.push({ code: 'ROD_DISABLED', severity: 'warning', params: { name: i.name } })
    if (r && r.maxQty != null && i.qty > r.maxQty) issues.push({ code: 'INVENTORY_EXCEEDED', severity: 'warning', params: { name: i.name, qty: i.qty, max: r.maxQty } })
  }
  const hasError = issues.some((i) => i.severity === 'error')
  const hasWarn = issues.some((i) => i.severity === 'warning')
  return {
    items: clean,
    sections: clean.reduce((s, i) => s + i.qty, 0),
    rodTotal: fromU(rodTotalU),
    extension: fromU(extU),
    total: fromU(rodTotalU + Math.max(0, extU)),
    remainingCapacity: fromU(maxU - extU),
    status: hasError ? 'INVALID' : hasWarn ? 'WARNING' : 'VALID',
    issues,
  }
}

export interface SearchOptions {
  requiredLength: number
  rods: RodType[]
  main: MainRodSpec
  onlyLength?: number | null
  priorities?: PriorityKey[]
  maxSections?: number
  maxCandidates?: number
}

export interface SearchResult {
  recommended: RodAssembly | null
  alternatives: { label: 'ALT1' | 'ALT2'; assembly: RodAssembly }[]
  candidateCount: number
  truncated: boolean
  failure: Issue[]
}

const keyOf = (a: RodAssembly) => a.items.map((i) => `${i.length}x${i.qty}`).sort().join('|')

function prefScore(a: RodAssembly, rods: RodType[]): number {
  if (a.sections === 0) return 0
  const pref = a.items.reduce((s, i) => s + (rods.find((r) => r.id === i.rodId)?.preferred ? i.qty : 0), 0)
  return pref / a.sections
}

function comparator(order: PriorityKey[], rods: RodType[]) {
  return (a: RodAssembly, b: RodAssembly) => {
    for (const k of order) {
      let d = 0
      if (k === 'extension') d = a.extension - b.extension
      else if (k === 'sections') d = a.sections - b.sections
      else d = prefScore(b, rods) - prefScore(a, rods)
      if (Math.abs(d) > 1e-9) return d
    }
    return b.rodTotal - a.rodTotal // deterministic final tie-break: longer rod total first
  }
}

/** Enumerate every valid rod multiset with  R-Mmax <= sum <= R-Mmin, then rank. */
export function searchRods(opt: SearchOptions): SearchResult {
  const { requiredLength, main } = opt
  const maxSections = opt.maxSections ?? 30
  const maxCand = opt.maxCandidates ?? 40000
  const failure: Issue[] = []
  let rods = opt.rods.filter((r) => r.enabled && r.length > 0)
  if (opt.onlyLength != null) rods = rods.filter((r) => toU(r.length) === toU(opt.onlyLength!))
  rods = [...rods].sort((a, b) => b.length - a.length)

  const Ru = toU(requiredLength)
  const hi = Ru - toU(main.minExtension)
  const lo = Math.max(0, Ru - toU(main.length))
  if (!(requiredLength >= 0) || hi < 0) {
    return { recommended: null, alternatives: [], candidateCount: 0, truncated: false, failure: [{ code: 'INVALID_REQUIRED_LENGTH', severity: 'error', params: { required: requiredLength } }] }
  }

  const lens = rods.map((r) => toU(r.length))
  const caps = rods.map((r) => (r.maxQty != null ? r.maxQty : Infinity))
  const memo = new Map<number, boolean>() // key idx*K + remaining  -> feasible window hit
  const width = hi - lo
  const feasible = (idx: number, rem: number): boolean => {
    // can rods idx.. reach a sum s with rem-width <= s <= rem ?
    if (rem >= 0 && rem - width <= 0) return true // empty selection works
    if (idx >= lens.length) return false
    const k = rem * 1024 + idx
    const hit = memo.get(k)
    if (hit !== undefined) return hit
    let ok = false
    const maxC = Math.min(caps[idx], Math.floor(rem / lens[idx]))
    for (let c = 0; c <= maxC && !ok; c++) ok = feasible(idx + 1, rem - c * lens[idx])
    memo.set(k, ok)
    return ok
  }

  const found: RodAssembly[] = []
  let truncated = false
  const counts = new Array(lens.length).fill(0)
  const rec = (idx: number, sum: number, sections: number) => {
    if (found.length >= maxCand) { truncated = true; return }
    if (idx === lens.length) {
      if (sum >= lo && sum <= hi) {
        const items: RodItem[] = rods.map((r, i) => ({ rodId: r.id, name: r.name, length: r.length, qty: counts[i] })).filter((i) => i.qty > 0)
        found.push(evaluateRods(requiredLength, items, opt.rods, main))
      }
      return
    }
    const maxC = Math.min(caps[idx], Math.floor((hi - sum) / lens[idx]), maxSections - sections)
    for (let c = maxC; c >= 0; c--) {
      const ns = sum + c * lens[idx]
      if (!feasible(idx + 1, hi - ns)) continue
      counts[idx] = c
      rec(idx + 1, ns, sections + c)
      counts[idx] = 0
    }
  }
  if (feasible(0, hi)) rec(0, 0, 0)

  const valid = found.filter((a) => a.status === 'VALID')
  if (valid.length === 0) {
    if (rods.length === 0) failure.push({ code: 'NO_RODS_ENABLED', severity: 'error' })
    failure.push({ code: 'NO_COMBINATION', severity: 'error', params: { required: requiredLength, min: fromU(lo), max: fromU(hi), lengths: rods.map((r) => r.length).join(', ') || '—', mainRod: main.length } })
    failure.push({ code: 'SUGGEST_ADD_ROD', severity: 'info' }, { code: 'SUGGEST_ENABLE_RODS', severity: 'info' }, { code: 'SUGGEST_CHECK_MAIN_ROD', severity: 'info' })
    return { recommended: null, alternatives: [], candidateCount: 0, truncated, failure }
  }

  const prio = opt.priorities ?? DEFAULT_PRIORITIES
  const best = [...valid].sort(comparator(prio, opt.rods))[0]
  const used = new Set([keyOf(best)])
  const pick = (order: PriorityKey[]) => {
    const cand = [...valid].sort(comparator(order, opt.rods)).find((a) => !used.has(keyOf(a)))
    if (cand) used.add(keyOf(cand))
    return cand
  }
  const alternatives: SearchResult['alternatives'] = []
  const a1 = pick(['sections', 'extension', 'preferred'])
  if (a1) alternatives.push({ label: 'ALT1', assembly: a1 })
  const a2 = pick(['preferred', 'extension', 'sections'])
  if (a2) alternatives.push({ label: 'ALT2', assembly: a2 })
  return { recommended: best, alternatives, candidateCount: valid.length, truncated, failure: [] }
}
