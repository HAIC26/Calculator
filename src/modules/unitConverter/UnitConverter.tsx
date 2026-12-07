import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import { useApp } from '../../AppState'
import { CATEGORIES, convert, formatNumber, getCategory } from '../../engine'
import { Button, Card, Field, NumInput, Select } from '../../ui/kit'
import { addRecord, listRecords, listTemplates, saveDoc, newBase, softDelete } from '../../data/repo'
import type { RecordDoc, Template } from '../../data/db'

const MODULE = 'unitConverter'

export default function UnitConverter() {
  const { t } = useI18n()
  const { ctx, canWrite, decimals: defDec, rev, bump } = useApp()
  const [cat, setCat] = useState('pressure')
  const [value, setValue] = useState<number | ''>(20)
  const [from, setFrom] = useState('MPa')
  const [to, setTo] = useState('kgf/cm²')
  const [dec, setDec] = useState(Math.max(defDec, 6))
  const [sci, setSci] = useState<'auto' | 'always' | 'never'>('auto')
  const [hist, setHist] = useState<RecordDoc[]>([])
  const [favs, setFavs] = useState<Template[]>([])
  const [msg, setMsg] = useState('')

  useEffect(() => { listRecords(ctx, MODULE).then((r) => setHist(r.slice(0, 15))); listTemplates(ctx, MODULE).then(setFavs) }, [ctx, rev])

  const category = getCategory(cat)
  const out = useMemo(() => {
    if (value === '') return null
    try { return convert(cat, value, from, to) } catch { return null }
  }, [cat, value, from, to])
  const text = out ? formatNumber(out.value, dec, sci) : '—'

  const changeCat = (c: string) => { const u = getCategory(c).units; setCat(c); setFrom(u[0].id); setTo(u[Math.min(1, u.length - 1)].id) }
  const reverse = () => { setFrom(to); setTo(from) } // value is preserved; result recalculates immediately
  const logHistory = async () => {
    if (value === '' || !out || !canWrite) return
    await addRecord(ctx, { module: MODULE, projectId: null, projectName: '', templateId: null, templateName: '', title: `${value} ${from} → ${to}`, input: { cat, value, from, to }, result: { value: out.value, text }, snapshot: { engineVersion: 'unit-1.0' } })
    bump()
  }
  const copy = async () => { await navigator.clipboard?.writeText(text).catch(() => {}); setMsg(t('unit.copied')); setTimeout(() => setMsg(''), 1500); logHistory() }
  const addFav = async () => { if (!canWrite) return; await saveDoc('calculationTemplates', { ...newBase(ctx), module: MODULE, name: `${t(`cat.${cat}`)}: ${from} → ${to}`, data: { cat, from, to }, isDefault: false } as Template); bump() }

  return (
    <div>
      <h1>{t('mod.unit.name')}</h1><p className="muted">{t('mod.unit.desc')}</p>
      <Card>
        <div className="grid g2">
          <Field label={t('unit.category')}><Select value={cat} onChange={(e) => changeCat(e.target.value)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{t(`cat.${c.id}`)}</option>)}</Select></Field>
          <Field label={t('unit.value')}><NumInput value={value} onChange={setValue} onBlur={logHistory} aria-label={t('unit.value')} /></Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'end', marginTop: 12 }}>
          <Field label={t('unit.from')}><Select value={from} onChange={(e) => setFrom(e.target.value)}>{category.units.map((u) => <option key={u.id}>{u.id}</option>)}</Select></Field>
          <Button className="big" variant="primary" onClick={reverse} title={t('unit.reverse')} aria-label={t('unit.reverse')}>⇄</Button>
          <Field label={t('unit.to')}><Select value={to} onChange={(e) => setTo(e.target.value)}>{category.units.map((u) => <option key={u.id}>{u.id}</option>)}</Select></Field>
        </div>
        <div className="card" style={{ marginTop: 16, background: 'var(--surface2)' }}>
          <div className="muted">{t('unit.result')}</div>
          <div className="big-result" data-testid="unit-result">{text} <span className="muted" style={{ fontSize: 16 }}>{to}</span></div>
          {out && <div className="muted mono" style={{ marginTop: 6 }}>{t('unit.formula')}: {out.formula}{out.factor != null && <> &nbsp;|&nbsp; {t('unit.factor')}: {formatNumber(out.factor, 12)}</>}</div>}
        </div>
        <div className="row">
          <Button variant="primary" onClick={copy}>{t('common.copy')}</Button>
          <Button onClick={() => { setValue(''); }}>{t('common.clear')}</Button>
          <Button onClick={addFav} disabled={!canWrite}>★ {t('unit.addFav')}</Button>
          <span className="muted">{msg}</span><span className="grow" />
          <Field label={t('unit.decimals')}><NumInput value={dec} min={0} max={12} onChange={(v) => setDec(v === '' ? 6 : Math.min(12, Math.max(0, Math.round(v))))} style={{ width: 90 }} /></Field>
          <Field label={t('unit.sci')}><Select value={sci} onChange={(e) => setSci(e.target.value as typeof sci)}><option value="auto">{t('unit.auto')}</option><option value="always">{t('unit.always')}</option><option value="never">{t('unit.never')}</option></Select></Field>
        </div>
      </Card>
      <div className="grid g2">
        <Card title={t('unit.favorites')}>
          {favs.length === 0 && <span className="muted">{t('common.empty')}</span>}
          {favs.map((f) => (<div key={f.id} className="row" style={{ marginBottom: 6 }}>
            <Button small onClick={() => { const d = f.data as { cat: string; from: string; to: string }; setCat(d.cat); setFrom(d.from); setTo(d.to) }}>{f.name}</Button>
            <Button small variant="danger" onClick={async () => { await softDelete('calculationTemplates', f.id); bump() }}>✕</Button></div>))}
        </Card>
        <Card title={t('unit.history')}>
          {hist.length === 0 && <span className="muted">{t('common.empty')}</span>}
          {hist.map((h) => (<div key={h.id} className="kv"><span>{h.title}</span><b>{String((h.result as { text?: string }).text)}</b></div>))}
        </Card>
      </div>
    </div>
  )
}
