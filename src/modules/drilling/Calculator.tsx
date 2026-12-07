import { useEffect, useMemo, useState } from 'react'
import { useI18n, issueText } from '../../i18n'
import { useApp } from '../../AppState'
import { computeDrilling, debugLog, defaultConfig, SPT_SAMPLER_LENGTH, type EquipmentConfig, type EquipmentKind, type RodAssembly, type RodItem, type RodMode } from '../../engine'
import { Button, Card, Field, fmt, Issues, NumInput, Select, StatusBadge } from '../../ui/kit'
import { addRecord, get, listTemplates, saveDoc, newBase, softDelete } from '../../data/repo'
import type { RecordDoc, Template } from '../../data/db'
import { useDrillingData } from './useDrillingData'
import AssemblyDiagram, { useDiagramSvg } from './AssemblyDiagram'
import { exportPdf } from './exporters'

const KINDS: EquipmentKind[] = ['piston', 'samplingTube', 'spt', 'vst']
const MODULE = 'drilling'

interface Form {
  kind: EquipmentKind; depth: number | ''; sampleLength: number | ''; equipLength: number | ''
  mode: RodMode; manualQty: Record<string, number>
  platformMode: 'config' | 'override'; platformOn: boolean; platformHeight: number | ''
  configId: string
}
const emptyForm = (configId: string): Form => ({ kind: 'piston', depth: '', sampleLength: 1, equipLength: '', mode: 'mixed', manualQty: {}, platformMode: 'config', platformOn: false, platformHeight: 0, configId })

export default function Calculator() {
  const { t } = useI18n()
  const { ctx, canWrite, projectId, bump, rev } = useApp()
  const { projects, configs } = useDrillingData()
  const [form, setForm] = useState<Form | null>(null)
  const [snapshotCfg, setSnapshotCfg] = useState<EquipmentConfig | null>(null)
  const [templates, setTemplates] = useState<Template[]>([])
  const [templateId, setTemplateId] = useState<string>('')
  const [msg, setMsg] = useState('')
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null)

  const project = projects.find((p) => p.id === projectId) ?? null
  const usable = useMemo(() => configs.filter((c) => !c.projectId || c.projectId === projectId), [configs, projectId])
  const defaultCfgId = useMemo(() => (project?.defaultConfigId && usable.find((c) => c.id === project.defaultConfigId)?.id) || usable.find((c) => c.isDefault)?.id || usable[0]?.id || '', [project, usable])

  useEffect(() => { listTemplates(ctx, MODULE).then(setTemplates) }, [ctx, rev])

  // initialise form; also load a record opened from History (config comes from the preserved snapshot)
  useEffect(() => {
    if (form && !(sessionStorage.getItem('haic.loadRecord'))) return
    const rid = sessionStorage.getItem('haic.loadRecord')
    if (rid) {
      sessionStorage.removeItem('haic.loadRecord')
      get<RecordDoc>('calculationRecords', rid).then((r) => {
        if (!r) return
        const snap = r.snapshot.config ?? null
        setSnapshotCfg(snap); setLoadedFrom(r.title)
        setForm({ ...emptyForm('snapshot'), ...(r.input as unknown as Partial<Form>), configId: 'snapshot' })
      })
    } else if (defaultCfgId || configs.length === 0) {
      const tpl = templates.find((x) => x.isDefault)
      setForm({ ...emptyForm(defaultCfgId), ...(tpl ? (tpl.data as Partial<Form>) : {}), configId: defaultCfgId })
    }
  }, [defaultCfgId, templates, form, configs.length])

  const cfgDoc = form?.configId === 'snapshot' ? null : usable.find((c) => c.id === form?.configId) ?? configs.find((c) => c.id === form?.configId)
  const cfg: EquipmentConfig = form?.configId === 'snapshot' && snapshotCfg ? snapshotCfg : cfgDoc?.config ?? defaultConfig()

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))

  const res = useMemo(() => {
    if (!form) return null
    const tubeLen = form.kind === 'samplingTube' ? (form.equipLength === '' ? cfg.samplingTubeLengths[0] : form.equipLength) : form.equipLength === '' ? undefined : form.equipLength
    const manualItems: RodItem[] = cfg.rods.map((r) => ({ rodId: r.id, name: r.name, length: r.length, qty: form.manualQty[r.id] ?? 0 }))
    return computeDrilling({
      kind: form.kind, config: cfg, depth: form.depth === '' ? NaN : form.depth, sampleLength: form.sampleLength === '' ? undefined : form.sampleLength,
      equipmentLength: tubeLen, mode: form.mode, manualItems,
      platformOverride: form.platformMode === 'override' ? { enabled: form.platformOn, height: form.platformHeight === '' ? NaN : form.platformHeight } : undefined,
    })
  }, [form, cfg])
  const { svg: lightSvg } = useDiagramSvg(res ?? computeDrilling({ kind: 'vst', config: cfg, depth: NaN, mode: 'mixed' }), cfg, 'light', 22) ?? { svg: null }

  if (!form || !res) return <div className="muted">…</div>
  const sel: RodAssembly | null = res.selected
  const writeBlocked = !canWrite

  const formInput = (): Record<string, unknown> => ({ ...form })
  const serialResult = () => ({ status: res.status, requiredRodSide: res.requiredRodSide, depths: res.depths, equipment: res.equipment, selected: sel, steps: res.steps, issues: res.issues })
  const titleOf = () => `${t(`dr.kind.${form.kind}`)} ${form.depth} m${project ? ' · ' + project.name : ''}`
  const saveCalc = async () => {
    if (writeBlocked) return
    await addRecord(ctx, { module: MODULE, projectId: project?.id ?? null, projectName: project?.name ?? '', templateId: templateId || null, templateName: templates.find((x) => x.id === templateId)?.name ?? '', title: titleOf(), input: formInput(), result: serialResult(), snapshot: { config: structuredClone(cfg), configName: cfg.name, engineVersion: res.engineVersion } })
    setMsg(t('dr.savedOk')); setTimeout(() => setMsg(''), 2000); bump()
  }
  const saveTemplate = async () => {
    const name = prompt(t('dr.templateName'), titleOf()); if (!name || writeBlocked) return
    await saveDoc('calculationTemplates', { ...newBase(ctx), module: MODULE, name, data: { ...formInput(), configId: form.configId === 'snapshot' ? defaultCfgId : form.configId }, isDefault: false } as Template); bump()
  }
  const loadTemplate = (id: string) => { setTemplateId(id); const tpl = templates.find((x) => x.id === id); if (tpl) setForm({ ...emptyForm(defaultCfgId), ...(tpl.data as Partial<Form>) }) }
  const useRecommended = () => { if (!res.recommended) return; const q: Record<string, number> = {}; for (const i of res.recommended.items) q[i.rodId] = i.qty; setForm({ ...form, mode: 'manual', manualQty: q }) }

  const summaryLines = [
    `${t(`dr.kind.${form.kind}`)} | ${t('dr.config')}: ${cfg.name}${project ? ` | ${t('dr.project')}: ${project.name}` : ''}`,
    `${t('dr.r.invDepth')}: ${form.depth} m | ${t('dr.r.platform')}: ${fmt(res.depths.platformHeight)} m | ${t('dr.r.calcDepth')}: ${fmt(res.depths.calculationDepth)} m`,
    `${t('dr.r.equipPhys')}: ${fmt(res.equipment.physicalLength)} m | E: ${fmt(res.equipment.effectiveContribution)} m | ${t('dr.r.rodSide')}: ${fmt(res.requiredRodSide)} m`,
  ]
  const doPdf = () => exportPdf(`HAIC – ${titleOf()}`, [
    { heading: t('dr.A'), lines: summaryLines },
    { heading: t('dr.B'), lines: res.steps.map((s) => `${t(s.key)}: ${s.formula} = ${typeof s.value === 'number' ? fmt(s.value, 4) : s.value}`) },
    { heading: t('dr.C'), lines: sel && res.ok ? [`${res.equipment.name} (${t(`dr.kind.${form.kind}`)}): ${fmt(res.equipment.physicalLength, 4)} m × 1`, ...sel.items.map((i) => `${i.name}: ${i.length} m × ${i.qty} = ${fmt(i.length * i.qty, 4)} m`), `${t('dr.mainRodExt')}: ${fmt(sel.extension, 4)} m (${cfg.mainRod.length} m ${t('dr.available')})`] : [t('dr.noValid')] },
    { heading: t('dr.D'), lines: [`${t('dr.r.status')}: ${t(`status.${res.status}`)}`, `${t('dr.r.rodTotal')}: ${fmt(sel?.rodTotal, 4)} m`, `${t('dr.r.ext')}: ${fmt(sel?.extension, 4)} m`, `${t('dr.r.stickUp')}: ${fmt(res.stickUp, 4)} m`, ...res.issues.map((i) => '- ' + issueText(t, i))] },
  ], res.ok ? lightSvg : null, 'haic-drilling')

  const needsSample = form.kind === 'piston'
  const asm = cfg.assemblies[form.kind]
  const row = (a: RodAssembly, label: string, key: string) => (
    <div key={key} className="card" style={{ background: 'var(--surface2)' }}>
      <div className="row"><b className="grow">{label}</b><StatusBadge status={a.status} /></div>
      <table><thead><tr><th>{t('dr.col.no')}</th><th>{t('dr.col.equipment')}</th><th className="num">{t('dr.col.length')}</th><th className="num">{t('dr.col.qty')}</th><th className="num">{t('dr.col.total')}</th></tr></thead><tbody>
        {a.items.map((i, k) => <tr key={i.rodId}><td>{k + 1}</td><td>{i.name}</td><td className="num">{fmt(i.length)}</td><td className="num">{i.qty}</td><td className="num">{fmt(i.length * i.qty, 4)}</td></tr>)}
        <tr><td>{a.items.length + 1}</td><td>{t('dr.mainRodExt')}</td><td className="num">{fmt(cfg.mainRod.length)} {t('dr.available')}</td><td className="num">1</td><td className="num">{fmt(a.extension, 4)} {t('dr.used')}</td></tr>
        <tr style={{ background: 'var(--info-bg)' }}><td>{a.items.length + 2}</td><td><b>{res.equipment.name}</b> <span className="badge info">{t('dr.col.tool')}</span></td><td className="num">{fmt(res.equipment.physicalLength)}</td><td className="num">1</td><td className="num">{fmt(res.equipment.physicalLength, 4)}</td></tr>
        <tr style={{ fontWeight: 700 }}><td colSpan={4}>{t('dr.col.sumString')}</td><td className="num">{fmt(res.equipment.physicalLength + a.rodTotal + a.extension, 4)}</td></tr>
      </tbody></table>
      <div className="row muted" style={{ marginTop: 6 }}><span>{t('dr.r.rodTotal')}: <b>{fmt(a.rodTotal, 4)} m</b></span><span>{t('dr.r.ext')}: <b>{fmt(a.extension, 4)} m</b></span><span>{t('dr.r.sections')}: <b>{a.sections}</b></span><span>{t('dr.r.remaining')}: <b>{fmt(a.remainingCapacity, 4)} m</b></span></div>
    </div>)

  return (
    <div>
      {loadedFrom && <div className="note info">{loadedFrom}</div>}
      <Card title={t('dr.A')}>
        <div className="tabs">{KINDS.map((k) => <button key={k} className={`tab ${form.kind === k ? 'active' : ''}`} onClick={() => set('kind', k)}>{t(`dr.kind.${k}`)}</button>)}</div>
        <div className="grid g3">
          <Field label={t('dr.config')}><Select value={form.configId} onChange={(e) => set('configId', e.target.value)}>
            {snapshotCfg && <option value="snapshot">{snapshotCfg.name} (snapshot)</option>}
            {usable.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isDefault ? ' ★' : ''}</option>)}</Select></Field>
          <Field label={t('dr.template')}><div className="row" style={{ flexWrap: 'nowrap' }}><Select value={templateId} onChange={(e) => loadTemplate(e.target.value)}><option value="">{t('common.none')}</option>{templates.map((x) => <option key={x.id} value={x.id}>{x.name}{x.isDefault ? ' ★' : ''}</option>)}</Select>
            {templateId && <Button small variant="danger" onClick={async () => { await softDelete('calculationTemplates', templateId); setTemplateId(''); bump() }}>✕</Button>}</div></Field>
          <Field label={t('dr.mode')}><Select value={form.mode} onChange={(e) => set('mode', e.target.value as RodMode)}>{(['only46', 'only30', 'mixed', 'manual'] as RodMode[]).map((m) => <option key={m} value={m}>{t(`dr.mode.${m}`)}</option>)}</Select></Field>
        </div>
        <div className="grid g3" style={{ marginTop: 12 }}>
          <Field label={t(`dr.depth.${form.kind}`)}><NumInput value={form.depth} min={0} onChange={(v) => set('depth', v)} aria-label="depth" /></Field>
          {needsSample && <Field label={t('dr.sampleLength')}><NumInput value={form.sampleLength} min={0} onChange={(v) => set('sampleLength', v)} /></Field>}
          {form.kind === 'samplingTube'
            ? <Field label={t('dr.tubeType')}><Select value={form.equipLength === '' ? cfg.samplingTubeLengths[0] : form.equipLength} onChange={(e) => set('equipLength', Number(e.target.value))}>{cfg.samplingTubeLengths.map((l) => <option key={l} value={l}>{l}</option>)}</Select></Field>
            : <Field label={`${t('dr.equipLength')} (${asm.physicalLength})`}><NumInput value={form.kind === 'spt' ? SPT_SAMPLER_LENGTH : form.equipLength} disabled={form.kind === 'spt'} placeholder={String(asm.physicalLength)} min={0} onChange={(v) => set('equipLength', v)} /></Field>}
        </div>
        <div className="grid g3" style={{ marginTop: 12 }}>
          <Field label={t('dr.platform')}><Select value={form.platformMode} onChange={(e) => set('platformMode', e.target.value as Form['platformMode'])}><option value="config">{t('dr.platformFromConfig')} ({cfg.platform.enabled ? `${cfg.platform.height} m` : 'off'})</option><option value="override">{t('dr.platformOverride')}</option></Select></Field>
          {form.platformMode === 'override' && <>
            <Field label={t('dr.platform')}><label className="row"><input type="checkbox" checked={form.platformOn} onChange={(e) => set('platformOn', e.target.checked)} /> {t('common.enabled')}</label></Field>
            <Field label={t('dr.platformHeight')}><NumInput value={form.platformHeight} min={0} disabled={!form.platformOn} onChange={(v) => set('platformHeight', v)} /></Field></>}
        </div>
        {form.mode === 'manual' && (<div style={{ marginTop: 12 }}>
          <div className="row"><span className="muted">{t('dr.manualHint')}</span><Button small onClick={useRecommended} disabled={!res.recommended}>{t('dr.useRecommended')}</Button></div>
          <div className="grid g4" style={{ marginTop: 8 }}>{cfg.rods.map((r) => <Field key={r.id} label={`${r.name}${r.enabled ? '' : ' (off)'}`}><NumInput value={form.manualQty[r.id] ?? 0} min={0} onChange={(v) => set('manualQty', { ...form.manualQty, [r.id]: v === '' ? 0 : Math.max(0, Math.floor(v)) })} /></Field>)}</div></div>)}
      </Card>

      <Card title={t('dr.D')} right={<StatusBadge status={res.status} />}>
        {res.status === 'INCOMPLETE' || (!res.ok && res.issues.length > 0 && !sel) ? null : null}
        <Issues issues={res.issues} />
        {form.kind === 'spt' && res.ok && sel && res.stickUp != null && res.depths.penetration != null && <div className="note info">{t('dr.sptNote', { len: SPT_SAMPLER_LENGTH, start: fmt(res.depths.boreholeBottom, 4), end: fmt(res.depths.penetration, 4), pen: cfg.sptPenetration, R: fmt(res.requiredRodSide, 4), M: fmt(sel.extension, 4), stick: fmt(res.stickUp, 4) })}</div>}
        {Number.isFinite(res.depths.calculationDepth) && (
          <div className="grid g3">
            <div><div className="muted">{t('dr.r.invDepth')}</div><div className="big-result">{fmt(res.depths.investigation)} m</div></div>
            <div><div className="muted">{t('dr.r.platform')}</div><div className="big-result">{fmt(res.depths.platformHeight)} m</div></div>
            <div><div className="muted">{t('dr.r.calcDepth')}</div><div className="big-result">{fmt(res.depths.calculationDepth)} m</div></div>
          </div>)}
        {res.depths.start != null && <div className="grid g3" style={{ marginTop: 10 }}>
          <div className="kv"><span>{t('dr.r.start')}</span><b>{fmt(res.depths.start)} m</b></div><div className="kv"><span>{t('dr.r.end')}</span><b>{fmt(res.depths.end)} m</b></div><div className="kv"><span>{t('dr.r.pushing')}</span><b>{fmt(res.depths.pushing)} m</b></div></div>}
        {res.depths.penetration != null && <div className="grid g3" style={{ marginTop: 10 }}>
          <div className="kv"><span>{t('dr.r.bottom')}</span><b>{fmt(res.depths.boreholeBottom)} m</b></div><div className="kv"><span>{t('dr.r.penetration')}</span><b>{fmt(res.depths.penetration)} m</b></div><div className="kv"><span>{t('dr.r.equipPhys')}</span><b>{fmt(res.equipment.physicalLength)} m</b></div></div>}
        <div className="grid g3" style={{ marginTop: 10 }}>
          <div className="kv"><span>{t('dr.r.equipPhys')}</span><b>{fmt(res.equipment.physicalLength)} m</b></div>
          <div className="kv"><span>{t('dr.r.equipEff')}</span><b>{fmt(res.equipment.effectiveContribution)} m</b></div>
          <div className="kv"><span>{t('dr.r.rodSide')}</span><b>{fmt(res.requiredRodSide)} m</b></div>
          {res.ok && sel && <><div className="kv"><span>{t('dr.r.rodTotal')}</span><b>{fmt(sel.rodTotal, 4)} m</b></div><div className="kv"><span>{t('dr.r.ext')}</span><b>{fmt(sel.extension, 4)} m</b></div>
            <div className="kv"><span>{t('dr.r.assembly')}</span><b>{fmt(sel.rodTotal + cfg.mainRod.length + res.equipment.physicalLength, 4)} m</b></div>
            <div className="kv"><span>{t('dr.r.stickUp')}</span><b>{fmt(res.stickUp, 4)} m</b></div></>}
        </div>
      </Card>

      <Card title={t('dr.C')}>
        {form.mode === 'manual' && res.manual && row(res.manual, t('dr.alt.manual'), 'manual')}
        {res.recommended ? <>
          {row(res.recommended, t('dr.alt.recommended'), 'rec')}
          {res.alternatives.map((a) => row(a.assembly, t(`dr.alt.${a.label}`), a.label))}
          <div className="muted">{t('dr.r.candidates')}: {res.searchInfo.candidateCount}{res.searchInfo.truncated ? ` (${t('dr.r.truncated')})` : ''}</div></>
          : <div className="muted">{t('dr.noValid')}</div>}
      </Card>

      <Card title={t('dr.B')}><pre className="steps">{res.steps.map((s) => `${t(s.key)}: ${s.formula}  →  ${typeof s.value === 'number' ? fmt(s.value, 4) : s.value}`).join('\n') || '—'}</pre></Card>
      <Card title={t('dr.debug')}><details open><summary className="muted" style={{ cursor: 'pointer', marginBottom: 8 }}>{t('dr.debugHint')}</summary>
        {([...(res.manual ? [[t('dr.alt.manual'), res.manual] as const] : []), ...(res.recommended ? [[t('dr.alt.recommended'), res.recommended] as const] : []), ...res.alternatives.map((x) => [t(`dr.alt.${x.label}`), x.assembly] as const)]).map(([label, a]) => {
          const L = debugLog(res, a, form.mode)
          const rows: [string, string | number | boolean][] = [['Mode', L.Mode], ['TargetDepth', L.TargetDepth], ['ToolName', L.ToolName], ['ToolLength', L.ToolLength], ['FloorHeight', L.FloorHeight],
            ['DrillingRodTotal', fmt(L.DrillingRodTotal, 4)], ['MainRodLength', fmt(L.MainRodLength, 4)], ['AssemblyLength = ToolLength + DrillingRodTotal + MainRodLength', fmt(L.AssemblyLength, 4)],
            ['ActualDepth = AssemblyLength - FloorHeight', fmt(L.ActualDepth, 4)], ['MinimumMainRodLength', L.MinimumMainRodLength], ['MainRodRequired', L.MainRodRequired], ['IsValid', L.IsValid]]
          return <div key={label} style={{ marginBottom: 10 }}><b>{label}</b><pre className="steps">{rows.map(([k, v]) => `${k} = ${String(v)}`).join('\n')}{L.Reasons.length ? '\nReasons = ' + L.Reasons.join('; ') : ''}</pre></div>
        })}
        {!res.recommended && !res.manual && <span className="muted">—</span>}</details></Card>
      <Card title={t('dr.E')}><AssemblyDiagram res={res} cfg={cfg} /></Card>
      <Card title={t('dr.F')}><div className="row no-print">
        <Button variant="primary" onClick={saveCalc} disabled={writeBlocked || !res.ok}>{t('dr.save')}</Button>
        <Button onClick={saveTemplate} disabled={writeBlocked}>{t('dr.saveTemplate')}</Button>
        <Button onClick={saveCalc} disabled={writeBlocked || !res.ok}>{t('dr.duplicate')}</Button>
        <Button onClick={doPdf} disabled={!res.ok}>{t('dr.pdf')}</Button>
        <Button onClick={() => window.print()}>{t('dr.print')}</Button><span className="muted">{msg}</span></div></Card>
    </div>
  )
}
