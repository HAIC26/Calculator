import { Suspense, useEffect, useState } from 'react'
import { I18nProvider, useI18n } from './i18n'
import { AppProvider, useApp } from './AppState'
import { NavProvider, useNav, touchRecent } from './nav'
import { MODULES } from './modules/registry'
import { Account, ConflictCenter, Dashboard, History, Settings, Templates } from './pages/Pages'
import ProjectsTab from './modules/drilling/ProjectsTab'
import EquipmentEditor from './modules/drilling/EquipmentEditor'

function Shell() {
  const { t, lang, setLang } = useI18n()
  const { nav, go } = useNav()
  const { syncStatus, memberships, orgId, setOrgId, role, theme, setTheme, uid, user, pending } = useApp()
  const [showConflicts, setShowConflicts] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  useEffect(() => { document.body.style.overflow = menuOpen ? 'hidden' : '' }, [menuOpen])
  const item = (route: string, label: string, tab?: string, disabled = false) => (
    <button key={route + (tab ?? '')} className={`navitem ${nav.route === route && (tab ? nav.tab === tab : true) ? 'active' : ''} ${disabled ? 'disabled' : ''}`} disabled={disabled}
      onClick={() => { if (route.startsWith('module:')) touchRecent(route.slice(7)); go(route, tab); setMenuOpen(false) }}>{label}</button>)
  const mod = MODULES.find((m) => `module:${m.id}` === nav.route)
  let page = <Dashboard />
  if (mod?.component) { const C = mod.component; page = <C /> }
  else if (nav.route === 'history') page = <History />
  else if (nav.route === 'templates') page = <Templates />
  else if (nav.route === 'equipment') page = <div><h1>{t('nav.equipment')}</h1><EquipmentEditor /></div>
  else if (nav.route === 'projects') page = <div><h1>{t('nav.projects')}</h1><ProjectsTab /></div>
  else if (nav.route === 'theme') page = <Settings section="theme" />
  else if (nav.route === 'language') page = <Settings section="language" />
  else if (nav.route === 'general') page = <Settings section="general" />
  else if (nav.route === 'account') page = <Account />
  const pill = syncStatus === 'synced' ? 'ok' : syncStatus === 'failed' || syncStatus === 'conflict' ? 'bad' : syncStatus === 'offline' || syncStatus === 'waiting' ? 'warn' : 'info'
  return (<div className="shell" key={uid}>
    {menuOpen && <div className="backdrop" onClick={() => setMenuOpen(false)} />}
    <nav className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="main">
      <div className="brand">HAIC <span>ENGINEERING</span> CALCULATOR</div>
      <div className="navhead">{t('nav.dashboard')}</div>{item('dashboard', t('nav.overview'))}
      <div className="navhead">{t('nav.modules')}</div>{MODULES.map((m) => item(`module:${m.id}`, t(m.nameKey), undefined, !m.enabled))}
      <div className="navhead">{t('nav.data')}</div>{item('templates', t('nav.templates'))}{item('history', t('nav.history'))}{item('equipment', t('nav.equipment'))}{item('projects', t('nav.projects'))}
      <div className="navhead">{t('nav.settings')}</div>{item('theme', t('nav.theme'))}{item('language', t('nav.language'))}{item('general', t('nav.general'))}{item('account', t('nav.account'))}
    </nav>
    <div className="main">
      <header className="topbar">
        <button className="btn menu-btn" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" aria-expanded={menuOpen}>☰</button>
        <span className="topbrand">HAIC <span>CALC</span></span>
        <select value={orgId ?? ''} onChange={(e) => setOrgId(e.target.value || null)} style={{ width: 'auto' }} aria-label={t('common.workspace')}>
          <option value="">{t('common.personal')}</option>{memberships.map((m) => <option key={m.orgId} value={m.orgId}>{m.orgName}</option>)}</select>
        {orgId && <span className="badge info role-badge">{t(`role.${role}`)}</span>}{role === 'viewer' && <span className="muted viewer-note">{t('org.viewerReadOnly')}</span>}
        <span className="grow" />
        <button className={`badge syncpill ${pill}`} onClick={() => { setMenuOpen(false); syncStatus === 'conflict' ? setShowConflicts(true) : go('account') }} title={user?.email ?? ''}>● {t(`sync.${syncStatus}`)}{pending > 0 ? ` (${pending})` : ''}</button>
        <button className="btn small" onClick={() => setLang(lang === 'en' ? 'vi' : 'en')}>{lang === 'en' ? 'VI' : 'EN'}</button>
        <button className="btn small" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="theme">{theme === 'dark' ? '☀' : '☾'}</button>
      </header>
      <main className="content"><Suspense fallback={<div className="muted">…</div>}>{page}</Suspense></main>
    </div>
    {showConflicts && <ConflictCenter onClose={() => setShowConflicts(false)} />}
  </div>)
}
export default function App() { return <I18nProvider><NavProvider><AppProvider><Shell /></AppProvider></NavProvider></I18nProvider> }
