import type { DrillingResult, EquipmentConfig, EquipmentKind } from '../../engine'

export interface Segment { kind: 'main' | 'rod' | 'equip'; name: string; length: number; start: number; end: number; color: string; note: string }
export interface Marker { label: string; depth: number; color: string }
export interface DiagramData { segments: Segment[]; markers: Marker[]; total: number; maxDepth: number; above: number; unverified: boolean }

const ROD_COLORS: Record<string, string> = { '4.6': '#2f6fdd', '3': '#2a9d8f', '2.3': '#7b5ea7', '1.7': '#d98e04', '1': '#6c8a2b', '0.8': '#b5651d', '0.5': '#6b7280' }
const EQ_COLORS: Record<EquipmentKind, string> = { piston: '#e8590c', samplingTube: '#0b7285', spt: '#c2255c', vst: '#2f9e44' }
const r4 = (x: number) => Math.round(x * 1e4) / 1e4

/** Builds a to-scale segment list from the ACTUAL selected assembly (never from the total length alone). */
export function buildDiagram(res: DrillingResult, _cfg: EquipmentConfig, labels: { main: string; rod: string; target: string; bottom: string; penetration: string; ground: string; top: string }): DiagramData | null {
  const sel = res.selected
  if (!res.ok || !sel) return null
  const parts: Omit<Segment, 'start' | 'end'>[] = []
  const eq = res.equipment
  const eqPart: Omit<Segment, 'start' | 'end'> = { kind: 'equip', name: eq.name, length: eq.physicalLength, color: EQ_COLORS[res.kind], note: `E=${r4(eq.effectiveContribution)}` }
  if (eq.position === 'above') parts.push(eqPart)
  const stick = res.stickUp ?? 0
  parts.push({ kind: 'main', name: labels.main, length: r4(sel.extension + stick), color: '#7048e8', note: `M=${r4(sel.extension)} in hole · ${r4(stick)} above` })
  const rods: Omit<Segment, 'start' | 'end'>[] = []
  for (const it of sel.items) for (let i = 0; i < it.qty; i++) rods.push({ kind: 'rod', name: `${labels.rod} ${it.length}`, length: it.length, color: ROD_COLORS[String(it.length)] ?? '#566a86', note: '' })
  rods.sort((p, q) => p.length - q.length) // shortest rod at the top, longest next to the tool
  if (eq.position === 'within' && rods.length) { parts.push(rods[0], eqPart, ...rods.slice(1)) } else parts.push(...rods)
  if (eq.position === 'below' || (eq.position === 'within' && !rods.length)) parts.push(eqPart)
  const above = r4(stick + (eq.position === 'above' ? eq.physicalLength : 0))
  let pos = -above
  const segments: Segment[] = parts.map((p) => { const s = { ...p, start: r4(pos), end: r4(pos + p.length) }; pos = s.end; return s })
  const ph = res.depths.platformHeight
  const markers: Marker[] = []
  if (above > 0) markers.push({ label: labels.top, depth: 0, color: '#0b7285' })
  if (ph > 0) markers.push({ label: labels.ground, depth: ph, color: '#0b7285' })
  if (res.depths.penetration != null) {
    markers.push({ label: labels.bottom, depth: r4(res.depths.boreholeBottom! + ph), color: '#e8590c' })
    markers.push({ label: labels.penetration, depth: r4(res.depths.penetration + ph), color: '#c2255c' })
  }
  markers.push({ label: `${labels.target} = ${r4(res.depths.calculationDepth)} m`, depth: res.depths.calculationDepth, color: '#e03131' })
  return { segments, markers, total: pos, maxDepth: Math.max(pos, ...markers.map((m) => m.depth)), above, unverified: !eq.verified }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

/** Pure SVG string (so it can be shown, exported as PNG and embedded in PDF with identical output). */
export function diagramSvg(d: DiagramData, theme: 'light' | 'dark', pxPerM: number): string {
  const c = theme === 'dark' ? { bg: '#151c28', fg: '#e6ebf5', mut: '#98a4bb', grid: '#2b3750', edge: '#0e131c' } : { bg: '#ffffff', fg: '#172033', mut: '#5b6678', grid: '#d6dce6', edge: '#ffffff' }
  const top = 36, left = 64, colX = 80, colW = 96, W = 520
  const H = top + (d.above + d.maxDepth) * pxPerM + 40
  const y = (m: number) => top + (m + d.above) * pxPerM
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif" font-size="12">`,
    `<rect width="${W}" height="${H}" fill="${c.bg}"/>`]
  const step = pxPerM >= 40 ? 0.5 : pxPerM >= 14 ? 1 : pxPerM >= 7 ? 2 : 5
  for (let m = 0; m <= d.maxDepth + 1e-9; m += step) {
    const yy = y(m)
    out.push(`<line x1="${left - 6}" y1="${yy}" x2="${W - 20}" y2="${yy}" stroke="${c.grid}" stroke-width="0.6" stroke-dasharray="${m % 1 === 0 ? '0' : '2 3'}"/>`)
    out.push(`<text x="${left - 10}" y="${yy + 4}" text-anchor="end" fill="${c.mut}">${Number.isInteger(m) ? m : m.toFixed(1)}</text>`)
  }
  out.push(`<text x="${left - 10}" y="16" text-anchor="end" fill="${c.mut}">m</text>`)
  const unverifiedNote = d.unverified ? `<text x="${colX + colW + 10}" y="16" fill="#e8590c" font-weight="700">UNVERIFIED ASSEMBLY</text>` : ''
  out.push(unverifiedNote)
  for (const s of d.segments) {
    const h = Math.max(1, s.length * pxPerM)
    out.push(`<rect x="${colX}" y="${y(s.start)}" width="${colW}" height="${h}" fill="${s.color}" stroke="${c.edge}" stroke-width="1.5"/>`)
    const label = `${esc(s.name)} · ${s.length} m${s.note ? ' · ' + esc(s.note) : ''}`
    if (h >= 9) out.push(`<text x="${colX + colW + 10}" y="${y(s.start) + h / 2 + (h >= 14 ? 4 : 3)}" fill="${c.fg}" font-size="${h >= 14 ? 12 : 10}">${label}</text>`)
    out.push(`<text x="${colX + colW / 2}" y="${y(s.start) + h / 2 + 4}" text-anchor="middle" fill="#fff" font-size="${h >= 14 ? 11 : h >= 9 ? 9 : 0}">${s.start}–${s.end}</text>`)
  }
  for (const m of d.markers) {
    out.push(`<line x1="${left - 6}" y1="${y(m.depth)}" x2="${W - 20}" y2="${y(m.depth)}" stroke="${m.color}" stroke-width="1.6" stroke-dasharray="6 3"/>`)
    out.push(`<text x="${W - 22}" y="${y(m.depth) + (m.depth === 0 ? 14 : -4)}" text-anchor="end" fill="${m.color}" font-weight="700">${esc(m.label)}</text>`)
  }
  out.push('</svg>')
  return out.join('')
}
