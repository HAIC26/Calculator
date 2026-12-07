import { COLLECTIONS, TABLE_OF, getDb, type Base, type CollectionName } from './db'

export interface BackupFile { app: 'HAIC'; format: 1; exportedAt: string; uid: string; data: Record<CollectionName, Base[]> }

export async function exportBackup(): Promise<BackupFile> {
  const db = getDb()
  const data = {} as BackupFile['data']
  for (const c of COLLECTIONS) data[c] = (await db[TABLE_OF[c]].toArray()) as Base[]
  return { app: 'HAIC', format: 1, exportedAt: new Date().toISOString(), uid: db.uid, data }
}

export function validateBackup(x: unknown): x is BackupFile {
  const b = x as BackupFile
  return !!b && b.app === 'HAIC' && b.format === 1 && !!b.data && COLLECTIONS.every((c) => Array.isArray(b.data[c]))
}

/** Restore merges by id (newer updatedAtMs wins); never deletes existing data. Rows are re-owned by current uid and queued for sync. */
export async function restoreBackup(file: BackupFile): Promise<{ added: number; updated: number; skipped: number }> {
  const db = getDb()
  let added = 0, updated = 0, skipped = 0
  for (const c of COLLECTIONS) {
    const table = db[TABLE_OF[c]] as import('dexie').Table<Base, string>
    for (const row of file.data[c]) {
      const ex = await table.get(row.id)
      if (ex && ex.updatedAtMs >= row.updatedAtMs) { skipped++; continue }
      const now = Date.now()
      const next: Base = { ...row, ownerId: db.uid, version: (ex?.version ?? row.version) + 1, baseVersion: ex?.baseVersion ?? 0, updatedAtMs: Math.max(row.updatedAtMs, now), syncState: 'pending' }
      await table.put(next)
      await db.queue.put({ key: `${c}/${row.id}`, collection: c, docId: row.id, queuedAtMs: now, attempts: 0 })
      ex ? updated++ : added++
    }
  }
  return { added, updated, skipped }
}

/** Copy rows from the offline "local" profile into the signed-in account database. */
export async function importFromLocalProfile(targetUid: string): Promise<number> {
  const { HaicDB } = await import('./db')
  const src = new HaicDB('local')
  let n = 0
  const dst = getDb()
  for (const c of COLLECTIONS) {
    const rows = (await src[TABLE_OF[c]].toArray()) as Base[]
    const t = dst[TABLE_OF[c]] as import('dexie').Table<Base, string>
    for (const r of rows) {
      if (await t.get(r.id)) continue
      await t.put({ ...r, ownerId: targetUid, baseVersion: 0, syncState: 'pending' })
      await dst.queue.put({ key: `${c}/${r.id}`, collection: c, docId: r.id, queuedAtMs: Date.now(), attempts: 0 })
      n++
    }
  }
  src.close()
  return n
}
