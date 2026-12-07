import { describe, it, expect } from 'vitest'
import { evaluateRods, searchRods, type RodType } from '../rods'
import { computeDrilling, defaultConfig } from '../drilling'

const config = defaultConfig()
const rods = config.rods
const main = config.mainRod
const rod = (len: number) => rods.find((r) => r.length === len)!
const item = (len: number, qty: number) => ({ rodId: rod(len).id, name: rod(len).name, length: len, qty })

describe('required engineering cases (evaluateRods)', () => {
  it('TEST 01: R=18, 3x4.6 + 1x1.7 -> M=2.5 VALID', () => {
    const a = evaluateRods(18, [item(4.6, 3), item(1.7, 1)], rods, main)
    expect(a.rodTotal).toBeCloseTo(15.5, 10); expect(a.extension).toBeCloseTo(2.5, 10)
    expect(a.total).toBeCloseTo(18, 10); expect(a.status).toBe('VALID')
  })
  it('TEST 02: R=19, 4x4.6 -> M=0.6 VALID', () => {
    const a = evaluateRods(19, [item(4.6, 4)], rods, main)
    expect(a.extension).toBeCloseTo(0.6, 10); expect(a.total).toBeCloseTo(19, 10); expect(a.status).toBe('VALID')
  })
  it('TEST 03: R=20, 3x4.6 + 1x3.0 -> M=3.2 INVALID, search finds another', () => {
    const a = evaluateRods(20, [item(4.6, 3), item(3.0, 1)], rods, main)
    expect(a.rodTotal).toBeCloseTo(16.8, 10); expect(a.extension).toBeCloseTo(3.2, 10); expect(a.status).toBe('INVALID')
    expect(a.issues.some((i) => i.code === 'EXTENSION_EXCEEDS_MAX')).toBe(true)
    const s = searchRods({ requiredLength: 20, rods, main })
    expect(s.recommended).not.toBeNull()
    expect(s.recommended!.status).toBe('VALID')
    expect(s.recommended!.extension).toBeLessThanOrEqual(3)
    expect(s.recommended!.extension).toBeGreaterThanOrEqual(0)
  })
  it('TEST 04: R=10, 2x4.6 -> M=0.8 VALID', () => {
    const a = evaluateRods(10, [item(4.6, 2)], rods, main)
    expect(a.extension).toBeCloseTo(0.8, 10); expect(a.total).toBeCloseTo(10, 10); expect(a.status).toBe('VALID')
  })
  it('TEST 05: no combination -> failure with explanation and suggestions', () => {
    const only46: RodType[] = [{ id: 'a', name: '4.6', length: 4.6, enabled: true }]
    const s = searchRods({ requiredLength: 8.5, rods: only46, main })
    expect(s.recommended).toBeNull(); expect(s.alternatives).toHaveLength(0)
    const codes = s.failure.map((f) => f.code)
    expect(codes).toContain('NO_COMBINATION'); expect(codes).toContain('SUGGEST_ADD_ROD')
    const r = computeDrilling({ kind: 'vst', config: { ...config, rods: only46 }, depth: 8.5, mode: 'mixed' })
    expect(r.ok).toBe(false); expect(r.status).toBe('INVALID'); expect(r.selected).toBeNull()
  })
})

describe('search invariants', () => {
  it('every recommended/alternative result satisfies 0 <= M <= Mmax and sums exactly', () => {
    for (const Rr of [0.5, 2.9, 3, 3.1, 7.7, 10.3, 18, 19, 20, 23.5, 31.4, 45.6, 60]) {
      const s = searchRods({ requiredLength: Rr, rods, main, maxCandidates: 3000 })
      for (const a of [s.recommended, ...s.alternatives.map((x) => x.assembly)]) {
        if (!a) continue
        expect(a.extension).toBeGreaterThanOrEqual(-1e-9); expect(a.extension).toBeLessThanOrEqual(3 + 1e-9)
        expect(Math.round((a.rodTotal + a.extension) * 1000)).toBe(Math.round(Rr * 1000))
      }
    }
  })
  it('brute-force reference agrees on feasibility (small rod set)', () => {
    const small: RodType[] = [4.6, 2.3, 1.7].map((l, i) => ({ id: `s${i}`, name: `${l}`, length: l, enabled: true }))
    const mainFree = { length: 3, minExtension: 0, required: false }
    for (let R = 1; R <= 30; R += 0.1) {
      const Rr = Math.round(R * 10) / 10
      let ref = false
      for (let a = 0; a <= 7 && !ref; a++) for (let b = 0; b <= 14 && !ref; b++) for (let c = 0; c <= 18 && !ref; c++) {
        const sum = Math.round((a * 4.6 + b * 2.3 + c * 1.7) * 10)
        const M = Math.round(Rr * 10) - sum
        if (M >= 0 && M <= 30) ref = true
      }
      expect(searchRods({ requiredLength: Rr, rods: small, main: mainFree }).recommended !== null).toBe(ref)
    }
  })
  it('never uses disabled rods; respects inventory limits; mode only 4.6', () => {
    const r2 = rods.map((r) => (r.length === 4.6 ? { ...r, enabled: false } : r))
    const s = searchRods({ requiredLength: 18, rods: r2, main })
    expect(s.recommended!.items.every((i) => i.length !== 4.6)).toBe(true)
    const lim = rods.map((r) => (r.length === 4.6 ? { ...r, maxQty: 2 } : r))
    const s2 = searchRods({ requiredLength: 18, rods: lim, main })
    expect(s2.recommended!.items.find((i) => i.length === 4.6)?.qty ?? 0).toBeLessThanOrEqual(2)
    const s3 = searchRods({ requiredLength: 19, rods, main, onlyLength: 4.6 })
    expect(searchRods({ requiredLength: 18, rods, main, onlyLength: 4.6 }).recommended).toBeNull()
    expect(s3.recommended!.items).toHaveLength(1); expect(s3.recommended!.items[0].length).toBe(4.6)
  })
  it('alternatives are distinct from each other and the recommendation', () => {
    const s = searchRods({ requiredLength: 25, rods, main })
    const keys = [s.recommended!, ...s.alternatives.map((a) => a.assembly)].map((a) => a.items.map((i) => `${i.length}x${i.qty}`).sort().join('|'))
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('floating point: 0.1 + 0.2 style depths stay exact', () => {
    const a = evaluateRods(0.3, [{ rodId: 'x', name: 'x', length: 0.1, qty: 3 }], [], main)
    expect(a.extension).toBe(0)
  })
})

describe('optimality vs brute force', () => {
  it('recommended = smallest M >= 0.1, then fewest sections (default priorities)', () => {
    const set: RodType[] = [4.6, 3.0, 2.3, 1.7].map((l, i) => ({ id: `o${i}`, name: `${l}`, length: l, enabled: true }))
    for (let k = 10; k <= 400; k += 7) {
      const R = k / 10
      let best: { M: number; n: number } | null = null
      for (let a = 0; a <= 9; a++) for (let b = 0; b <= 12; b++) for (let c = 0; c <= 18; c++) for (let d = 0; d <= 22; d++) {
        const M = k - Math.round((a * 4.6 + b * 3 + c * 2.3 + d * 1.7) * 10)
        if (M < 1 || M > 30) continue
        const n = a + b + c + d
        if (!best || M < best.M || (M === best.M && n < best.n)) best = { M, n }
      }
      const r = searchRods({ requiredLength: R, rods: set, main }).recommended
      if (!best) expect(r).toBeNull()
      else { expect(r).not.toBeNull(); expect(Math.round(r!.extension * 10)).toBe(best.M); expect(r!.sections).toBe(best.n) }
    }
  })
})

describe('module B calculations', () => {
  it('platform height applied exactly once', () => {
    const cfg = { ...defaultConfig(), platform: { enabled: true, height: 3.5 } }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed' })
    expect(r.depths.calculationDepth).toBe(23.5); expect(r.requiredRodSide).toBe(23.5)
    const r2 = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed', platformOverride: { enabled: false, height: 3.5 } })
    expect(r2.requiredRodSide).toBe(20)
  })
  it('piston: pushing depth = start depth, sample length not added', () => {
    const r = computeDrilling({ kind: 'piston', config: defaultConfig(), depth: 17, sampleLength: 1, mode: 'mixed' })
    expect(r.depths.pushing).toBe(17); expect(r.depths.end).toBe(18); expect(r.requiredRodSide).toBe(17)
  })
  it('SPT: depth 12 -> bottom 12.45, 0.8 m sampler always used, R = 11.65, stick-up reported', () => {
    const r = computeDrilling({ kind: 'spt', config: defaultConfig(), depth: 12, mode: 'mixed' })
    expect(r.depths.boreholeBottom).toBe(12); expect(r.depths.penetration).toBe(12.45)
    expect(r.equipment.physicalLength).toBe(0.8); expect(r.equipment.effectiveContribution).toBe(0.8)
    expect(r.requiredRodSide).toBe(11.65)
    const a = r.selected!
    expect(Math.round((a.rodTotal + a.extension + 0.8) * 1e4)).toBe(124500)
    expect(a.extension).toBeGreaterThanOrEqual(0.1)
    expect(r.stickUp).toBeCloseTo(3 - a.extension, 10)
    expect(r.status).toBe('VALID')
  })
  it('SPT ignores stale saved config values (older configs with E=0 / unverified / other length)', () => {
    const cfg = defaultConfig(); cfg.assemblies.spt = { ...cfg.assemblies.spt, includedInDepth: false, effectiveContribution: 0, verified: false, physicalLength: 1.1 }
    const r = computeDrilling({ kind: 'spt', config: cfg, depth: 12, mode: 'mixed', equipmentLength: 2 })
    expect(r.equipment.physicalLength).toBe(0.8); expect(r.requiredRodSide).toBe(11.65); expect(r.status).toBe('VALID')
  })
  it('Main Rod is ALWAYS used: M >= 0.1 for every recommended/alternative result, incl. exact rod fits', () => {
    for (const kind of ['vst', 'piston', 'samplingTube', 'spt'] as const) for (const d of [5, 9.2, 10, 13.8, 18.4, 18, 20, 22.1, 27.6, 35, 55]) {
      const cfg = defaultConfig(); cfg.assemblies.vst.verified = true
      const r = computeDrilling({ kind, config: cfg, depth: d, sampleLength: 1, mode: 'mixed' })
      for (const a of [r.recommended, ...r.alternatives.map((x) => x.assembly)]) { if (a) { expect(a.extension).toBeGreaterThanOrEqual(0.1 - 1e-9); expect(a.extension).toBeLessThanOrEqual(3 + 1e-9) } }
    }
  })
  it('exact fit with rods only (M = 0) is rejected when the Main Rod is mandatory, accepted when switched off', () => {
    const cfg = defaultConfig()
    const need = computeDrilling({ kind: 'vst', config: cfg, depth: 18.4, mode: 'only46' })
    expect(need.recommended).toBeNull(); expect(need.status).toBe('INVALID')
    const free = defaultConfig(); free.mainRod.required = false; free.mainRod.minExtension = 0
    expect(computeDrilling({ kind: 'vst', config: free, depth: 18.4, mode: 'only46' }).recommended!.extension).toBe(0)
  })
  it('old saved configuration (no required flag, minExtension 0) still gets the mandatory Main Rod', () => {
    const cfg = defaultConfig(); cfg.mainRod = { length: 3, minExtension: 0 }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 18.4, mode: 'mixed' })
    expect(r.recommended!.extension).toBeGreaterThanOrEqual(0.1)
  })
  it('effective contribution E is used only when included, and is separate from physical length', () => {
    const cfg = defaultConfig()
    cfg.assemblies.vst = { ...cfg.assemblies.vst, includedInDepth: true, effectiveContribution: 1.8, verified: true }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed' })
    expect(r.requiredRodSide).toBe(18.2); expect(r.equipment.physicalLength).toBe(1.8)
  })
  it('unverified assembly gives WARNING, never silently VALID', () => {
    const r = computeDrilling({ kind: 'vst', config: defaultConfig(), depth: 18, mode: 'mixed' })
    expect(r.status).toBe('WARNING'); expect(r.issues.some((i) => i.code === 'ASSEMBLY_UNVERIFIED')).toBe(true)
  })
  it('verified assembly with valid rods gives VALID', () => {
    const cfg = defaultConfig(); cfg.assemblies.vst.verified = true
    expect(computeDrilling({ kind: 'vst', config: cfg, depth: 18, mode: 'mixed' }).status).toBe('VALID')
  })
  it('invalid or missing inputs are rejected', () => {
    expect(computeDrilling({ kind: 'vst', config: defaultConfig(), depth: NaN, mode: 'mixed' }).status).toBe('INCOMPLETE')
    expect(computeDrilling({ kind: 'vst', config: defaultConfig(), depth: -3, mode: 'mixed' }).ok).toBe(false)
    expect(computeDrilling({ kind: 'piston', config: defaultConfig(), depth: 5, mode: 'mixed' }).ok).toBe(false)
  })
  it('manual mode flags >3 m extension as INVALID and still offers searched alternatives', () => {
    const cfg = defaultConfig(); cfg.assemblies.vst.verified = true
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'manual', manualItems: [item(4.6, 3), item(3.0, 1)] })
    expect(r.status).toBe('INVALID'); expect(r.recommended).not.toBeNull()
  })
  it('decimal depth and main rod length change', () => {
    const cfg = defaultConfig(); cfg.mainRod = { length: 2.0, minExtension: 0 }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 12.35, mode: 'mixed' })
    expect(r.recommended!.extension).toBeLessThanOrEqual(2)
  })
})
