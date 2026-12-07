import { useEffect, useState } from 'react'
import { getDb } from '../../data/db'
import { useApp } from '../../AppState'
import { listConfigs, listProjects, newBase, saveDoc } from '../../data/repo'
import type { ConfigDoc, Project } from '../../data/db'
import { defaultConfig } from '../../engine'

export function useDrillingData() {
  const { ctx, rev, canWrite, bump } = useApp()
  const [projects, setProjects] = useState<Project[]>([])
  const [configs, setConfigs] = useState<ConfigDoc[]>([])
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      let cfgs = await listConfigs(ctx)
      if (cfgs.length === 0 && canWrite) {
        // deterministic id + existence check => seeding is idempotent even if several components mount at once
        const id = `cfg-default-${ctx.orgId ?? 'personal'}-${ctx.uid}`
        if (!(await getDb().configs.get(id))) {
          const cfg = defaultConfig(id, 'Standard')
          await saveDoc('equipmentConfigurations', { ...newBase(ctx), id, projectId: null, name: 'Standard', config: { ...cfg, isDefault: true }, isDefault: true } as ConfigDoc)
        }
        cfgs = await listConfigs(ctx)
        bump()
      }
      const ps = await listProjects(ctx)
      if (alive) { setProjects(ps); setConfigs(cfgs); setLoaded(true) }
    })()
    return () => { alive = false }
  }, [ctx, rev, canWrite, bump])
  return { projects, configs, loaded }
}
