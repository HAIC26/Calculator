import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import { useApp } from '../../AppState'
import { Button, Card, Field, NumInput, Select } from '../../ui/kit'
import { defaultConfig, computeDrilling, type AssemblyDefinition, type EquipmentConfig, type EquipmentKind, type PriorityKey, type RodType } from '../../engine'
import { newBase, saveDoc, softDelete } from '../../data/repo'
import type { ConfigDoc } from '../../data/db'
import { useDrillingData } from './useDrillingData'
import AssemblyDiagram from './AssemblyDiagram'

const KINDS: EquipmentKind[] = ['piston', 'samplingTube', 'spt', 'vst']

export default function EquipmentEditor() {
  const { t } = useI18n()
  const { ctx, canWrite, projectId, bump } = useApp()
  const { configs, projects } = useDrillingData()
  const [selId, setSelId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ConfigDoc | null>(null)
  const [msg, setMsg] = useState('')
  const [previewDepth, setPreviewDepth] = useState<number | ''>(10)
  const [previewKind, setPreviewKind] = useState<EquipmentKind>('vst')

  useEffect(() => { if (!selId && configs[0]) setSelId(configs[0].id) }, [configs, selId])
  useEffect(() => { const c = configs.find((x) => x.id === selId); setDraft(c ? structuredClone(c) : null) }, [selId, configs])

  const preview = useMemo(() => draft ? computeDrilling({ kind: previewKind, config: draft.config, depth: previewDepth === '' ? NaN : previewDepth, sampleLength: 1, mode: 'mixed' }) : null, [draft, previewDepth, previewKind])
  const patch = (fn: (c: EquipmentConfig) => void) => setDraft((d) => { if (!d) return d; const n = structuredClone(d); fn(n.config); return n })

  const create = async () => {
    const id = crypto.randomUUID()
    const cfg = defaultConfig(id, t('eq.newConfig'))
    const doc = await saveDoc('equipmentConfigurations', { ...newBase(ctx), id, projectId: projectId, name: cfg.name, config: cfg, isDefault: false } as ConfigDoc)
    setSelId(doc.id); bump()
  }
  const dup = async () => {
    if (!draft) return
    const id = crypto.randomUUID()
    const doc = await saveDoc('equipmentConfigurations', { ...newBase(ctx), id, projectId: draft.projectId, name: `${draft.name} (copy)`, config: { ...structuredClone(draft.config), id, name: `${draft.name} (copy)`, isDefault: false }, isDefault: false } as ConfigDoc)
    setSelId(doc.id); bump()
  }
  const save = async () => {
    if (!draft) return
    const cfg = { ...draft.config, name: draft.name, id: draft.id }
    await saveDoc('equipmentConfigurations', { ...draft, config: cfg }); setMsg(t('eq.saved')); setTimeout(() => setMsg(''), 2000); bump()
  }
  const setDefault = async () => {
    if (!draft) return
    for (const c of configs.filter((c) => c.isDefault && c.id !== draft.id)) await saveDoc('equipmentConfigurations', { ...c, isDefault: false })
    await saveDoc('equipmentConfigurations', { ...draft, isDefault: true }); bump()
  }
  const del = async () => { if (draft && confirm(t('common.confirmDelete'))) { await softDelete('equipmentConfigurations', draft.id); setSelId(null); bump() } }

  const c = draft?.config
  const rodField = (r: RodType, i: number) => (
    <tr key={r.id}>
      <td><input value={r.name} onChange={(e) => patch((x) => { x.rods[i].name = e.target.value })} /></td>
      <td style={{ width: 100 }}><NumInput value={r.length} min={0} step="0.1" onChange={(v) => patch((x) => { x.rods[i].length = v === '' ? 0 : v })} /></td>
      <td><input type="checkbox" checked={r.enabled} onChange={(e) => patch((x) => { x.rods[i].enabled = e.target.checked })} /></td>
      <td><input type="checkbox" checked={!!r.preferred} onChange={(e) => patch((x) => { x.rods[i].preferred = e.target.checked })} /></td>
      <td style={{ width: 110 }}><NumInput value={r.maxQty ?? ''} min={0} onChange={(v) => patch((x) => { x.rods[i].maxQty = v === '' ? null : Math.floor(v) })} /></td>
      <td><Button small variant="danger" onClick={() => patch((x) => { x.rods.splice(i, 1) })}>✕</Button></td>
    </tr>)
  const asmEditor = (k: EquipmentKind) => { if (k === 'spt') return (<div key={k} className="card" style={{ background: 'var(--surface2)' }}><h3>{t('dr.kind.spt')} <span className="badge ok">✓</span></h3><div className="note info">{t('eq.spt.locked')}</div></div>); const a = c!.assemblies[k]; const up = (p: Partial<AssemblyDefinition>) => patch((x) => { x.assemblies[k] = { ...x.assemblies[k], ...p, verified: p.verified ?? false } })
    return (<div key={k} className="card" style={{ background: 'var(--surface2)' }}>
      <h3>{t(`dr.kind.${k}`)} {a.verified ? <span className="badge ok">✓</span> : <span className="badge warn">!</span>}</h3>
      <div className="grid g3">
        <Field label={t('eq.rodName')}><input value={a.name} onChange={(e) => up({ name: e.target.value })} /></Field>
        <Field label={t('eq.asm.phys')}><NumInput value={a.physicalLength} min={0} onChange={(v) => up({ physicalLength: v === '' ? 0 : v })} /></Field>
        <Field label={t('eq.asm.pos')}><Select value={a.position} onChange={(e) => up({ position: e.target.value as AssemblyDefinition['position'] })}>{(['below', 'above', 'within'] as const).map((p) => <option key={p} value={p}>{t(`eq.pos.${p}`)}</option>)}</Select></Field>
        <Field label={t('eq.asm.ref')}><input value={a.referencePoint} onChange={(e) => up({ referencePoint: e.target.value })} /></Field>
        <Field label={t('eq.asm.eff')}><NumInput value={a.effectiveContribution} onChange={(v) => up({ effectiveContribution: v === '' ? 0 : v })} /></Field>
        <div><label className="row"><input type="checkbox" checked={a.includedInDepth} onChange={(e) => up({ includedInDepth: e.target.checked })} /> {t('eq.asm.incl')}</label>
          <label className="row"><input type="checkbox" checked={a.verified} onChange={(e) => patch((x) => { x.assemblies[k].verified = e.target.checked })} /> {t('eq.asm.verified')}</label></div>
      </div></div>) }

  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(220px,260px) 1fr', alignItems: 'start' }}>
      <Card title={t('eq.configs')} right={<Button small variant="primary" onClick={create} disabled={!canWrite}>+</Button>}>
        {configs.map((x) => <button key={x.id} className={`navitem ${x.id === selId ? 'active' : ''}`} onClick={() => setSelId(x.id)}>{x.name}{x.isDefault ? ' ★' : ''}<div style={{ fontSize: 11, opacity: .7 }}>{x.projectId ? projects.find((p) => p.id === x.projectId)?.name : t('eq.general')}</div></button>)}
      </Card>
      {draft && c ? <div>
        <Card title={draft.name} right={<div className="row">
          <Button variant="primary" onClick={save} disabled={!canWrite}>{t('common.save')}</Button><Button onClick={dup} disabled={!canWrite}>{t('common.duplicate')}</Button>
          <Button onClick={setDefault} disabled={!canWrite || draft.isDefault}>{t('eq.setDefault')}</Button><Button variant="danger" onClick={del} disabled={!canWrite}>{t('common.delete')}</Button><span className="muted">{msg}</span></div>}>
          <div className="grid g2">
            <Field label={t('common.name')}><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label={t('eq.projectScope')}><Select value={draft.projectId ?? ''} onChange={(e) => setDraft({ ...draft, projectId: e.target.value || null })}><option value="">{t('eq.general')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          </div>
        </Card>
        <Card title={t('eq.mainRod')}><div className="grid g2">
          <Field label={t('eq.mainLen')}><NumInput value={c.mainRod.length} min={0} step="0.1" onChange={(v) => patch((x) => { x.mainRod.length = v === '' ? 0 : v })} /></Field>
          <Field label={t('eq.mainMin')}><NumInput value={c.mainRod.minExtension} min={0} step="0.1" onChange={(v) => patch((x) => { x.mainRod.minExtension = v === '' ? 0 : v })} /></Field></div>
          <label className="row" style={{ marginTop: 10 }}><input type="checkbox" checked={c.mainRod.required !== false} onChange={(e) => patch((x) => { x.mainRod.required = e.target.checked })} /> {t('eq.mainRequired')}</label></Card>
        <Card title={t('eq.rods')} right={<Button small onClick={() => patch((x) => { x.rods.push({ id: crypto.randomUUID(), name: `Drilling Rod`, length: 1, enabled: true, maxQty: null }) })}>{t('eq.addRod')}</Button>}>
          <table><thead><tr><th>{t('eq.rodName')}</th><th>{t('common.length')}</th><th>{t('common.enabled')}</th><th>{t('eq.preferred')}</th><th>{t('eq.maxQty')}</th><th /></tr></thead><tbody>{c.rods.map(rodField)}</tbody></table></Card>
        <Card title={t('eq.assemblies')}><p className="muted">{t('eq.asm.hint')}</p>{KINDS.map(asmEditor)}
          <div className="grid g3">
            <Field label={t('eq.tubes')}><input defaultValue={c.samplingTubeLengths.join(', ')} key={draft.id} onBlur={(e) => patch((x) => { x.samplingTubeLengths = e.target.value.split(',').map((s) => Number(s.trim())).filter((n) => n > 0) })} /></Field>
            <Field label={t('eq.spt')}><NumInput value={c.sptPenetration} min={0} onChange={(v) => patch((x) => { x.sptPenetration = v === '' ? 0 : v })} /></Field>
          </div></Card>
        <Card title={t('eq.platform')}><div className="row"><label className="row"><input type="checkbox" checked={c.platform.enabled} onChange={(e) => patch((x) => { x.platform.enabled = e.target.checked })} /> {t('common.enabled')}</label>
          <Field label={t('dr.platformHeight')}><NumInput value={c.platform.height} min={0} disabled={!c.platform.enabled} onChange={(v) => patch((x) => { x.platform.height = v === '' ? 0 : v })} /></Field></div></Card>
        <Card title={t('eq.priorities')}><div className="grid g3">{[0, 1, 2].map((i) => <Field key={i} label={`#${i + 1}`}><Select value={c.priorities[i]} onChange={(e) => patch((x) => { const p = [...x.priorities]; const v = e.target.value as PriorityKey; const j = p.indexOf(v); if (j >= 0) p[j] = p[i]; p[i] = v; x.priorities = p })}>{(['extension', 'sections', 'preferred'] as PriorityKey[]).map((k) => <option key={k} value={k}>{t(`eq.pr.${k}`)}</option>)}</Select></Field>)}</div></Card>
        <Card title={t('eq.preview')}>
          <div className="row" style={{ marginBottom: 8 }}><Select value={previewKind} onChange={(e) => setPreviewKind(e.target.value as EquipmentKind)} style={{ width: 200 }}>{KINDS.map((k) => <option key={k} value={k}>{t(`dr.kind.${k}`)}</option>)}</Select><NumInput value={previewDepth} onChange={setPreviewDepth} style={{ width: 120 }} /></div>
          {preview && <AssemblyDiagram res={preview} cfg={c} />}</Card>
      </div> : <Card><span className="muted">{t('common.empty')}</span></Card>}
    </div>)
}
