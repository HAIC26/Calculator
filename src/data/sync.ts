import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, setDoc, where, startAfter, type DocumentData,
} from 'firebase/firestore'
import { COLLECTIONS, TABLE_OF, getDb, type Base, type CollectionName } from './db'
import { fbDb, firebaseEnabled } from './firebase'

export type SyncStatus = 'offline' | 'savedLocally' | 'waiting' | 'syncing' | 'synced' | 'failed' | 'conflict' | 'disabled'
export interface SyncReport { pushed: number; pulled: number; conflicts: number; failed: number; error?: string }

const PAGE = 100
const table = (c: CollectionName) => getDb()[TABLE_OF[c]] as import('dexie').Table<Base, string>
const strip = (d: Base): DocumentData => {
  const { syncState: _s, conflict: _c, baseVersion: _b, ...rest } = d
  void _s; void _c; void _b
  return rest
}

/** Push every queued change. Optimistic concurrency: remote.version must equal local.baseVersion. */
export async function pushQueue(uid: string): Promise<{ pushed: number; conflicts: number; failed: number; error?: string }> {
  const db = getDb()
  const items = await db.queue.orderBy('queuedAtMs').toArray()
  let pushed = 0, conflicts = 0, failed = 0
  let error: string | undefined
  for (const q of items) {
    const local = await table(q.collection).get(q.docId)
    if (!local) { await db.queue.delete(q.key); continue }
    if (local.ownerId !== uid) { await db.queue.delete(q.key); continue }
    try {
      const ref = doc(fbDb(), q.collection, q.docId)
      const outcome = await runTransaction(fbDb(), async (tx) => {
        const snap = await tx.get(ref)
        const remoteVersion = snap.exists() ? (snap.data().version as number) : 0
        if (remoteVersion !== local.baseVersion) {
          if (snap.exists() && remoteVersion === local.version && JSON.stringify(strip(snap.data() as Base)) === JSON.stringify(strip(local))) return 'same' as const
          return { conflict: snap.data() ?? null } as const
        }
        tx.set(ref, { ...strip(local), serverVersionAt: Date.now() })
        return 'ok' as const
      })
      if (outcome === 'ok' || outcome === 'same') {
        await db.transaction('rw', table(q.collection), db.queue, async () => {
          const cur = await table(q.collection).get(q.docId)
          if (cur && cur.version === local.version) { await table(q.collection).put({ ...cur, baseVersion: local.version, syncState: 'synced', conflict: undefined }); await db.queue.delete(q.key) }
          // changed again while pushing: keep in queue, baseVersion advanced
          else if (cur) await table(q.collection).put({ ...cur, baseVersion: local.version })
        })
        pushed++
      } else {
        await table(q.collection).put({ ...local, syncState: 'conflict', conflict: { remote: (outcome.conflict ?? {}) as Record<string, unknown>, detectedAtMs: Date.now() } })
        await db.queue.delete(q.key)
        conflicts++
      }
    } catch (e) {
      failed++
      error = (e as Error).message
      await db.queue.put({ ...q, attempts: q.attempts + 1, lastError: error })
      if (/quota|resource-exhausted|permission-denied|unauthenticated/i.test(error)) break // stop hammering; local data stays safe
    }
  }
  return { pushed, conflicts, failed, error }
}

/** Incremental pull using updatedAtMs cursor + pagination. Query filters mirror the Security Rules. */
export async function pullChanges(uid: string, orgId: string | null): Promise<{ pulled: number; conflicts: number }> {
  const db = getDb()
  let pulled = 0, conflicts = 0
  let firstError: unknown = null
  for (const c of COLLECTIONS) {
    try {
    const key = `lastPull:${c}:${orgId ?? 'personal'}`
    let since = ((await db.meta.get(key))?.value as number) ?? 0
    let cursor: unknown = null
    for (;;) {
      const base = [where('orgId', '==', orgId)]
      if (orgId === null) base.push(where('ownerId', '==', uid))
      let q = query(collection(fbDb(), c), ...base, where('updatedAtMs', '>', since), orderBy('updatedAtMs'), limit(PAGE))
      if (cursor) q = query(q, startAfter(cursor))
      const snap = await getDocs(q)
      if (snap.empty) break
      for (const d of snap.docs) {
        const remote = d.data() as Base
        const local = await table(c).get(d.id)
        if (!local) { await table(c).put({ ...remote, baseVersion: remote.version, syncState: 'synced' }); pulled++ }
        else if (local.syncState === 'synced' || local.syncState === 'local') {
          if (remote.version > local.version) { await table(c).put({ ...remote, baseVersion: remote.version, syncState: 'synced' }); pulled++ }
        } else if (local.syncState === 'pending' && remote.version > local.baseVersion) {
          await table(c).put({ ...local, syncState: 'conflict', conflict: { remote: remote as unknown as Record<string, unknown>, detectedAtMs: Date.now() } })
          await db.queue.delete(`${c}/${d.id}`)
          conflicts++
        }
        since = Math.max(since, remote.updatedAtMs)
      }
      cursor = snap.docs[snap.docs.length - 1]
      if (snap.size < PAGE) break
    }
    await db.meta.put({ key, value: since })
    } catch (e) { firstError = firstError ?? e } // keep syncing the other collections; report the first error afterwards
  }
  if (firstError) throw firstError
  return { pulled, conflicts }
}

export async function syncNow(uid: string, orgId: string | null): Promise<SyncReport> {
  if (!firebaseEnabled) return { pushed: 0, pulled: 0, conflicts: 0, failed: 0, error: 'disabled' }
  const push = await pushQueue(uid)
  let pulled = 0, pc = 0
  let error = push.error
  try { const p = await pullChanges(uid, orgId); pulled = p.pulled; pc = p.conflicts } catch (e) { error = error ?? (e as Error).message }
  return { pushed: push.pushed, pulled, conflicts: push.conflicts + pc, failed: push.failed + (error && !push.error ? 1 : 0), error }
}

/** Resolve a conflict: keep local (re-push over remote) or take remote. */
export async function resolveConflict(c: CollectionName, id: string, choice: 'local' | 'remote') {
  const db = getDb()
  const local = await table(c).get(id)
  if (!local?.conflict) return
  const remote = local.conflict.remote as unknown as Base
  if (choice === 'remote') {
    await table(c).put({ ...(remote as Base), baseVersion: remote.version, syncState: 'synced', conflict: undefined })
  } else {
    const rv = (remote?.version as number) ?? 0
    await table(c).put({ ...local, baseVersion: rv, version: Math.max(local.version, rv) + 1, syncState: 'pending', conflict: undefined, updatedAtMs: Date.now() })
    await db.queue.put({ key: `${c}/${id}`, collection: c, docId: id, queuedAtMs: Date.now(), attempts: 0 })
  }
}

// ---------- organizations (client side helpers; authorization is enforced by firestore.rules) ----------
export type Role = 'owner' | 'admin' | 'manager' | 'member' | 'viewer'
export interface Membership { orgId: string; orgName: string; role: Role }

export async function myMemberships(uid: string): Promise<Membership[]> {
  const snap = await getDocs(query(collection(fbDb(), 'organizationMembers'), where('uid', '==', uid)))
  const out: Membership[] = []
  for (const d of snap.docs) {
    const m = d.data()
    const org = await getDoc(doc(fbDb(), 'organizations', m.orgId))
    out.push({ orgId: m.orgId, orgName: (org.data()?.name as string) ?? m.orgId, role: m.role })
  }
  return out
}
export async function createOrganization(uid: string, name: string): Promise<string> {
  const id = crypto.randomUUID()
  const { writeBatch } = await import('firebase/firestore')
  const b = writeBatch(fbDb())
  b.set(doc(fbDb(), 'organizations', id), { name, ownerId: uid, createdAtMs: Date.now() })
  b.set(doc(fbDb(), 'organizationMembers', `${id}_${uid}`), { orgId: id, uid, role: 'owner', addedBy: uid, createdAtMs: Date.now() })
  await b.commit()
  return id
}
export async function listMembers(orgId: string) {
  const snap = await getDocs(query(collection(fbDb(), 'organizationMembers'), where('orgId', '==', orgId)))
  return snap.docs.map((d) => d.data() as { uid: string; role: Role })
}
export async function setMember(orgId: string, uid: string, role: Role, by: string) {
  await setDoc(doc(fbDb(), 'organizationMembers', `${orgId}_${uid}`), { orgId, uid, role, addedBy: by, createdAtMs: Date.now() })
}
export async function removeMember(orgId: string, uid: string) {
  const { deleteDoc } = await import('firebase/firestore')
  await deleteDoc(doc(fbDb(), 'organizationMembers', `${orgId}_${uid}`))
}
