import { useEffect, useState } from 'react'
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { useI18n } from '../i18n'
import { useApp } from '../AppState'
import { useNav, touchRecent } from '../nav'
import { MODULES } from '../modules/registry'
import { Button, Card, Field, downloadBlob, NumInput, Select, Modal } from '../ui/kit'
import { listRecords, listTemplates, saveDoc, softDelete, newBase, get } from '../data/repo'
import type { RecordDoc, Template, Base } from '../data/db'
import { TABLE_OF, getDb, type CollectionName } from '../data/db'
import { exportBackup, restoreBackup, validateBackup, importFromLocalProfile } from '../data/backup'
import { fbAuth, firebaseEnabled } from '../data/firebase'
import { createOrganization, listMembers, removeMember, resolveConflict, setMember, type Role } from '../data/sync'

export function Dashboard() {
  const { t } = useI18n(); const { go } = useNav(); const { ctx, rev } = useApp()
  const [recs, setRecs] = useState<RecordDoc[]>([])
  const [fav, setFav] = useState<string[]>(() => JSON.parse(localStorage.getItem('haic.fav') || '[]'))
  const recent: string[] = JSON.parse(localStorage.getItem('haic.recent') || '[]')
  useEffect(() => { listRecords(ctx).then((r) => setRecs(r.slice(0, 8))) }, [ctx, rev])
  const toggleFav = (id: string) => { const n = fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id]; setFav(n); localStorage.setItem('haic.fav', JSON.stringify(n)) }
  const mod = (id: string) => MODULES.find((m) => m.id === id)
  return (<div><h1>{t('app.name')}</h1>
    <div className="grid g3">{MODULES.map((m) => <Card key={m.id} title={t(m.nameKey)} right={m.enabled && <Button small onClick={() => toggleFav(m.id)}>{fav.includes(m.id) ? '★' : '☆'}</Button>}>
      <p className="muted">{t(m.descKey)}</p>{m.enabled && <Button variant="primary" onClick={() => { touchRecent(m.id); go(`module:${m.id}`) }}>{t('common.open')}</Button>}</Card>)}</div>
    <div className="grid g3">
      <Card title={t('dash.recentModules')}>{recent.length === 0 && <span className="muted">{t('dash.none')}</span>}{recent.map((id) => mod(id) && <div key={id}><Button small onClick={() => go(`module:${id}`)}>{t(mod(id)!.nameKey)}</Button></div>)}</Card>
      <Card title={t('dash.favorites')}>{fav.length === 0 && <span className="muted">{t('dash.none')}</span>}{fav.map((id) => mod(id) && <div key={id}><Button small onClick={() => go(`module:${id}`)}>★ {t(mod(id)!.nameKey)}</Button></div>)}</Card>
      <Card title={t('dash.recentCalcs')}>{recs.length === 0 && <span className="muted">{t('dash.none')}</span>}{recs.map((r) => <div key={r.id} className="kv"><span>{r.title}</span><span className="muted">{new Date(r.updatedAtMs).toLocaleDateString()}</span></div>)}</Card>
    </div></div>)
}

export function History() {
  const { t } = useI18n(); const { ctx, rev, bump, canWrite } = useApp(); const { go } = useNav()
  const [recs, setRecs] = useState<RecordDoc[]>([])
  useEffect(() => { listRecords(ctx).then(setRecs) }, [ctx, rev])
  const open = (r: RecordDoc) => { if (r.module === 'drilling') { sessionStorage.setItem('haic.loadRecord', r.id); go('module:drilling') } else go('module:unit') }
  const dup = async (r: RecordDoc) => { await saveDoc('calculationRecords', { ...r, ...newBase(ctx), title: r.title + ' (copy)' } as RecordDoc); bump() }
  const exp = (r: RecordDoc) => downloadBlob(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }), `haic-${r.id.slice(0, 8)}.json`)
  return (<Card title={t('hist.title')}><table><thead><tr><th>{t('common.date')}</th><th>{t('common.module')}</th><th>{t('hist.title2')}</th><th>{t('common.project')}</th><th>{t('common.template')}</th><th /></tr></thead><tbody>
    {recs.map((r) => <tr key={r.id}><td>{new Date(r.updatedAtMs).toLocaleString()}</td><td>{r.module}</td><td>{r.title}</td><td>{r.projectName}</td><td>{r.templateName}</td>
      <td className="right"><Button small onClick={() => open(r)}>{t('common.recalculate')}</Button> <Button small onClick={() => dup(r)} disabled={!canWrite}>{t('common.duplicate')}</Button> <Button small onClick={() => exp(r)}>{t('common.export')}</Button> <Button small variant="danger" disabled={!canWrite} onClick={async () => { if (confirm(t('common.confirmDelete'))) { await softDelete('calculationRecords', r.id); bump() } }}>{t('common.delete')}</Button></td></tr>)}
  </tbody></table>{recs.length === 0 && <span className="muted">{t('common.empty')}</span>}</Card>)
}

export function Templates() {
  const { t } = useI18n(); const { ctx, rev, bump, canWrite } = useApp()
  const [tpls, setTpls] = useState<Template[]>([])
  useEffect(() => { listTemplates(ctx).then(setTpls) }, [ctx, rev])
  const rename = async (x: Template) => { const n = prompt(t('tpl.rename'), x.name); if (n) { await saveDoc('calculationTemplates', { ...x, name: n }); bump() } }
  const def = async (x: Template) => { for (const o of tpls.filter((o) => o.module === x.module && o.isDefault && o.id !== x.id)) await saveDoc('calculationTemplates', { ...o, isDefault: false }); await saveDoc('calculationTemplates', { ...x, isDefault: !x.isDefault }); bump() }
  const dup = async (x: Template) => { await saveDoc('calculationTemplates', { ...x, ...newBase(ctx), name: x.name + ' (copy)', isDefault: false } as Template); bump() }
  return (<Card title={t('tpl.title')}><table><thead><tr><th>{t('common.name')}</th><th>{t('common.module')}</th><th /></tr></thead><tbody>
    {tpls.map((x) => <tr key={x.id}><td>{x.name} {x.isDefault && '★'}</td><td>{x.module}</td><td className="right">
      <Button small onClick={() => rename(x)} disabled={!canWrite}>{t('tpl.rename')}</Button> <Button small onClick={() => def(x)} disabled={!canWrite}>{t('tpl.setDefault')}</Button> <Button small onClick={() => dup(x)} disabled={!canWrite}>{t('common.duplicate')}</Button> <Button small variant="danger" disabled={!canWrite} onClick={async () => { if (confirm(t('common.confirmDelete'))) { await softDelete('calculationTemplates', x.id); bump() } }}>{t('common.delete')}</Button></td></tr>)}
  </tbody></table>{tpls.length === 0 && <span className="muted">{t('common.empty')}</span>}</Card>)
}

const ACCENTS = ['', '#0b7285', '#7048e8', '#e8590c', '#2f9e44', '#c2255c']
export function Settings({ section }: { section: 'theme' | 'language' | 'general' }) {
  const { t, lang, setLang } = useI18n(); const { theme, setTheme, accent, setAccent, decimals, setDecimals, bump } = useApp()
  const [msg, setMsg] = useState('')
  const doRestore = async (f: File | undefined) => {
    if (!f) return
    try { const j = JSON.parse(await f.text()); if (!validateBackup(j)) throw new Error('bad'); const r = await restoreBackup(j); setMsg(`${t('set.restoreOk')}: +${r.added} / ~${r.updated} / =${r.skipped}`); bump() } catch { setMsg(t('set.badBackup')) }
  }
  return (<div>
    {section === 'theme' && <Card title={t('set.theme')}><div className="row"><Field label={t('set.mode')}><Select value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}><option value="light">{t('set.light')}</option><option value="dark">{t('set.dark')}</option></Select></Field></div>
      <div style={{ marginTop: 12 }}><div className="muted">{t('set.accent')}</div><div className="row">{ACCENTS.map((c) => <button key={c || 'def'} className="swatch" aria-label={c || 'default'} onClick={() => setAccent(c)} style={{ background: c || 'var(--accent)', outline: accent === c ? '3px solid var(--text)' : 'none' }} />)}</div></div></Card>}
    {section === 'language' && <Card title={t('set.language')}><Select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'vi')} style={{ maxWidth: 240 }}><option value="en">English</option><option value="vi">Tiếng Việt</option></Select></Card>}
    {section === 'general' && <><Card title={t('nav.general')}><Field label={t('set.decimals')}><NumInput value={decimals} min={0} max={8} onChange={(v) => setDecimals(v === '' ? 3 : Math.round(v))} style={{ maxWidth: 120 }} /></Field></Card>
      <Card title={t('set.backup')}><div className="row"><Button variant="primary" onClick={async () => downloadBlob(new Blob([JSON.stringify(await exportBackup(), null, 2)], { type: 'application/json' }), `haic-backup-${new Date().toISOString().slice(0, 10)}.json`)}>{t('set.export')}</Button>
        <label className="btn">{t('set.restore')}<input type="file" accept="application/json" hidden onChange={(e) => doRestore(e.target.files?.[0])} /></label><span className="muted">{msg}</span></div></Card></>}
  </div>)
}

const ROLES: Role[] = ['admin', 'manager', 'member', 'viewer']
/** Shows an error message with any URL turned into a clickable link (e.g. the Firestore "create index" link). */
function ErrorText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/\S+)/g)
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer" style={{ fontWeight: 700, textDecoration: 'underline', color: 'inherit' }}>{p.length > 60 ? 'Open link / Mở liên kết' : p}</a> : p))}</>
}
export function Account() {
  const { t } = useI18n(); const { user, memberships, refreshMemberships, sync, syncStatus, lastError, uid, bump, pending, conflicts } = useApp()
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState('')
  const [orgName, setOrgName] = useState('')
  const [mem, setMem] = useState<{ orgId: string; list: { uid: string; role: Role }[] } | null>(null)
  const [newUid, setNewUid] = useState(''); const [newRole, setNewRole] = useState<Role>('member')
  const auth = async (up: boolean) => { setErr(''); try { await (up ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(fbAuth(), email, pw) } catch (e) { setErr((e as Error).message) } }
  const showMembers = async (orgId: string) => { try { setMem({ orgId, list: await listMembers(orgId) }) } catch (e) { setErr((e as Error).message) } }
  if (!firebaseEnabled) return <Card title={t('acc.title')}><div className="note info">{t('acc.notConfigured')}</div></Card>
  return (<div>
    <Card title={t('acc.title')} right={<span className={`badge ${syncStatus === 'synced' ? 'ok' : syncStatus === 'failed' || syncStatus === 'conflict' ? 'bad' : 'info'}`}>{t(`sync.${syncStatus}`)}</span>}>
      {!user ? <><div className="note info">{t('acc.offlineMode')}</div><div className="grid g3"><Field label={t('acc.email')}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field><Field label={t('acc.password')}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
        <div className="row" style={{ alignItems: 'end' }}><Button variant="primary" onClick={() => auth(false)}>{t('acc.signIn')}</Button><Button onClick={() => auth(true)}>{t('acc.signUp')}</Button></div></div></>
        : <><div>{t('acc.signedInAs')}: <b>{user.email}</b></div><div className="muted">{t('acc.uid')}: <code className="mono">{uid}</code></div><div className="muted">{t('acc.signOutNote')}</div>
          <div className="row" style={{ marginTop: 10 }}><Button variant="primary" onClick={() => sync()}>{t('acc.syncNow')}</Button>
            <Button onClick={async () => { const n = await importFromLocalProfile(user.uid); setInfo(`${n} ${t('acc.importDone')}`); bump(); sync() }}>{t('acc.importLocal')}</Button>
            <Button onClick={() => signOut(fbAuth())}>{t('acc.signOut')}</Button><span className="muted">{info}</span></div>
          <div className="muted" style={{ marginTop: 6 }}>pending: {pending} · conflicts: {conflicts}</div></>}
      {err && <div className="note error"><ErrorText text={err} /></div>}{lastError && <div className="note error"><ErrorText text={lastError} /></div>}
    </Card>
    {user && <Card title={t('org.title')}>
      <div className="row"><input placeholder={t('org.name')} value={orgName} onChange={(e) => setOrgName(e.target.value)} style={{ maxWidth: 280 }} /><Button variant="primary" disabled={!orgName.trim()} onClick={async () => { try { await createOrganization(user.uid, orgName.trim()); setOrgName(''); await refreshMemberships() } catch (e) { setErr((e as Error).message) } }}>{t('org.create')}</Button></div>
      <table><thead><tr><th>{t('org.name')}</th><th>{t('org.role')}</th><th /></tr></thead><tbody>{memberships.map((m) => <tr key={m.orgId}><td>{m.orgName}</td><td>{t(`role.${m.role}`)}</td><td className="right">{(m.role === 'owner' || m.role === 'admin') && <Button small onClick={() => showMembers(m.orgId)}>{t('org.members')}</Button>}</td></tr>)}</tbody></table>
      {mem && <div style={{ marginTop: 10 }}><h3>{t('org.members')}</h3>
        {mem.list.map((m) => <div key={m.uid} className="row"><code className="mono grow">{m.uid}</code><span>{t(`role.${m.role}`)}</span>{m.role !== 'owner' && m.uid !== uid && <Button small variant="danger" onClick={async () => { await removeMember(mem.orgId, m.uid); showMembers(mem.orgId) }}>{t('org.remove')}</Button>}</div>)}
        <div className="row" style={{ marginTop: 8 }}><input placeholder={t('org.uid')} value={newUid} onChange={(e) => setNewUid(e.target.value.trim())} style={{ maxWidth: 320 }} /><Select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} style={{ width: 160 }}>{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}</Select>
          <Button variant="primary" disabled={!newUid} onClick={async () => { try { await setMember(mem.orgId, newUid, newRole, uid); setNewUid(''); showMembers(mem.orgId) } catch (e) { setErr((e as Error).message) } }}>{t('common.add')}</Button></div></div>}
    </Card>}
  </div>)
}

/** Conflict review: shows every item whose local and cloud versions diverged. Nothing is overwritten silently. */
export function ConflictCenter({ onClose }: { onClose: () => void }) {
  const { t } = useI18n(); const { bump, sync } = useApp()
  const [items, setItems] = useState<{ c: CollectionName; doc: Base }[]>([])
  const load = async () => { const out: { c: CollectionName; doc: Base }[] = []; for (const c of Object.keys(TABLE_OF) as CollectionName[]) { const rows = (await (getDb()[TABLE_OF[c]] as import('dexie').Table<Base, string>).where('syncState').equals('conflict').toArray()); rows.forEach((r) => out.push({ c, doc: r })) } setItems(out) }
  useEffect(() => { load() }, [])
  const label = (d: unknown) => { const x = d as Record<string, unknown>; return String(x.name ?? x.title ?? x.id) + ' · ' + new Date(Number(x.updatedAtMs ?? 0)).toLocaleString() }
  void get
  return (<Modal title={t('cf.title')} onClose={onClose}><p className="muted">{t('cf.explain')}</p>
    {items.length === 0 && <span className="muted">{t('common.empty')}</span>}
    {items.map(({ c, doc }) => <div key={doc.id} className="card"><b>{c}</b><div className="grid g2"><div><div className="muted">{t('cf.localV')}</div>{label(doc)}</div><div><div className="muted">{t('cf.remoteV')}</div>{label(doc.conflict?.remote)}</div></div>
      <div className="row" style={{ marginTop: 8 }}><Button onClick={async () => { await resolveConflict(c, doc.id, 'local'); await load(); bump(); sync() }}>{t('cf.local')}</Button><Button onClick={async () => { await resolveConflict(c, doc.id, 'remote'); await load(); bump() }}>{t('cf.remote')}</Button></div></div>)}
  </Modal>)
}
