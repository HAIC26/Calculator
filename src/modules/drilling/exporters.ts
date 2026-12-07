import { downloadBlob } from '../../ui/kit'

export async function svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
  const img = new Image()
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('SVG render failed')); img.src = url })
  const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(url)
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG failed'))), 'image/png'))
}
export async function exportPng(svg: string, name: string) { downloadBlob(await svgToPngBlob(svg), `${name}.png`) }

export interface PdfSection { heading: string; lines: string[] }
export async function exportPdf(title: string, sections: PdfSection[], svg: string | null, name: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = 16
  const ensure = (h: number) => { if (y + h > 285) { doc.addPage(); y = 16 } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(title, 14, y); y += 8
  for (const s of sections) {
    ensure(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(s.heading, 14, y); y += 5.5
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
    for (const l of s.lines) { for (const w of doc.splitTextToSize(l, 180) as string[]) { ensure(5); doc.text(w, 14, y); y += 4.6 } }
    y += 3
  }
  if (svg) {
    const png = await svgToPngBlob(svg, 2)
    const url = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(png) })
    const img = new Image(); await new Promise<void>((res) => { img.onload = () => res(); img.src = url })
    const w = Math.min(120, 180), h = (img.height / img.width) * w
    doc.addPage(); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Assembly diagram', 14, 16)
    const maxH = 260
    const k = h > maxH ? maxH / h : 1
    doc.addImage(url, 'PNG', 14, 20, w * k, h * k)
  }
  doc.save(`${name}.pdf`)
}
