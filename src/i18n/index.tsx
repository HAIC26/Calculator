import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { DICT, type Lang } from './dict'
import type { Issue } from '../engine'

type TFn = (key: string, params?: Record<string, string | number>) => string
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: TFn }>({ lang: 'en', setLang: () => {}, t: (k) => k })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>(() => (localStorage.getItem('haic.lang') as Lang) || (navigator.language.startsWith('vi') ? 'vi' : 'en'))
  const setLang = (l: Lang) => { localStorage.setItem('haic.lang', l); setL(l) }
  const t = useCallback<TFn>((key, params) => {
    let s = DICT[lang][key] ?? DICT.en[key] ?? key
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v))
    return s
  }, [lang])
  const v = useMemo(() => ({ lang, setLang, t }), [lang, t])
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}
export const useI18n = () => useContext(Ctx)
export const issueText = (t: TFn, i: Issue) => t(`issue.${i.code}`, i.params)
