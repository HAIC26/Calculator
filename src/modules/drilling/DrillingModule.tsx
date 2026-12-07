import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import { useApp } from '../../AppState'
import { useNav } from '../../nav'
import { Field, Select } from '../../ui/kit'
import Calculator from './Calculator'
import EquipmentEditor from './EquipmentEditor'
import ProjectsTab from './ProjectsTab'
import { useDrillingData } from './useDrillingData'

export default function DrillingModule() {
  const { t } = useI18n()
  const { nav } = useNav()
  const { projectId, setProjectId } = useApp()
  const { projects } = useDrillingData()
  const [tab, setTab] = useState(nav.tab ?? 'calc')
  useEffect(() => { if (nav.tab) setTab(nav.tab) }, [nav.tab])
  return (<div>
    <h1>{t('dr.title')}</h1>
    <div className="row" style={{ margin: '8px 0' }}><Field label={t('dr.project')}><Select value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} style={{ minWidth: 240 }}><option value="">{t('common.none')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field></div>
    <div className="tabs no-print">{(['calc', 'equipment', 'projects'] as const).map((k) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{t(`dr.tab.${k === 'calc' ? 'calc' : k}`)}</button>)}</div>
    {tab === 'calc' && <Calculator />}{tab === 'equipment' && <EquipmentEditor />}{tab === 'projects' && <ProjectsTab />}
  </div>)
}
