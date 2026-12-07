import { COLLECTIONS, TABLE_OF, getDb, type Base, type CollectionName, type ConfigDoc, type Project, type RecordDoc, type Template } from './db'

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export interface Ctx { uid: string; orgId: string | null }

type Tbl = 'projects' | 'configs' | 'templates' | 'records'
const tbl = (c: CollectionName) => getDb()[TABLE_OF[c]] as import('dexie').Table<Base, string>

/** Local-first save: always succeeds locally, queues a cloud push. Never needs the network. */
export async function saveDoc<T extends Base>(collection: CollectionName, doc: T): Promise<T> {
  const db = getDb()
  const now = Date.now()
  const next = { ...doc, version: doc.version + 1, updatedAtMs: now, syncState: 'pending' as const }
  await db.transaction('rw', tbl(collection), db.queue, async () => {
    await tbl(collection).put(next)
    await db.queue.put({ key: `${collection}/${next.id}`, collection, docId: next.id, queuedAtMs: now, attempts: 0 })
  })
  return next
}

export function newBase(ctx: Ctx): Base {
  const now = Date.now()
  return { id: uuid(), ownerId: ctx.uid, orgId: ctx.orgId, version: 0, baseVersion: 0, createdAtMs: now, updatedAtMs: now, syncState: 'local' }
}

export async function softDelete(collection: CollectionName, id: string) {
  const d = await tbl(collection).get(id)
  if (d) await saveDoc(collection, { ...d, deleted: true })
}

export async function list<T extends Base>(collection: CollectionName, ctx: Ctx): Promise<T[]> {
  const all = (await tbl(collection).toArray()) as T[]
  return all.filter((d) => !d.deleted && d.orgId === ctx.orgId).sort((a, b) => b.updatedAtMs - a.updatedAtMs)
}
export async function get<T extends Base>(collection: CollectionName, id: string) {
  return (await tbl(collection).get(id)) as T | undefined
}

export const listProjects = (c: Ctx) => list<Project>('projects', c)
export const listConfigs = (c: Ctx) => list<ConfigDoc>('equipmentConfigurations', c)
export const listTemplates = (c: Ctx, module?: string) => list<Template>('calculationTemplates', c).then((a) => (module ? a.filter((t) => t.module === module) : a))
export const listRecords = (c: Ctx, module?: string) => list<RecordDoc>('calculationRecords', c).then((a) => (module ? a.filter((t) => t.module === module) : a))

/** Records are immutable snapshots: only deletion flag may change after saving. */
export async function addRecord(ctx: Ctx, r: Omit<RecordDoc, keyof Base>): Promise<RecordDoc> {
  return saveDoc('calculationRecords', { ...newBase(ctx), ...r } as RecordDoc)
}

export async function counts() {
  const db = getDb()
  const pending = await db.queue.count()
  const conflicts = (await db.records.where('syncState').equals('conflict').count()) + (await db.projects.where('syncState').equals('conflict').count()) +
    (await db.configs.where('syncState').equals('conflict').count()) + (await db.templates.where('syncState').equals('conflict').count())
  return { pending, conflicts }
}

export const ALL_TABLES: Tbl[] = ['projects', 'configs', 'templates', 'records']
export { COLLECTIONS }
