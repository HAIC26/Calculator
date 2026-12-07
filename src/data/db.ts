import Dexie, { type Table } from 'dexie'
import type { EquipmentConfig } from '../engine'

export type SyncState = 'local' | 'pending' | 'synced' | 'conflict'

export interface Base {
  id: string
  ownerId: string
  /** null = personal workspace, otherwise organization id */
  orgId: string | null
  version: number          // incremented on every local save
  baseVersion: number      // last version known to be on the server (0 = never synced)
  createdAtMs: number
  updatedAtMs: number
  deleted?: boolean
  syncState: SyncState
  conflict?: { remote: Record<string, unknown>; detectedAtMs: number }
}

export interface Project extends Base {
  name: string; location: string; reference: string; notes: string
  defaultConfigId: string | null
}
export interface ConfigDoc extends Base { projectId: string | null; name: string; config: EquipmentConfig; isDefault: boolean }
export interface Template extends Base { module: string; name: string; data: Record<string, unknown>; isDefault: boolean }
export interface RecordDoc extends Base {
  module: string; projectId: string | null; projectName: string; templateId: string | null; templateName: string
  title: string
  input: Record<string, unknown>
  result: Record<string, unknown>
  /** immutable once saved */
  snapshot: { config?: EquipmentConfig; engineVersion: string; configName?: string }
}
export interface QueueItem { key: string; collection: CollectionName; docId: string; queuedAtMs: number; attempts: number; lastError?: string }
export interface MetaItem { key: string; value: unknown }

export type CollectionName = 'projects' | 'equipmentConfigurations' | 'calculationTemplates' | 'calculationRecords'
export const TABLE_OF: Record<CollectionName, 'projects' | 'configs' | 'templates' | 'records'> = {
  projects: 'projects', equipmentConfigurations: 'configs', calculationTemplates: 'templates', calculationRecords: 'records',
}
export const COLLECTIONS = Object.keys(TABLE_OF) as CollectionName[]

/** One IndexedDB database PER authenticated account (uid) – data of different users never mixes. */
export class HaicDB extends Dexie {
  projects!: Table<Project, string>
  configs!: Table<ConfigDoc, string>
  templates!: Table<Template, string>
  records!: Table<RecordDoc, string>
  queue!: Table<QueueItem, string>
  meta!: Table<MetaItem, string>
  uid: string
  constructor(uid: string) {
    super(`haic-calculator-${uid}`)
    this.uid = uid
    this.version(1).stores({
      projects: 'id, orgId, updatedAtMs, syncState',
      configs: 'id, orgId, projectId, updatedAtMs, syncState',
      templates: 'id, orgId, module, updatedAtMs, syncState',
      records: 'id, orgId, module, projectId, updatedAtMs, syncState',
      queue: 'key, collection, queuedAtMs',
      meta: 'key',
    })
  }
}

let current: HaicDB | null = null
export function openDb(uid: string): HaicDB {
  if (current && current.uid === uid) return current
  current?.close()
  current = new HaicDB(uid)
  return current
}
export function getDb(): HaicDB {
  if (!current) current = new HaicDB('local')
  return current
}
