// Module B calculation engine: assembly geometry + platform + rod search. No UI imports.
import {
  DEFAULT_PRIORITIES, evaluateRods, searchRods, fromU, toU,
  type Issue, type MainRodSpec, type PriorityKey, type RodAssembly, type RodItem, type RodType, type SearchResult, type Status,
} from './rods'

export const ENGINE_VERSION = 'moduleB-2.0.0'

export type EquipmentKind = 'piston' | 'samplingTube' | 'spt' | 'vst'
export type AssemblyPosition = 'below' | 'above' | 'within'

/** Physical assembly definition. physicalLength and effectiveContribution are SEPARATE properties. */
export interface AssemblyDefinition {
  kind: EquipmentKind
  name: string
  physicalLength: number
  position: AssemblyPosition
  referencePoint: string
  /** Signed axial length E that the equipment contributes toward the target depth: R = D − E */
  effectiveContribution: number
  includedInDepth: boolean
  verified: boolean
}

export interface EquipmentConfig {
  id: string
  name: string
  mainRod: MainRodSpec
  rods: RodType[]
  assemblies: Record<EquipmentKind, AssemblyDefinition>
  samplingTubeLengths: number[]
  sptPenetration: number
  /** Which depth the rod string must reach for SPT. Must be confirmed by user. */
  sptRodReference: 'penetration' | 'bottom'
  platform: { enabled: boolean; height: number }
  priorities: PriorityKey[]
  isDefault?: boolean
}

export function defaultConfig(id = 'cfg-default', name = 'Standard'): EquipmentConfig {
  const rodLens = [4.6, 3.0, 2.3, 1.7, 1.0, 0.8, 0.5]
  const asm = (kind: EquipmentKind, name: string, len: number): AssemblyDefinition => ({
    kind, name, physicalLength: len, position: 'below', referencePoint: 'top-of-equipment', effectiveContribution: 0, includedInDepth: false, verified: false,
  })
  return {
    id, name,
    mainRod: { length: 3.0, minExtension: 0 },
    rods: rodLens.map((l, i) => ({ id: `rod-${i + 1}`, name: `Drilling Rod ${l.toFixed(1)} m`, length: l, enabled: true, preferred: l === 4.6, maxQty: null })),
    assemblies: {
      piston: asm('piston', 'Piston Sampler', 1.3),
      samplingTube: asm('samplingTube', 'Sampling Tube', 2.3),
      spt: asm('spt', 'SPT Sampler', 0.8),
      vst: asm('vst', 'VST Equipment', 1.8),
    },
    samplingTubeLengths: [2.3, 3.3],
    sptPenetration: 0.45,
    sptRodReference: 'penetration',
    platform: { enabled: false, height: 0 },
    priorities: [...DEFAULT_PRIORITIES],
  }
}

export type RodMode = 'only46' | 'only30' | 'mixed' | 'manual'

export interface DrillingInput {
  kind: EquipmentKind
  config: EquipmentConfig
  depth: number                // piston: starting depth; tube/spt/vst: target depth
  sampleLength?: number        // piston
  equipmentLength?: number     // override of physical length (e.g. tube 2.3 / 3.3)
  mode: RodMode
  manualItems?: RodItem[]
  platformOverride?: { enabled: boolean; height: number }
}

export interface Step { key: string; formula: string; value: number | string }

export interface DrillingResult {
  kind: EquipmentKind
  ok: boolean                   // false => no valid configuration (or invalid input)
  status: Status
  issues: Issue[]
  depths: {
    investigation: number; platformHeight: number; calculationDepth: number
    start?: number; end?: number; pushing?: number
    boreholeBottom?: number; penetration?: number
  }
  equipment: { name: string; physicalLength: number; effectiveContribution: number; position: AssemblyPosition; verified: boolean }
  requiredRodSide: number       // R
  steps: Step[]
  recommended: RodAssembly | null
  alternatives: SearchResult['alternatives']
  manual: RodAssembly | null
  selected: RodAssembly | null  // what the diagram / results use
  searchInfo: { candidateCount: number; truncated: boolean }
  engineVersion: string
}

const round = (x: number) => Math.round(x * SC) / SC
const SC = 10000

function inputIssues(inp: DrillingInput): Issue[] {
  const e: Issue[] = []
  const bad = (code: string, params?: Record<string, string | number>) => e.push({ code, severity: 'error', params })
  if (!Number.isFinite(inp.depth)) bad('INPUT_DEPTH_MISSING')
  else if (inp.depth <= 0) bad('INPUT_DEPTH_POSITIVE')
  if (inp.kind === 'piston') {
    if (inp.sampleLength == null || !Number.isFinite(inp.sampleLength)) bad('INPUT_SAMPLE_MISSING')
    else if (inp.sampleLength <= 0) bad('INPUT_SAMPLE_POSITIVE')
  }
  const p = inp.platformOverride ?? inp.config.platform
  if (p.enabled && (!Number.isFinite(p.height) || p.height < 0)) bad('INPUT_PLATFORM_INVALID')
  if (!(inp.config.mainRod.length > 0)) bad('CONFIG_MAIN_ROD_INVALID')
  return e
}

export function computeDrilling(inp: DrillingInput): DrillingResult {
  const { config, kind } = inp
  const asm = config.assemblies[kind]
  const physical = inp.equipmentLength ?? asm.physicalLength
  const E = asm.includedInDepth ? asm.effectiveContribution : 0
  const plat = inp.platformOverride ?? config.platform
  const platformHeight = plat.enabled ? plat.height : 0 // applied exactly once, here.

  const base: DrillingResult = {
    kind, ok: false, status: 'INCOMPLETE', issues: [], depths: { investigation: inp.depth, platformHeight, calculationDepth: NaN },
    equipment: { name: asm.name, physicalLength: physical, effectiveContribution: E, position: asm.position, verified: asm.verified },
    requiredRodSide: NaN, steps: [], recommended: null, alternatives: [], manual: null, selected: null,
    searchInfo: { candidateCount: 0, truncated: false }, engineVersion: ENGINE_VERSION,
  }
  const errs = inputIssues(inp)
  if (errs.length) return { ...base, issues: errs }

  // Depth the rod string must reach (investigation reference), before platform & equipment.
  const steps: Step[] = []
  let reach = inp.depth
  const d = base.depths
  if (kind === 'piston') {
    d.start = inp.depth; d.pushing = inp.depth; d.end = round(inp.depth + (inp.sampleLength as number))
    steps.push({ key: 'step.pushing', formula: 'pushing depth = starting sampling depth (sample length NOT added)', value: d.pushing })
    steps.push({ key: 'step.interval', formula: `${d.start} → ${d.end} (= start + ${inp.sampleLength})`, value: `${d.start}–${d.end}` })
    reach = d.pushing
  } else if (kind === 'spt') {
    d.boreholeBottom = inp.depth; d.penetration = round(inp.depth + config.sptPenetration)
    steps.push({ key: 'step.sptPenetration', formula: `penetration depth = ${inp.depth} + ${config.sptPenetration}`, value: d.penetration })
    reach = config.sptRodReference === 'penetration' ? d.penetration : d.boreholeBottom
  }

  const D = round(reach + platformHeight)
  d.calculationDepth = D
  steps.push({ key: 'step.platform', formula: plat.enabled ? `D = ${reach} + ${platformHeight} (platform)` : `D = ${reach} (platform disabled)`, value: D })
  const R = round(D - E)
  steps.push({ key: 'step.requiredRod', formula: `R = D − E = ${D} − ${E}`, value: R })
  steps.push({ key: 'step.mainRodRange', formula: `${config.mainRod.minExtension} ≤ M ≤ ${config.mainRod.length};  ΣL ∈ [${round(R - config.mainRod.length)}, ${round(R - config.mainRod.minExtension)}]`, value: config.mainRod.length })

  const issues: Issue[] = []
  if (!asm.verified) issues.push({ code: 'ASSEMBLY_UNVERIFIED', severity: 'warning', params: { name: asm.name } })
  if (kind === 'spt' && !asm.verified) issues.push({ code: 'SPT_REFERENCE_CONFIRM', severity: 'info' })
  if (R < 0) {
    return { ...base, depths: d, requiredRodSide: R, steps, issues: [...issues, { code: 'REQUIRED_ROD_NEGATIVE', severity: 'error', params: { R } }], status: 'INVALID' }
  }

  const onlyLength = inp.mode === 'only46' ? 4.6 : inp.mode === 'only30' ? 3.0 : null
  const search = searchRods({ requiredLength: R, rods: config.rods, main: config.mainRod, onlyLength, priorities: config.priorities })

  let manual: RodAssembly | null = null
  let selected: RodAssembly | null = search.recommended
  if (inp.mode === 'manual') {
    manual = evaluateRods(R, inp.manualItems ?? [], config.rods, config.mainRod)
    selected = manual
    // Level 1: when manual is invalid, the engine still offers searched alternatives.
  }
  let status: Status
  const allIssues = [...issues]
  if (inp.mode === 'manual') {
    allIssues.push(...(manual as RodAssembly).issues)
    if (manual!.status === 'INVALID') allIssues.push(...search.failure)
  } else {
    allIssues.push(...search.failure)
  }
  if (!selected || selected.status === 'INVALID') status = 'INVALID'
  else if (allIssues.some((i) => i.severity === 'warning') || selected.status === 'WARNING') status = 'WARNING'
  else status = 'VALID'
  if (status === 'INVALID' && selected && selected.status === 'INVALID') {/* keep: selected is shown only as rejected */}
  steps.push({ key: 'step.extension', formula: selected ? `M = R − ΣL = ${R} − ${selected.rodTotal}` : 'M = n/a', value: selected ? selected.extension : '—' })

  return {
    ...base, ok: !!selected && selected.status !== 'INVALID', status, issues: allIssues, depths: d, requiredRodSide: R, steps,
    recommended: search.recommended, alternatives: search.alternatives, manual, selected,
    searchInfo: { candidateCount: search.candidateCount, truncated: search.truncated },
  }
}

export { fromU, toU }
