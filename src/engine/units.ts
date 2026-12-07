// Unit conversion engine – pure functions, no UI dependencies.
// Every category has a base unit; factor = how many base units in 1 of this unit.

export interface UnitDef { id: string; label: string; factor: number }
export interface Category { id: string; units: UnitDef[]; base: string; kind?: 'linear' | 'temperature' }

const u = (id: string, factor: number, label = id): UnitDef => ({ id, label, factor })

export const CATEGORIES: Category[] = [
  { id: 'length', base: 'm', units: [u('mm', 0.001), u('cm', 0.01), u('m', 1), u('km', 1000), u('inch', 0.0254), u('ft', 0.3048), u('yard', 0.9144), u('mile', 1609.344)] },
  { id: 'area', base: 'm²', units: [u('mm²', 1e-6), u('cm²', 1e-4), u('m²', 1), u('km²', 1e6), u('hectare', 10000), u('acre', 4046.8564224), u('ft²', 0.09290304)] },
  { id: 'volume', base: 'm³', units: [u('mm³', 1e-9), u('cm³', 1e-6), u('m³', 1), u('L', 0.001), u('mL', 1e-6), u('US gallon', 0.003785411784), u('ft³', 0.028316846592)] },
  { id: 'pressure', base: 'Pa', units: [u('Pa', 1), u('kPa', 1e3), u('MPa', 1e6), u('bar', 1e5), u('psi', 6894.757293168), u('kgf/cm²', 98066.5), u('kgf/m²', 9.80665)] },
  { id: 'force', base: 'N', units: [u('N', 1), u('kN', 1e3), u('MN', 1e6), u('kgf', 9.80665), u('tf', 9806.65), u('lbf', 4.4482216152605)] },
  { id: 'mass', base: 'kg', units: [u('mg', 1e-6), u('g', 1e-3), u('kg', 1), u('tonne', 1000), u('lb', 0.45359237)] },
  { id: 'density', base: 'kg/m³', units: [u('kg/m³', 1), u('g/cm³', 1000), u('t/m³', 1000), u('lb/ft³', 16.01846337396014)] },
  { id: 'stress', base: 'Pa', units: [u('Pa', 1), u('kPa', 1e3), u('MPa', 1e6), u('GPa', 1e9), u('psi', 6894.757293168), u('ksi', 6894757.293168)] },
  { id: 'temperature', base: 'K', kind: 'temperature', units: [u('°C', 1), u('°F', 1), u('K', 1)] },
  { id: 'velocity', base: 'm/s', units: [u('m/s', 1), u('km/h', 1 / 3.6), u('ft/s', 0.3048)] },
]

export function getCategory(id: string): Category {
  const c = CATEGORIES.find((c) => c.id === id)
  if (!c) throw new Error(`Unknown category ${id}`)
  return c
}

function toKelvin(v: number, unit: string): number {
  if (unit === '°C') return v + 273.15
  if (unit === '°F') return ((v - 32) * 5) / 9 + 273.15
  return v
}
function fromKelvin(k: number, unit: string): number {
  if (unit === '°C') return k - 273.15
  if (unit === '°F') return ((k - 273.15) * 9) / 5 + 32
  return k
}

export interface ConversionResult { value: number; factor: number | null; formula: string }

/** Convert with full precision (no rounding). */
export function convert(categoryId: string, value: number, from: string, to: string): ConversionResult {
  const cat = getCategory(categoryId)
  if (!Number.isFinite(value)) throw new Error('Invalid value')
  if (cat.kind === 'temperature') {
    const out = fromKelvin(toKelvin(value, from), to)
    const f: Record<string, string> = {
      '°C>°F': '°F = °C × 9/5 + 32', '°F>°C': '°C = (°F − 32) × 5/9', '°C>K': 'K = °C + 273.15',
      'K>°C': '°C = K − 273.15', '°F>K': 'K = (°F − 32) × 5/9 + 273.15', 'K>°F': '°F = (K − 273.15) × 9/5 + 32',
    }
    return { value: out, factor: null, formula: from === to ? `${to} = ${from}` : f[`${from}>${to}`] }
  }
  const a = cat.units.find((x) => x.id === from)
  const b = cat.units.find((x) => x.id === to)
  if (!a || !b) throw new Error('Unknown unit')
  const factor = a.factor / b.factor
  return { value: value * factor, factor, formula: `1 ${from} = ${formatNumber(factor, 12)} ${to}` }
}

/** Format: fixed decimals for normal numbers, scientific for very large/small. */
export function formatNumber(v: number, decimals = 6, scientific: 'auto' | 'always' | 'never' = 'auto'): string {
  if (!Number.isFinite(v)) return '—'
  if (v === 0) return '0'
  const abs = Math.abs(v)
  const sci = scientific === 'always' || (scientific === 'auto' && (abs >= 1e9 || abs < 1e-6))
  if (sci) return v.toExponential(Math.min(decimals, 12)).replace(/\.?0+e/, 'e')
  const s = v.toFixed(Math.min(decimals, 12))
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}
