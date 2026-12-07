import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
export interface NavState { route: string; tab?: string }
const N = createContext<{ nav: NavState; go: (route: string, tab?: string) => void }>({ nav: { route: 'dashboard' }, go: () => {} })
export const useNav = () => useContext(N)
export function NavProvider({ children }: { children: ReactNode }) {
  const parse = (): NavState => { const h = location.hash.replace(/^#\/?/, ''); const [route, tab] = h.split('/'); return { route: route || 'dashboard', tab } }
  const [nav, setNav] = useState<NavState>(parse)
  useEffect(() => { const f = () => setNav(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const go = (route: string, tab?: string) => { location.hash = `/${route}${tab ? '/' + tab : ''}`; setNav({ route, tab }) }
  return <N.Provider value={{ nav, go }}>{children}</N.Provider>
}
export const touchRecent = (id: string) => {
  const r: string[] = JSON.parse(localStorage.getItem('haic.recent') || '[]').filter((x: string) => x !== id)
  localStorage.setItem('haic.recent', JSON.stringify([id, ...r].slice(0, 6)))
}
