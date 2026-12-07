import { describe, it, expect } from 'vitest'
import { evaluateRods, searchRods, type RodItem, type RodType } from '../rods'
import { computeDrilling, debugLog, defaultConfig, type EquipmentKind } from '../drilling'

const config = defaultConfig()
const rods = config.rods
const main = config.mainRod // default rule: Main Rod mandatory, minimum 1.0 m, maximum 3.0 m
const origMain = { length: 3, minExtension: 0, required: false, ruleVersion: 2 } // the original spec cases (no minimum)
const rod = (len: number) => rods.find((r) => r.length === len)!
const item = (len: number, qty: number): RodItem => ({ rodId: rod(len).id, name: rod(len).name, length: len, qty })
const manualItems = (list: [number, number][]) => list.map(([l, q]) => item(l, q))

describe('required engineering cases', () => {
  it('TEST 01: R=18, 3x4.6 + 1x1.7 -> M=2.5 VALID', () => {
    const a = evaluateRods(18, [item(4.6, 3), item(1.7, 1)], rods, main)
    expect(a.rodTotal).toBeCloseTo(15.5, 10); expect(a.extension).toBeCloseTo(2.5, 10)
    expect(a.total).toBeCloseTo(18, 10); expect(a.status).toBe('VALID')
  })
  it('TEST 02 (original, no minimum): R=19, 4x4.6 -> M=0.6 VALID', () => {
    const a = evaluateRods(19, [item(4.6, 4)], rods, origMain)
    expect(a.extension).toBeCloseTo(0.6, 10); expect(a.total).toBeCloseTo(19, 10); expect(a.status).toBe('VALID')
  })
  it('TEST 02 (new rule, minimum 1.0 m): the same plan is INVALID', () => {
    const a = evaluateRods(19, [item(4.6, 4)], rods, main)
    expect(a.status).toBe('INVALID'); expect(a.issues.some((i) => i.code === 'EXTENSION_BELOW_MIN')).toBe(true)
  })
  it('TEST 03: R=20, 3x4.6 + 1x3.0 -> M=3.2 INVALID, search finds another', () => {
    const a = evaluateRods(20, [item(4.6, 3), item(3.0, 1)], rods, main)
    expect(a.rodTotal).toBeCloseTo(16.8, 10); expect(a.extension).toBeCloseTo(3.2, 10); expect(a.status).toBe('INVALID')
    expect(a.issues.some((i) => i.code === 'EXTENSION_EXCEEDS_MAX')).toBe(true)
    const s = searchRods({ requiredLength: 20, rods, main })
    expect(s.recommended!.status).toBe('VALID')
    expect(s.recommended!.extension).toBeLessThanOrEqual(3); expect(s.recommended!.extension).toBeGreaterThanOrEqual(1)
  })
  it('TEST 04 (original, no minimum): R=10, 2x4.6 -> M=0.8 VALID; new rule -> INVALID', () => {
    const a = evaluateRods(10, [item(4.6, 2)], rods, origMain)
    expect(a.extension).toBeCloseTo(0.8, 10); expect(a.total).toBeCloseTo(10, 10); expect(a.status).toBe('VALID')
    expect(evaluateRods(10, [item(4.6, 2)], rods, main).status).toBe('INVALID')
  })
  it('TEST 05: no combination -> failure with explanation and suggestions', () => {
    const only46: RodType[] = [{ id: 'a', name: '4.6', length: 4.6, enabled: true }]
    const s = searchRods({ requiredLength: 8.5, rods: only46, main })
    expect(s.recommended).toBeNull(); expect(s.alternatives).toHaveLength(0)
    const codes = s.failure.map((f) => f.code)
    expect(codes).toContain('NO_COMBINATION'); expect(codes).toContain('SUGGEST_ADD_ROD')
    // VST 1.8 m: R = 6.8 - 1.8 = 5.0 -> sums {0, 4.6} give M = 5.0 (>3) or 0.4 (<1.0)
    const r = computeDrilling({ kind: 'vst', config: { ...config, rods: only46 }, depth: 6.8, mode: 'mixed' })
    expect(r.requiredRodSide).toBe(5); expect(r.ok).toBe(false); expect(r.status).toBe('INVALID'); expect(r.selected).toBeNull()
  })
})

describe('search invariants', () => {
  it('every recommended/alternative has 1.0 <= M <= 3.0 and sums exactly to R', () => {
    for (const Rr of [3, 3.1, 4, 7.7, 10.3, 18, 19, 20, 23.5, 31.4, 45.6, 60, 120]) {
      const s = searchRods({ requiredLength: Rr, rods, main })
      expect(s.recommended).not.toBeNull()
      for (const a of [s.recommended, ...s.alternatives.map((x) => x.assembly)]) {
        if (!a) continue
        expect(a.extension).toBeGreaterThanOrEqual(1 - 1e-9); expect(a.extension).toBeLessThanOrEqual(3 + 1e-9)
        expect(Math.round((a.rodTotal + a.extension) * 1000)).toBe(Math.round(Rr * 1000))
      }
    }
  })
  it('brute-force reference agrees on feasibility (small rod set, optional Main Rod)', () => {
    const small: RodType[] = [4.6, 2.3, 1.7].map((l, i) => ({ id: `s${i}`, name: `${l}`, length: l, enabled: true }))
    for (let R = 1; R <= 30; R += 0.1) {
      const Rr = Math.round(R * 10) / 10
      let ref = false
      for (let a = 0; a <= 7 && !ref; a++) for (let b = 0; b <= 14 && !ref; b++) for (let c = 0; c <= 18 && !ref; c++) {
        const M = Math.round(Rr * 10) - Math.round((a * 4.6 + b * 2.3 + c * 1.7) * 10)
        if (M >= 0 && M <= 30) ref = true
      }
      expect(searchRods({ requiredLength: Rr, rods: small, main: { length: 3, minExtension: 0, required: false } }).recommended !== null).toBe(ref)
    }
  })
  it('never uses disabled rods; respects inventory limits; mode only 4.6', () => {
    const r2 = rods.map((r) => (r.length === 4.6 ? { ...r, enabled: false } : r))
    expect(searchRods({ requiredLength: 18, rods: r2, main }).recommended!.items.every((i) => i.length !== 4.6)).toBe(true)
    const lim = rods.map((r) => (r.length === 4.6 ? { ...r, maxQty: 2 } : r))
    expect(searchRods({ requiredLength: 18, rods: lim, main }).recommended!.items.find((i) => i.length === 4.6)?.qty ?? 0).toBeLessThanOrEqual(2)
    const s3 = searchRods({ requiredLength: 20, rods, main, onlyLength: 4.6 })
    expect(s3.recommended!.items).toHaveLength(1); expect(s3.recommended!.items[0].length).toBe(4.6)
    expect(searchRods({ requiredLength: 18, rods, main, onlyLength: 4.6 }).recommended).toBeNull()
  })
  it('alternatives are distinct from each other and the recommendation', () => {
    const s = searchRods({ requiredLength: 25, rods, main })
    const keys = [s.recommended!, ...s.alternatives.map((a) => a.assembly)].map((a) => a.items.map((i) => `${i.length}x${i.qty}`).sort().join('|'))
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('floating point: 0.1 + 0.2 style depths stay exact', () => {
    expect(evaluateRods(0.3, [{ rodId: 'x', name: 'x', length: 0.1, qty: 3 }], [], origMain).extension).toBe(0)
  })
})

describe('optimality vs brute force', () => {
  it('recommended = smallest M >= 1.0, then fewest sections (default priorities)', () => {
    const set: RodType[] = [4.6, 3.0, 2.3, 1.7].map((l, i) => ({ id: `o${i}`, name: `${l}`, length: l, enabled: true }))
    for (let k = 10; k <= 400; k += 7) {
      const R = k / 10
      let best: { M: number; n: number } | null = null
      for (let a = 0; a <= 9; a++) for (let b = 0; b <= 12; b++) for (let c = 0; c <= 18; c++) for (let d = 0; d <= 22; d++) {
        const M = k - Math.round((a * 4.6 + b * 3 + c * 2.3 + d * 1.7) * 10)
        if (M < 10 || M > 30) continue
        const n = a + b + c + d
        if (!best || M < best.M || (M === best.M && n < best.n)) best = { M, n }
      }
      const r = searchRods({ requiredLength: R, rods: set, main }).recommended
      if (!best) expect(r).toBeNull()
      else { expect(r).not.toBeNull(); expect(Math.round(r!.extension * 10)).toBe(best.M); expect(r!.sections).toBe(best.n) }
    }
  })
})

describe('module B: tool length always counted (ActualDepth = Tool + Rods + MainRod - Floor)', () => {
  it('SPEC EXAMPLE 1: target 10.0, piston 1.3, rods 7.6, main rod 1.1 -> 10.0 VALID', () => {
    const r = computeDrilling({ kind: 'piston', config, depth: 10, sampleLength: 1, mode: 'manual', manualItems: manualItems([[4.6, 1], [3.0, 1]]) })
    expect(r.requiredRodSide).toBe(8.7)
    expect(r.manual!.rodTotal).toBeCloseTo(7.6, 10); expect(r.manual!.extension).toBeCloseTo(1.1, 10)
    const log = debugLog(r, r.manual!, 'manual')
    expect(log.ToolLength).toBe(1.3); expect(log.ActualDepth).toBeCloseTo(10, 10); expect(log.IsValid).toBe(true); expect(r.status).toBe('VALID')
  })
  it('SPEC EXAMPLE 2: target 10.0, sampling tube 2.3, rods 6.7, main rod 1.0 -> 10.0 VALID (1.0 is allowed)', () => {
    const r = computeDrilling({ kind: 'samplingTube', config, depth: 10, equipmentLength: 2.3, mode: 'manual', manualItems: manualItems([[3.0, 1], [1.7, 1], [1.0, 2]]) })
    expect(r.manual!.rodTotal).toBeCloseTo(6.7, 10); expect(r.manual!.extension).toBeCloseTo(1.0, 10)
    expect(debugLog(r, r.manual!, 'manual').ActualDepth).toBeCloseTo(10, 10); expect(r.status).toBe('VALID')
  })
  it('remainder below 1.0 m is rejected (0.6 m) and the engine proposes other valid rods instead', () => {
    const r = computeDrilling({ kind: 'piston', config, depth: 10, sampleLength: 1, mode: 'manual', manualItems: manualItems([[4.6, 1], [3.0, 1], [0.5, 1]]) })
    expect(r.manual!.extension).toBeCloseTo(0.6, 10); expect(r.status).toBe('INVALID'); expect(debugLog(r, r.manual!, 'manual').IsValid).toBe(false)
    expect(r.recommended).not.toBeNull(); expect(r.recommended!.extension).toBeGreaterThanOrEqual(1)
  })
  it('all four tools subtract their full length (R = reach - ToolLength) and are VALID', () => {
    const cases: [EquipmentKind, number, number][] = [['piston', 20 - 1.3, 1.3], ['samplingTube', 20 - 2.3, 2.3], ['spt', 20.45 - 0.8, 0.8], ['vst', 20 - 1.8, 1.8]]
    for (const [kind, R, tool] of cases) {
      const r = computeDrilling({ kind, config, depth: 20, sampleLength: 1, equipmentLength: kind === 'samplingTube' ? 2.3 : undefined, mode: 'mixed' })
      expect(r.equipment.physicalLength).toBe(tool); expect(r.requiredRodSide).toBeCloseTo(R, 9); expect(r.status).toBe('VALID')
      const log = debugLog(r, r.selected!, 'mixed')
      expect(log.IsValid).toBe(true); expect(log.ToolLength).toBe(tool); expect(log.ActualDepth).toBeCloseTo(log.TargetDepth, 9)
    }
  })
  it('stale saved flags (E = 0, not included, unverified) are ignored: tool length still counted', () => {
    const cfg = defaultConfig(); cfg.assemblies.vst = { ...cfg.assemblies.vst, includedInDepth: false, effectiveContribution: 0, verified: false }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed' })
    expect(r.requiredRodSide).toBe(18.2); expect(r.status).toBe('VALID'); expect(r.issues.some((i) => i.code === 'ASSEMBLY_UNVERIFIED')).toBe(false)
  })
  it('platform: required string = depth + floor - tool, applied exactly once', () => {
    const cfg = { ...defaultConfig(), platform: { enabled: true, height: 3.5 } }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed' })
    expect(r.depths.calculationDepth).toBe(23.5); expect(r.requiredRodSide).toBe(21.7)
    const log = debugLog(r, r.selected!, 'mixed'); expect(log.FloorHeight).toBe(3.5); expect(log.ActualDepth).toBeCloseTo(20, 9)
    expect(computeDrilling({ kind: 'vst', config: cfg, depth: 20, mode: 'mixed', platformOverride: { enabled: false, height: 3.5 } }).requiredRodSide).toBe(18.2)
  })
  it('piston: pushing depth = start depth, sample length not added', () => {
    const r = computeDrilling({ kind: 'piston', config, depth: 17, sampleLength: 1, mode: 'mixed' })
    expect(r.depths.pushing).toBe(17); expect(r.depths.end).toBe(18); expect(r.requiredRodSide).toBe(15.7)
  })
  it('SPT: depth 12 -> bottom 12.45, 0.8 m sampler always used, R = 11.65, stick-up reported', () => {
    const r = computeDrilling({ kind: 'spt', config, depth: 12, mode: 'mixed' })
    expect(r.depths.boreholeBottom).toBe(12); expect(r.depths.penetration).toBe(12.45)
    expect(r.equipment.physicalLength).toBe(0.8); expect(r.requiredRodSide).toBe(11.65)
    const a = r.selected!
    expect(Math.round((a.rodTotal + a.extension + 0.8) * 1e4)).toBe(124500)
    expect(a.extension).toBeGreaterThanOrEqual(1); expect(r.stickUp).toBeCloseTo(3 - a.extension, 10); expect(r.status).toBe('VALID')
  })
  it('SPT ignores stale saved length and an override', () => {
    const cfg = defaultConfig(); cfg.assemblies.spt = { ...cfg.assemblies.spt, physicalLength: 1.1 }
    const r = computeDrilling({ kind: 'spt', config: cfg, depth: 12, mode: 'mixed', equipmentLength: 2 })
    expect(r.equipment.physicalLength).toBe(0.8); expect(r.requiredRodSide).toBe(11.65)
  })
  it('NEVER produces a Main Rod between 0 and 1.0 m, for every tool and many depths', () => {
    for (const kind of ['vst', 'piston', 'samplingTube', 'spt'] as const) for (let d = 3; d <= 80; d += 1.7) {
      const r = computeDrilling({ kind, config, depth: Math.round(d * 10) / 10, sampleLength: 1, mode: 'mixed' })
      for (const a of [r.recommended, ...r.alternatives.map((x) => x.assembly)]) {
        if (!a) continue
        expect(a.extension).toBeGreaterThanOrEqual(1 - 1e-9); expect(a.extension).toBeLessThanOrEqual(3 + 1e-9)
        const log = debugLog(r, a, 'mixed'); expect(log.IsValid).toBe(true); expect(log.ActualDepth).toBeGreaterThanOrEqual(log.TargetDepth - 1e-9)
      }
    }
  })
  it('exact fit with rods only (M = 0) is rejected by default, accepted when the Main Rod is made optional', () => {
    const need = computeDrilling({ kind: 'vst', config, depth: 20.2, mode: 'only46' }) // R = 18.4 = 4 x 4.6
    expect(need.recommended).toBeNull(); expect(need.status).toBe('INVALID')
    const free = defaultConfig(); free.mainRod.required = false; free.mainRod.minExtension = 1
    const r = computeDrilling({ kind: 'vst', config: free, depth: 20.2, mode: 'only46' })
    expect(r.recommended!.extension).toBe(0); expect(debugLog(r, r.recommended!, 'only46').IsValid).toBe(true)
    // optional Main Rod still never accepts 0 < M < 1.0
    const r2 = computeDrilling({ kind: 'vst', config: free, depth: 19.5, mode: 'only46' })
    expect(r2.recommended === null || r2.recommended.extension >= 1 || r2.recommended.extension === 0).toBe(true)
  })
  it('old saved configuration (no rule version, minimum 0 or 0.1) gets the 1.0 m minimum', () => {
    const cfg = defaultConfig(); cfg.mainRod = { length: 3, minExtension: 0.1 }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 20.2, mode: 'mixed' })
    expect(r.recommended!.extension).toBeGreaterThanOrEqual(1)
  })
  it('invalid or missing inputs are rejected', () => {
    expect(computeDrilling({ kind: 'vst', config, depth: NaN, mode: 'mixed' }).status).toBe('INCOMPLETE')
    expect(computeDrilling({ kind: 'vst', config, depth: -3, mode: 'mixed' }).ok).toBe(false)
    expect(computeDrilling({ kind: 'piston', config, depth: 5, mode: 'mixed' }).ok).toBe(false)
  })
  it('manual mode flags >3 m as INVALID and still offers searched alternatives', () => {
    const r = computeDrilling({ kind: 'vst', config, depth: 21.8, mode: 'manual', manualItems: manualItems([[4.6, 3], [3.0, 1]]) }) // R = 20 -> M = 3.2
    expect(r.status).toBe('INVALID'); expect(r.recommended).not.toBeNull()
  })
  it('decimal depth and a shorter Main Rod', () => {
    const cfg = defaultConfig(); cfg.mainRod = { length: 2.0, minExtension: 1.0, required: true, ruleVersion: 2 }
    const r = computeDrilling({ kind: 'vst', config: cfg, depth: 14.15, mode: 'mixed' })
    expect(r.recommended!.extension).toBeLessThanOrEqual(2); expect(r.recommended!.extension).toBeGreaterThanOrEqual(1)
  })
})
