import { describe, it, expect } from 'vitest'
import { convert, CATEGORIES } from '../units'

describe('unit conversion', () => {
  it('MPa -> kgf/cm2', () => expect(convert('pressure', 20, 'MPa', 'kgf/cm²').value).toBeCloseTo(203.943243, 5))
  it('temperature offsets', () => {
    expect(convert('temperature', 100, '°C', '°F').value).toBeCloseTo(212, 10)
    expect(convert('temperature', 32, '°F', '°C').value).toBeCloseTo(0, 10)
    expect(convert('temperature', 0, '°C', 'K').value).toBeCloseTo(273.15, 10)
    expect(convert('temperature', -40, '°C', '°F').value).toBeCloseTo(-40, 10)
  })
  it('reverse round-trip for all categories', () => {
    for (const c of CATEGORIES) for (const a of c.units) for (const b of c.units) {
      const v = convert(c.id, 123.456, a.id, b.id).value
      expect(convert(c.id, v, b.id, a.id).value).toBeCloseTo(123.456, 6)
    }
  })
  it('known values', () => {
    expect(convert('length', 1, 'mile', 'm').value).toBeCloseTo(1609.344, 8)
    expect(convert('force', 1, 'tf', 'kN').value).toBeCloseTo(9.80665, 8)
    expect(convert('density', 1, 'g/cm³', 'lb/ft³').value).toBeCloseTo(62.42796, 4)
    expect(convert('velocity', 36, 'km/h', 'm/s').value).toBeCloseTo(10, 10)
  })
})
