import { useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import { useApp } from '../../AppState'
import type { DrillingResult, EquipmentConfig } from '../../engine'
import { buildDiagram, diagramSvg } from './diagram'
import { exportPng } from './exporters'
import { Button } from '../../ui/kit'

export function useDiagramSvg(res: DrillingResult, cfg: EquipmentConfig, theme: 'light' | 'dark', px: number) {
  const { t } = useI18n()
  return useMemo(() => {
    const d = buildDiagram(res, cfg, { main: t('dr.diagram.main'), rod: t('dr.diagram.rod'), target: t('dr.diagram.target'), bottom: t('dr.diagram.bottom'), penetration: t('dr.diagram.penetration'), ground: t('dr.diagram.waterLine'), top: t('dr.diagram.groundTop') })
    return d ? { data: d, svg: diagramSvg(d, theme, px) } : null
  }, [res, cfg, theme, px, t])
}

export default function AssemblyDiagram({ res, cfg }: { res: DrillingResult; cfg: EquipmentConfig }) {
  const { t } = useI18n(); const { theme } = useApp()
  const [px, setPx] = useState(22)
  const dg = useDiagramSvg(res, cfg, theme, px)
  if (!dg) return <div className="muted">{t('dr.diagram.nothing')}</div>
  return (<div>
    {dg.data.unverified && <div className="note warning">{t('dr.diagram.unverified')}</div>}
    <div className="row no-print" style={{ marginBottom: 8 }}>
      <label className="row">{t('dr.diagram.zoom')} <input type="range" min={6} max={80} value={px} onChange={(e) => setPx(Number(e.target.value))} style={{ width: 160 }} /> <span className="muted">{px} px/m</span></label>
      <Button small onClick={() => exportPng(diagramSvg(dg.data, 'light', px), 'haic-assembly')}>{t('dr.png')}</Button>
    </div>
    <div className="diagram-wrap" dangerouslySetInnerHTML={{ __html: dg.svg }} />
  </div>)
}
