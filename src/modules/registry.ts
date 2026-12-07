import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

/** Module registration: adding a module = add one entry (metadata + component). Existing modules are untouched. */
export interface ModuleDef {
  id: string
  nameKey: string
  descKey: string
  enabled: boolean
  component?: LazyExoticComponent<ComponentType>
}

export const MODULES: ModuleDef[] = [
  { id: 'unit', nameKey: 'mod.unit.name', descKey: 'mod.unit.desc', enabled: true, component: lazy(() => import('./unitConverter/UnitConverter')) },
  { id: 'drilling', nameKey: 'mod.drilling.name', descKey: 'mod.drilling.desc', enabled: true, component: lazy(() => import('./drilling/DrillingModule')) },
  { id: 'future', nameKey: 'mod.future.name', descKey: 'mod.future.desc', enabled: false },
]
