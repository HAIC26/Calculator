import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { openDb, getDb } from './data/db'
import { counts, type Ctx } from './data/repo'
import { firebaseEnabled, fbAuth } from './data/firebase'
import { syncNow, myMemberships, type Membership, type SyncStatus } from './data/sync'

export type Theme = 'light' | 'dark'
interface AppCtx {
  user: User | null; uid: string; orgId: string | null; ctx: Ctx
  memberships: Membership[]; role: Membership['role'] | 'personal'; canWrite: boolean
  setOrgId: (id: string | null) => void
  projectId: string | null; setProjectId: (id: string | null) => void
  theme: Theme; setTheme: (t: Theme) => void; accent: string; setAccent: (c: string) => void
  decimals: number; setDecimals: (n: number) => void
  rev: number; bump: () => void
  syncStatus: SyncStatus; pending: number; conflicts: number; lastError?: string
  sync: () => Promise<void>; refreshMemberships: () => Promise<void>
  online: boolean
}
const C = createContext<AppCtx>(null as unknown as AppCtx)
export const useApp = () => useContext(C)

const ls = (k: string, d: string) => localStorage.getItem(k) ?? d

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!firebaseEnabled)
  const [orgId, setOrgIdS] = useState<string | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [theme, setThemeS] = useState<Theme>(() => (ls('haic.theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') as Theme))
  const [accent, setAccentS] = useState(ls('haic.accent', ''))
  const [decimals, setDecimalsS] = useState(Number(ls('haic.decimals', '3')))
  const [rev, setRev] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const [syncing, setSyncing] = useState(false)
  const [failed, setFailed] = useState<string | undefined>()
  const [pending, setPending] = useState(0)
  const [conflicts, setConflicts] = useState(0)
  const [lastSyncedOk, setLastSyncedOk] = useState(false)

  const uid = user?.uid ?? 'local'
  useEffect(() => { if (!firebaseEnabled) return; return onAuthStateChanged(fbAuth(), (u) => { setUser(u); setAuthReady(true) }) }, [])
  // the per-account IndexedDB must be open BEFORE children render (idempotent, so safe during render)
  useMemo(() => { if (authReady) openDb(uid) }, [uid, authReady])
  const dbReady = authReady
  useEffect(() => { setOrgIdS(null); setProjectId(null); setLastSyncedOk(false); setRev((r) => r + 1) }, [uid])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('haic.theme', theme) }, [theme])
  useEffect(() => {
    const r = document.documentElement.style
    if (accent) { r.setProperty('--accent', accent) } else r.removeProperty('--accent')
    localStorage.setItem('haic.accent', accent)
  }, [accent, theme])
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off) } }, [])

  const bump = useCallback(() => setRev((r) => r + 1), [])
  useEffect(() => { if (dbReady) counts().then((c) => { setPending(c.pending); setConflicts(c.conflicts) }) }, [rev, dbReady])

  const refreshMemberships = useCallback(async () => {
    if (!firebaseEnabled || !user) { setMemberships([]); return }
    try { setMemberships(await myMemberships(user.uid)) } catch { /* offline: keep previous */ }
  }, [user])
  useEffect(() => { refreshMemberships() }, [refreshMemberships])

  const role: AppCtx['role'] = orgId ? (memberships.find((m) => m.orgId === orgId)?.role ?? 'viewer') : 'personal'
  const canWrite = role !== 'viewer'

  const busy = useRef(false)
  const sync = useCallback(async () => {
    if (!firebaseEnabled || !user || !navigator.onLine || busy.current) return
    busy.current = true; setSyncing(true); setFailed(undefined)
    try {
      const rep = await syncNow(user.uid, null)
      let err = rep.error
      for (const m of memberships) { const r = await syncNow(user.uid, m.orgId); err = err ?? r.error }
      if (err) setFailed(err); else setLastSyncedOk(true)
    } catch (e) { setFailed((e as Error).message) }
    finally { busy.current = false; setSyncing(false); bump() }
  }, [user, memberships, bump])

  // automatic sync: on login, on reconnect, and every 60 s while pending changes exist (no realtime listeners => few reads)
  useEffect(() => { if (user && online && dbReady) sync() }, [user, online, dbReady, memberships.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!user || !online) return; const id = setInterval(() => { if (getDb().uid === user.uid) counts().then((c) => { if (c.pending > 0) sync() }) }, 60000); return () => clearInterval(id) }, [user, online, sync])

  const syncStatus: SyncStatus = !firebaseEnabled || !user ? 'disabled' : !online ? 'offline' : syncing ? 'syncing' : conflicts > 0 ? 'conflict' : failed ? 'failed' : pending > 0 ? 'waiting' : lastSyncedOk ? 'synced' : 'savedLocally'

  const v = useMemo<AppCtx>(() => ({
    user, uid, orgId, ctx: { uid, orgId }, memberships, role, canWrite, setOrgId: (id) => { setOrgIdS(id); setProjectId(null) }, projectId, setProjectId,
    theme, setTheme: setThemeS, accent, setAccent: setAccentS, decimals, setDecimals: (n) => { setDecimalsS(n); localStorage.setItem('haic.decimals', String(n)) },
    rev, bump, syncStatus, pending, conflicts, lastError: failed, sync, refreshMemberships, online,
  }), [user, uid, orgId, memberships, role, canWrite, projectId, theme, accent, decimals, rev, bump, syncStatus, pending, conflicts, failed, sync, refreshMemberships, online])

  if (!authReady || !dbReady) return <div style={{ padding: 40 }}>Loading…</div>
  return <C.Provider value={v}>{children}</C.Provider>
}
