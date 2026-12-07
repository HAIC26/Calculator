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

/** required !== false  => the Main Rod must ALWAYS be used (extension M > 0, at least minExtension). */
export interface MainRodSpec { length: number; minExtension: number; required?: boolean; ruleVersion?: number }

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
  const zeroOk = main.required === false // optional Main Rod: M = 0 allowed, otherwise M must be >= minimum
  if (extU >= 0 && extU < minU && !(zeroOk && extU === 0)) issues.push({ code: 'EXTENSION_BELOW_MIN', severity: 'error', params: { extension: fromU(extU), min: main.minExtension } })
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

/** Preference score (higher = better) = minus the number of rod sections that are NOT preferred sizes. */
function prefScore(a: RodAssembly, rods: RodType[]): number {
  return -a.items.reduce((s, i) => s + (rods.find((r) => r.id === i.rodId)?.preferred ? 0 : i.qty), 0)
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
    return b.rodTotal - a.rodTotal // deterministic final tie-break
  }
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
const MAX_STATES = 120000

/**
 * Exact search by dynamic programming (bounded knapsack over integer length units).
 * For every reachable rod total S in [R - Mmax, R - Mmin] it finds the best rod multiset for a priority order
 * (sections / preferred sizes), honouring inventory limits and only enabled rods. Then S (i.e. the Main Rod
 * extension M = R - S) is ranked by the configured priorities. No candidate cap, no truncation.
 */
export function searchRods(opt: SearchOptions): SearchResult {
  const { requiredLength, main } = opt
  const failure: Issue[] = []
  let rods = opt.rods.filter((r) => r.enabled && r.length > 0)
  if (opt.onlyLength != null) rods = rods.filter((r) => toU(r.length) === toU(opt.onlyLength!))
  rods = [...rods].sort((a, b) => b.length - a.length)

  const Ru = toU(requiredLength)
  const hi = Ru - toU(main.minExtension)
  const lo = Math.max(0, Ru - toU(main.length))
  const empty = (f: Issue[]): SearchResult => ({ recommended: null, alternatives: [], candidateCount: 0, truncated: false, failure: f })
  const zeroOk = main.required === false
  if (!(requiredLength >= 0) || hi < 0 || (lo > hi && !zeroOk)) return empty([{ code: 'INVALID_REQUIRED_LENGTH', severity: 'error', params: { required: requiredLength } }])

  const lens = rods.map((r) => toU(r.length))
  const g = lens.reduce((a, b) => gcd(a, b), 0) || 1
  const n = Math.floor((zeroOk ? Math.max(hi, Ru) : hi) / g)
  if (n > MAX_STATES) return empty([{ code: 'SEARCH_TOO_FINE', severity: 'error', params: { step: fromU(g) } }])
  const caps = rods.map((r) => (r.maxQty != null ? r.maxQty : Infinity))
  const isPref = rods.map((r) => !!r.preferred)

  type Cell = { cost: number[]; counts: number[] }
  const solve = (order: PriorityKey[]): Cell[] => {
    const crit = order.filter((k) => k !== 'extension') // additive criteria, lexicographic
    const unit = (i: number) => crit.map((k) => (k === 'sections' ? 1 : isPref[i] ? 0 : 1))
    const less = (a: number[], b: number[]) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false }
    let best: (Cell | null)[] = new Array(n + 1).fill(null)
    best[0] = { cost: crit.map(() => 0), counts: new Array(lens.length).fill(0) }
    for (let i = 0; i < lens.length; i++) {
      const step = lens[i] / g, u = unit(i)
      const next: (Cell | null)[] = best.map((c) => c)
      for (let s = 0; s <= n; s++) {
        const base = best[s]
        if (!base) continue
        for (let c = 1; c <= caps[i]; c++) {
          const t = s + c * step
          if (t > n) break
          const cost = base.cost.map((v, k) => v + c * u[k])
          const cur = next[t]
          if (!cur || less(cost, cur.cost)) { const counts = base.counts.slice(); counts[i] += c; next[t] = { cost, counts } }
        }
      }
      best = next
    }
    const out: Cell[] = []
    for (let s = Math.ceil(lo / g); s <= n; s++) { const c = best[s]; if (c && ((s * g >= lo && s * g <= hi) || (zeroOk && s * g === Ru))) out.push(c) }
    return out
  }
  const build = (c: Cell) => evaluateRods(requiredLength, rods.map((r, i) => ({ rodId: r.id, name: r.name, length: r.length, qty: c.counts[i] })).filter((i) => i.qty > 0), opt.rods, main)

  const prio = opt.priorities ?? DEFAULT_PRIORITIES
  const ordA = prio, ordB: PriorityKey[] = ['sections', 'extension', 'preferred'], ordC: PriorityKey[] = ['preferred', 'extension', 'sections']
  const pool = new Map<string, RodAssembly>()
  const add = (cells: Cell[]) => { for (const c of cells) { const a = build(c); if (a.status === 'VALID') pool.set(keyOf(a), a) } }
  const mainCells = solve(ordA); add(mainCells); add(solve(ordB)); add(solve(ordC))
  const all = [...pool.values()]

  if (all.length === 0) {
    if (rods.length === 0) failure.push({ code: 'NO_RODS_ENABLED', severity: 'error' })
    failure.push({ code: 'NO_COMBINATION', severity: 'error', params: { required: requiredLength, min: fromU(lo), max: fromU(hi), lengths: rods.map((r) => r.length).join(', ') || '—', mainRod: main.length } })
    failure.push({ code: 'SUGGEST_ADD_ROD', severity: 'info' }, { code: 'SUGGEST_ENABLE_RODS', severity: 'info' }, { code: 'SUGGEST_CHECK_MAIN_ROD', severity: 'info' })
    return empty(failure)
  }
  const best = [...all].sort(comparator(ordA, opt.rods))[0]
  const used = new Set([keyOf(best)])
  const pick = (order: PriorityKey[]) => { const c = [...all].sort(comparator(order, opt.rods)).find((a) => !used.has(keyOf(a))); if (c) used.add(keyOf(c)); return c }
  const alternatives: SearchResult['alternatives'] = []
  const a1 = pick(ordB); if (a1) alternatives.push({ label: 'ALT1', assembly: a1 })
  const a2 = pick(ordC); if (a2) alternatives.push({ label: 'ALT2', assembly: a2 })
  return { recommended: best, alternatives, candidateCount: mainCells.length, truncated: false, failure: [] }
}
