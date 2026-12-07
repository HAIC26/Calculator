import { useState } from 'react'
import { useI18n } from '../../i18n'
import { useApp } from '../../AppState'
import { Button, Card, Field, Select } from '../../ui/kit'
import { newBase, saveDoc, softDelete } from '../../data/repo'
import type { Project } from '../../data/db'
import { useDrillingData } from './useDrillingData'

export default function ProjectsTab() {
  const { t } = useI18n()
  const { ctx, canWrite, bump, projectId, setProjectId } = useApp()
  const { projects, configs } = useDrillingData()
  const [edit, setEdit] = useState<Project | null>(null)
  const blank = (): Project => ({ ...newBase(ctx), name: '', location: '', reference: '', notes: '', defaultConfigId: null } as Project)
  const save = async () => { if (!edit || !edit.name.trim()) return; await saveDoc('projects', edit); setEdit(null); bump() }
  const dup = async (p: Project) => { const n = { ...newBase(ctx), name: `${p.name} (copy)`, location: p.location, reference: p.reference, notes: p.notes, defaultConfigId: p.defaultConfigId } as Project; await saveDoc('projects', n); bump() }
  return (<div>
    <Card title={t('pj.title')} right={<Button variant="primary" onClick={() => setEdit(blank())} disabled={!canWrite}>+ {t('common.new')}</Button>}>
      <table><thead><tr><th>{t('pj.name')}</th><th>{t('pj.location')}</th><th>{t('pj.reference')}</th><th /></tr></thead><tbody>
        {projects.map((p) => <tr key={p.id}><td><b>{p.name}</b> {p.id === projectId && <span className="badge ok">{t('pj.active')}</span>}</td><td>{p.location}</td><td>{p.reference}</td>
          <td className="right"><Button small onClick={() => setProjectId(p.id === projectId ? null : p.id)}>{p.id === projectId ? '✓' : t('common.open')}</Button> <Button small onClick={() => setEdit(p)} disabled={!canWrite}>{t('common.edit')}</Button> <Button small onClick={() => dup(p)} disabled={!canWrite}>{t('common.duplicate')}</Button> <Button small variant="danger" disabled={!canWrite} onClick={async () => { if (confirm(t('common.confirmDelete'))) { await softDelete('projects', p.id); if (p.id === projectId) setProjectId(null); bump() } }}>{t('common.delete')}</Button></td></tr>)}
      </tbody></table>{projects.length === 0 && <span className="muted">{t('common.empty')}</span>}
    </Card>
    {edit && <Card title={edit.name || t('common.new')}><div className="grid g2">
      <Field label={t('pj.name')}><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
      <Field label={t('pj.location')}><input value={edit.location} onChange={(e) => setEdit({ ...edit, location: e.target.value })} /></Field>
      <Field label={t('pj.reference')}><input value={edit.reference} onChange={(e) => setEdit({ ...edit, reference: e.target.value })} /></Field>
      <Field label={t('pj.defaultConfig')}><Select value={edit.defaultConfigId ?? ''} onChange={(e) => setEdit({ ...edit, defaultConfigId: e.target.value || null })}><option value="">{t('common.none')}</option>{configs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
    </div><Field label={t('pj.notes')}><textarea rows={3} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
      <div className="row" style={{ marginTop: 10 }}><Button variant="primary" onClick={save}>{t('common.save')}</Button><Button onClick={() => setEdit(null)}>{t('common.cancel')}</Button></div></Card>}
  </div>)
}
